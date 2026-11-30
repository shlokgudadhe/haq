// Small helpers shared by the serverless functions: JSON in/out and rate limiting.

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req, maxBytes) {
  // Vercel parses the body for us; the local dev server leaves the stream.
  if (req.body !== undefined) {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (JSON.stringify(body).length > maxBytes) throw Object.assign(new Error('too_large'), { status: 413 });
    return body;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error('too_large'), { status: 413 });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

// Per-IP limits so nobody drains the free quotas. Kept in memory, so each warm
// server instance counts separately: a brake, not a guarantee.
const hits = new Map();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export function rateLimit(key, perMinute, perDay, now = Date.now()) {
  const recent = (hits.get(key) ?? []).filter((time) => now - time < DAY);
  const lastMinute = recent.filter((time) => now - time < MINUTE).length;
  if (lastMinute >= perMinute || recent.length >= perDay) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value);
  return true;
}

function clientIp(req) {
  // x-real-ip is set by Vercel and cannot be spoofed by the caller.
  return req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
}

/** Wrap a POST handler with method check, rate limit, body parsing and errors. */
export function postHandler(name, { perMinute, perDay, maxBytes }, run) {
  return async function handler(req, res) {
    try {
      if (req.method !== 'POST') return send(res, 405, { error: 'post_only' });
      if (!rateLimit(`${name}:${clientIp(req)}`, perMinute, perDay)) {
        console.error(`[${name}] rate limited`);
        return send(res, 429, { error: 'rate_limited' });
      }
      let body;
      try {
        body = await readJson(req, maxBytes);
      } catch (err) {
        return send(res, err.status || 400, { error: err.status ? 'too_large' : 'bad_json' });
      }
      const { status = 200, raw, type, ...result } = await run(body ?? {});
      if (status >= 400) console.error(`[${name}] ${status} ${result.error ?? ''}`);
      if (raw) {
        res.statusCode = status;
        res.setHeader('Content-Type', type);
        res.setHeader('Cache-Control', 'no-store');
        return res.end(raw);
      }
      return send(res, status, result);
    } catch (err) {
      // Log the reason on the server only; never log what she said.
      console.error(`[${name}]`, err.message);
      return send(res, err.status || 502, { error: err.code || 'upstream_failed' });
    }
  };
}
