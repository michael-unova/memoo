import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        globIgnores: ['**/heic-*.js', '**/utif-*.js'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        name: 'Memoo',
        short_name: 'Memoo',
        description: 'Have fun and live before you die.',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#1B1F2A',
        theme_color: '#1B1F2A',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('heic-to')) return 'heic';
          if (id.includes('utif2') || id.includes('pako')) return 'utif';
          if (id.includes('@firebase/firestore') || id.includes('firebase/firestore')) return 'fb-firestore';
          if (id.includes('@firebase/database') || id.includes('firebase/database')) return 'fb-database';
          if (id.includes('@firebase/storage') || id.includes('firebase/storage')) return 'fb-storage';
          if (id.includes('@firebase/messaging') || id.includes('firebase/messaging') || id.includes('@firebase/installations')) return 'fb-messaging';
          if (id.includes('@firebase/auth') || id.includes('firebase/auth')) return 'fb-auth';
          if (id.includes('@firebase/functions') || id.includes('firebase/functions')) return 'fb-functions';
          if (id.includes('@firebase') || id.includes('/firebase/')) return 'fb-core';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler') || id.includes('react-router')) return 'react';
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
} as Parameters<typeof defineConfig>[0]);
