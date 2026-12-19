import * as service from './affiliatePortal.service.js';

export async function dashboard(req, res) {
  const data = await service.getMyDashboard(req.user.id);
  res.json({ success: true, data });
}

export async function me(req, res) {
  const data = await service.getMyAffiliate(req.user.id);
  res.json({ success: true, data });
}

export async function fees(_req, res) {
  const { getAffiliateFees } = await import('../settings/settings.service.js');
  const data = await getAffiliateFees();
  res.json({ success: true, data });
}

export async function orders(req, res) {
  const data = await service.getMyOrders(req.user.id, {
    status: req.query.status,
    q: req.query.q,
  });
  res.json({ success: true, data });
}

export async function revenue(req, res) {
  const data = await service.getMyRevenue(req.user.id);
  res.json({ success: true, data });
}

export async function updateStorefront(req, res) {
  const data = await service.updateMyStorefront(req.user.id, req.body);
  res.json({ success: true, data });
}

export async function updatePrices(req, res) {
  const data = await service.updateMyProductPrices(req.user.id, req.body.prices);
  res.json({ success: true, data });
}

export async function updateSettings(req, res) {
  const data = await service.updateMySettings(req.user.id, req.body);
  res.json({ success: true, data });
}

export async function uploadLogo(req, res) {
  const data = await service.uploadMyLogo(req.user.id, req.file);
  res.json({ success: true, data });
}
