import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'

export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    css: false,
  },
  plugins: [
    tailwindcss(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      // injectManifest (plutôt que generateSW) — nécessaire pour du code custom dans le
      // service worker (notifications push) : generateSW ne laisse aucun point d'extension.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      includeAssets: ['logo.svg', 'icons/*.png'],
      manifest: {
        name: 'Amanii',
        short_name: 'Amanii',
        description: 'Téléconseil sage-femme',
        theme_color: '#ab1d79',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      injectManifest: {
        // Le precache/skipWaiting/clientsClaim/runtime caching vivent maintenant dans
        // src/sw.ts (repris à l'identique depuis la config workbox précédente).
        injectionPoint: 'self.__WB_MANIFEST',
      },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
})
