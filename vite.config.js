import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the app from /managment-app/ (also used by `vite preview`); the dev server stays on /
  base: command === 'build' || isPreview ? '/managment-app/' : '/',
  plugins: [react()],
  resolve: {
    // Tamagui is built on React Native primitives; on the web they come from react-native-web
    alias: { 'react-native': 'react-native-web' },
  },
  define: {
    'process.env.TAMAGUI_TARGET': JSON.stringify('web'),
  },
}))
