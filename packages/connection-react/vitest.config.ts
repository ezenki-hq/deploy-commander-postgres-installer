import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { dedupe: ['react', 'react-dom'] },
  test: { exclude: ['**/node_modules/**', '**/dist/**'] },
});
