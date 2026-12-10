import { v4 as uuidv4 } from 'uuid';
import { query, withTransaction } from '../../config/db.js';
import { getCatalog } from './client.js';

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 160);
}

function normalizeCatalogItems(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.offers)) return payload.offers;
  return [];
}

export function mapHeroshipCategory(raw) {
  const c = String(raw || '').toLowerCase();
  if (c.includes('hormone')) return 'Hormone Therapy';
  if (c.includes('derm') || c.includes('skin')) return 'Dermatology';
  if (c.includes('hair')) return 'Hair Restoration';
  if (c.includes('weight') || c.includes('glp')) return 'Weight Management';
  if (c.includes('sexual') || c.includes('ed')) return 'Sexual Wellness';
  if (c.includes('wellness') || c.includes('longevity') || c.includes('peptide')) return 'Longevity';
  return 'Longevity';
}

export function mapDosageForm(raw) {
  const f = String(raw || '').toLowerCase();
  if (f.includes('inject')) return 'Injectable';
  if (f.includes('troche') || f.includes('sublingual')) return 'Sublingual Troche';
  if (f.includes('cream') || f.includes('gel') || f.includes('serum') || f.includes('topical') || f.includes('ointment')) {
    return 'Topical Cream';
  }
  if (f.includes('tablet')) return 'Oral Tablet';
  if (f.includes('capsule') || f.includes('cap ')) return 'Oral Capsule';
  return 'Oral Capsule';
}

function truncate(str, max) {
  const s = String(str || '').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1)}…`;
}

/**
 * Pull Heroship catalog and upsert into local products by heroship_offer_id.
 */
export async function syncCatalogToProducts({ createdBy = null } = {}) {
  const payload = await getCatalog();
  const items = normalizeCatalogItems(payload);
  const syncedAt = new Date();

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of items) {
    const offerId = item.value ?? item.offerId ?? null;
    if (!offerId) {
      skipped += 1;
      continue;
    }

    const label = truncate(item.label || item.name || 'Heroship product', 200);
    const clinicPrice = Number(item.clinicPrice ?? item.price ?? 0) || 0;
    const category = mapHeroshipCategory(item.category);
    const productIdHs = item.productId ?? null;
    const pharmacyId = item.pharmacyId ?? null;
    const pharmacyName = item.pharmacyName ? truncate(item.pharmacyName, 200) : null;
    const strength = truncate(item.strength || item.sublabel || '—', 100);
    const form = mapDosageForm(item.dosageForm);
    const shortDescription = truncate(item.sublabel || `${pharmacyName || 'Heroship'} · $${clinicPrice.toFixed(2)}`, 500);
    const description = [
      item.label,
      item.sublabel,
      pharmacyName ? `Pharmacy: ${pharmacyName}` : null,
      item.category ? `Heroship category: ${item.category}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const existing = await query(
      `SELECT id, monthly_price FROM products WHERE heroship_offer_id = :offerId LIMIT 1`,
      { offerId }
    );

    if (existing[0]) {
      await withTransaction(async (conn) => {
        await conn.execute(
          `UPDATE products SET
            name = :name,
            category = :category,
            description = :description,
            short_description = :shortDescription,
            base_price = :clinicPrice,
            heroship_product_id = :hsProductId,
            heroship_pharmacy_id = :hsPharmacyId,
            heroship_pharmacy_name = :hsPharmacyName,
            heroship_clinic_price = :clinicPrice,
            heroship_synced_at = :syncedAt
           WHERE id = :id`,
          {
            id: existing[0].id,
            name: label,
            category,
            description,
            shortDescription,
            clinicPrice,
            hsProductId: productIdHs,
            hsPharmacyId: pharmacyId,
            hsPharmacyName: pharmacyName,
            syncedAt,
          }
        );

        await conn.execute(`DELETE FROM product_medications WHERE product_id = :id`, {
          id: existing[0].id,
        });
        await conn.execute(
          `INSERT INTO product_medications (id, product_id, name, dosage, form, strength, medication_cost)
           VALUES (:id, :productId, :name, :dosage, :form, :strength, :cost)`,
          {
            id: uuidv4(),
            productId: existing[0].id,
            name: truncate(label, 200),
            dosage: truncate(item.packageQuantity ? `${item.packageQuantity} ${item.packageUnit || ''}`.trim() : '1 unit', 100),
            form,
            strength,
            cost: clinicPrice,
          }
        );
      });
      updated += 1;
      continue;
    }

    const id = uuidv4();
    const slugBase = slugify(label) || 'heroship-product';
    const slug = truncate(`${slugBase}-${String(offerId).replace(/-/g, '').slice(0, 10)}`, 220);

    await withTransaction(async (conn) => {
      await conn.execute(
        `INSERT INTO products (
          id, name, slug, category, description, short_description, base_price,
          is_active, monthly_price, quarterly_price, consultation_cost, partner_price,
          markup_type, markup_value, created_by,
          heroship_offer_id, heroship_product_id, heroship_pharmacy_id, heroship_pharmacy_name,
          heroship_clinic_price, heroship_synced_at
        ) VALUES (
          :id, :name, :slug, :category, :description, :shortDescription, :clinicPrice,
          1, :monthlyPrice, :quarterlyPrice, 0, :clinicPrice,
          'percentage', 0, :createdBy,
          :offerId, :hsProductId, :hsPharmacyId, :hsPharmacyName,
          :clinicPrice, :syncedAt
        )`,
        {
          id,
          name: label,
          slug,
          category,
          description,
          shortDescription,
          clinicPrice,
          monthlyPrice: clinicPrice,
          quarterlyPrice: Number((clinicPrice * 3).toFixed(2)),
          createdBy,
          offerId,
          hsProductId: productIdHs,
          hsPharmacyId: pharmacyId,
          hsPharmacyName: pharmacyName,
          syncedAt,
        }
      );

      await conn.execute(
        `INSERT INTO product_medications (id, product_id, name, dosage, form, strength, medication_cost)
         VALUES (:id, :productId, :name, :dosage, :form, :strength, :cost)`,
        {
          id: uuidv4(),
          productId: id,
          name: truncate(label, 200),
          dosage: truncate(item.packageQuantity ? `${item.packageQuantity} ${item.packageUnit || ''}`.trim() : '1 unit', 100),
          form,
          strength,
          cost: clinicPrice,
        }
      );
    });
    created += 1;
  }

  return {
    fetched: items.length,
    created,
    updated,
    skipped,
    syncedAt: syncedAt.toISOString(),
  };
}
