import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

const base = process.env.VITE_BASE_PATH || '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg', 'assets/**/*', 'wasm/**/*', 'voices/**/*'],
      manifest: {
        name: 'AudioScribe — Local Neural Audiobook Studio',
        short_name: 'AudioScribe',
        description: 'Convert English & Bengali PDFs into expressive audiobooks (M4B & MP3) 100% locally on your device.',
        theme_color: '#141210',
        background_color: '#FAF7F2',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          {
            src: 'icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 45 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,webp,wasm,mjs,bin}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/(huggingface\.co|cdn-lfs[^/]*\.hf\.co)\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'audioscribe-hf-models-v1',
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src')
    }
  },
  worker: {
    format: 'es'
  },
  optimizeDeps: {
    exclude: ['kokoro-js', '@huggingface/transformers']
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 3500
  }
});
