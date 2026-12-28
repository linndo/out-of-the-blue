import { createRoute } from '@hono/zod-openapi'
import { Account, Problem, RequestCodeBody, SignInBody } from '@psst/contract'
import type { Context } from 'hono'
import { accountEmail, deleteAccount } from '../accounts.ts'
import type { AppEnv } from '../context.ts'
import { conflict, forbidden, ProblemError, unprocessable } from '../lib/problem.ts'
import { createLimiter } from '../lib/rate-limit.ts'
import { loginCodeMail } from '../mailer.ts'
import { body, errors, json, router } from './common.ts'

const tags = ['Konto']
const MINUTE = 60_000

/** Übernimmt die Sitzungs-Cookies von Better Auth in die Antwort. */
function forwardCookies(c: Context<AppEnv>, headers: Headers) {
  for (const cookie of headers.getSetCookie()) c.header('Set-Cookie', cookie, { append: true })
}

const isGuest = async (c: Context<AppEnv>) =>
  (await accountEmail(c.var.deps.db, c.var.userId)) === null

export function accountRoutes(limitsEnabled: boolean) {
  // Zusätzlich zur Grenze je IP (app.ts): je Adresse, damit niemand ein fremdes
  // Postfach füllt oder Codes über viele Anschlüsse durchprobiert.
  const perAddress = [
    createLimiter({ limit: 5, windowMs: 15 * MINUTE, enabled: limitsEnabled }),
    createLimiter({ limit: 20, windowMs: 24 * 60 * MINUTE, enabled: limitsEnabled }),
  ]

  return router()
    .openapi(
      createRoute({
        method: 'get',
        path: '/account',
        tags,
        summary: 'Konto dieses Geräts (Gast: Adresse ist null)',
        responses: { 200: json(Account, 'Konto'), ...errors },
      }),
      async (c) => c.json({ email: await accountEmail(c.var.deps.db, c.var.userId) }, 200),
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/account/code',
        tags,
        summary: 'Anmeldecode per E-Mail schicken',
        description: 'Antwortet gleich, ob es zu der Adresse schon ein Konto gibt oder nicht.',
        request: { body: body(RequestCodeBody) },
        responses: {
          204: { description: 'Verschickt' },
          ...errors,
          503: {
            content: { 'application/problem+json': { schema: Problem } },
            description: 'Versand geht gerade nicht',
          },
        },
      }),
      async (c) => {
        const { auth, mailer } = c.var.deps
        const { email } = c.req.valid('json')
        if (!(await isGuest(c))) throw conflict('already_signed_in')
        if (!mailer) throw new ProblemError(503, 'mail_unavailable')
        for (const limiter of perAddress) limiter.hit(c, email)
        const code = await auth.api.createVerificationOTP({ body: { email, type: 'sign-in' } })
        try {
          await mailer.send(loginCodeMail(email, code))
        } catch (err) {
          // Nur die Fehlerart: Meldungen des Anbieters können die Adresse enthalten.
          console.error(`E-Mail-Versand fehlgeschlagen: ${(err as Error).name}`)
          throw new ProblemError(503, 'mail_unavailable')
        }
        return c.body(null, 204)
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/account/sign-in',
        tags,
        summary: 'Mit dem Code anmelden; Zugänge des Gasts gehen auf das Konto über',
        request: { body: body(SignInBody) },
        responses: { 200: json(Account, 'Konto'), ...errors },
      }),
      async (c) => {
        const { auth } = c.var.deps
        const { email, code } = c.req.valid('json')
        if (!(await isGuest(c))) throw conflict('already_signed_in')
        try {
          const { headers } = await auth.api.signInEmailOTP({
            body: { email, otp: code },
            headers: c.req.raw.headers,
            returnHeaders: true,
          })
          forwardCookies(c, headers)
        } catch (err) {
          const reason = (err as { body?: { code?: string } }).body?.code
          if (reason === 'INVALID_OTP') throw unprocessable('code_invalid')
          if (reason === 'OTP_EXPIRED' || reason === 'TOO_MANY_ATTEMPTS') {
            throw unprocessable('code_expired')
          }
          throw err
        }
        return c.json({ email }, 200)
      },
    )
    .openapi(
      createRoute({
        method: 'delete',
        path: '/account/session',
        tags,
        summary: 'Dieses Gerät abmelden (nur mit Konto)',
        responses: { 204: { description: 'Abgemeldet' }, ...errors },
      }),
      async (c) => {
        // Ein Gast käme nie wieder an seine Gruppen.
        if (await isGuest(c)) throw forbidden('account_required')
        const { headers } = await c.var.deps.auth.api.signOut({
          headers: c.req.raw.headers,
          returnHeaders: true,
        })
        forwardCookies(c, headers)
        return c.body(null, 204)
      },
    )
    .openapi(
      createRoute({
        method: 'delete',
        path: '/account',
        tags,
        summary: 'Konto löschen: Adresse weg, Profile frei, dieses Gerät wird wieder Gast',
        responses: { 204: { description: 'Gelöscht' }, ...errors },
      }),
      async (c) => {
        await deleteAccount(c.var.deps.db, c.var.userId, c.var.sessionId)
        return c.body(null, 204)
      },
    )
}
