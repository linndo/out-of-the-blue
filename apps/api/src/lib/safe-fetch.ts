// Abruf fremder Seiten für die Link-Vorschau (Spezifikation Abschnitt 6).
//
// - nur http und https, keine Zugangsdaten in der Adresse, übliche Ports
// - jede aufgelöste IP-Adresse muss öffentlich sein; die Verbindung geht genau
//   zu der geprüften Adresse (kein zweites Nachschlagen, kein DNS-Rebinding)
// - höchstens drei Weiterleitungen, jede wird wie die erste Adresse geprüft
// - fünf Sekunden insgesamt, Größengrenze auch nach dem Entpacken
import { lookup as dnsLookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import type { LookupFunction } from 'node:net'
import { BlockList, isIP } from 'node:net'
import type { Readable } from 'node:stream'
import zlib from 'node:zlib'

/** Adresse ist nicht erlaubt (intern, falsches Protokoll, falscher Port). */
export class FetchBlocked extends Error {
  override name = 'FetchBlocked'
}

/** Abruf hat nicht geklappt (Netz, Status, Größe, Zeit). Kein Fehler für Nutzer. */
export class FetchFailed extends Error {
  override name = 'FetchFailed'
}

export type ResolvedAddress = { address: string; family: 4 | 6 }

export type FetchPolicy = {
  lookup: (hostname: string) => Promise<ResolvedAddress[]>
  isPublicAddress: (address: string) => boolean
  /** Erlaubte Ports; null erlaubt alle (nur für Tests). */
  ports: ReadonlySet<string> | null
  timeoutMs: number
  maxRedirects: number
}

export type FetchResult = {
  url: string
  contentType: string
  body: Buffer
}

const USER_AGENT = 'Mozilla/5.0 (compatible; PsstLinkPreview/1.0)'

// ---------- Welche Adressen öffentlich sind ----------

const blocked4 = new BlockList()
for (const [net, prefix] of [
  ['0.0.0.0', 8], // „dieses Netz“
  ['10.0.0.0', 8], // privat
  ['100.64.0.0', 10], // Carrier-Grade-NAT
  ['127.0.0.0', 8], // Loopback
  ['169.254.0.0', 16], // Link-local, Cloud-Metadaten
  ['172.16.0.0', 12], // privat
  ['192.0.0.0', 24], // IETF
  ['192.0.2.0', 24], // Dokumentation
  ['192.88.99.0', 24], // 6to4-Relay
  ['192.168.0.0', 16], // privat
  ['198.18.0.0', 15], // Benchmark
  ['198.51.100.0', 24], // Dokumentation
  ['203.0.113.0', 24], // Dokumentation
  ['224.0.0.0', 4], // Multicast
  ['240.0.0.0', 4], // reserviert, Broadcast
] as const) {
  blocked4.addSubnet(net, prefix, 'ipv4')
}

// IPv6: nur globale Unicast-Adressen (2000::/3) ohne Sonderbereiche.
// Damit fallen auch ::1, ::ffff:a.b.c.d, fc00::/7, fe80::/10 und ff00::/8 weg.
const global6 = new BlockList()
global6.addSubnet('2000::', 3, 'ipv6')
const blocked6 = new BlockList()
for (const [net, prefix] of [
  ['2001::', 23], // Teredo, Benchmark, ORCHID
  ['2001:db8::', 32], // Dokumentation
  ['2002::', 16], // 6to4 (enthält IPv4-Adressen)
  ['3fff::', 20], // Dokumentation
] as const) {
  blocked6.addSubnet(net, prefix, 'ipv6')
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !blocked4.check(address, 'ipv4')
  if (family === 6) return global6.check(address, 'ipv6') && !blocked6.check(address, 'ipv6')
  return false
}

export const defaultPolicy: FetchPolicy = {
  lookup: async (hostname) =>
    (await dnsLookup(hostname, { all: true, verbatim: true })).map((a) => ({
      address: a.address,
      family: a.family === 6 ? 6 : 4,
    })),
  isPublicAddress,
  ports: new Set(['', '80', '443', '8080', '8443']),
  timeoutMs: 5_000,
  maxRedirects: 3,
}

// ---------- Abruf ----------

function checkUrl(raw: string, policy: FetchPolicy): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new FetchBlocked('Ungültige Adresse')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new FetchBlocked('Protokoll')
  if (url.username || url.password) throw new FetchBlocked('Zugangsdaten')
  if (policy.ports && !policy.ports.has(url.port)) throw new FetchBlocked('Port')
  return url
}

