import { v4 as uuidv4 } from 'uuid';
import { query, withTransaction } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { parsePagination, paginated } from '../../utils/pagination.js';
import { normalizeDomain, storefrontRootDomain } from '../../utils/domain.js';

function mapAffiliate(row, extras = {}) {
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
    tier: row.tier,
    patientsReferred: row.patients_referred,
    monthlyRevenue: Number(row.monthly_revenue),
    contractStart: row.contract_start,
    lastActivityAt: row.last_activity_at,
    notes: row.notes ?? undefined,
    setupFeePaid: Boolean(row.setup_fee_paid),
    setupFeeAmount: row.setup_fee_amount != null ? Number(row.setup_fee_amount) : null,
    storefront: extras.storefront || null,
    domains: extras.domains || [],
    account: extras.account || null,
    commission: extras.commission || {
      defaultType: 'percentage',
      defaultRate: 10,
      rules: [],
    },
    productIds: extras.productIds || [],
    products: extras.products || [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadExtras(affiliateIds) {
  const result = {
    storefronts: new Map(),
    domains: new Map(),
    accounts: new Map(),
    commissions: new Map(),
    products: new Map(),
  };
  if (!affiliateIds.length) return result;

  const placeholders = affiliateIds.map((_, i) => `:id${i}`).join(', ');
  const params = Object.fromEntries(affiliateIds.map((id, i) => [`id${i}`, id]));

  const [stores, domains, accounts, rules, products] = await Promise.all([
    query(`SELECT * FROM affiliate_storefronts WHERE affiliate_id IN (${placeholders})`, params),
    query(`SELECT * FROM affiliate_domains WHERE affiliate_id IN (${placeholders})`, params),
    query(`SELECT * FROM affiliate_accounts WHERE affiliate_id IN (${placeholders})`, params),
    query(
      `SELECT r.*, p.name AS product_name
       FROM affiliate_commission_rules r
       LEFT JOIN products p ON p.id = r.product_id
       WHERE r.affiliate_id IN (${placeholders})`,
      params
    ),
    query(
      `SELECT ap.affiliate_id, ap.product_id, ap.enabled, ap.custom_price,
              p.name AS product_name, p.base_price, p.monthly_price, p.category,
              p.heroship_clinic_price, p.heroship_pharmacy_name, p.short_description
       FROM affiliate_products ap
       JOIN products p ON p.id = ap.product_id
       WHERE ap.affiliate_id IN (${placeholders})
       ORDER BY p.name ASC`,
      params
    ),
  ]);

  for (const s of stores) {
    result.storefronts.set(s.affiliate_id, {
      brandName: s.brand_name,
      tagline: s.tagline,
      logoUrl: s.logo_url ?? '',
      faviconUrl: s.favicon_url ?? '',
      primaryColor: s.primary_color,
      accentColor: s.accent_color,
      supportEmail: s.support_email ?? '',
      subdomain: s.subdomain,
      customDomain: s.custom_domain ?? '',
      isPublished: Boolean(s.is_published),
      metaTitle: s.meta_title,
      metaDescription: s.meta_description,
    });
  }
  for (const d of domains) {
    if (!result.domains.has(d.affiliate_id)) result.domains.set(d.affiliate_id, []);
    result.domains.get(d.affiliate_id).push({
      id: d.id,
      host: d.host,
      type: d.type,
      isPrimary: Boolean(d.is_primary),
      verified: Boolean(d.verified),
      sslStatus: d.ssl_status,
    });
  }
  for (const a of accounts) {
    result.accounts.set(a.affiliate_id, {
      legalName: a.legal_name ?? '',
      billingEmail: a.billing_email ?? '',
      taxIdMasked: a.tax_id_masked ?? '',
      payoutMethod: a.payout_method,
      payoutEmail: a.payout_email ?? '',
      bankName: a.bank_name ?? '',
      accountLast4: a.account_last4 ?? '',
    });
  }
  for (const r of rules) {
    if (!result.commissions.has(r.affiliate_id)) {
      result.commissions.set(r.affiliate_id, {
        defaultType: 'percentage',
        defaultRate: 10,
        rules: [],
      });
    }
    const bag = result.commissions.get(r.affiliate_id);
    if (r.is_default) {
      bag.defaultType = r.type;
      bag.defaultRate = Number(r.rate);
    } else {
      bag.rules.push({
        id: r.id,
        productId: r.product_id,
        productName: r.product_name,
        type: r.type,
        rate: Number(r.rate),
      });
    }
  }
  for (const p of products) {
    if (!result.products.has(p.affiliate_id)) result.products.set(p.affiliate_id, []);
    const basePrice = Number(p.base_price ?? p.monthly_price ?? 0);
    result.products.get(p.affiliate_id).push({
      productId: p.product_id,
      enabled: Boolean(p.enabled),
      customPrice: p.custom_price != null ? Number(p.custom_price) : null,
      productName: p.product_name,
      category: p.category,
      basePrice,
      clinicPrice: p.heroship_clinic_price != null ? Number(p.heroship_clinic_price) : null,
      pharmacyName: p.heroship_pharmacy_name ?? null,
      shortDescription: p.short_description ?? '',
    });
  }
  return result;
}

function pack(row, extras) {
  const products = extras.products.get(row.id) || [];
  return mapAffiliate(row, {
    storefront: extras.storefronts.get(row.id) || null,
    domains: extras.domains.get(row.id) || [],
    account: extras.accounts.get(row.id) || null,
    commission: extras.commissions.get(row.id) || {
      defaultType: 'percentage',
      defaultRate: 10,
      rules: [],
    },
    products,
    productIds: products.filter((p) => p.enabled).map((p) => p.productId),
  });
}

async function upsertRelated(conn, affiliateId, input, codeFallback) {
  if (input.storefront) {
    const s = input.storefront;
    const subdomain = s.subdomain || String(codeFallback).toLowerCase();
    await conn.execute(
      `INSERT INTO affiliate_storefronts (
        affiliate_id, brand_name, tagline, logo_url, favicon_url, primary_color, accent_color,
        support_email, subdomain, custom_domain, is_published, meta_title, meta_description
      ) VALUES (
        :affiliateId, :brandName, :tagline, :logoUrl, :faviconUrl, :primaryColor, :accentColor,
        :supportEmail, :subdomain, :customDomain, :isPublished, :metaTitle, :metaDescription
      )
      ON DUPLICATE KEY UPDATE
        brand_name = VALUES(brand_name),
        tagline = VALUES(tagline),
        logo_url = VALUES(logo_url),
        favicon_url = VALUES(favicon_url),
        primary_color = VALUES(primary_color),
        accent_color = VALUES(accent_color),
        support_email = VALUES(support_email),
        subdomain = VALUES(subdomain),
        custom_domain = VALUES(custom_domain),
        is_published = VALUES(is_published),
        meta_title = VALUES(meta_title),
        meta_description = VALUES(meta_description)`,
      {
        affiliateId,
        brandName: s.brandName,
        tagline: s.tagline ?? null,
        logoUrl: s.logoUrl || null,
        faviconUrl: s.faviconUrl || null,
        primaryColor: s.primaryColor ?? '#0B0B10',
        accentColor: s.accentColor ?? '#F5A623',
        supportEmail: s.supportEmail || null,
        subdomain,
        customDomain: normalizeDomain(s.customDomain) || null,
        isPublished: s.isPublished ? 1 : 0,
        metaTitle: s.metaTitle ?? null,
        metaDescription: s.metaDescription ?? null,
      }
    );

    // Ensure primary subdomain domain row exists
    const host = `${subdomain}.${storefrontRootDomain()}`;
    await conn.execute(
      `INSERT INTO affiliate_domains (id, affiliate_id, host, type, is_primary, verified, ssl_status)
       SELECT :id, :affiliateId, :host, 'subdomain', 1, 1, 'active'
       FROM DUAL
       WHERE NOT EXISTS (
         SELECT 1 FROM affiliate_domains WHERE affiliate_id = :affiliateId AND type = 'subdomain'
       )`,
      { id: uuidv4(), affiliateId, host }
    );
  }

  if (input.account) {
    const a = input.account;
    await conn.execute(
      `INSERT INTO affiliate_accounts (
        affiliate_id, legal_name, billing_email, tax_id_masked, payout_method,
        payout_email, bank_name, account_last4
      ) VALUES (
        :affiliateId, :legalName, :billingEmail, :taxIdMasked, :payoutMethod,
        :payoutEmail, :bankName, :accountLast4
      )
      ON DUPLICATE KEY UPDATE
        legal_name = VALUES(legal_name),
        billing_email = VALUES(billing_email),
        tax_id_masked = VALUES(tax_id_masked),
        payout_method = VALUES(payout_method),
        payout_email = VALUES(payout_email),
        bank_name = VALUES(bank_name),
        account_last4 = VALUES(account_last4)`,
      {
        affiliateId,
        legalName: a.legalName ?? null,
        billingEmail: a.billingEmail || null,
        taxIdMasked: a.taxIdMasked ?? null,
        payoutMethod: a.payoutMethod ?? 'ach',
        payoutEmail: a.payoutEmail || null,
        bankName: a.bankName ?? null,
        accountLast4: a.accountLast4 || null,
      }
    );
  }

  if (input.commission) {
    await conn.execute(`DELETE FROM affiliate_commission_rules WHERE affiliate_id = :id`, {
      id: affiliateId,
    });
    await conn.execute(
      `INSERT INTO affiliate_commission_rules (id, affiliate_id, product_id, type, rate, is_default)
       VALUES (:id, :affiliateId, NULL, :type, :rate, 1)`,
      {
        id: uuidv4(),
        affiliateId,
        type: input.commission.defaultType ?? 'percentage',
        rate: input.commission.defaultRate ?? 10,
      }
    );
    for (const rule of input.commission.rules || []) {
      await conn.execute(
        `INSERT INTO affiliate_commission_rules (id, affiliate_id, product_id, type, rate, is_default)
         VALUES (:id, :affiliateId, :productId, :type, :rate, 0)`,
        {
          id: uuidv4(),
          affiliateId,
          productId: rule.productId ?? null,
          type: rule.type,
          rate: rule.rate,
        }
      );
    }
  }

  if (input.domains) {
    await conn.execute(
      `DELETE FROM affiliate_domains WHERE affiliate_id = :id AND type = 'custom'`,
      { id: affiliateId }
    );
    for (const d of input.domains) {
      await conn.execute(
        `INSERT INTO affiliate_domains (id, affiliate_id, host, type, is_primary, verified, ssl_status)
         VALUES (:id, :affiliateId, :host, :type, :isPrimary, 0, 'pending')`,
        {
          id: uuidv4(),
          affiliateId,
          host: d.host.toLowerCase(),
          type: d.type ?? 'custom',
          isPrimary: d.isPrimary ? 1 : 0,
        }
      );
    }
  }

  // Prefer `products` (with customPrice); fall back to productIds
  if (input.products || input.productIds) {
    await conn.execute(`DELETE FROM affiliate_products WHERE affiliate_id = :id`, {
      id: affiliateId,
    });

    const rows = input.products
      ? input.products
      : (input.productIds || []).map((productId) => ({
          productId,
          enabled: true,
          customPrice: null,
        }));

    for (const row of rows) {
      await conn.execute(
        `INSERT INTO affiliate_products (affiliate_id, product_id, enabled, custom_price)
         VALUES (:affiliateId, :productId, :enabled, :customPrice)`,
        {
          affiliateId,
          productId: row.productId,
          enabled: row.enabled === false ? 0 : 1,
          customPrice: row.customPrice ?? null,
        }
      );
    }
  }
}

export async function listAffiliates(queryParams) {
  const { page, limit, offset } = parsePagination(queryParams);
  const filters = [];
  const params = {};
  if (queryParams.q) {
    filters.push(
      `(a.name LIKE :q OR a.code LIKE :q OR a.email LIKE :q OR a.contact_name LIKE :q)`
    );
    params.q = `%${queryParams.q}%`;
  }
  if (queryParams.status) {
    filters.push(`a.status = :status`);
    params.status = queryParams.status;
  }
  if (queryParams.tier) {
    filters.push(`a.tier = :tier`);
    params.tier = queryParams.tier;
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const countRows = await query(`SELECT COUNT(*) AS total FROM affiliates a ${where}`, params);
  const rows = await query(
    `SELECT a.* FROM affiliates a ${where} ORDER BY a.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  const extras = await loadExtras(rows.map((r) => r.id));
  return paginated(
    rows.map((r) => pack(r, extras)),
    countRows[0].total,
    page,
    limit
  );
}

export async function getAffiliateById(id) {
  const rows = await query(`SELECT * FROM affiliates WHERE id = :id LIMIT 1`, { id });
  if (!rows[0]) throw new ApiError(404, 'Affiliate not found');
  const extras = await loadExtras([id]);
  return pack(rows[0], extras);
}

export async function createAffiliate(input, createdBy) {
  const id = uuidv4();
  const storefront = input.storefront || {
    brandName: input.name,
    subdomain: input.code.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
    primaryColor: '#0B0B10',
    accentColor: '#F5A623',
    isPublished: false,
  };

  await withTransaction(async (conn) => {
    await conn.execute(
      `INSERT INTO affiliates (
        id, name, code, contact_name, email, phone, city, state, status, tier,
        contract_start, last_activity_at, notes, created_by
      ) VALUES (
        :id, :name, :code, :contactName, :email, :phone, :city, :state, :status, :tier,
        :contractStart, UTC_TIMESTAMP(), :notes, :createdBy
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
        tier: input.tier,
        contractStart: input.contractStart,
        notes: input.notes ?? null,
        createdBy: createdBy ?? null,
      }
    );

    await upsertRelated(
      conn,
      id,
      {
        storefront,
        account: input.account || {
          legalName: input.name,
          billingEmail: input.email,
          payoutMethod: 'ach',
        },
        commission: input.commission || { defaultType: 'percentage', defaultRate: 10, rules: [] },
        domains: input.domains,
        productIds: input.productIds,
        products: input.products,
      },
      input.code
    );
  });

  return getAffiliateById(id);
}

export async function updateAffiliate(id, input) {
  const existing = await getAffiliateById(id);
  if (input.status === 'Active' && existing.setupFeePaid === false) {
    throw new ApiError(402, 'This affiliate must pay the setup fee before the account can be activated');
  }
  const fields = [];
  const params = { id };
  const map = {
    name: 'name',
    code: 'code',
    contactName: 'contact_name',
    email: 'email',
    phone: 'phone',
    city: 'city',
    state: 'state',
    status: 'status',
    tier: 'tier',
    contractStart: 'contract_start',
    notes: 'notes',
  };
  for (const [key, column] of Object.entries(map)) {
    if (input[key] !== undefined) {
      fields.push(`${column} = :${key}`);
      params[key] = key === 'email' ? String(input[key]).toLowerCase() : input[key];
    }
  }
  fields.push(`last_activity_at = UTC_TIMESTAMP()`);

  await withTransaction(async (conn) => {
    if (fields.length) {
      await conn.execute(`UPDATE affiliates SET ${fields.join(', ')} WHERE id = :id`, params);
    }
    await upsertRelated(conn, id, input, input.code || existing.code);
  });
  return getAffiliateById(id);
}

export async function deleteAffiliate(id) {
  await getAffiliateById(id);
  await query(`DELETE FROM affiliates WHERE id = :id`, { id });
  return { id };
}
