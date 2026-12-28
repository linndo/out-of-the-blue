// Versand der Anmeldecodes. Ein Anbieter ist noch nicht gewählt (Entscheidung
// 69): Hier kommt später eine weitere Umsetzung von `Mailer` dazu.
import { appendFile } from 'node:fs/promises'
import { ui } from '@psst/contract/de'
import type { Env } from './env.ts'

export type Mail = { to: string; subject: string; text: string }

export type Mailer = {
  /** Wirft, wenn die E-Mail nicht angenommen wurde. */
  send(mail: Mail): Promise<void>
}

export function loginCodeMail(to: string, code: string): Mail {
  return { to, subject: ui.mail.subject(code), text: ui.mail.text(code) }
}

/**
 * Nur Entwicklung: Der Betreff samt Code landet im Terminal, ohne Adresse. Mit
 * MAIL_FILE zusätzlich als JSON-Zeile in einer Datei (für die e2e-Tests).
 */
function developmentMailer(file: string | null): Mailer {
  return {
    async send(mail) {
      console.log(`\n  E-Mail (nur Entwicklung, nicht verschickt): ${mail.subject}\n`)
      if (file) await appendFile(file, `${JSON.stringify(mail)}\n`)
    },
  }
}

/** Im Betrieb gibt es ohne Anbieter keinen Versand; Codes nie protokollieren. */
export function createMailer(env: Env): Mailer | null {
  return env.nodeEnv === 'development' ? developmentMailer(env.mailFile) : null
}
