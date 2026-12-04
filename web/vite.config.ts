import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: '..', // one .env at the repo root
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Same origin in dev, so the httpOnly JWT cookie works without CORS.
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
