import { createMiddleware } from 'hono/factory'
import { routePath } from 'hono/route'
import type { AppEnv, Deps } from '../context.ts'
import { forbidden, ProblemError } from './problem.ts'

export const injectDeps = (deps: Deps) =>
  createMiddleware<AppEnv>(async (c, next) => {
    c.set('deps', deps)
    await next()
  })

/** Antworten mit Daten werden nie zwischengespeichert (Kernregel). */
export const apiHeaders = createMiddleware(async (c, next) => {
  await next()
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
})

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Schreibende Anfragen nur von bekannten Herkünften (CSRF-Schutz). */
export const originCheck = (trustedOrigins: string[]) =>
  createMiddleware(async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) return next()
    const origin = c.req.header('origin')
    if (origin) {
      if (!trustedOrigins.includes(origin)) throw forbidden('origin_rejected')
    } else if (c.req.header('sec-fetch-site') !== 'same-origin') {
      throw forbidden('origin_rejected')
    }
    return next()
  })

/** Verlangt eine Sitzung (Gast oder Konto) und merkt sich den Nutzer. */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const { auth } = c.var.deps
  const result = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!result) throw new ProblemError(401, 'unauthenticated')
  c.set('userId', result.user.id)
  c.set('sessionId', result.session.id)
  await next()
})

/**
 * Protokoll ohne Inhalte: nur Methode, Routenmuster, Status, Dauer.
 * Keine IDs, Titel, Notizen, Kommentare oder Namen (Kernregel).
 */
export const accessLog = (enabled: boolean) =>
  createMiddleware(async (c, next) => {
    const start = performance.now()
    await next()
    if (!enabled) return
    const ms = Math.round(performance.now() - start)
    console.log(`${c.req.method} ${routePath(c, -1)} ${c.res.status} ${ms}ms`)
  })
