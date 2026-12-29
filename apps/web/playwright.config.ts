import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import { MAIL_FILE } from './e2e/mail.ts'

// Eigene Ports und eigene Datenbank (psst_e2e), damit die Tests neben
// „pnpm dev“ laufen und keine Daten der Entwicklung berühren.
const WEB_PORT = 5174
const WEB_URL = `http://localhost:${WEB_PORT}`
const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? 'postgres://psst:psst@localhost:5433/psst_e2e'

export default defineConfig({
  testDir: './e2e',
  // Die Aktualisierung alle 30 Sekunden wird echt abgewartet.
  timeout: 180_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: WEB_URL,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Gebauter Stand, damit der Service Worker (Symbol, ohne Netz) mitläuft,
    // ausgeliefert von der API wie bei „pnpm server“.
    command: 'pnpm exec vite build --outDir dist-e2e && node ../api/src/index.ts',
    url: WEB_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
    env: {
      NODE_ENV: 'development',
      PORT: String(WEB_PORT),
      WEB_DIR: join(import.meta.dirname, 'dist-e2e'),
      DATABASE_URL: E2E_DATABASE_URL,
      PUBLIC_URL: WEB_URL,
      RATE_LIMITS: 'off',
      MAIL_FILE,
    },
  },
})
