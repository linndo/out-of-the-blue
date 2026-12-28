// Ein Gerät mit eigener Gast-Sitzung, wie ein Browser mit Cookies.
import { ORIGIN, type TestApp } from './app.ts'

export type ApiResponse<T = unknown> = {
  status: number
  body: T
  text: string
  headers: Headers
  /** Rohe Antwort, z. B. für Bilder. */
  bytes: Uint8Array
}

class RawBody {
  readonly data: Uint8Array
  readonly contentType: string
  constructor(data: Uint8Array, contentType: string) {
    this.data = data
    this.contentType = contentType
  }
}

export class Device {
  readonly app: TestApp
  private cookies = new Map<string, string>()

  constructor(app: TestApp) {
    this.app = app
  }

  static async signedIn(app: TestApp): Promise<Device> {
    const device = new Device(app)
    const res = await device.request('POST', '/api/auth/sign-in/anonymous', {})
    if (res.status !== 200)
      throw new Error(`Gast-Anmeldung fehlgeschlagen: ${res.status} ${res.text}`)
    return device
  }

  async request<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ): Promise<ApiResponse<T>> {
    const headers: Record<string, string> = { origin: ORIGIN, ...extraHeaders }
    if (this.cookies.size > 0) {
      headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    }
    let payload: string | ArrayBuffer | undefined
    if (body instanceof RawBody) {
      headers['content-type'] = body.contentType
      payload = body.data.slice().buffer as ArrayBuffer
    } else if (body !== undefined) {
      headers['content-type'] = 'application/json'
      payload = JSON.stringify(body)
    }
    const res = await this.app.request(path, {
      method,
      headers,
      ...(payload !== undefined ? { body: payload } : {}),
    })
    for (const cookie of res.headers.getSetCookie()) {
      const [pair = ''] = cookie.split(';')
      const index = pair.indexOf('=')
      const name = pair.slice(0, index).trim()
      const value = pair.slice(index + 1).trim()
      if (!value || /max-age=0/i.test(cookie)) this.cookies.delete(name)
      else this.cookies.set(name, value)
    }
    const bytes = new Uint8Array(await res.arrayBuffer())
    const text = new TextDecoder().decode(bytes)
    let parsed: unknown = null
    if (text && (res.headers.get('content-type') ?? '').includes('json')) parsed = JSON.parse(text)
    return { status: res.status, body: parsed as T, text, headers: res.headers, bytes }
  }

  /** Lädt Rohdaten hoch (Bilder). */
  async upload<T = unknown>(path: string, data: Uint8Array, contentType = 'image/jpeg') {
    return this.request<T>('POST', path, new RawBody(data, contentType))
  }

  get = <T = unknown>(path: string) => this.request<T>('GET', path)
  post = <T = unknown>(path: string, body?: unknown) => this.request<T>('POST', path, body ?? {})
  put = <T = unknown>(path: string, body?: unknown) => this.request<T>('PUT', path, body ?? {})
  patch = <T = unknown>(path: string, body: unknown) => this.request<T>('PATCH', path, body)
  delete = <T = unknown>(path: string) => this.request<T>('DELETE', path)
}
