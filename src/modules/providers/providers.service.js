import { v4 as uuidv4 } from 'uuid';
import { query, withTransaction } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { parsePagination, paginated } from '../../utils/pagination.js';

function mapProvider(row, licensedStates = []) {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    credentials: row.credentials,
    email: row.email,
    phone: row.phone,
    npi: row.npi,
    specialty: row.specialty,
    status: row.status,
    licensedStates,
    consultsCompleted: row.consults_completed,
    avgReviewHours: Number(row.avg_review_hours),
    joinedDate: row.joined_date,
    lastActiveAt: row.last_active_at,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getLicensedStates(providerIds) {
  if (!providerIds.length) return new Map();
  const placeholders = providerIds.map((_, i) => `:id${i}`).join(', ');
  const params = Object.fromEntries(providerIds.map((id, i) => [`id${i}`, id]));
  const rows = await query(
    `SELECT provider_id, state_code FROM provider_licensed_states
     WHERE provider_id IN (${placeholders})
     ORDER BY state_code`,
    params
  );
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.provider_id)) map.set(row.provider_id, []);
    map.get(row.provider_id).push(row.state_code);
  }
  return map;
}

export async function listProviders(queryParams) {
  const { page, limit, offset } = parsePagination(queryParams);
  const filters = [];
  const params = {};

  if (queryParams.q) {
    filters.push(
      `(p.first_name LIKE :q OR p.last_name LIKE :q OR p.email LIKE :q OR p.npi LIKE :q)`
    );
    params.q = `%${queryParams.q}%`;
  }
  if (queryParams.status) {
    filters.push(`p.status = :status`);
    params.status = queryParams.status;
  }
  if (queryParams.specialty) {
    filters.push(`p.specialty = :specialty`);
    params.specialty = queryParams.specialty;
  }
  if (queryParams.state) {
    filters.push(
      `EXISTS (
        SELECT 1 FROM provider_licensed_states pls
        WHERE pls.provider_id = p.id AND pls.state_code = :state
      )`
    );
    params.state = queryParams.state;
  }

  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

  const countRows = await query(
    `SELECT COUNT(*) AS total FROM providers p ${where}`,
    params
  );
  const total = countRows[0].total;

  const rows = await query(
    `SELECT p.* FROM providers p
     ${where}
     ORDER BY p.created_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    params
  );

  const statesMap = await getLicensedStates(rows.map((r) => r.id));
  const data = rows.map((r) => mapProvider(r, statesMap.get(r.id) || []));
  return paginated(data, total, page, limit);
}

export async function getProviderById(id) {
  const rows = await query(`SELECT * FROM providers WHERE id = :id LIMIT 1`, { id });
  const row = rows[0];
  if (!row) throw new ApiError(404, 'Provider not found');
  const statesMap = await getLicensedStates([id]);
  return mapProvider(row, statesMap.get(id) || []);
}

export async function createProvider(input, createdBy) {
  const id = uuidv4();

  await withTransaction(async (conn) => {
    await conn.execute(
      `INSERT INTO providers (
        id, first_name, last_name, credentials, email, phone, npi,
        specialty, status, notes, joined_date, created_by
      ) VALUES (
        :id, :firstName, :lastName, :credentials, :email, :phone, :npi,
        :specialty, :status, :notes, CURDATE(), :createdBy
      )`,
      {
        id,
        firstName: input.firstName,
        lastName: input.lastName,
        credentials: input.credentials,
        email: input.email.toLowerCase(),
        phone: input.phone ?? null,
        npi: input.npi,
        specialty: input.specialty,
        status: input.status,
        notes: input.notes ?? null,
        createdBy: createdBy ?? null,
      }
    );

    for (const state of input.licensedStates) {
      await conn.execute(
        `INSERT INTO provider_licensed_states (provider_id, state_code)
         VALUES (:providerId, :state)`,
        { providerId: id, state }
      );
    }
  });

  return getProviderById(id);
}

export async function updateProvider(id, input) {
  await getProviderById(id);

  const fields = [];
  const params = { id };

  const map = {
    firstName: 'first_name',
    lastName: 'last_name',
    credentials: 'credentials',
    email: 'email',
    phone: 'phone',
    npi: 'npi',
    specialty: 'specialty',
    status: 'status',
    notes: 'notes',
  };

  for (const [key, column] of Object.entries(map)) {
    if (input[key] !== undefined) {
      fields.push(`${column} = :${key}`);
      params[key] = key === 'email' ? input[key].toLowerCase() : input[key];
    }
  }

  await withTransaction(async (conn) => {
    if (fields.length) {
      await conn.execute(
        `UPDATE providers SET ${fields.join(', ')} WHERE id = :id`,
        params
      );
    }

    if (input.licensedStates) {
      await conn.execute(
        `DELETE FROM provider_licensed_states WHERE provider_id = :id`,
        { id }
      );
      for (const state of input.licensedStates) {
        await conn.execute(
          `INSERT INTO provider_licensed_states (provider_id, state_code)
           VALUES (:providerId, :state)`,
          { providerId: id, state }
        );
      }
    }
  });

  return getProviderById(id);
}

export async function deleteProvider(id) {
  await getProviderById(id);
  await query(`DELETE FROM providers WHERE id = :id`, { id });
  return { id };
}
