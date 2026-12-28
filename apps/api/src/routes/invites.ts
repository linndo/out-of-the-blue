import { createRoute } from '@hono/zod-openapi'
import { InviteInfo, JoinBody, JoinResult } from '@psst/contract'
import { getInvite, joinGroup } from '../groups.ts'
import { body, CodeParam, errors, json, router, todayOf } from './common.ts'

const tags = ['Einladungen']

export const inviteRoutes = router()
  .openapi(
    createRoute({
      method: 'get',
      path: '/invites/{code}',
      tags,
      summary: 'Gruppenname, Modus und Personen zum Code',
      request: { params: CodeParam },
      responses: { 200: json(InviteInfo, 'Einladung'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await getInvite(db, c.var.userId, c.req.valid('param').code), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/invites/{code}/join',
      tags,
      summary: 'Profil wählen oder neu anlegen',
      request: { params: CodeParam, body: body(JoinBody) },
      responses: { 200: json(JoinResult, 'Zugang'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const result = await joinGroup(
        db,
        c.var.userId,
        c.req.valid('param').code,
        c.req.valid('json'),
        todayOf(c),
      )
      return c.json(result, 200)
    },
  )
