import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { anonymous } from 'better-auth/plugins/anonymous'
import { emailOTP } from 'better-auth/plugins/email-otp'
import { mergeAccess } from './accounts.ts'
import { account, session, user, verification } from './db/auth-schema.ts'
import type { Db } from './db/client.ts'
import type { Env } from './env.ts'

const ONE_YEAR = 60 * 60 * 24 * 365
const ONE_DAY = 60 * 60 * 24

/** Nur das braucht die App direkt; alles andere läuft über /api/account. */
export const PUBLIC_AUTH_PATHS = [
  ['POST', '/api/auth/sign-in/anonymous'],
  ['GET', '/api/auth/get-session'],
] as const

export function createAuth(db: Db, env: Env) {
  const secure = new URL(env.publicUrl).protocol === 'https:'
  return betterAuth({
    appName: 'Psst',
    baseURL: env.publicUrl,
    basePath: '/api/auth',
    secret: env.authSecret,
    trustedOrigins: env.trustedOrigins,
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: { user, session, account, verification },
    }),
    session: {
      // Gilt ein Jahr ab der letzten Nutzung: Bei Nutzung nach mehr als einem
      // Tag verlängert Better Auth die Sitzung wieder auf ein Jahr.
      expiresIn: ONE_YEAR,
      updateAge: ONE_DAY,
    },
    rateLimit: { enabled: env.rateLimits },
    advanced: {
      database: { generateId: 'uuid' },
      // Browser trennen Cookies nicht nach Port. Mit demselben Namen würden sich
      // „pnpm server“ und „pnpm lan“ auf einem PC gegenseitig abmelden.
      cookiePrefix: env.nodeEnv === 'production' ? 'psst' : 'better-auth',
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure },
    },
    plugins: [
      anonymous({
        // Läuft bei jeder Anmeldung eines Gasts, auch an einem Konto, das es
        // schon gibt. Danach löscht Better Auth den Gast samt Zugängen.
        onLinkAccount: ({ anonymousUser, newUser }) =>
          mergeAccess(db, anonymousUser.user.id, newUser.user.id),
      }),
      emailOTP({
        otpLength: 6,
        expiresIn: 10 * 60,
        allowedAttempts: 3,
        storeOTP: 'hashed',
        // Verschickt wird in routes/account.ts: Better Auth würde Fehler beim
        // Versand verschlucken und samt Adresse protokollieren.
        sendVerificationOTP: async () => {
          throw new Error('Versand nur über /api/account/code')
        },
      }),
    ],
  })
}

export type Auth = ReturnType<typeof createAuth>
