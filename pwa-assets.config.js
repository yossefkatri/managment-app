import { defineConfig } from '@vite-pwa/assets-generator/config'

// Generates the PWA icons in public/ from the wallet icon: `npm run generate-pwa-assets`.
// Only the manifest icons are generated; public/apple-touch-icon.png is kept as is.
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    transparent: { sizes: [192, 512], padding: 0 },
    // Maskable icons may be cropped to a circle, so keep the wallet inside the safe zone on the brand green
    maskable: { sizes: [512], padding: 0.15, resizeOptions: { background: '#1baf7a' } },
    apple: { sizes: [] },
  },
  images: ['public/favicon.svg'],
})
