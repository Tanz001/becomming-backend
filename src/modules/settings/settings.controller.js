import * as service from './settings.service.js';

export async function getFees(_req, res) {
  const data = await service.getAffiliateFees();
  res.json({ success: true, data });
}

export async function updateFees(req, res) {
  const data = await service.updateAffiliateFees(req.body);
  res.json({ success: true, data });
}
