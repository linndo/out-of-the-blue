import { createRoute } from '@hono/zod-openapi'
import { Member, MemberIdeas, UpdateMemberBody } from '@psst/contract'
import { resolveViewerForMember } from '../access.ts'
import { releaseMember, secureMember } from '../accounts.ts'
import { getMember, removeMember, updateMember } from '../groups.ts'
import { notFound } from '../lib/problem.ts'
import { listMemberIdeas } from '../visibility/index.ts'
import { body, errors, IdParam, json, router } from './common.ts'

const tags = ['Personen']

export const memberRoutes = router()
  .openapi(
    createRoute({
      method: 'get',
      path: '/members/{id}/ideas',
      tags,
      summary: 'Ideen und Vorlieben für eine Person (eigenes Profil: 404)',
      request: { params: IdParam },
      responses: { 200: json(MemberIdeas, 'Einträge'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const memberId = c.req.valid('param').id
      const viewer = await resolveViewerForMember(db, c.var.userId, memberId)
      if (memberId === viewer.memberId) throw notFound()
      const lists = await listMemberIdeas(db, viewer, memberId)
      return c.json({ member: await getMember(db, viewer, memberId), ...lists }, 200)
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/members/{id}',
      tags,
      summary: 'Name oder Geburtstag ändern',
      request: { params: IdParam, body: body(UpdateMemberBody) },
      responses: { 200: json(Member, 'Person'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const memberId = c.req.valid('param').id
      const viewer = await resolveViewerForMember(db, c.var.userId, memberId)
      return c.json(await updateMember(db, viewer, memberId, c.req.valid('json')), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/members/{id}/secure',
      tags,
      summary: 'Eigenes Profil mit dem Konto sichern; andere Zugänge darauf enden',
      request: { params: IdParam },
      responses: { 200: json(Member, 'Person'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const memberId = c.req.valid('param').id
      const viewer = await resolveViewerForMember(db, c.var.userId, memberId)
      await secureMember(db, viewer, memberId)
      return c.json(await getMember(db, viewer, memberId), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/members/{id}/release',
      tags,
      summary: 'Gesichertes Profil wieder freigeben (organizer)',
      request: { params: IdParam },
      responses: { 200: json(Member, 'Person'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const memberId = c.req.valid('param').id
      const viewer = await resolveViewerForMember(db, c.var.userId, memberId)
      await releaseMember(db, viewer, memberId)
      return c.json(await getMember(db, viewer, memberId), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/members/{id}',
      tags,
      summary: 'Person entfernen (organizer)',
      request: { params: IdParam },
      responses: { 204: { description: 'Erledigt' }, ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const memberId = c.req.valid('param').id
      const viewer = await resolveViewerForMember(db, c.var.userId, memberId)
      await removeMember(db, viewer, memberId)
      return c.body(null, 204)
    },
  )
