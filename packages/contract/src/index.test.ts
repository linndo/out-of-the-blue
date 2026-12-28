import { describe, expect, it } from 'vitest'
import { CreateIdeaBody, CreateMemberBody, InviteCode, isValidBirthday } from './index.ts'

describe('InviteCode', () => {
  it('nimmt Kleinbuchstaben und Leerzeichen an', () => {
    expect(InviteCode.parse(' acdefghjkm ')).toBe('ACDEFGHJKM')
  })

  it('lehnt verwechselbare Zeichen ab', () => {
    for (const code of ['ACDEFGHJK0', 'ACDEFGHJKO', 'ACDEFGHJK1', 'ACDEFGHJKI', 'ACDEFGHJKB']) {
      expect(InviteCode.safeParse(code).success).toBe(false)
    }
  })

  it('verlangt genau zehn Zeichen', () => {
    expect(InviteCode.safeParse('ACDEFGHJK').success).toBe(false)
    expect(InviteCode.safeParse('ACDEFGHJKMN').success).toBe(false)
  })
})

describe('isValidBirthday', () => {
  it('erlaubt den 29. Februar und keinen Geburtstag', () => {
    expect(isValidBirthday(29, 2)).toBe(true)
    expect(isValidBirthday(null, null)).toBe(true)
  })

  it('lehnt unmögliche oder halbe Angaben ab', () => {
    expect(isValidBirthday(30, 2)).toBe(false)
    expect(isValidBirthday(31, 4)).toBe(false)
    expect(isValidBirthday(1, 13)).toBe(false)
    expect(isValidBirthday(12, null)).toBe(false)
  })

  it('greift beim Anlegen eines Profils', () => {
    expect(
      CreateMemberBody.safeParse({ name: 'Oma Käthe', birthDay: 31, birthMonth: 6 }).success,
    ).toBe(false)
  })
})

describe('CreateIdeaBody', () => {
  const base = {
    kind: 'idea',
    title: 'Kaffeemühle',
    recipientIds: ['0193f0a8-7c1e-7d2a-9b3c-4d5e6f708192'],
  }

  it('lässt nur http- und https-Links zu', () => {
    expect(CreateIdeaBody.safeParse({ ...base, url: 'https://example.com' }).success).toBe(true)
    expect(CreateIdeaBody.safeParse({ ...base, url: 'javascript:alert(1)' }).success).toBe(false)
  })

  it('braucht mindestens eine Person', () => {
    expect(CreateIdeaBody.safeParse({ ...base, recipientIds: [] }).success).toBe(false)
  })
})
