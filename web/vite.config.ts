import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { env } from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

// Same origin in dev and in the demo (vite preview), so the httpOnly JWT cookie works without CORS.
const proxy = { '/api': env.API_PROXY_TARGET ?? 'http://localhost:3000' };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: '..', // one .env at the repo root
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { proxy },
  preview: { proxy },
});
