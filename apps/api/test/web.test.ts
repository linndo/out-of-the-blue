import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type ServerType, serve } from '@hono/node-server'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { withWeb } from '../src/web.ts'
import { createTestContext, ORIGIN, resetDb } from './helpers/app.ts'

const dir = mkdtempSync(join(tmpdir(), 'psst-web-'))
mkdirSync(join(dir, 'assets'))
writeFileSync(join(dir, 'index.html'), '<!doctype html><title>App</title>')
writeFileSync(join(dir, 'sw.js'), '// Service Worker')
writeFileSync(join(dir, 'assets', 'index-abc123.js'), '// App')

const ctx = createTestContext({ rateLimits: true })
const servers: ServerType[] = []

/** Echter Server: Die Adresse der Verbindung gibt es nur dort. */
async function start(trustProxy: boolean): Promise<string> {
  const { fetch } = withWeb(ctx.app, { dir, trustProxy })
  const server = serve({ fetch, port: 0, hostname: '127.0.0.1' })
  servers.push(server)
  await new Promise((resolve) => server.once('listening', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

beforeEach(() => resetDb(ctx.db))
afterAll(async () => {
  for (const server of servers) server.close()
  await ctx.pool.end()
})

describe('App und API auf einer Adresse', () => {
  it('liefert die App für jede Seite, auch für Einladungslinks', async () => {
    const url = await start(false)
    for (const path of ['/', '/e/ABCDEFGHJK', '/g/gibt-es-nicht', '/profil?gruppe=1']) {
      const res = await fetch(url + path)
      expect(res.status, path).toBe(200)
      expect(await res.text()).toContain('<title>App</title>')
      expect(res.headers.get('cache-control')).toBe('no-cache')
      expect(res.headers.get('content-security-policy')).toContain("default-src 'self'")
      expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    }
  })

  it('hält Dateien mit Hashwert dauerhaft vor, den Service Worker nicht', async () => {
    const url = await start(false)
    const asset = await fetch(`${url}/assets/index-abc123.js`)
    expect(asset.headers.get('cache-control')).toContain('immutable')
    const worker = await fetch(`${url}/sw.js`)
    expect(worker.headers.get('cache-control')).toBe('no-cache')
  })

  it('antwortet auf fehlende Dateien mit 404 statt mit der App', async () => {
    const url = await start(false)
    expect((await fetch(`${url}/assets/index-alt.js`)).status).toBe(404)
    expect((await fetch(`${url}/..%2f..%2fpackage.json`)).status).toBe(404)
  })

  it('reicht die API unverändert durch, auch mit Inhalt', async () => {
    const url = await start(false)
    const headers = { origin: ORIGIN, 'content-type': 'application/json' }
    const signIn = await fetch(`${url}/api/auth/sign-in/anonymous`, {
      method: 'POST',
      headers,
      body: '{}',
    })
    expect(signIn.status).toBe(200)
    const cookie = signIn.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ')
    const created = await fetch(`${url}/api/groups`, {
      method: 'POST',
      headers: { ...headers, cookie },
      body: JSON.stringify({ name: 'Familie', color: 'fir', myName: 'Anna' }),
    })
    expect(created.status).toBe(201)
    expect(created.headers.get('cache-control')).toBe('no-store')

    const missing = await fetch(`${url}/api/gibt-es-nicht`, { headers: { cookie } })
    expect(missing.status).toBe(404)
    expect(missing.headers.get('content-type')).toBe('application/problem+json')
  })
})

describe('Mengenbegrenzung', () => {
  /** Fragt so oft nach einer Einladung, dass die Grenze von 60 überschritten ist. */
  async function lastStatus(url: string): Promise<number | undefined> {
    const statuses: number[] = []
    for (let i = 0; i < 61; i++) {
      const res = await fetch(`${url}/api/invites/ABCDEFGHJK`, {
        headers: { 'x-forwarded-for': `203.0.113.${i}` },
      })
      await res.arrayBuffer()
      statuses.push(res.status)
    }
    return statuses.at(-1)
  }

  it('lässt sich ohne Proxy nicht mit erfundenen Adressen umgehen', async () => {
    expect(await lastStatus(await start(false))).toBe(429)
  })

  it('zählt hinter einem Proxy je Gerät', async () => {
    expect(await lastStatus(await start(true))).not.toBe(429)
  })
})
