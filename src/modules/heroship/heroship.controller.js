import * as heroship from '../../integrations/heroship/client.js';
import { syncCatalogToProducts } from '../../integrations/heroship/catalogSync.js';
import { env } from '../../config/env.js';

function summarizeCatalog(payload) {
  const items = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.items)
        ? payload.items
        : Array.isArray(payload?.offers)
          ? payload.offers
          : [];

  // Docs: catalog row `value` IS the offerId used on order lines
  const sample = items.slice(0, 15).map((item) => ({
    offerId: item.value ?? item.offerId ?? item.id ?? null,
    productId: item.productId ?? null,
    label: item.label ?? item.name ?? null,
    sublabel: item.sublabel ?? null,
    clinicPrice: item.clinicPrice ?? item.price ?? null,
    pharmacyId: item.pharmacyId ?? null,
    pharmacyName: item.pharmacyName ?? null,
    category: item.category ?? null,
  }));

  return {
    count: items.length,
    sample,
  };
}

export async function getCatalog(req, res) {
  const payload = await heroship.getCatalog();
  const summary = summarizeCatalog(payload);

  res.json({
    success: true,
    meta: {
      environment: env.HEROSHIP_ENV,
      baseUrl: env.HEROSHIP_API_BASE,
      source: 'GET /v1/catalog',
    },
    summary,
    // Full payload so we can inspect exact offerId shapes from Heroship
    data: payload,
  });
}

/** Pull Heroship catalog into local products table */
export async function syncCatalog(req, res) {
  const result = await syncCatalogToProducts({ createdBy: req.user?.id ?? null });
  res.json({
    success: true,
    meta: {
      environment: env.HEROSHIP_ENV,
      source: 'POST /v1/heroship/sync-catalog',
    },
    data: result,
  });
}
