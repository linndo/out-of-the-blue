import { OpenAPIHono, z } from '@hono/zod-openapi'
import { berlinToday, InviteCode, Problem } from '@psst/contract'
import type { Context } from 'hono'
import type { AppEnv } from '../context.ts'
import { problemResponse } from '../lib/problem.ts'

export const IdParam = z.object({ id: z.uuid() })

/** Heutiger Kalendertag in Berlin, nach der Uhr der App (Tests stellen sie). */
export const todayOf = (c: Context<AppEnv>) => berlinToday(c.var.deps.clock())
export const CodeParam = z.object({ code: InviteCode })

export function json<T extends z.ZodType>(schema: T, description: string) {
  return { content: { 'application/json': { schema } }, description } as const
}

export function body<T extends z.ZodType>(schema: T) {
  return { content: { 'application/json': { schema } }, required: true } as const
}

const problem = (description: string) =>
  ({ content: { 'application/problem+json': { schema: Problem } }, description }) as const

/** Fehlerantworten, die jeder Endpunkt haben kann (RFC 9457). */
export const errors = {
  400: problem('Ungültige Eingabe'),
  401: problem('Keine Sitzung'),
  403: problem('Nicht erlaubt'),
  404: problem('Nicht gefunden oder verborgen'),
  409: problem('Konflikt'),
  422: problem('Eingabe passt nicht'),
  429: problem('Zu viele Anfragen'),
} as const

export function router() {
  return new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const fields = result.error.issues.map((i) => i.path.join('.')).filter(Boolean)
        return problemResponse(c, 400, 'bad_request', { fields })
      }
    },
  })
}
