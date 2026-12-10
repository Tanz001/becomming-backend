import { v4 as uuidv4 } from 'uuid';
import { query, withTransaction } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { parsePagination, paginated } from '../../utils/pagination.js';

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 200);
}

function mapProduct(row, extras = {}) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    category: row.category,
    description: row.description ?? '',
    shortDescription: row.short_description ?? '',
    imageUrl: row.image_url ?? '',
    basePrice: Number(row.base_price ?? 0),
    active: Boolean(row.is_active),
    medications: extras.medications || [],
    variants: extras.variants || [],
    monthlyPrice: Number(row.monthly_price),
    quarterlyPrice: Number(row.quarterly_price),
    consultationCost: Number(row.consultation_cost),
    partnerPrice: Number(row.partner_price),
    markupType: row.markup_type,
    markupValue: Number(row.markup_value),
    assignedPharmacyIds: extras.assignedPharmacyIds || [],
    availableStates: extras.availableStates || [],
    activePatientCount: 0,
    monthlyRevenue: 0,
    heroshipOfferId: row.heroship_offer_id ?? null,
    heroshipProductId: row.heroship_product_id ?? null,
    heroshipPharmacyId: row.heroship_pharmacy_id ?? null,
    heroshipPharmacyName: row.heroship_pharmacy_name ?? null,
    heroshipClinicPrice:
      row.heroship_clinic_price != null ? Number(row.heroship_clinic_price) : null,
    heroshipSyncedAt: row.heroship_synced_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadChildren(productIds) {
  const empty = {
    medications: new Map(),
    variants: new Map(),
    states: new Map(),
    pharmacies: new Map(),
  };
  if (!productIds.length) return empty;

  const placeholders = productIds.map((_, i) => `:id${i}`).join(', ');
  const params = Object.fromEntries(productIds.map((id, i) => [`id${i}`, id]));

  const [meds, variants, states, pharmacies] = await Promise.all([
    query(`SELECT * FROM product_medications WHERE product_id IN (${placeholders})`, params),
    query(`SELECT * FROM product_variants WHERE product_id IN (${placeholders})`, params),
    query(
      `SELECT product_id, state_code FROM product_available_states WHERE product_id IN (${placeholders}) ORDER BY state_code`,
      params
    ),
    query(
      `SELECT product_id, pharmacy_id FROM product_pharmacies WHERE product_id IN (${placeholders}) ORDER BY priority`,
      params
    ),
  ]);

  for (const m of meds) {
    if (!empty.medications.has(m.product_id)) empty.medications.set(m.product_id, []);
    empty.medications.get(m.product_id).push({
      id: m.id,
      name: m.name,
      dosage: m.dosage,
      form: m.form,
      strength: m.strength,
      medicationCost: Number(m.medication_cost),
    });
  }
  for (const v of variants) {
    if (!empty.variants.has(v.product_id)) empty.variants.set(v.product_id, []);
    empty.variants.get(v.product_id).push({
      id: v.id,
      label: v.label,
      dosageTier: v.dosage_tier,
      priceDelta: Number(v.price_delta),
      sku: v.sku,
    });
  }
  for (const s of states) {
    if (!empty.states.has(s.product_id)) empty.states.set(s.product_id, []);
    empty.states.get(s.product_id).push(s.state_code);
  }
  for (const p of pharmacies) {
    if (!empty.pharmacies.has(p.product_id)) empty.pharmacies.set(p.product_id, []);
    empty.pharmacies.get(p.product_id).push(p.pharmacy_id);
  }
  return empty;
}

async function replaceChildren(conn, productId, input) {
  if (input.medications) {
    await conn.execute(`DELETE FROM product_medications WHERE product_id = :id`, { id: productId });
    for (const m of input.medications) {
      await conn.execute(
        `INSERT INTO product_medications (id, product_id, name, dosage, form, strength, medication_cost)
         VALUES (:id, :productId, :name, :dosage, :form, :strength, :cost)`,
        {
          id: m.id || uuidv4(),
          productId,
          name: m.name,
          dosage: m.dosage,
          form: m.form,
          strength: m.strength,
          cost: m.medicationCost ?? 0,
        }
      );
    }
  }
  if (input.variants) {
    await conn.execute(`DELETE FROM product_variants WHERE product_id = :id`, { id: productId });
    for (const v of input.variants) {
      await conn.execute(
        `INSERT INTO product_variants (id, product_id, label, dosage_tier, price_delta, sku)
         VALUES (:id, :productId, :label, :tier, :delta, :sku)`,
        {
          id: v.id || uuidv4(),
          productId,
          label: v.label,
          tier: v.dosageTier,
          delta: v.priceDelta ?? 0,
          sku: v.sku,
        }
      );
    }
  }
  if (input.availableStates) {
    await conn.execute(`DELETE FROM product_available_states WHERE product_id = :id`, {
      id: productId,
    });
    for (const state of input.availableStates) {
      await conn.execute(
        `INSERT INTO product_available_states (product_id, state_code) VALUES (:productId, :state)`,
        { productId, state }
      );
    }
  }
  if (input.assignedPharmacyIds) {
    await conn.execute(`DELETE FROM product_pharmacies WHERE product_id = :id`, { id: productId });
    let priority = 1;
    for (const pharmacyId of input.assignedPharmacyIds) {
      await conn.execute(
        `INSERT INTO product_pharmacies (product_id, pharmacy_id, priority)
         VALUES (:productId, :pharmacyId, :priority)`,
        { productId, pharmacyId, priority: priority++ }
      );
    }
  }
}

