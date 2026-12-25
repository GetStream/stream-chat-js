import base from '@stream-io/js-config/prettier';

/** @type {import('prettier').Config} */
export default {
  ...base,
  printWidth: 90,
  jsxSingleQuote: true,
  // Plain `.js` files (unit tests, the dev extension) have always been indented with tabs.
  overrides: [{ files: '*.js', options: { useTabs: true } }],
};
