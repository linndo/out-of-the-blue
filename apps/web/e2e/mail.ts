// Liest Anmeldecodes, die die API im Test in eine Datei schreibt (MAIL_FILE).
import { existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const MAIL_FILE = join(tmpdir(), 'psst-e2e-mails.jsonl')

/** Alle Codes für eine Adresse, der neueste zuletzt. */
export function codesFor(email: string): string[] {
  if (!existsSync(MAIL_FILE)) return []
  return readFileSync(MAIL_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { to: string; text: string })
    .filter((mail) => mail.to === email)
    .map((mail) => mail.text.match(/\b\d{6}\b/)?.[0] ?? '')
}
