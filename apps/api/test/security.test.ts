import { INVITE_ALPHABET } from '@psst/contract'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createAuth } from '../src/auth.ts'
import { generateInviteCode } from '../src/lib/invite-code.ts'
import { createTestContext, ORIGIN, resetDb } from './helpers/app.ts'
import { Device } from './helpers/device.ts'
import { foundGroup } from './helpers/scenario.ts'

const ctx = createTestContext()
beforeEach(() => resetDb(ctx.db))
afterAll(() => ctx.pool.end())

describe('Herkunftsprüfung', () => {
  it('schreibende Anfragen von fremder Herkunft werden abgelehnt', async () => {
    const device = await Device.signedIn(ctx.app)
    const res = await device.request(
      'POST',
      '/api/groups',
      { name: 'X', color: 'fir', myName: 'Y' },
      { origin: 'https://evil.example' },
    )
    expect(res.status).toBe(403)
    expect((res.body as { code: string }).code).toBe('origin_rejected')
  })

  it('ohne Origin nur mit Sec-Fetch-Site: same-origin', async () => {
    const device = await Device.signedIn(ctx.app)
    const res = await ctx.app.request('/api/groups', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'X', color: 'fir', myName: 'Y' }),
    })
    expect(res.status).toBe(403)
    expect(device).toBeDefined()
  })
})

describe('Antworten', () => {
  it('Daten tragen Cache-Control: no-store', async () => {
    const { organizer, group } = await foundGroup(ctx.app)
    const res = await organizer.get(`/api/groups/${group.id}`)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('Fehler folgen RFC 9457 mit deutschem Text', async () => {
    const device = await Device.signedIn(ctx.app)
    const res = await device.get<{ type: string; title: string; status: number; detail: string }>(
      `/api/groups/${crypto.randomUUID()}`,
    )
    expect(res.status).toBe(404)
    expect(res.headers.get('content-type')).toBe('application/problem+json')
    expect(res.body).toMatchObject({ status: 404, title: 'Nicht gefunden', code: 'not_found' })
    expect(res.body.detail).toContain('lade die Seite neu')
  })

  it('unbekannte Pfade antworten mit demselben 404', async () => {
    const device = await Device.signedIn(ctx.app)
    const a = await device.get('/api/gibt-es-nicht')
    const b = await device.get(`/api/ideas/${crypto.randomUUID()}`)
    expect(a.status).toBe(404)
    expect(a.text).toBe(b.text)
  })

  it('OpenAPI-Beschreibung liegt unter /api/openapi.json', async () => {
    const res = await ctx.app.request('/api/openapi.json')
    expect(res.status).toBe(200)
    const doc = (await res.json()) as { openapi: string; paths: Record<string, unknown> }
    expect(doc.openapi).toBe('3.1.0')
    expect(Object.keys(doc.paths)).toContain('/api/ideas/{id}')
  })
})

describe('Anmeldung', () => {
  it('Betrieb und Entwicklung nutzen verschiedene Cookies', async () => {
    const cookieName = async (nodeEnv: 'development' | 'production') => {
      const auth = createAuth(ctx.db, { ...ctx.env, nodeEnv })
      const res = await auth.handler(
        new Request(`${ORIGIN}/api/auth/sign-in/anonymous`, {
          method: 'POST',
          headers: { origin: ORIGIN, 'content-type': 'application/json' },
          body: '{}',
        }),
      )
      expect(res.status).toBe(200)
      return res.headers.getSetCookie()[0]?.split('=')[0]
    }
    expect(await cookieName('production')).toBe('psst.session_token')
    expect(await cookieName('development')).toBe('better-auth.session_token')
  })
})

describe('Einladungscode', () => {
  it('zehn Zeichen ohne verwechselbare Zeichen', () => {
    for (let i = 0; i < 1000; i++) {
      const code = generateInviteCode()
      expect(code).toHaveLength(10)
      for (const ch of code) expect(INVITE_ALPHABET).toContain(ch)
    }
    for (const ambiguous of ['0', 'O', '1', 'I', 'L', '5', 'S', '2', 'Z', '8', 'B']) {
      expect(INVITE_ALPHABET).not.toContain(ambiguous)
    }
  })
})
