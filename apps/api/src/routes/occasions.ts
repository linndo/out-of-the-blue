import { createRoute } from '@hono/zod-openapi'
import {
  CreateOccasionBody,
  DrawBody,
  ExclusionsBody,
  MyDraw,
  Occasion,
  OccasionList,
  UpdateOccasionBody,
} from '@psst/contract'
import { resolveViewer } from '../access.ts'
import {
  createOccasion,
  deleteOccasion,
  drawRound,
  getMyDraw,
  getOccasion,
  listOccasions,
  openMyDraw,
  setExclusions,
  updateOccasion,
} from '../visibility/index.ts'
import { body, errors, IdParam, json, router, todayOf } from './common.ts'

const tags = ['Anlässe']

export const occasionRoutes = router()
  .openapi(
    createRoute({
      method: 'get',
      path: '/groups/{id}/occasions',
      tags,
      summary: 'Terminliste: kommende Anlässe und Geburtstage (eigene fehlen)',
      request: { params: IdParam },
      responses: { 200: json(OccasionList, 'Anlässe'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const viewer = await resolveViewer(db, c.var.userId, c.req.valid('param').id)
      return c.json(await listOccasions(db, viewer, todayOf(c)), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/groups/{id}/occasions',
      tags,
      summary: 'Anlass oder Wichtelrunde anlegen',
      request: { params: IdParam, body: body(CreateOccasionBody) },
      responses: { 201: json(Occasion, 'Neuer Anlass'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const viewer = await resolveViewer(db, c.var.userId, c.req.valid('param').id)
      return c.json(await createOccasion(db, viewer, c.req.valid('json'), todayOf(c)), 201)
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/occasions/{id}',
      tags,
      summary: 'Ein Anlass (gefeiert = 404 wie nicht vorhanden)',
      request: { params: IdParam },
      responses: { 200: json(Occasion, 'Anlass'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await getOccasion(db, c.var.userId, c.req.valid('param').id, todayOf(c)), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/occasions/{id}',
      tags,
      summary: 'Anlass ändern',
      request: { params: IdParam, body: body(UpdateOccasionBody) },
      responses: { 200: json(Occasion, 'Anlass'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const { id } = c.req.valid('param')
      return c.json(
        await updateOccasion(db, c.var.userId, id, c.req.valid('json'), todayOf(c)),
        200,
      )
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/occasions/{id}',
      tags,
      summary: 'Anlass löschen (zugeordnete Ideen bleiben)',
      request: { params: IdParam },
      responses: { 204: { description: 'Erledigt' }, ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      await deleteOccasion(db, c.var.userId, c.req.valid('param').id)
      return c.body(null, 204)
    },
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/occasions/{id}/exclusions',
      tags,
      summary: 'Ausschlüsse festlegen (422, wenn es nicht aufgeht)',
      request: { params: IdParam, body: body(ExclusionsBody) },
      responses: { 200: json(Occasion, 'Wichtelrunde'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const { id } = c.req.valid('param')
      const { exclusions } = c.req.valid('json')
      return c.json(await setExclusions(db, c.var.userId, id, exclusions, todayOf(c)), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/occasions/{id}/draw',
      tags,
      summary: 'Auslosen; neu auslosen nur die Gründung. Enthält kein Los.',
      request: {
        params: IdParam,
        body: { content: { 'application/json': { schema: DrawBody } }, required: false },
      },
      responses: { 200: json(Occasion, 'Wichtelrunde'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      const { id } = c.req.valid('param')
      return c.json(await drawRound(db, c.var.userId, id, c.req.valid('json'), todayOf(c)), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/occasions/{id}/my-draw',
      tags,
      summary: 'Das eigene Los (ohne Los: 404)',
      request: { params: IdParam },
      responses: { 200: json(MyDraw, 'Eigenes Los'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await getMyDraw(db, c.var.userId, c.req.valid('param').id), 200)
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/occasions/{id}/my-draw/open',
      tags,
      summary: 'Eigenes Päckchen geöffnet',
      request: { params: IdParam },
      responses: { 200: json(MyDraw, 'Eigenes Los'), ...errors },
    }),
    async (c) => {
      const { db } = c.var.deps
      return c.json(await openMyDraw(db, c.var.userId, c.req.valid('param').id), 200)
    },
  )
