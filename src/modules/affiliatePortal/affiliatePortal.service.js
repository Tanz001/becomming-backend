import { query } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAffiliateById } from '../affiliates/affiliates.service.js';
import { publicAssetUrl } from '../../middleware/upload.js';
import { getAffiliateOrderBundle } from '../orders/orders.service.js';
import { normalizeDomain } from '../../utils/domain.js';

async function resolveAffiliateIdForUser(userId) {
  const rows = await query(
    `SELECT id FROM affiliates WHERE user_id = :userId LIMIT 1`,
    { userId }
  );
  if (!rows[0]) {
    throw new ApiError(404, 'No affiliate profile is linked to this account');
  }
  return rows[0].id;
}

export async function getMyAffiliate(userId) {
  const affiliateId = await resolveAffiliateIdForUser(userId);
  return getAffiliateById(affiliateId);
}

export async function updateMyStorefront(userId, input) {
  const affiliateId = await resolveAffiliateIdForUser(userId);
  const existing = await getAffiliateById(affiliateId);
  if (existing.setupFeePaid === false && input.isPublished) {
    throw new ApiError(402, 'Pay the account setup fee before opening the storefront');
  }
  const s = {
    brandName: input.brandName ?? existing.storefront?.brandName ?? existing.name,
    tagline: input.tagline !== undefined ? input.tagline : existing.storefront?.tagline,
    logoUrl: input.logoUrl !== undefined ? input.logoUrl : existing.storefront?.logoUrl,
    faviconUrl: input.faviconUrl !== undefined ? input.faviconUrl : existing.storefront?.faviconUrl,
    primaryColor: input.primaryColor ?? existing.storefront?.primaryColor ?? '#0B0B10',
    accentColor: input.accentColor ?? existing.storefront?.accentColor ?? '#F5A623',
    supportEmail: input.supportEmail !== undefined ? input.supportEmail : existing.storefront?.supportEmail,
    subdomain: existing.storefront?.subdomain || existing.code.toLowerCase(),
    customDomain:
      input.customDomain !== undefined
        ? normalizeDomain(input.customDomain) || null
        : existing.storefront?.customDomain,
    isPublished:
      input.isPublished !== undefined ? input.isPublished : Boolean(existing.storefront?.isPublished),
    metaTitle: input.metaTitle !== undefined ? input.metaTitle : existing.storefront?.metaTitle,
    metaDescription:
      input.metaDescription !== undefined
        ? input.metaDescription
        : existing.storefront?.metaDescription,
  };

  await query(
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
      primaryColor: s.primaryColor,
      accentColor: s.accentColor,
      supportEmail: s.supportEmail || null,
      subdomain: s.subdomain,
      customDomain: s.customDomain || null,
      isPublished: s.isPublished ? 1 : 0,
      metaTitle: s.metaTitle ?? null,
      metaDescription: s.metaDescription ?? null,
    }
  );

  return getAffiliateById(affiliateId);
}

/**
 * Affiliate may only update customPrice on products already assigned+enabled by admin.
 * Cannot enable new products themselves.
 */
export async function updateMyProductPrices(userId, prices) {
  const affiliateId = await resolveAffiliateIdForUser(userId);
  if (!Array.isArray(prices) || !prices.length) {
    throw new ApiError(400, 'prices array is required');
  }

  for (const row of prices) {
    const productId = row.productId;
    if (!productId) continue;
    const found = await query(
      `SELECT product_id, enabled FROM affiliate_products
       WHERE affiliate_id = :affiliateId AND product_id = :productId
       LIMIT 1`,
      { affiliateId, productId }
    );
    if (!found[0] || !found[0].enabled) {
      throw new ApiError(403, `Product ${productId} is not assigned to your storefront`);
    }

    const baseRows = await query(
      `SELECT base_price, monthly_price, heroship_clinic_price FROM products WHERE id = :id LIMIT 1`,
      { id: productId }
    );
    const base = Number(
      baseRows[0]?.base_price ?? baseRows[0]?.monthly_price ?? baseRows[0]?.heroship_clinic_price ?? 0
    );
    const customPrice =
      row.customPrice === null || row.customPrice === undefined || row.customPrice === ''
        ? null
        : Number(row.customPrice);

    if (customPrice != null && Number.isFinite(customPrice) && customPrice < base) {
      throw new ApiError(400, `Sell price for ${productId} cannot be below base (${base})`);
    }

    await query(
      `UPDATE affiliate_products
       SET custom_price = :customPrice
       WHERE affiliate_id = :affiliateId AND product_id = :productId`,
      { affiliateId, productId, customPrice }
    );
  }

  return getAffiliateById(affiliateId);
}

export async function getMyDashboard(userId) {
  const affiliate = await getMyAffiliate(userId);
  const assigned = (affiliate.products || []).filter((p) => p.enabled);
  const priced = assigned.filter((p) => p.customPrice != null);
  const analytics = await getAffiliateOrderBundle(affiliate.id);
  return {
    affiliate,
    stats: {
      assignedProducts: assigned.length,
      customPrices: priced.length,
      commissionRate: 0,
      commissionModel: 'markup',
      storefrontPublished: Boolean(affiliate.storefront?.isPublished),
      patientsReferred: analytics.kpis.patients,
      monthlyRevenue: analytics.kpis.revenue,
      ordersCount: analytics.kpis.orders,
      commissionEarned: analytics.kpis.commission,
      aov: analytics.kpis.aov,
      revenueTrend: analytics.kpis.revenueTrend,
      ordersTrend: analytics.kpis.ordersTrend,
      commissionTrend: analytics.kpis.commissionTrend,
      patientsTrend: analytics.kpis.patientsTrend,
      revenueSpark: analytics.kpis.revenueSpark,
      ordersSpark: analytics.kpis.ordersSpark,
      commissionSpark: analytics.kpis.commissionSpark,
      patientsSpark: analytics.kpis.patientsSpark,
    },
    charts: {
      series30: analytics.series30,
      byProduct: analytics.byProduct.slice(0, 6),
      statusMix: analytics.statusMix,
    },
    recentOrders: analytics.recentOrders,
    preview: false,
    note: '',
  };
}

