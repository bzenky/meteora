import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 10_000,
    setupFiles: ['tests/setup.ts'],
    exclude: [...configDefaults.exclude, '.claude/**'],
    coverage: { reporter: ['text', 'html'] },
  },
});
