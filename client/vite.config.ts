import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: true,
  },
  build: {
    // Produce a clean dist/ output that nginx can serve directly
    outDir: 'dist',
    emptyOutDir: true,
  },
});
