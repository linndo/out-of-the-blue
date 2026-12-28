import { OpenAPIHono } from '@hono/zod-openapi'
import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { PUBLIC_AUTH_PATHS } from './auth.ts'
import type { AppEnv, Deps } from './context.ts'
import { accessLog, apiHeaders, injectDeps, originCheck, requireUser } from './lib/middleware.ts'
import { ProblemError, problemResponse } from './lib/problem.ts'
import { rateLimit } from './lib/rate-limit.ts'
import { accountRoutes } from './routes/account.ts'
import { groupRoutes } from './routes/groups.ts'
import { ideaRoutes } from './routes/ideas.ts'
import { imageRoutes } from './routes/images.ts'
import { inviteRoutes } from './routes/invites.ts'
import { memberRoutes } from './routes/members.ts'
import { occasionRoutes } from './routes/occasions.ts'

export function createApp(deps: Deps) {
  const { env } = deps
  const app = new OpenAPIHono<AppEnv>()

  app.use('*', accessLog(env.accessLog))
  app.use('/api/*', apiHeaders, injectDeps(deps), originCheck(env.trustedOrigins))

  // Better Auth: nur Gast-Anmeldung und Sitzung. Die übrigen Endpunkte des
  // Plugins (Passwort, Adresse ändern, …) sind von außen nicht erreichbar.
  for (const [method, path] of PUBLIC_AUTH_PATHS) {
    app.on(method, path, (c) => deps.auth.handler(c.req.raw))
  }

  app.doc31('/api/openapi.json', {
    openapi: '3.1.0',
    info: { title: 'Psst API', version: '1.0.0' },
  })

  // Einladungscodes nicht durchprobieren lassen.
  app.use(
    '/api/invites/*',
    rateLimit({ limit: 60, windowMs: 15 * 60_000, enabled: env.rateLimits }),
  )

  // E-Mail-Codes: Versand und Raten je IP begrenzen (je Adresse: routes/account.ts).
  app.use(
    '/api/account/code',
    rateLimit({ limit: 10, windowMs: 15 * 60_000, enabled: env.rateLimits }),
  )
  app.use(
    '/api/account/sign-in',
    rateLimit({ limit: 20, windowMs: 15 * 60_000, enabled: env.rateLimits }),
  )

  // Hochladen und fremde Seiten abrufen kostet; je Gerät begrenzen.
  const perUser = (c: Context<AppEnv>) => c.var.userId
  const api = new OpenAPIHono<AppEnv>()
    .use('*', requireUser)
    .use(
      '/images',
      rateLimit({
        limit: 120,
        windowMs: 15 * 60_000,
        enabled: env.rateLimits,
        key: perUser,
      }),
    )
    .use(
      '/link-previews',
      rateLimit({
        limit: 60,
        windowMs: 15 * 60_000,
        enabled: env.rateLimits,
        key: perUser,
      }),
    )
    .route('/', accountRoutes(env.rateLimits))
    .route('/', groupRoutes)
    .route('/', inviteRoutes)
    .route('/', memberRoutes)
    .route('/', ideaRoutes)
    .route('/', imageRoutes)
    .route('/', occasionRoutes)

  const routes = app.route('/api', api)

  app.notFound((c) => problemResponse(c, 404, 'not_found'))
  app.onError((err, c) => {
    if (err instanceof ProblemError) return problemResponse(c, err.status, err.code, err.extra)
    if (err instanceof HTTPException) {
      if (err.status === 401) return problemResponse(c, 401, 'unauthenticated')
      if (err.status === 404) return problemResponse(c, 404, 'not_found')
      if (err.status < 500) return problemResponse(c, 400, 'bad_request')
    }
    // Nur Fehlerart und Postgres-Code protokollieren, nie Inhalte (Kernregel).
    const code = (err as { code?: string; cause?: { code?: string } }).cause?.code
    console.error(`Fehler: ${err.name}${code ? ` (${code})` : ''}`)
    return problemResponse(c, 500, 'internal')
  })

  return routes
}

export type AppType = ReturnType<typeof createApp>
