import * as service from './products.service.js';

export async function list(req, res) {
  const result = await service.listProducts(req.query);
  res.json({ success: true, ...result });
}

export async function getOne(req, res) {
  const data = await service.getProductById(req.params.id);
  res.json({ success: true, data });
}

export async function create(req, res) {
  const data = await service.createProduct(req.body, req.user.id);
  res.status(201).json({ success: true, data });
}

export async function update(req, res) {
  const data = await service.updateProduct(req.params.id, req.body);
  res.json({ success: true, data });
}

export async function remove(req, res) {
  await service.deleteProduct(req.params.id);
  res.json({ success: true, message: 'Product deleted' });
}
