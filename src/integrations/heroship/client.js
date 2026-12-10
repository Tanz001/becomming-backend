import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

function requireConfig() {
  if (!env.HEROSHIP_API_KEY) {
    throw new ApiError(
      503,
      'Heroship is not configured. Set HEROSHIP_API_KEY in backend/.env'
    );
  }
  return {
    baseUrl: env.HEROSHIP_API_BASE.replace(/\/$/, ''),
    apiKey: env.HEROSHIP_API_KEY,
  };
}

/**
 * Low-level Heroship REST call.
 * @param {string} path - e.g. "/catalog"
 * @param {{ method?: string, body?: unknown, headers?: Record<string, string> }} [options]
 */
export async function heroshipFetch(path, options = {}) {
  const { baseUrl, apiKey } = requireConfig();
  const method = options.method || 'GET';
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    method,
    headers,
    body: options.body != null ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }

  if (!res.ok) {
    throw new ApiError(
      res.status >= 400 && res.status < 600 ? res.status : 502,
      data?.message || data?.error || `Heroship request failed (${res.status})`,
      { heroshipStatus: res.status, heroshipBody: data }
    );
  }

  return data;
}

/** GET /v1/catalog — offers available to this clinic */
export async function getCatalog() {
  return heroshipFetch('/catalog');
}
