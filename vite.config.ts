import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'client',
  // GitHub Pages serves the project under /<repo>/ (set by the Pages workflow).
  base: process.env.VITE_BASE || '/',
  envDir: '..', // read the project-root .env (only VITE_* vars reach the browser)
  plugins: [react()],
  server: {
    port: 5173,
    fs: { allow: ['..'] },
    proxy: { '/api': 'http://localhost:3001' },
  },
  build: { outDir: '../dist/client', emptyOutDir: true },
});
