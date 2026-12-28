import type {
  CommentList,
  GroupDetail,
  Idea,
  MemberIdeas,
  Trash,
  VersionConflict,
} from '@psst/contract'
import { sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestContext, resetDb } from './helpers/app.ts'
import { addIdea, type Family, family } from './helpers/scenario.ts'

const ctx = createTestContext()
let f: Family
beforeEach(async () => {
  await resetDb(ctx.db)
  f = await family(ctx.app)
})
afterAll(() => ctx.pool.end())

const code = (res: { body: unknown }) => (res.body as { code?: string }).code

describe('Abnahme Etappe 1', () => {
  it('eine Idee für zwei Personen ist vor beiden verborgen', async () => {
    const g = f.group.id
    const idea = await addIdea(f.devices.anna, g, [f.ids.ben, f.ids.mila], 'Fondue-Set')
    for (const device of [f.devices.ben, f.devices.mila]) {
      expect((await device.get(`/api/ideas/${idea.id}`)).status).toBe(404)
      const list = await device.get<MemberIdeas>(
        `/api/members/${device === f.devices.ben ? f.ids.mila : f.ids.ben}/ideas`,
      )
      expect(list.text).not.toContain('Fondue-Set')
      const group = await device.get(`/api/groups/${g}`)
      expect(group.text).not.toContain('Fondue-Set')
    }
    // Jörg sieht sie bei beiden Personen.
    const forBen = await f.devices.joerg.get<MemberIdeas>(`/api/members/${f.ids.ben}/ideas`)
    const forMila = await f.devices.joerg.get<MemberIdeas>(`/api/members/${f.ids.mila}/ideas`)
    expect(forBen.body.ideas.map((i) => i.title)).toEqual(['Fondue-Set'])
    expect(forMila.body.ideas.map((i) => i.title)).toEqual(['Fondue-Set'])
    expect(forBen.body.ideas[0]?.recipients.map((r) => r.name)).toEqual(['Ben', 'Mila'])
  })

  it('zwei gleichzeitige Kaufvermerke ergeben genau einen', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.kaethe], 'Teekanne')
    for (let round = 0; round < 5; round++) {
      const results = await Promise.all([
        f.devices.ben.put(`/api/ideas/${idea.id}/claim`),
        f.devices.mila.put(`/api/ideas/${idea.id}/claim`),
        f.devices.joerg.put(`/api/ideas/${idea.id}/claim`),
      ])
      const statuses = results.map((r) => r.status).sort()
      expect(statuses).toEqual([200, 409, 409])
      expect(
        results.filter((r) => r.status === 409).every((r) => code(r) === 'already_claimed'),
      ).toBe(true)
      const rows = await ctx.db.execute(sql`select count(*)::int as n from claims`)
      expect(rows.rows[0]).toEqual({ n: 1 })
      const winner = [f.devices.ben, f.devices.mila, f.devices.joerg][
        results.findIndex((r) => r.status === 200)
      ]
      expect((await winner?.delete(`/api/ideas/${idea.id}/claim`))?.status).toBe(200)
    }
  })
})

