import * as service from './affiliateSignup.service.js';

export async function offer(_req, res) {
  const data = await service.getSignupOffer();
  res.json({ success: true, data });
}

export async function signup(req, res) {
  const data = await service.signupAffiliate(req.body);
  res.status(201).json({ success: true, data });
}

export async function createPayPalOrder(req, res) {
  const data = await service.createSetupFeePayPalOrder(req.user.id);
  res.json({ success: true, data });
}

export async function capturePayPalOrder(req, res) {
  const data = await service.captureSetupFeePayPalOrder(req.user.id, req.params.paypalOrderId);
  res.json({ success: true, data });
}
