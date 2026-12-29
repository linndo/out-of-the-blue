// Liefert die gebaute App zusammen mit der API aus, wenn kein eigener Webserver
// (Caddy) davorsteht: auf dem eigenen PC (pnpm server) und in den e2e-Tests.
import { existsSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { HttpBindings } from '@hono/node-server'
import { getConnInfo } from '@hono/node-server/conninfo'
import { serveStatic } from '@hono/node-server/serve-static'
import { type Context, Hono } from 'hono'
import { compress } from 'hono/compress'

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // Vorschau eines Fotos vor dem Hochladen
  "img-src 'self' blob: data:",
  // Kleine Schriftdateien bettet Vite in das CSS ein.
  "font-src 'self' data:",
  // React und React Aria setzen Maße als style-Attribut.
  "style-src 'self' 'unsafe-inline'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

type Env = { Bindings: HttpBindings }
type Fetcher = { fetch: (request: Request, env: HttpBindings) => Response | Promise<Response> }

export function withWeb(api: Fetcher, opts: { dir: string; trustProxy: boolean }) {
  const index = join(opts.dir, 'index.html')
  if (!existsSync(index)) throw new Error(`Die gebaute App fehlt: ${index}`)

  const web = new Hono<Env>()

  web.all('/api/*', (c) => {
    // Ohne Proxy davor käme X-Forwarded-For vom Gerät selbst: Damit ließen sich
    // die Mengenbegrenzungen umgehen. Dann gilt die Adresse der Verbindung.
    if (!opts.trustProxy) {
      c.req.raw.headers.set('x-forwarded-for', getConnInfo(c).remote.address ?? 'unknown')
    }
    return api.fetch(c.req.raw, c.env)
  })

  web.use('*', async (c, next) => {
    await next()
    c.header('Content-Security-Policy', CONTENT_SECURITY_POLICY)
    c.header('Referrer-Policy', 'no-referrer')
    c.header('X-Content-Type-Options', 'nosniff')
  })
  web.use('*', compress())

  // Namen unter /assets enthalten einen Hashwert, ihr Inhalt ändert sich nie.
  const onFound = (_path: string, c: Context) => {
    const immutable = c.req.path.startsWith('/assets/')
    c.header('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache')
  }
  web.use('*', serveStatic({ root: opts.dir, onFound }))

  // Alle übrigen Adressen gehören der App, z. B. /e/CODE. Fehlende Dateien nicht.
  const app = serveStatic<Env>({ path: index, onFound })
  web.get('*', (c, next) => (extname(c.req.path) ? next() : app(c, next)))

  return web
}
