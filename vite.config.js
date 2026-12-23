import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Relative paths, so the same build works at https://kokkivihko.ohjelma.app/ and at the old
// https://kokkivihko.app/ and https://veli-mikko.github.io/recipe-book/ addresses.
const base = './';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Kokkivihko',
        short_name: 'Kokkivihko',
        description: 'Oma reseptikokoelma · Your own recipe collection',
        lang: 'fi',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#f4f8fd',
        theme_color: '#ffffff',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Lets you "Share" a web page to this app on Android.
        share_target: {
          action: base,
          method: 'GET',
          params: { title: 'share_title', text: 'share_text', url: 'share_url' },
        },
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        // Google sign-in goes to the server (worker/index.js), not to the app's saved page.
        // The privacy notice is a page of its own.
        navigateFallbackDenylist: [/^\/api\//, /\/tietosuoja/],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
  },
});
