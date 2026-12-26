import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import { shellNavigations } from './src/shared/returnPath'

export default defineConfig(({ command, mode, isPreview }) => ({
  plugins: [
    react(),
    tailwindcss(),
    basicSsl(),
    command === 'build' &&
      mode === 'production' &&
      !isPreview &&
      VitePWA({
        injectRegister: false,
        registerType: 'prompt',
        manifest: {
          id: '/',
          scope: '/',
          start_url: '/',
          name: 'WhoPayWho',
          short_name: 'WhoPayWho',
          display: 'standalone',
          background_color: '#f8f4ff',
          theme_color: '#692ece',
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
        workbox: {
          globPatterns: [
            'index.html',
            'assets/*.{js,css,woff,woff2}',
            'icons/*.{png,svg}',
            'manifest.webmanifest',
          ],
          navigateFallback: '/index.html',
          navigateFallbackAllowlist: shellNavigations,
          importScripts: ['/update-worker.js'],
          clientsClaim: true,
          cleanupOutdatedCaches: true,
        },
      }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: true,
    proxy: {
      '^/(api/|groups(/|$))': {
        target: 'https://localhost:7086',
        // Only the local ASP.NET development certificate is self-signed.
        secure: false,
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
}))
