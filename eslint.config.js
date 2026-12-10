import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['archive/', 'assets/', 'dist/', 'labs/results/', '.venv/', '.history/'] },
  js.configs.recommended,
  { files: ['client/**', 'labs/pages/**'], languageOptions: { globals: globals.browser } },
  {
    files: ['server/**', 'api/**', 'scripts/**', 'test/**', 'labs/scripts/**', 'labs/test/**', '*.js'],
    languageOptions: { globals: globals.node },
  },
  { files: ['shared/**', 'labs/specs/**'], languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  { rules: { 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }] } },
];
