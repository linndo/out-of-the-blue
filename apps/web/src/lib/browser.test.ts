import { afterEach, describe, expect, it, vi } from 'vitest'
import { newId } from './browser.ts'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

afterEach(() => vi.unstubAllGlobals())

describe('newId', () => {
  it('nutzt crypto.randomUUID, wenn es das gibt', () => {
    expect(newId()).toMatch(UUID_V4)
  })

  it('liefert ohne HTTPS gültige, verschiedene UUIDs', () => {
    const real = crypto
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) })
    const ids = Array.from({ length: 500 }, newId)
    for (const id of ids) expect(id).toMatch(UUID_V4)
    expect(new Set(ids).size).toBe(500)
  })
})
