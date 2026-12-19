import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

let cachedToken = { value: '', expiresAt: 0 };

function requireConfig() {
  if (!env.paypalEnabled) {
    throw new ApiError(503, 'PayPal is not configured. Set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET.');
  }
  return {
    clientId: env.PAYPAL_CLIENT_ID,
    clientSecret: env.PAYPAL_CLIENT_SECRET,
    baseUrl:
      env.PAYPAL_ENV === 'production'
        ? 'https://api-m.paypal.com'
        : 'https://api-m.sandbox.paypal.com',
  };
}

async function parseJson(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

export function paypalPublicConfig() {
  return {
    enabled: env.paypalEnabled,
    clientId: env.PAYPAL_CLIENT_ID || '',
    env: env.PAYPAL_ENV,
    currency: 'USD',
  };
}

export async function getPayPalAccessToken() {
  const { clientId, clientSecret, baseUrl } = requireConfig();
  if (cachedToken.value && Date.now() < cachedToken.expiresAt) {
    return cachedToken.value;
  }

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  const data = await parseJson(res);
  if (!res.ok || !data?.access_token) {
    throw new ApiError(502, 'Unable to authenticate with PayPal', {
      status: res.status,
      error: data?.error || data?.error_description || null,
    });
  }

  const ttlMs = Math.max(30, Number(data.expires_in || 300) - 60) * 1000;
  cachedToken = { value: data.access_token, expiresAt: Date.now() + ttlMs };
  return cachedToken.value;
}

export async function paypalFetch(path, options = {}) {
  const { baseUrl } = requireConfig();
  const token = await getPayPalAccessToken();
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    body: options.body != null ? JSON.stringify(options.body) : undefined,
  });
  const data = await parseJson(res);
  if (!res.ok) {
    const message =
      data?.message ||
      data?.details?.[0]?.description ||
      data?.error_description ||
      'PayPal request failed';
    throw new ApiError(502, message, { status: res.status, paypal: data });
  }
  return data;
}

export function createPayPalOrder(payload, requestId) {
  return paypalFetch('/v2/checkout/orders', {
    method: 'POST',
    body: payload,
    headers: requestId ? { 'PayPal-Request-Id': requestId } : {},
  });
}

export function capturePayPalOrder(paypalOrderId, requestId) {
  return paypalFetch(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
    method: 'POST',
    body: {},
    headers: requestId ? { 'PayPal-Request-Id': requestId } : {},
  });
}
