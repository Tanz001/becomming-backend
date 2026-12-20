import { query } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { normalizeDomain, storefrontRootDomain } from '../../utils/domain.js';

const VIALS = ['obsidian', 'ivory', 'amber', 'frosted', 'charcoal-dropper', 'cream-jar'];

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 180);
}

function categorySlug(label) {
  return slugify(label) || 'other';
}

function mapPublicProduct(row, index) {
  const sell = Number(
    row.custom_price != null
      ? row.custom_price
      : row.base_price ?? row.monthly_price ?? row.heroship_clinic_price ?? 0
  );
  const categoryLabel = row.category || 'Treatment';
  const slug = row.slug || slugify(row.name) || row.id;
  return {
    id: row.id,
    slug,
    name: row.name,
    category: categorySlug(categoryLabel),
    categoryLabel,
    subtitle:
      (row.short_description && !/\$\d/.test(row.short_description)
        ? row.short_description
        : null) || `${categoryLabel} · physician-reviewed`,
    description:
      (row.description && !/Heroship category/i.test(row.description)
        ? row.description
        : null) ||
      `${row.name} is offered after a licensed provider reviews your intake. Fulfillment is handled by a partner pharmacy.`,
    monthlyPrice: sell,
    imageUrl: row.image_url || '',
    pharmacyName: row.heroship_pharmacy_name || null,
    dosageForm: row.heroship_pharmacy_name
      ? `${row.heroship_pharmacy_name} pharmacy`
      : 'Prescription program',
    featuredRank: index + 1,
    vialVariant: VIALS[index % VIALS.length],
  };
}

async function loadPublishedAffiliate(whereSql, params) {
  try {
    const rows = await query(
      `SELECT a.id, a.code, a.name, a.status, a.email, a.setup_fee_paid,
              s.brand_name, s.tagline, s.logo_url, s.favicon_url, s.primary_color, s.accent_color,
              s.support_email, s.subdomain, s.custom_domain, s.is_published, s.meta_title, s.meta_description
       FROM affiliates a
       JOIN affiliate_storefronts s ON s.affiliate_id = a.id
       WHERE ${whereSql}
       LIMIT 1`,
      params
    );
    return rows[0] || null;
  } catch (err) {
    if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
    const rows = await query(
      `SELECT a.id, a.code, a.name, a.status, a.email,
              s.brand_name, s.tagline, s.logo_url, s.favicon_url, s.primary_color, s.accent_color,
              s.support_email, s.subdomain, s.custom_domain, s.is_published, s.meta_title, s.meta_description
       FROM affiliates a
       JOIN affiliate_storefronts s ON s.affiliate_id = a.id
       WHERE ${whereSql}
       LIMIT 1`,
      params
    );
    return rows[0] ? { ...rows[0], setup_fee_paid: 1 } : null;
  }
}

async function loadAssignedProducts(affiliateId) {
  return query(
    `SELECT p.id, p.name, p.slug, p.category, p.description, p.short_description, p.image_url,
            p.base_price, p.monthly_price, p.heroship_clinic_price, p.heroship_pharmacy_name,
            ap.custom_price
     FROM affiliate_products ap
     JOIN products p ON p.id = ap.product_id
     WHERE ap.affiliate_id = :affiliateId
       AND ap.enabled = 1
       AND p.is_active = 1
     ORDER BY p.name ASC`,
    { affiliateId }
  );
}

function packStorefront(row, products) {
  return {
    affiliateId: row.id,
    code: row.code,
    branding: {
      brandName: row.brand_name || row.name,
      tagline: row.tagline || '',
      logoUrl: row.logo_url || '',
      faviconUrl: row.favicon_url || '',
      primaryColor: row.primary_color || '#0B0B10',
      accentColor: row.accent_color || '#F5A623',
      supportEmail: row.support_email || row.email || '',
      subdomain: row.subdomain,
      customDomain: row.custom_domain || '',
      isPublished: Boolean(row.is_published),
      metaTitle: row.meta_title || row.brand_name || row.name,
      metaDescription: row.meta_description || row.tagline || '',
    },
    products: products.map(mapPublicProduct),
  };
}

export async function getPublicStorefront({ subdomain, host, preview = false }) {
  let row = null;
  const cleanHost = normalizeDomain(host);
  const cleanSub = String(subdomain || '')
    .trim()
    .toLowerCase();
  const rootDomain = storefrontRootDomain();

  if (cleanSub) {
    row = await loadPublishedAffiliate('s.subdomain = :subdomain', { subdomain: cleanSub });
  } else if (cleanHost) {
    const subdomainFromRoot = cleanHost.endsWith(`.${rootDomain}`)
      ? cleanHost.slice(0, -(rootDomain.length + 1))
      : '';
    row = await loadPublishedAffiliate(
      `LOWER(TRIM(LEADING 'www.' FROM REPLACE(REPLACE(LOWER(IFNULL(s.custom_domain, '')), 'https://', ''), 'http://', ''))) = :host
       OR LOWER(CONCAT(s.subdomain, CONCAT('.', :rootDomain))) = :host
       OR s.subdomain = :host
       OR (:subdomainFromRoot <> '' AND s.subdomain = :subdomainFromRoot)`,
      { host: cleanHost, rootDomain, subdomainFromRoot }
    );
  }

  if (!row) throw new ApiError(404, 'Storefront not found');
  if (row.setup_fee_paid === 0 || row.setup_fee_paid === false) {
    throw new ApiError(404, 'Storefront not found');
  }
  if (row.status !== 'Active') throw new ApiError(404, 'Storefront not found');
  if (!row.is_published && !preview) {
    throw new ApiError(404, 'This storefront is not published yet');
  }

  const products = await loadAssignedProducts(row.id);
  return packStorefront(row, products);
}

export async function getPublicStorefrontBySubdomain(subdomain, preview = false) {
  return getPublicStorefront({ subdomain, preview });
}
