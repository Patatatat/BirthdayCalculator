import type { NextFunction, Request, Response } from 'express';

/**
 * Sets standard production HTTP security headers without external dependencies.
 */
export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'geolocation=(self), camera=(), microphone=(), payment=()',
  );
  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains',
    );
  }
  next();
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight per-IP sliding-window rate limiter to protect public beta APIs,
 * AI assistant endpoints, and Google Maps Platform billing quotas.
 */
export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  message: string;
}) {
  const buckets = new Map<string, Bucket>();

  return function rateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';

    const now = Date.now();
    const existing = buckets.get(ip);

    if (!existing || now >= existing.resetAt) {
      if (buckets.size > 5000) {
        for (const [key, b] of buckets.entries()) {
          if (now >= b.resetAt) buckets.delete(key);
        }
      }
      buckets.set(ip, { count: 1, resetAt: now + options.windowMs });
      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', String(options.max - 1));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, options.max - existing.count);
    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (existing.count > options.max) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: options.message,
        retryAfterSeconds: retrySec,
      });
      return;
    }

    next();
  };
}

/**
 * Resolves CORS origin allowlist from ALLOWED_ORIGINS env var in production.
 * Allows same-origin requests (no Origin header) and localhost during development.
 */
export function buildCorsOriginValidator(): (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
) => void {
  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return (origin, callback) => {
    // Allow same-origin / curl / healthchecks without Origin header
    if (!origin) {
      callback(null, true);
      return;
    }
    if (process.env.NODE_ENV !== 'production' || configured.length === 0) {
      callback(null, true);
      return;
    }
    if (configured.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error('Origin not allowed by CORS policy'));
  };
}
