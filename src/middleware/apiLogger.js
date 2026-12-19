/**
 * Logs every API request + response (method, path, status, duration, body).
 * Sensitive fields are redacted from request/response payloads.
 */

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'passwordHash',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  'token',
  'accessToken',
  'refreshToken',
  'authorization',
  'secret',
  'jwt',
]);

function redact(value, depth = 0) {
  if (value == null || depth > 6) return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value !== 'object') return value;

  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(key) || SENSITIVE_KEYS.has(key.toLowerCase())) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redact(val, depth + 1);
    }
  }
  return out;
}

function truncate(payload, max = 4000) {
  try {
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    if (text.length <= max) return payload;
    return `${text.slice(0, max)}… [truncated ${text.length} chars]`;
  } catch {
    return '[unserializable]';
  }
}

function color(status) {
  if (status >= 500) return '\x1b[31m'; // red
  if (status >= 400) return '\x1b[33m'; // yellow
  if (status >= 300) return '\x1b[36m'; // cyan
  return '\x1b[32m'; // green
}

const RESET = '\x1b[0m';

export function apiLogger(req, res, next) {
  // Skip noisy static asset traffic
  if (req.path.startsWith('/assets/')) return next();

  const started = Date.now();
  const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  req.requestId = requestId;

  const originalJson = res.json.bind(res);
  const originalSend = res.send.bind(res);
  let responseBody;

  res.json = (body) => {
    responseBody = body;
    return originalJson(body);
  };

  res.send = (body) => {
    if (responseBody === undefined) {
      if (typeof body === 'string') {
        try {
          responseBody = JSON.parse(body);
        } catch {
          responseBody = body;
        }
      } else {
        responseBody = body;
      }
    }
    return originalSend(body);
  };

  res.on('finish', () => {
    const ms = Date.now() - started;
    const status = res.statusCode;
    const c = color(status);

    const line = [
      `${c}▸ API${RESET}`,
      `[${requestId}]`,
      `${req.method}`,
      req.originalUrl || req.url,
      `${c}${status}${RESET}`,
      `${ms}ms`,
      req.user?.email ? `user=${req.user.email}` : 'user=anonymous',
    ].join(' ');

    console.log(line);

    const reqMeta = {
      query: Object.keys(req.query || {}).length ? redact(req.query) : undefined,
      params: Object.keys(req.params || {}).length ? redact(req.params) : undefined,
      body: req.body && Object.keys(req.body).length ? redact(req.body) : undefined,
      file: req.file
        ? {
            field: req.file.fieldname,
            originalName: req.file.originalname,
            mime: req.file.mimetype,
            size: req.file.size,
            path: req.file.path,
          }
        : undefined,
      files: Array.isArray(req.files)
        ? req.files.map((f) => ({
            field: f.fieldname,
            originalName: f.originalname,
            mime: f.mimetype,
            size: f.size,
          }))
        : undefined,
    };

    console.log('  req →', truncate(reqMeta));
    console.log('  res ←', truncate(redact(responseBody)));
    console.log('');
  });

  next();
}
