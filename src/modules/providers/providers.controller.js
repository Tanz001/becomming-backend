import * as providersService from './providers.service.js';

export async function list(req, res) {
  const result = await providersService.listProviders(req.query);
  res.json({ success: true, ...result });
}

export async function getOne(req, res) {
  const provider = await providersService.getProviderById(req.params.id);
  res.json({ success: true, data: provider });
}

export async function create(req, res) {
  const provider = await providersService.createProvider(req.body, req.user.id);
  res.status(201).json({ success: true, data: provider });
}

export async function update(req, res) {
  const provider = await providersService.updateProvider(req.params.id, req.body);
  res.json({ success: true, data: provider });
}

export async function remove(req, res) {
  await providersService.deleteProvider(req.params.id);
  res.json({ success: true, message: 'Provider deleted' });
}
