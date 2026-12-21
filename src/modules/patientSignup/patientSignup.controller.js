import * as service from './patientSignup.service.js';

export async function context(req, res) {
  const data = await service.resolveSignupAttribution({
    store: req.query.store,
    host: req.query.host,
  });
  res.json({ success: true, data });
}

export async function signup(req, res) {
  const data = await service.signupPatient(req.body);
  res.status(201).json({ success: true, data });
}
