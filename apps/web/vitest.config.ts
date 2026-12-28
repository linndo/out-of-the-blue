import { defineConfig } from 'vitest/config'

// Nur Unit-Tests; e2e/ gehört Playwright.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'] },
})
