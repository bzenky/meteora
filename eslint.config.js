import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: ['dist/**', 'node_modules/**', '.claude/**', 'docs/vendor/**'],
  },
  {
    files: ['docs/**/*.js'],
    languageOptions: {
      globals: { document: 'readonly', navigator: 'readonly', setTimeout: 'readonly', window: 'readonly', IntersectionObserver: 'readonly' },
    },
  },
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
);
