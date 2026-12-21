import * as service from './checkout.service.js';

export async function config(_req, res) {
  res.json({ success: true, data: service.getCheckoutConfig() });
}

export async function createPayPalOrder(req, res) {
  const data = await service.createCheckoutPayPalOrder(req.body, req.user);
  res.status(201).json({ success: true, data });
}

export async function capturePayPalOrder(req, res) {
  const data = await service.captureCheckoutPayPalOrder(req.params.paypalOrderId);
  res.json({ success: true, data });
}
