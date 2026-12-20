import { query } from '../../config/db.js';
import * as service from './affiliates.service.js';

export async function list(req, res) {
  const result = await service.listAffiliates(req.query);
  res.json({ success: true, ...result });
}

export async function getOne(req, res) {
  const data = await service.getAffiliateById(req.params.id);
  res.json({ success: true, data });
}

export async function create(req, res) {
  const data = await service.createAffiliate(req.body, req.user.id);
  try {
    await query(`UPDATE affiliates SET setup_fee_paid = 1 WHERE id = :id`, { id: data.id });
    data.setupFeePaid = true;
  } catch (err) {
    if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
  }
  res.status(201).json({ success: true, data });
}

export async function update(req, res) {
  const data = await service.updateAffiliate(req.params.id, req.body);
  res.json({ success: true, data });
}

export async function remove(req, res) {
  await service.deleteAffiliate(req.params.id);
  res.json({ success: true, message: 'Affiliate deleted' });
}
