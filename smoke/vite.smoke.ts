import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Smoke pages only: Firestore is replaced by an in-memory fake with seeded data.
export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [react()],
  resolve: { alias: { 'firebase/firestore': fileURLToPath(new URL('./fakeFirestore.ts', import.meta.url)), 'firebase/storage': fileURLToPath(new URL('./fakeStorage.ts', import.meta.url)) } },
  define: { 'import.meta.env.VITE_FIREBASE_API_KEY': '"x"', 'import.meta.env.VITE_FIREBASE_PROJECT_ID': '"demo"' },
  server: { port: 5181 },
  optimizeDeps: { entries: ['smoke/app.html'] },
});