describe('Empfänger', () => {
  it('nicht für sich selbst', async () => {
    const res = await f.devices.ben.post(`/api/groups/${f.group.id}/ideas`, {
      kind: 'idea',
      title: 'Für mich',
      recipientIds: [f.ids.ben],
    })
    expect(res.status).toBe(422)
    expect(code(res)).toBe('recipient_is_self')
  })

  it('nur Personen der eigenen Gruppe', async () => {
    const other = await f.devices.ben.post(`/api/groups/${f.group.id}/ideas`, {
      kind: 'idea',
      title: 'Fremd',
      recipientIds: ['00000000-0000-4000-8000-000000000000'],
    })
    expect(other.status).toBe(422)
    expect(code(other)).toBe('invalid_recipients')
  })

  it('wer mitgewirkt hat, kann nicht Empfänger werden', async () => {
    const g = f.group.id
    const idea = await addIdea(f.devices.anna, g, [f.ids.kaethe], 'Kochbuch')
    // Mila kommentiert, Jörg setzt ein Veto, Ben ändert.
    await f.devices.mila.post(`/api/ideas/${idea.id}/comments`, { text: 'Hat sie das nicht?' })
    await f.devices.joerg.put(`/api/ideas/${idea.id}/veto`, { reason: 'already_has' })
    const edited = await f.devices.ben.patch<Idea>(`/api/ideas/${idea.id}`, {
      version: idea.version,
      title: 'Italienisches Kochbuch',
    })
    expect(edited.status).toBe(200)
    for (const who of [f.ids.mila, f.ids.joerg, f.ids.ben]) {
      const res = await f.devices.anna.patch(`/api/ideas/${idea.id}`, {
        version: edited.body.version,
        recipientIds: [f.ids.kaethe, who],
      })
      expect(res.status).toBe(422)
      expect(code(res)).toBe('recipient_is_contributor')
    }
  })

  it('die Datenbank verhindert Empfänger, die mitgewirkt haben, auch direkt', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.kaethe], 'Schal')
    await expect(
      ctx.db.execute(sql`insert into idea_recipients (idea_id, group_id, member_id)
        values (${idea.id}, ${f.group.id}, ${f.ids.anna})`),
    ).rejects.toThrow()
  })
})

describe('Bearbeiten', () => {
  it('zeigt, wer zuletzt geändert hat, und zählt die Version hoch', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.kaethe], 'Schal')
    const res = await f.devices.ben.patch<Idea>(`/api/ideas/${idea.id}`, {
      version: 1,
      title: 'Roter Schal',
      note: 'Wolle, nicht kratzig',
      priceCents: 2500,
      url: 'https://example.com/schal',
    })
    expect(res.status).toBe(200)
    expect(res.body.updatedBy.name).toBe('Ben')
    expect(res.body.createdBy.name).toBe('Anna')
    expect(res.body.version).toBe(2)
    expect(res.body.priceCents).toBe(2500)
  })

  it('gleichzeitiges Bearbeiten: 409 mit der aktuellen Fassung', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.kaethe], 'Schal')
    const first = await f.devices.ben.patch(`/api/ideas/${idea.id}`, {
      version: 1,
      title: 'Bens Fassung',
    })
    expect(first.status).toBe(200)
    const second = await f.devices.mila.patch<VersionConflict>(`/api/ideas/${idea.id}`, {
      version: 1,
      title: 'Milas Fassung',
    })
    expect(second.status).toBe(409)
    expect(second.body.code).toBe('version_conflict')
    expect(second.body.current.title).toBe('Bens Fassung')
    expect(second.body.current.version).toBe(2)
  })

  it('nur Links mit http oder https', async () => {
    const res = await f.devices.anna.post(`/api/groups/${f.group.id}/ideas`, {
      kind: 'idea',
      title: 'Böser Link',
      url: 'javascript:alert(1)',
      recipientIds: [f.ids.ben],
    })
    expect(res.status).toBe(400)
  })

  it('dieselbe Geräte-ID legt nichts doppelt an', async () => {
    const id = crypto.randomUUID()
    const body = { id, kind: 'idea', title: 'Offline notiert', recipientIds: [f.ids.ben] }
    const first = await f.devices.anna.post(`/api/groups/${f.group.id}/ideas`, body)
    const second = await f.devices.anna.post(`/api/groups/${f.group.id}/ideas`, body)
    expect(first.status).toBe(201)
    expect(second.status).toBe(200)
    const list = await f.devices.mila.get<MemberIdeas>(`/api/members/${f.ids.ben}/ideas`)
    expect(list.body.ideas).toHaveLength(1)
  })
})

