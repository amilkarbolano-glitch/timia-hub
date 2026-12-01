import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  const isGHPages = process.env.GITHUB_PAGES === 'true';
  // GitHub Pages es un solo sitio por repositorio, así que las ramas que no son
  // develop se publican en una subcarpeta del mismo sitio. De ahí que la base
  // sea configurable: con GH_PAGES_BASE=/timia-hub/integracion/ el build sale
  // enlazado a esa subcarpeta y la SPA enruta bien desde ahí.
  const base = process.env.GH_PAGES_BASE || (isGHPages ? '/timia-hub/' : '/');
  return {
    base,
    plugins: [react(), tailwindcss()],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY || ''),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      // Desarrollo local: npm run dev + npm run api:dev → /api va al backend
      proxy: { '/api': { target: process.env.API_PROXY ?? 'http://localhost:8000', changeOrigin: true } },
    },
    preview: {
      proxy: { '/api': { target: process.env.API_PROXY ?? 'http://localhost:8000', changeOrigin: true } },
    },
  };
});
