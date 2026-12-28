import { createRoute } from '@hono/zod-openapi'
import {
  ClaimBody,
  Comment,
  CommentBody,
  CommentList,
  Idea,
  UpdateIdeaBody,
  VersionConflict,
  VetoBody,
} from '@psst/contract'
import {
  addComment,
  claimIdea,
  deleteComment,
  deleteIdea,
  editComment,
  getIdea,
  listComments,
  markGiven,
  removeVeto,
  restoreIdea,
  setVeto,
  unclaimIdea,
  updateIdea,
} from '../visibility/index.ts'
import { body, errors, IdParam, json, router, todayOf } from './common.ts'

const tags = ['Ideen']

export const ideaRoutes = router()
  .openapi(
    createRoute({
      method: 'get',
      path: '/ideas/{id}',
      tags,
      summary: 'Eine Idee (verborgen = 404 wie nicht vorhanden)',
      request: { params: IdParam },
      responses: { 200: json(Idea, 'Idee'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await getIdea(db, c.var.userId, c.req.valid('param').id), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/ideas/{id}',
      tags,
      summary: 'Idee ändern (mit Versionsnummer)',
      request: { params: IdParam, body: body(UpdateIdeaBody) },
      responses: {
        200: json(Idea, 'Geänderte Idee'),
        ...errors,
        409: {
          content: { 'application/problem+json': { schema: VersionConflict } },
          description: 'Jemand hat inzwischen geändert; enthält die aktuelle Fassung',
        },
      },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(
        await updateIdea(db, c.var.userId, c.req.valid('param').id, c.req.valid('json')),
        200,
      )
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/ideas/{id}',
      tags,
      summary: 'In den Papierkorb legen',
      request: { params: IdParam },
      responses: { 200: json(Idea, 'Gelöschte Idee'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await deleteIdea(db, c.var.userId, c.req.valid('param').id), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/ideas/{id}/restore',
      tags,
      summary: 'Aus dem Papierkorb holen',
      request: { params: IdParam },
      responses: { 200: json(Idea, 'Wiederhergestellt'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await restoreIdea(db, c.var.userId, c.req.valid('param').id), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/ideas/{id}/veto',
      tags,
      summary: 'Eigenes Veto setzen oder ändern',
      request: { params: IdParam, body: body(VetoBody) },
      responses: { 200: json(Idea, 'Idee'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(
        await setVeto(db, c.var.userId, c.req.valid('param').id, c.req.valid('json')),
        200,
      )
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/ideas/{id}/veto',
      tags,
      summary: 'Eigenes Veto zurücknehmen',
      request: { params: IdParam },
      responses: { 200: json(Idea, 'Idee'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await removeVeto(db, c.var.userId, c.req.valid('param').id), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/ideas/{id}/claim',
      tags,
      summary: 'Kaufvermerk setzen (höchstens einer je Idee)',
      request: {
        params: IdParam,
        body: { content: { 'application/json': { schema: ClaimBody } }, required: false },
      },
      responses: { 200: json(Idea, 'Idee'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const { confirmVeto } = c.req.valid('json')
      return c.json(
        await claimIdea(db, c.var.userId, c.req.valid('param').id, {
          confirmVeto,
          today: todayOf(c),
        }),
        200,
      )
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/ideas/{id}/claim',
      tags,
      summary: 'Eigenen Kaufvermerk zurücknehmen',
      request: { params: IdParam },
      responses: { 200: json(Idea, 'Idee'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await unclaimIdea(db, c.var.userId, c.req.valid('param').id), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/ideas/{id}/given',
      tags,
      summary: 'Als verschenkt markieren (nur wer gekauft hat)',
      request: { params: IdParam },
      responses: { 200: json(Idea, 'Idee'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await markGiven(db, c.var.userId, c.req.valid('param').id), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/ideas/{id}/comments',
      tags,
      summary: 'Kommentare zur Idee',
      request: { params: IdParam },
      responses: { 200: json(CommentList, 'Kommentare'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json({ items: await listComments(db, c.var.userId, c.req.valid('param').id) }, 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/ideas/{id}/comments',
      tags,
      summary: 'Kommentar schreiben',
      request: { params: IdParam, body: body(CommentBody) },
      responses: { 201: json(Comment, 'Kommentar'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const { text } = c.req.valid('json')
      return c.json(await addComment(db, c.var.userId, c.req.valid('param').id, text), 201)
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/comments/{id}',
      tags,
      summary: 'Eigenen Kommentar ändern',
      request: { params: IdParam, body: body(CommentBody) },
      responses: { 200: json(Comment, 'Kommentar'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const { text } = c.req.valid('json')
      return c.json(await editComment(db, c.var.userId, c.req.valid('param').id, text), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/comments/{id}',
      tags,
      summary: 'Eigenen Kommentar löschen',
      request: { params: IdParam },
      responses: { 204: { description: 'Erledigt' }, ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      await deleteComment(db, c.var.userId, c.req.valid('param').id)
      return c.body(null, 204)
    },
  )
