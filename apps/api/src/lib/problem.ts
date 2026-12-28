import type { ProblemCode } from '@psst/contract'
import { problems } from '@psst/contract/de'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** Fehler, der als application/problem+json (RFC 9457) beantwortet wird. */
export class ProblemError extends Error {
  readonly status: ContentfulStatusCode
  readonly code: ProblemCode
  readonly extra: Record<string, unknown> | undefined

  constructor(status: ContentfulStatusCode, code: ProblemCode, extra?: Record<string, unknown>) {
    super(code)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

export function problemBody(status: number, code: ProblemCode, extra?: Record<string, unknown>) {
  const text = problems[code]
  return {
    type: `/problems/${code.replaceAll('_', '-')}`,
    title: text.title,
    status,
    detail: text.detail,
    code,
    ...extra,
  }
}

export function problemResponse(
  c: Context,
  status: ContentfulStatusCode,
  code: ProblemCode,
  extra?: Record<string, unknown>,
) {
  c.header('Content-Type', 'application/problem+json')
  return c.body(JSON.stringify(problemBody(status, code, extra)), status)
}

/**
 * Einheitliches 404. Verborgenes und Nichtvorhandenes antworten damit
 * byte-gleich (Kernregel).
 */
export const notFound = () => new ProblemError(404, 'not_found')
export const forbidden = (code: ProblemCode = 'forbidden') => new ProblemError(403, code)
export const conflict = (code: ProblemCode, extra?: Record<string, unknown>) =>
  new ProblemError(409, code, extra)
export const unprocessable = (code: ProblemCode) => new ProblemError(422, code)
