import * as service from './orders.service.js';

export async function list(req, res) {
  const data = await service.listAdminOrders({
    status: req.query.status,
    q: req.query.q,
  });
  res.json({ success: true, data });
}

export async function getOne(req, res) {
  const data = await service.getAdminOrder(req.params.id);
  res.json({ success: true, data });
}

export async function dashboard(req, res) {
  const data = await service.getAdminDashboard({
    range: req.query.range,
    start: req.query.start,
    end: req.query.end,
  });
  res.json({ success: true, data });
}
