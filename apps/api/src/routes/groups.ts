import { createRoute } from '@hono/zod-openapi'
import {
  CreateGroupBody,
  CreateIdeaBody,
  CreateMemberBody,
  GroupDetail,
  GroupSummary,
  Idea,
  LIMITS,
  Member,
  Trash,
  UpdateGroupBody,
} from '@psst/contract'
import { z } from 'zod'
import { resolveViewer } from '../access.ts'
import {
  createGroup,
  createMember,
  deleteGroup,
  getGroupDetail,
  leaveGroup,
  listGroups,
  renewInviteCode,
  updateGroup,
} from '../groups.ts'
import { createIdea, groupStoragePrefix, listTrash } from '../visibility/index.ts'
import { body, errors, IdParam, json, router, todayOf } from './common.ts'

const tags = ['Gruppen']

export const groupRoutes = router()
  .openapi(
    createRoute({
      method: 'get',
      path: '/groups',
      tags,
      summary: 'Gruppen dieses Geräts',
      responses: { 200: json(z.array(GroupSummary), 'Gruppen'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await listGroups(db, c.var.userId), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/groups',
      tags,
      summary: 'Gruppe gründen',
      request: { body: body(CreateGroupBody) },
      responses: { 201: json(GroupDetail, 'Neue Gruppe'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const groupId = await createGroup(db, c.var.userId, c.req.valid('json'), todayOf(c))
      const viewer = await resolveViewer(db, c.var.userId, groupId)
      return c.json(await getGroupDetail(db, viewer, todayOf(c)), 201)
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/groups/{id}',
      tags,
      summary: 'Gruppe mit Personen',
      request: { params: IdParam },
      responses: { 200: json(GroupDetail, 'Gruppe'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const viewer = await resolveViewer(db, c.var.userId, c.req.valid('param').id)
      return c.json(await getGroupDetail(db, viewer, todayOf(c)), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/groups/{id}',
      tags,
      summary: 'Name, Farbe, „Weiter sammeln“ oder „Archivieren“',
      request: { params: IdParam, body: body(UpdateGroupBody) },
      responses: { 200: json(GroupDetail, 'Gruppe'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const viewer = await resolveViewer(db, c.var.userId, c.req.valid('param').id)
      await updateGroup(db, viewer, c.req.valid('json'))
      const updated = await resolveViewer(db, c.var.userId, viewer.groupId)
      return c.json(await getGroupDetail(db, updated, todayOf(c)), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/groups/{id}',
      tags,
      summary: 'Gruppe löschen (organizer)',
      request: { params: IdParam },
      responses: { 204: { description: 'Erledigt' }, ...errors },
    }),
    async (c) => {
      const { db, storage } = c.var.deps
      const viewer = await resolveViewer(db, c.var.userId, c.req.valid('param').id)
      await deleteGroup(db, viewer)
      await storage.deletePrefix(groupStoragePrefix(viewer.groupId))
      return c.body(null, 204)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/groups/{id}/invite-code',
      tags,
      summary: 'Einladungscode erneuern (organizer)',
      request: { params: IdParam },
      responses: { 200: json(z.object({ inviteCode: z.string() }), 'Neuer Code'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const viewer = await resolveViewer(db, c.var.userId, c.req.valid('param').id)
      return c.json({ inviteCode: await renewInviteCode(db, viewer) }, 200)
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/groups/{id}/access',
      tags,
      summary: 'Gruppe auf diesem Gerät verlassen',
      request: { params: IdParam },
      responses: { 204: { description: 'Erledigt' }, ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const viewer = await resolveViewer(db, c.var.userId, c.req.valid('param').id)
      await leaveGroup(db, viewer)
      return c.body(null, 204)
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/groups/{id}/trash',
      tags,
      summary: 'Papierkorb',
      request: { params: IdParam },
      responses: { 200: json(Trash, 'Gelöschte Einträge'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const viewer = await resolveViewer(db, c.var.userId, c.req.valid('param').id)
      return c.json({ items: await listTrash(db, viewer), retentionDays: LIMITS.trashDays }, 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/groups/{id}/members',
      tags,
      summary: 'Person anlegen (auch ohne Gerät)',
      request: { params: IdParam, body: body(CreateMemberBody) },
      responses: { 201: json(Member, 'Neue Person'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const viewer = await resolveViewer(db, c.var.userId, c.req.valid('param').id)
      return c.json(await createMember(db, viewer, c.req.valid('json'), todayOf(c)), 201)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/groups/{id}/ideas',
      tags,
      summary: 'Idee oder Vorliebe anlegen',
      request: { params: IdParam, body: body(CreateIdeaBody) },
      responses: {
        200: json(Idea, 'Gab es schon (gleiche Geräte-ID)'),
        201: json(Idea, 'Neuer Eintrag'),
        ...errors,
      },
    }),
    async (c) => {
      const { db } = c.var.deps
      const viewer = await resolveViewer(db, c.var.userId, c.req.valid('param').id)
      const { idea, created } = await createIdea(db, viewer, c.req.valid('json'))
      return created ? c.json(idea, 201) : c.json(idea, 200)
    },
  )
