// Typisierter Hono-Client. Vom Backend kommen nur Typen (Spezifikation 10).
import type { AppType } from '@psst/api/app'
import type { Problem } from '@psst/contract'
import { problems, ui } from '@psst/contract/de'
import { type ClientResponse, hc, type parseResponse } from 'hono/client'

type ProblemBody = Problem & Record<string, unknown>

export class ApiError extends Error {
  readonly status: number
  readonly problem: ProblemBody | null

  constructor(status: number, problem: ProblemBody | null) {
    super(problem?.detail ?? `HTTP ${status}`)
    this.status = status
    this.problem = problem
  }

  get code(): string {
    return this.problem?.code ?? (this.status === 0 ? 'offline' : 'internal')
  }

  /** Deutscher Text, der sagt, was zu tun ist. */
  get userMessage(): string {
    if (this.status === 0) return ui.common.offline
    return this.problem?.detail ?? problems.internal.detail
  }
}

/** Text für einen beliebigen Fehler; was nicht vom Backend kommt, gilt als „kein Netz“. */
export const errorText = (err: unknown) =>
  err instanceof ApiError ? err.userMessage : ui.common.offline

let signingIn: Promise<void> | null = null

/** Gast-Anmeldung im Hintergrund (Better Auth, Plugin anonymous). */
export function signInAnonymous(): Promise<void> {
  signingIn ??= fetch('/api/auth/sign-in/anonymous', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
    credentials: 'same-origin',
  })
    .then((res) => {
      if (!res.ok) throw new ApiError(res.status, null)
    })
    .finally(() => {
      signingIn = null
    })
  return signingIn
}

/** Beim Start: Sitzung prüfen (verlängert sie auch) oder neu anlegen. */
export async function ensureSession(): Promise<void> {
  const res = await fetch('/api/auth/get-session', { credentials: 'same-origin' })
  const data = res.ok ? ((await res.json()) as { user?: unknown } | null) : null
  if (!data?.user) await signInAnonymous()
}

export const fetchWithSession: typeof fetch = async (input, init) => {
  const options: RequestInit = { ...init, credentials: 'same-origin' }
  let res: Response
  try {
    res = await fetch(input, options)
    if (res.status === 401) {
      await signInAnonymous()
      res = await fetch(input, options)
    }
  } catch {
    throw new ApiError(0, null)
  }
  return res
}

export const client = hc<AppType>('/', { fetch: fetchWithSession })
export const api = client.api

type Parsed<T extends ClientResponse<unknown>> = Awaited<ReturnType<typeof parseResponse<T>>>

/** Fehlerantwort als ApiError mit Problem (RFC 9457), falls eines dabei ist. */
async function toApiError(res: { status: number; json: () => Promise<unknown> }) {
  try {
    return new ApiError(res.status, (await res.json()) as ProblemBody)
  } catch {
    return new ApiError(res.status, null)
  }
}

/** Wartet auf die Antwort; Fehler werden zu ApiError mit Problem (RFC 9457). */
export async function unwrap<T extends ClientResponse<unknown>>(
  request: T | Promise<T>,
): Promise<Parsed<T>> {
  const res = await request
  if (res.ok) {
    if (res.status === 204) return undefined as Parsed<T>
    return (await res.json()) as Parsed<T>
  }
  throw await toApiError(res)
}

/** Wie unwrap, für Anfragen ohne typisierten Client (z. B. Bilder hochladen). */
export async function unwrapRaw<T>(res: Response): Promise<T> {
  if (res.ok) return (await res.json()) as T
  throw await toApiError(res)
}
