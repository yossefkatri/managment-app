import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the app from /managment-app/ (also used by `vite preview`); the dev server stays on /
  base: command === 'build' || isPreview ? '/managment-app/' : '/',
  plugins: [
    react(),
    // Installable app: web manifest + a service worker that precaches the build output.
    // Google sign-in and Drive requests are never cached, so sync always hits the network.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      // The globPatterns below already precache everything in public/, so don't add the icons a second time
      includeManifestIcons: false,
      manifest: {
        name: 'מעקב הכנסות והוצאות',
        short_name: 'תקציב',
        description: 'מעקב אישי אחרי הכנסות, הוצאות ותנועות קבועות, עם סנכרון ל-Google Drive',
        lang: 'he',
        dir: 'rtl',
        display: 'standalone',
        // Dark page background, so the bars and launch screen blend in; index.html switches
        // the bars to the light background when the phone is in light mode
        theme_color: '#1c1b1e',
        background_color: '#1c1b1e',
        start_url: './',
        scope: './',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
  resolve: {
    // Tamagui is built on React Native primitives; on the web they come from react-native-web
    alias: { 'react-native': 'react-native-web' },
  },
  define: {
    'process.env.TAMAGUI_TARGET': JSON.stringify('web'),
  },
}))
