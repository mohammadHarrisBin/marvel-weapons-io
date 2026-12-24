import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Per-process allow-list for preview hostnames (comma-separated).
const envHosts =
  (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS ?? '';
const extraAllowedHosts = envHosts
  .split(',')
  .map((h) => h.trim())
  .filter(Boolean);

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: extraAllowedHosts,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: extraAllowedHosts,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
});
