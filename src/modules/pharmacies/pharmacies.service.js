import { v4 as uuidv4 } from 'uuid';
import { query, withTransaction } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { parsePagination, paginated } from '../../utils/pagination.js';

function mapPharmacy(row, licensedStates = []) {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    contactName: row.contact_name,
    email: row.email,
    phone: row.phone ?? '',
    city: row.city,
    state: row.state,
    status: row.status,
    licensedStates,
    ordersHandled: row.orders_handled,
    avgFulfillmentHours: Number(row.avg_fulfillment_hours),
    onTimeRate: Number(row.on_time_rate),
    errorRate: Number(row.error_rate),
    monthlyTrend: [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getLicensedStates(ids) {
  if (!ids.length) return new Map();
  const placeholders = ids.map((_, i) => `:id${i}`).join(', ');
  const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]));
  const rows = await query(
    `SELECT pharmacy_id, state_code FROM pharmacy_licensed_states
     WHERE pharmacy_id IN (${placeholders}) ORDER BY state_code`,
    params
  );
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.pharmacy_id)) map.set(row.pharmacy_id, []);
    map.get(row.pharmacy_id).push(row.state_code);
  }
  return map;
}

export async function listPharmacies(queryParams) {
  const { page, limit, offset } = parsePagination(queryParams);
  const filters = [];
  const params = {};

  if (queryParams.q) {
    filters.push(`(p.name LIKE :q OR p.code LIKE :q OR p.email LIKE :q OR p.city LIKE :q)`);
    params.q = `%${queryParams.q}%`;
  }
  if (queryParams.status) {
    filters.push(`p.status = :status`);
    params.status = queryParams.status;
  }
  if (queryParams.state) {
    filters.push(
      `EXISTS (SELECT 1 FROM pharmacy_licensed_states s WHERE s.pharmacy_id = p.id AND s.state_code = :state)`
    );
    params.state = queryParams.state;
  }

  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const countRows = await query(`SELECT COUNT(*) AS total FROM pharmacies p ${where}`, params);
  const rows = await query(
    `SELECT p.* FROM pharmacies p ${where} ORDER BY p.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  const statesMap = await getLicensedStates(rows.map((r) => r.id));
  return paginated(
    rows.map((r) => mapPharmacy(r, statesMap.get(r.id) || [])),
    countRows[0].total,
    page,
    limit
  );
}

export async function getPharmacyById(id) {
  const rows = await query(`SELECT * FROM pharmacies WHERE id = :id LIMIT 1`, { id });
  if (!rows[0]) throw new ApiError(404, 'Pharmacy not found');
  const statesMap = await getLicensedStates([id]);
  return mapPharmacy(rows[0], statesMap.get(id) || []);
}

export async function createPharmacy(input, createdBy) {
  const id = uuidv4();
  await withTransaction(async (conn) => {
    await conn.execute(
      `INSERT INTO pharmacies (
        id, name, code, contact_name, email, phone, city, state, status, created_by
      ) VALUES (
        :id, :name, :code, :contactName, :email, :phone, :city, :state, :status, :createdBy
      )`,
      {
        id,
        name: input.name,
        code: input.code,
        contactName: input.contactName,
        email: input.email.toLowerCase(),
        phone: input.phone ?? null,
        city: input.city,
        state: input.state,
        status: input.status,
        createdBy: createdBy ?? null,
      }
    );
    for (const state of input.licensedStates) {
      await conn.execute(
        `INSERT INTO pharmacy_licensed_states (pharmacy_id, state_code) VALUES (:pharmacyId, :state)`,
        { pharmacyId: id, state }
      );
    }
  });
  return getPharmacyById(id);
}

export async function updatePharmacy(id, input) {
  await getPharmacyById(id);
  const map = {
    name: 'name',
    code: 'code',
    contactName: 'contact_name',
    email: 'email',
    phone: 'phone',
    city: 'city',
    state: 'state',
    status: 'status',
  };
  const fields = [];
  const params = { id };
  for (const [key, column] of Object.entries(map)) {
    if (input[key] !== undefined) {
      fields.push(`${column} = :${key}`);
      params[key] = key === 'email' ? String(input[key]).toLowerCase() : input[key];
    }
  }

  await withTransaction(async (conn) => {
    if (fields.length) {
      await conn.execute(`UPDATE pharmacies SET ${fields.join(', ')} WHERE id = :id`, params);
    }
    if (input.licensedStates) {
      await conn.execute(`DELETE FROM pharmacy_licensed_states WHERE pharmacy_id = :id`, { id });
      for (const state of input.licensedStates) {
        await conn.execute(
          `INSERT INTO pharmacy_licensed_states (pharmacy_id, state_code) VALUES (:pharmacyId, :state)`,
          { pharmacyId: id, state }
        );
      }
    }
  });
  return getPharmacyById(id);
}

export async function deletePharmacy(id) {
  await getPharmacyById(id);
  await query(`DELETE FROM pharmacies WHERE id = :id`, { id });
  return { id };
}
