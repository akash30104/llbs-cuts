import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['node_modules/**', 'vendor-repos/**', 'dist/**', 'dist-electron/**', 'release/**'],
  },
});
