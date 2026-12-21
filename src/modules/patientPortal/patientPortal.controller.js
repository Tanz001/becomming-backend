import * as service from './patientPortal.service.js';

export async function dashboard(req, res) {
  const data = await service.getMyDashboard(req.user.id);
  res.json({ success: true, data });
}

export async function me(req, res) {
  const data = await service.getMyProfile(req.user.id);
  res.json({ success: true, data });
}

export async function products(req, res) {
  const data = await service.getMyProducts(req.user.id);
  res.json({ success: true, data });
}

export async function catalog(req, res) {
  const data = await service.getCatalog(req.user.id);
  res.json({ success: true, data });
}

export async function orders(req, res) {
  const data = await service.getMyOrders(req.user.id, {
    status: req.query.status,
    q: req.query.q,
  });
  res.json({ success: true, data });
}

export async function order(req, res) {
  const data = await service.getMyOrder(req.user.id, req.params.id);
  res.json({ success: true, data });
}

export async function transactions(req, res) {
  const data = await service.getMyTransactions(req.user.id);
  res.json({ success: true, data });
}

export async function updateSettings(req, res) {
  const data = await service.updateMySettings(req.user.id, req.body);
  res.json({ success: true, data });
}
