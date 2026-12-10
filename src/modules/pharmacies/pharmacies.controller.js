import * as service from './pharmacies.service.js';

export async function list(req, res) {
  const result = await service.listPharmacies(req.query);
  res.json({ success: true, ...result });
}

export async function getOne(req, res) {
  const data = await service.getPharmacyById(req.params.id);
  res.json({ success: true, data });
}

export async function create(req, res) {
  const data = await service.createPharmacy(req.body, req.user.id);
  res.status(201).json({ success: true, data });
}

export async function update(req, res) {
  const data = await service.updatePharmacy(req.params.id, req.body);
  res.json({ success: true, data });
}

export async function remove(req, res) {
  await service.deletePharmacy(req.params.id);
  res.json({ success: true, message: 'Pharmacy deleted' });
}
