import crypto from 'node:crypto';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export function createSessionToken() {
  return crypto.randomBytes(24).toString('base64url');
}

export function isLoopbackIp(ip) {
  if (!ip) return false;
  const value = String(ip).replace(/^::ffff:/i, '').toLowerCase();
  return value === '127.0.0.1' || value === '::1' || value === 'localhost';
}

export function isLoopbackHostname(hostname) {
  if (!hostname) return false;
  const value = String(hostname).replace(/^\[|\]$/g, '').toLowerCase();
  return LOOPBACK_HOSTS.has(value);
}

export function parseHostHeader(hostHeader) {
  if (!hostHeader || typeof hostHeader !== 'string') return null;
  const host = hostHeader.trim();
  if (!host || host.includes('/') || host.includes('@') || host.includes(' ')) return null;

  if (host.startsWith('[')) {
    const end = host.indexOf(']');
    if (end < 0) return null;
    const hostname = host.slice(1, end);
    const rest = host.slice(end + 1);
    if (!rest) return { hostname, port: null };
    if (!rest.startsWith(':')) return null;
    const port = Number(rest.slice(1));
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { hostname, port };
  }

  const colon = host.lastIndexOf(':');
  if (colon === -1) return { hostname: host, port: null };
  if (host.indexOf(':') !== colon) return null;
  const hostname = host.slice(0, colon);
  const port = Number(host.slice(colon + 1));
  if (!hostname || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { hostname, port };
}

export function hostAllowed(hostHeader, port) {
  const parsed = parseHostHeader(hostHeader);
  if (!parsed) return false;
  if (!isLoopbackHostname(parsed.hostname)) return false;
  if (parsed.port == null) return port === 80;
  return parsed.port === port;
}

export function classifyOrigin(origin) {
  if (origin == null || origin === '') return 'absent';
  if (origin === 'null') return 'opaque';
  let url;
  try {
    url = new URL(origin);
  } catch {
    return 'invalid';
  }
  if (url.protocol === 'http:' || url.protocol === 'https:') {
    return isLoopbackHostname(url.hostname) ? 'loopback' : 'remote';
  }
  return 'app';
}

export function safeEqual(left, right) {
  const a = crypto.createHash('sha256').update(String(left ?? '')).digest();
  const b = crypto.createHash('sha256').update(String(right ?? '')).digest();
  return crypto.timingSafeEqual(a, b);
}

function hasForwardingHeader(headers) {
  return Boolean(headers['x-forwarded-for'] || headers['x-forwarded-host'] || headers['x-real-ip'] || headers.forwarded);
}

export function authorize(req, { port, token }) {
  const remote = req.socket?.remoteAddress;
  if (!isLoopbackIp(remote)) {
    return { ok: false, status: 403, code: 'remote_address' };
  }
  if (hasForwardingHeader(req.headers || {})) {
    return { ok: false, status: 403, code: 'forwarded' };
  }
  if (!hostAllowed(req.headers?.host, port)) {
    return { ok: false, status: 403, code: 'host' };
  }

  const originClass = classifyOrigin(req.headers?.origin);
  if (originClass === 'remote' || originClass === 'invalid') {
    return { ok: false, status: 403, code: 'origin' };
  }

  const method = String(req.method || 'GET').toUpperCase();
  const mutating = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  if (!mutating) {
    return { ok: true, originClass };
  }

  if (originClass === 'loopback') {
    return { ok: true, originClass };
  }

  const provided = req.headers?.['x-miya-token'];
  if (typeof provided === 'string' && safeEqual(provided, token) && (originClass === 'absent' || originClass === 'opaque' || originClass === 'app')) {
    return { ok: true, originClass };
  }
  return { ok: false, status: 401, code: 'token' };
}

export function corsHeaders(originClass, origin) {
  const headers = {
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type, X-Miya-Token, X-Miya-Filename',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Max-Age': '600',
  };
  if (originClass === 'loopback' || originClass === 'app') {
    headers['Access-Control-Allow-Origin'] = origin;
  } else if (originClass === 'opaque') {
    headers['Access-Control-Allow-Origin'] = 'null';
  }
  return headers;
}

export function isLoopbackDebuggerUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'ws:' && url.protocol !== 'wss:' && url.protocol !== 'http:' && url.protocol !== 'https:') {
      return false;
    }
    return isLoopbackHostname(url.hostname);
  } catch {
    return false;
  }
}
