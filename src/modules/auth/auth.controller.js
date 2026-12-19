import * as authService from './auth.service.js';

export async function login(req, res) {
  const result = await authService.login(req.body.email, req.body.password);
  res.json({ success: true, ...result });
}

export async function me(req, res) {
  const user = await authService.getMe(req.user.id);
  res.json({ success: true, user });
}

export async function changePassword(req, res) {
  const data = await authService.changePassword(req.user.id, req.body);
  res.json({ success: true, data });
}
