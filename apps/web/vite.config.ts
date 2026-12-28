import { ui } from '@psst/contract/de'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Backend unter /api auf derselben Herkunft: Vite leitet in der Entwicklung weiter,
// im Betrieb übernimmt das Caddy.
const apiTarget = process.env.API_URL ?? 'http://localhost:3000'
const port = Number(process.env.WEB_PORT ?? 5173)

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Symbol auf dem Startbildschirm (Spezifikation 6). Der Service Worker hält
    // nur die App selbst vor, nie Antworten von /api: Daten sind „no-store“,
    // Bilder privat. Ohne Netz öffnet die App mit dem gemerkten Stand.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      manifest: {
        name: ui.appName,
        short_name: ui.appName,
        description: ui.appDescription,
        lang: 'de',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#C2255C',
        background_color: '#FBEEF3',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      workbox: {
        cacheId: 'psst-shell',
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // Neue Fassung übernimmt sofort, auch schon beim ersten Öffnen.
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  server: {
    port,
    strictPort: true,
    proxy: { '/api': { target: apiTarget, changeOrigin: false } },
  },
  preview: {
    port,
    strictPort: true,
    proxy: { '/api': { target: apiTarget, changeOrigin: false } },
  },
  build: { sourcemap: true },
})