export async function getMyOrders(userId, { status, q } = {}) {
  const affiliate = await getMyAffiliate(userId);
  const analytics = await getAffiliateOrderBundle(affiliate.id);
  let rows = analytics.orders;
  if (status && status !== 'ALL') {
    rows = rows.filter((o) => o.status === status);
  }
  if (q) {
    const needle = String(q).trim().toLowerCase();
    rows = rows.filter((o) =>
      `${o.id} ${o.patientName} ${o.productName} ${o.pharmacyName} ${o.patientState}`
        .toLowerCase()
        .includes(needle)
    );
  }
  return {
    preview: false,
    note: '',
    orders: rows,
    summary: {
      total: analytics.orders.length,
      open: analytics.orders.filter((o) =>
        ['Pending', 'Under Review', 'Approved', 'Sent to Pharmacy', 'Shipped'].includes(o.status)
      ).length,
      delivered: analytics.orders.filter((o) => o.status === 'Delivered').length,
      revenue: analytics.kpis.allTimeRevenue,
      commission: analytics.kpis.allTimeCommission,
    },
  };
}

export async function getMyRevenue(userId) {
  const affiliate = await getMyAffiliate(userId);
  const analytics = await getAffiliateOrderBundle(affiliate.id);
  return {
    preview: false,
    note: '',
    kpis: {
      monthRevenue: analytics.kpis.revenue,
      monthCommission: analytics.kpis.commission,
      pendingPayout: analytics.kpis.pendingPayout,
      paidOutYtd: analytics.kpis.paidOutYtd,
      aov: analytics.kpis.aov,
      conversionRate: analytics.kpis.conversionRate,
      revenueTrend: analytics.kpis.revenueTrend,
      commissionTrend: analytics.kpis.commissionTrend,
    },
    series30: analytics.series30,
    series12: analytics.series12,
    byProduct: analytics.byProduct,
    payoutMethod: affiliate.account?.payoutMethod || 'paypal',
    payoutEmail: affiliate.account?.payoutEmail || affiliate.email,
  };
}

export async function updateMySettings(userId, input) {
  const affiliateId = await resolveAffiliateIdForUser(userId);
  const existing = await getAffiliateById(affiliateId);

  if (
    input.contactName !== undefined ||
    input.phone !== undefined ||
    input.city !== undefined ||
    input.state !== undefined
  ) {
    await query(
      `UPDATE affiliates
       SET contact_name = COALESCE(:contactName, contact_name),
           phone = COALESCE(:phone, phone),
           city = COALESCE(:city, city),
           state = COALESCE(:state, state),
           last_activity_at = UTC_TIMESTAMP()
       WHERE id = :affiliateId`,
      {
        affiliateId,
        contactName: input.contactName ?? null,
        phone: input.phone ?? null,
        city: input.city ?? null,
        state: input.state ?? null,
      }
    );
  }

  if (
    input.legalName !== undefined ||
    input.billingEmail !== undefined ||
    input.payoutMethod !== undefined ||
    input.payoutEmail !== undefined ||
    input.bankName !== undefined ||
    input.accountLast4 !== undefined
  ) {
    const a = existing.account || {};
    await query(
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
        payout_method = VALUES(payout_method),
        payout_email = VALUES(payout_email),
        bank_name = VALUES(bank_name),
        account_last4 = VALUES(account_last4)`,
      {
        affiliateId,
        legalName: input.legalName ?? a.legalName ?? existing.name,
        billingEmail: input.billingEmail ?? a.billingEmail ?? existing.email,
        taxIdMasked: a.taxIdMasked || null,
        payoutMethod: input.payoutMethod ?? a.payoutMethod ?? 'paypal',
        payoutEmail: input.payoutEmail ?? a.payoutEmail ?? existing.email,
        bankName: input.bankName ?? a.bankName ?? null,
        accountLast4: input.accountLast4 ?? a.accountLast4 ?? null,
      }
    );
  }

  return getAffiliateById(affiliateId);
}

export async function uploadMyLogo(userId, file) {
  if (!file) throw new ApiError(400, 'No file uploaded. Send multipart field "file".');
  const affiliateId = await resolveAffiliateIdForUser(userId);
  const logoUrl = publicAssetUrl('affiliates', file.filename);
  await query(
    `INSERT INTO affiliate_storefronts (
      affiliate_id, brand_name, logo_url, primary_color, accent_color, subdomain, is_published
    )
    SELECT id, name, :logoUrl, '#0B0B10', '#F5A623', LOWER(code), 0
    FROM affiliates WHERE id = :affiliateId
    ON DUPLICATE KEY UPDATE logo_url = VALUES(logo_url)`,
    { affiliateId, logoUrl }
  );
  return getAffiliateById(affiliateId);
}
