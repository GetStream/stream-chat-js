import { defineConfig } from 'eslint/config';
import { base, generated, ignores } from '@stream-io/js-config/eslint';
import { jsdoc } from '@stream-io/js-config/eslint/jsdoc';

export default defineConfig(
  ignores,
  {
    ignores: ['.claude', 'src/@types', '*.{js,ts}'],
  },
  {
    // Only the SDK sources, the build/codegen scripts, the Vite/Vitest configs and the docs snippets
    // are linted. Other files ESLint picks up by default (the `.js` unit tests, `scripts/*.mjs`, the
    // dev extension) match no rules, so `lint-staged` can still pass them to `eslint` without an
    // "ignored file" warning.
    name: 'stream-chat/base',
    files: [
      'src/**/*.{js,ts}',
      'scripts/**/*.mts',
      'vite.config.mts',
      'vitest.config.mts',
      'test/docs-snippets/**/*.{ts,mts}',
    ],
    extends: [base, generated(['src/gen/**/*.ts'])],
    rules: {
      'arrow-body-style': 'error',
      'default-case': 'error',
      'require-await': 'error',
      '@typescript-eslint/no-empty-function': 'warn',
      '@typescript-eslint/no-non-null-assertion': 'error',
      // TODO(js-config): shadowed names need hand renames (24 in src, 14 in docs snippets that
      // mirror the published docs), 38 violations
      '@typescript-eslint/no-shadow': 'off',
      'import-x/no-extraneous-dependencies': [
        'error',
        {
          devDependencies: true, // TODO: set to false once React is in the dependencies (not devDependencies)
          optionalDependencies: false,
          peerDependencies: false,
        },
      ],
    },
  },
  jsdoc({
    files: ['src/**/*.{js,ts}', 'scripts/**/*.mts'],
    ignores: ['src/gen/**'],
  }),
);