describe('Papierkorb', () => {
  it('Gelöschtes lässt sich wiederherstellen und fehlt in den Listen', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.kaethe], 'Schal')
    const del = await f.devices.ben.delete<Idea>(`/api/ideas/${idea.id}`)
    expect(del.status).toBe(200)
    expect(del.body.deletedAt).not.toBeNull()
    const list = await f.devices.mila.get<MemberIdeas>(`/api/members/${f.ids.kaethe}/ideas`)
    expect(list.body.ideas).toHaveLength(0)
    const trash = await f.devices.mila.get<Trash>(`/api/groups/${f.group.id}/trash`)
    expect(trash.body.items.map((i) => i.title)).toEqual(['Schal'])
    expect(trash.body.retentionDays).toBe(30)
    const restored = await f.devices.mila.post<Idea>(`/api/ideas/${idea.id}/restore`)
    expect(restored.status).toBe(200)
    expect(restored.body.deletedAt).toBeNull()
    expect(restored.body.updatedBy.name).toBe('Mila')
  })

  it('der Papierkorb lässt Einträge über das eigene Profil aus', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.ben], 'Geheim')
    await f.devices.anna.delete(`/api/ideas/${idea.id}`)
    const trash = await f.devices.ben.get<Trash>(`/api/groups/${f.group.id}/trash`)
    expect(trash.body.items).toHaveLength(0)
    expect((await f.devices.ben.post(`/api/ideas/${idea.id}/restore`)).status).toBe(404)
  })

  it('nach 30 Tagen ist es endgültig weg', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.kaethe], 'Alt')
    await f.devices.anna.delete(`/api/ideas/${idea.id}`)
    await ctx.db.execute(
      sql`update ideas set deleted_at = now() - interval '31 days' where id = ${idea.id}`,
    )
    expect((await f.devices.anna.get(`/api/ideas/${idea.id}`)).status).toBe(404)
    const { purgeExpired } = await import('../src/visibility/index.ts')
    const result = await purgeExpired(ctx.db)
    expect(result.trashed).toBe(1)
  })
})

describe('Veto', () => {
  it('rutscht ans Ende, bleibt sichtbar, trägt den Namen', async () => {
    const g = f.group.id
    const a = await addIdea(f.devices.anna, g, [f.ids.kaethe], 'Kaffeemühle')
    await addIdea(f.devices.anna, g, [f.ids.kaethe], 'Töpferkurs')
    const veto = await f.devices.mila.put<Idea>(`/api/ideas/${a.id}/veto`, {
      reason: 'already_has',
      note: 'Steht in der Küche',
    })
    expect(veto.status).toBe(200)
    expect(veto.body.vetoes[0]?.member.name).toBe('Mila')
    expect(veto.body.version).toBe(a.version)
    const list = await f.devices.ben.get<MemberIdeas>(`/api/members/${f.ids.kaethe}/ideas`)
    expect(list.body.ideas.map((i) => i.title)).toEqual(['Töpferkurs', 'Kaffeemühle'])
    // Zählt nicht als offene Idee.
    const group = await f.devices.ben.get<GroupDetail>(`/api/groups/${g}`)
    expect(group.body.members.find((m) => m.id === f.ids.kaethe)?.openIdeaCount).toBe(1)
  })

  it('kaufen nur nach Rückfrage; zurücknehmen nur wer es gesetzt hat', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.kaethe], 'Kaffeemühle')
    await f.devices.mila.put(`/api/ideas/${idea.id}/veto`, { reason: 'does_not_fit' })
    const ask = await f.devices.ben.put(`/api/ideas/${idea.id}/claim`)
    expect(ask.status).toBe(409)
    expect(code(ask)).toBe('idea_vetoed')
    const ok = await f.devices.ben.put(`/api/ideas/${idea.id}/claim`, { confirmVeto: true })
    expect(ok.status).toBe(200)
    expect((await f.devices.ben.delete(`/api/ideas/${idea.id}/veto`)).status).toBe(404)
    const removed = await f.devices.mila.delete<Idea>(`/api/ideas/${idea.id}/veto`)
    expect(removed.body.vetoes).toHaveLength(0)
  })
})

