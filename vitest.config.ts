import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 10_000,
    exclude: [...configDefaults.exclude, '.claude/**'],
    coverage: { reporter: ['text', 'html'] },
  },
});
