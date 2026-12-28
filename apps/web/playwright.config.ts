import { defineConfig, devices } from '@playwright/test'
import { MAIL_FILE } from './e2e/mail.ts'

// Eigene Ports und eigene Datenbank (psst_e2e), damit die Tests neben
// „pnpm dev“ laufen und keine Daten der Entwicklung berühren.
const API_PORT = 3100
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
  webServer: [
    {
      command: 'node src/index.ts',
      cwd: '../api',
      url: `http://localhost:${API_PORT}/api/openapi.json`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        NODE_ENV: 'development',
        PORT: String(API_PORT),
        DATABASE_URL: E2E_DATABASE_URL,
        PUBLIC_URL: WEB_URL,
        RATE_LIMITS: 'off',
        MAIL_FILE,
      },
    },
    {
      // Gebauter Stand, damit der Service Worker (Symbol, ohne Netz) mitläuft.
      // Eigener Ordner und --bypass-lock: Ein laufendes „pnpm preview“ (dist,
      // Port 4173) bleibt unberührt, Vite verweigert sonst den zweiten Server.
      command:
        'pnpm exec vite build --outDir dist-e2e && pnpm exec vite preview --outDir dist-e2e --bypass-lock',
      url: WEB_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { WEB_PORT: String(WEB_PORT), API_URL: `http://localhost:${API_PORT}` },
    },
  ],
})