export async function listProducts(queryParams) {
  const { page, limit, offset } = parsePagination(queryParams);
  const filters = [];
  const params = {};
  if (queryParams.q) {
    filters.push(`(p.name LIKE :q OR p.slug LIKE :q OR p.description LIKE :q)`);
    params.q = `%${queryParams.q}%`;
  }
  if (queryParams.category) {
    filters.push(`p.category = :category`);
    params.category = queryParams.category;
  }
  if (queryParams.active !== undefined) {
    filters.push(`p.is_active = :active`);
    params.active = queryParams.active ? 1 : 0;
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const countRows = await query(`SELECT COUNT(*) AS total FROM products p ${where}`, params);
  const rows = await query(
    `SELECT p.* FROM products p ${where} ORDER BY p.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  const children = await loadChildren(rows.map((r) => r.id));
  const data = rows.map((r) =>
    mapProduct(r, {
      medications: children.medications.get(r.id) || [],
      variants: children.variants.get(r.id) || [],
      availableStates: children.states.get(r.id) || [],
      assignedPharmacyIds: children.pharmacies.get(r.id) || [],
    })
  );
  return paginated(data, countRows[0].total, page, limit);
}

export async function getProductById(id) {
  const rows = await query(`SELECT * FROM products WHERE id = :id LIMIT 1`, { id });
  if (!rows[0]) throw new ApiError(404, 'Product not found');
  const children = await loadChildren([id]);
  return mapProduct(rows[0], {
    medications: children.medications.get(id) || [],
    variants: children.variants.get(id) || [],
    availableStates: children.states.get(id) || [],
    assignedPharmacyIds: children.pharmacies.get(id) || [],
  });
}

export async function createProduct(input, createdBy) {
  const id = uuidv4();
  const slug = input.slug?.trim() || slugify(input.name);
  const basePrice = input.basePrice ?? input.monthlyPrice ?? 0;
  const monthlyPrice = input.monthlyPrice ?? basePrice;

  await withTransaction(async (conn) => {
    await conn.execute(
      `INSERT INTO products (
        id, name, slug, category, description, image_url, short_description, base_price,
        is_active, monthly_price, quarterly_price, consultation_cost, partner_price,
        markup_type, markup_value, created_by
      ) VALUES (
        :id, :name, :slug, :category, :description, :imageUrl, :shortDescription, :basePrice,
        :active, :monthlyPrice, :quarterlyPrice, :consultationCost, :partnerPrice,
        :markupType, :markupValue, :createdBy
      )`,
      {
        id,
        name: input.name,
        slug,
        category: input.category,
        description: input.description ?? null,
        imageUrl: input.imageUrl || null,
        shortDescription: input.shortDescription ?? null,
        basePrice,
        active: input.active === false ? 0 : 1,
        monthlyPrice,
        quarterlyPrice: input.quarterlyPrice ?? 0,
        consultationCost: input.consultationCost ?? 0,
        partnerPrice: input.partnerPrice ?? 0,
        markupType: input.markupType ?? 'percentage',
        markupValue: input.markupValue ?? 0,
        createdBy: createdBy ?? null,
      }
    );
    await replaceChildren(conn, id, {
      medications: input.medications ?? [],
      variants: input.variants ?? [],
      availableStates: input.availableStates ?? [],
      assignedPharmacyIds: input.assignedPharmacyIds ?? [],
    });
  });
  return getProductById(id);
}

export async function updateProduct(id, input) {
  await getProductById(id);
  const fields = [];
  const params = { id };
  const map = {
    name: 'name',
    slug: 'slug',
    category: 'category',
    description: 'description',
    imageUrl: 'image_url',
    shortDescription: 'short_description',
    basePrice: 'base_price',
    monthlyPrice: 'monthly_price',
    quarterlyPrice: 'quarterly_price',
    consultationCost: 'consultation_cost',
    partnerPrice: 'partner_price',
    markupType: 'markup_type',
    markupValue: 'markup_value',
  };
  for (const [key, column] of Object.entries(map)) {
    if (input[key] !== undefined) {
      fields.push(`${column} = :${key}`);
      params[key] = key === 'imageUrl' && input[key] === '' ? null : input[key];
    }
  }
  if (input.active !== undefined) {
    fields.push(`is_active = :active`);
    params.active = input.active ? 1 : 0;
  }

  await withTransaction(async (conn) => {
    if (fields.length) {
      await conn.execute(`UPDATE products SET ${fields.join(', ')} WHERE id = :id`, params);
    }
    await replaceChildren(conn, id, input);
  });
  return getProductById(id);
}

export async function deleteProduct(id) {
  await getProductById(id);
  await query(`DELETE FROM products WHERE id = :id`, { id });
  return { id };
}
