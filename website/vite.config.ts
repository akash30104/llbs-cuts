import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative base works cleanly on GitHub Pages (/llbs-cuts/) and custom domains (/)
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