/** Hostname ohne die eckigen Klammern von IPv6-Adressen. */
const bareHost = (url: URL) => url.hostname.replace(/^\[(.*)\]$/, '$1')

async function resolvePublic(host: string, policy: FetchPolicy): Promise<ResolvedAddress> {
  let addresses: ResolvedAddress[]
  if (isIP(host)) {
    addresses = [{ address: host, family: isIP(host) === 6 ? 6 : 4 }]
  } else {
    try {
      addresses = await policy.lookup(host)
    } catch {
      throw new FetchFailed('Name nicht auflösbar')
    }
  }
  if (addresses.length === 0) throw new FetchFailed('Name nicht auflösbar')
  // Streng: Zeigt auch nur eine Adresse ins Innere, wird nichts abgerufen.
  if (addresses.some((a) => !policy.isPublicAddress(a.address))) {
    throw new FetchBlocked('Interne Adresse')
  }
  return addresses[0] as ResolvedAddress
}

function request(
  url: URL,
  pinned: ResolvedAddress,
  accept: string,
  signal: AbortSignal,
): Promise<http.IncomingMessage> {
  const host = bareHost(url)
  // Verbindet zur geprüften Adresse, egal was ein erneutes Nachschlagen ergäbe.
  const lookup: LookupFunction = (_hostname, options, callback) => {
    if (options.all) callback(null, [{ address: pinned.address, family: pinned.family }])
    else callback(null, pinned.address, pinned.family)
  }
  const options: https.RequestOptions = {
    protocol: url.protocol,
    host,
    port: url.port || undefined,
    path: `${url.pathname}${url.search}`,
    method: 'GET',
    headers: {
      'user-agent': USER_AGENT,
      accept,
      'accept-language': 'de-DE,de;q=0.9,en;q=0.6',
      'accept-encoding': 'gzip, deflate, br',
    },
    lookup,
    agent: false,
    signal,
    ...(url.protocol === 'https:' && !isIP(host) ? { servername: host } : {}),
  }
  const client = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = client.request(options, resolve)
    req.on('error', (err) => reject(new FetchFailed(err.name)))
    req.end()
  })
}

function decoded(res: http.IncomingMessage): Readable {
  switch ((res.headers['content-encoding'] ?? '').trim().toLowerCase()) {
    case 'gzip':
    case 'x-gzip':
      return res.pipe(zlib.createGunzip())
    case 'deflate':
      return res.pipe(zlib.createInflate())
    case 'br':
      return res.pipe(zlib.createBrotliDecompress())
    default:
      return res
  }
}

async function readBody(res: http.IncomingMessage, maxBytes: number): Promise<Buffer> {
  const length = Number(res.headers['content-length'])
  if (Number.isFinite(length) && length > maxBytes) {
    res.destroy()
    throw new FetchFailed('Zu groß')
  }
  const chunks: Buffer[] = []
  let total = 0
  try {
    for await (const chunk of decoded(res)) {
      total += (chunk as Buffer).length
      if (total > maxBytes) {
        res.destroy()
        throw new FetchFailed('Zu groß')
      }
      chunks.push(chunk as Buffer)
    }
  } catch (err) {
    if (err instanceof FetchFailed) throw err
    throw new FetchFailed('Abgebrochen')
  }
  return Buffer.concat(chunks)
}

export async function safeFetch(
  raw: string,
  opts: { maxBytes: number; accept: string },
  policy: FetchPolicy = defaultPolicy,
): Promise<FetchResult> {
  const signal = AbortSignal.timeout(policy.timeoutMs)
  let url = checkUrl(raw, policy)
  for (let redirects = 0; ; redirects++) {
    const pinned = await resolvePublic(bareHost(url), policy)
    const res = await request(url, pinned, opts.accept, signal)
    const status = res.statusCode ?? 0
    if ([301, 302, 303, 307, 308].includes(status)) {
      res.destroy()
      const location = res.headers.location
      if (!location || redirects >= policy.maxRedirects) throw new FetchFailed('Weiterleitung')
      let next: string
      try {
        next = new URL(location, url).href
      } catch {
        throw new FetchFailed('Weiterleitung')
      }
      url = checkUrl(next, policy)
      continue
    }
    if (status < 200 || status >= 300) {
      res.destroy()
      throw new FetchFailed(`Status ${status}`)
    }
    const body = await readBody(res, opts.maxBytes)
    return { url: url.href, contentType: res.headers['content-type'] ?? '', body }
  }
}