describe('Gekauft und verschenkt', () => {
  it('Kaufvermerk zeigt den Namen und ändert weder Version noch „zuletzt geändert“', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.kaethe], 'Teekanne')
    const res = await f.devices.mila.put<Idea>(`/api/ideas/${idea.id}/claim`)
    expect(res.body.claim).toMatchObject({
      isAnonymous: false,
      isMine: true,
      member: { name: 'Mila' },
    })
    expect(res.body.version).toBe(idea.version)
    expect(res.body.updatedAt).toBe(idea.updatedAt)
    expect(res.body.updatedBy.name).toBe('Anna')
    const seen = await f.devices.ben.get<Idea>(`/api/ideas/${idea.id}`)
    expect(seen.body.claim).toMatchObject({ isMine: false, member: { name: 'Mila' } })
  })

  it('zurücknehmen und verschenken nur, wer gekauft hat', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.kaethe], 'Teekanne')
    expect(code(await f.devices.mila.post(`/api/ideas/${idea.id}/given`))).toBe('not_claimed')
    await f.devices.mila.put(`/api/ideas/${idea.id}/claim`)
    expect(code(await f.devices.ben.delete(`/api/ideas/${idea.id}/claim`))).toBe('not_claimer')
    expect(code(await f.devices.ben.post(`/api/ideas/${idea.id}/given`))).toBe('not_claimer')
    const given = await f.devices.mila.post<Idea>(`/api/ideas/${idea.id}/given`)
    expect(given.status).toBe(200)
    expect(given.body.givenAt).not.toBeNull()
    const list = await f.devices.ben.get<MemberIdeas>(`/api/members/${f.ids.kaethe}/ideas`)
    expect(list.body.ideas).toHaveLength(0)
    expect(list.body.given.map((i) => i.title)).toEqual(['Teekanne'])
  })
})

describe('Vorlieben', () => {
  it('stehen getrennt von Ideen und lassen sich nicht kaufen', async () => {
    const res = await f.devices.anna.post<Idea>(`/api/groups/${f.group.id}/ideas`, {
      kind: 'preference',
      title: 'mag Lavendel',
      recipientIds: [f.ids.kaethe],
    })
    expect(res.status).toBe(201)
    const list = await f.devices.ben.get<MemberIdeas>(`/api/members/${f.ids.kaethe}/ideas`)
    expect(list.body.preferences.map((p) => p.title)).toEqual(['mag Lavendel'])
    expect(list.body.ideas).toHaveLength(0)
    expect((await f.devices.ben.put(`/api/ideas/${res.body.id}/claim`)).status).toBe(409)
  })
})

describe('Kommentare', () => {
  it('eigene lassen sich ändern und löschen, fremde nicht', async () => {
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.kaethe], 'Teekanne')
    const created = await f.devices.mila.post<{ id: string }>(`/api/ideas/${idea.id}/comments`, {
      text: 'Blau oder grün?',
    })
    expect(created.status).toBe(201)
    const cid = created.body.id
    expect((await f.devices.ben.patch(`/api/comments/${cid}`, { text: 'Rot!' })).status).toBe(403)
    const edited = await f.devices.mila.patch<{ editedAt: string | null }>(`/api/comments/${cid}`, {
      text: 'Blau!',
    })
    expect(edited.body.editedAt).not.toBeNull()
    const list = await f.devices.ben.get<CommentList>(`/api/ideas/${idea.id}/comments`)
    expect(list.body.items.map((c) => [c.member.name, c.text, c.isMine])).toEqual([
      ['Mila', 'Blau!', false],
    ])
    expect((await f.devices.ben.delete(`/api/comments/${cid}`)).status).toBe(403)
    expect((await f.devices.mila.delete(`/api/comments/${cid}`)).status).toBe(204)
    const after = await f.devices.ben.get<Idea>(`/api/ideas/${idea.id}`)
    expect(after.body.commentCount).toBe(0)
  })
})
