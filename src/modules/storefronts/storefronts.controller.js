import * as service from './storefronts.service.js';

export async function byQuery(req, res) {
  const preview = String(req.query.preview || '') === '1';
  const data = await service.getPublicStorefront({
    subdomain: req.query.store || req.query.subdomain,
    host: req.query.host,
    preview,
  });
  res.json({ success: true, data });
}

export async function bySubdomain(req, res) {
  const preview = String(req.query.preview || '') === '1';
  const data = await service.getPublicStorefrontBySubdomain(req.params.subdomain, preview);
  res.json({ success: true, data });
}
