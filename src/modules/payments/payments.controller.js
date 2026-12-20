import * as service from './payments.service.js';

export async function list(req, res) {
  const data = await service.listAdminPayments({
    status: req.query.status,
    method: req.query.method,
    kind: req.query.kind,
    partnerId: req.query.partnerId,
    q: req.query.q,
  });
  res.json({ success: true, data });
}
