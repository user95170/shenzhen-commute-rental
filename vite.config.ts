import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: process.env.GITHUB_ACTIONS ? '/shenzhen-commute-rental/' : '/',
  server: {
    port: 4173,
    strictPort: false,
  },
});
