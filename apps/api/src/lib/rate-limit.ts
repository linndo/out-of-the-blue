import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context, MiddlewareHandler } from 'hono'
import { ProblemError } from './problem.ts'

type Bucket = { count: number; resetAt: number }

type Limit = { limit: number; windowMs: number; enabled: boolean }

/**
 * Einfache Ratenbegrenzung im Speicher. Reicht für eine Backend-Instanz
 * (Entscheidung 9). `hit` zählt und wirft 429, wenn es zu viel wird.
 */
export function createLimiter(opts: Limit) {
  const buckets = new Map<string, Bucket>()
  return {
    hit(c: Context, key: string) {
      if (!opts.enabled) return
      const now = Date.now()
      let bucket = buckets.get(key)
      if (!bucket || bucket.resetAt <= now) {
        bucket = { count: 0, resetAt: now + opts.windowMs }
        buckets.set(key, bucket)
      }
      bucket.count++
      if (buckets.size > 10_000) {
        for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k)
      }
      if (bucket.count > opts.limit) {
        c.header('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)))
        throw new ProblemError(429, 'rate_limited')
      }
    },
  }
}

/** Dasselbe für ganze Pfade, je Client-IP (oder eigenem Schlüssel). */
export function rateLimit(
  opts: Limit & {
    /** Wonach gezählt wird; ohne Angabe nach Client-IP. */
    key?: (c: Context) => string
  },
): MiddlewareHandler {
  const limiter = createLimiter(opts)
  return async (c, next) => {
    limiter.hit(c, opts.key ? opts.key(c) : clientIp(c))
    return next()
  }
}

/** Caddy setzt X-Forwarded-For; ohne Proxy gilt die Adresse der Verbindung. */
export function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown'
  try {
    return getConnInfo(c).remote.address ?? 'unknown'
  } catch {
    return 'unknown'
  }
}
