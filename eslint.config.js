import js from '@eslint/js';
import eslintReact from '@eslint-react/eslint-plugin';
import { configs as importConfigs } from 'eslint-plugin-import-x';
import reactHooks from 'eslint-plugin-react-hooks';
import prettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import cielPlugin from './scripts/eslint-ciel-rules.js';

export default [
  {
    ignores: [
      'build/**',
      'demo/**',
      'switcher.js',
      'theme.js',
      'vite.config.js',
      'android/**',
      'deploy/app-portal/**',
      'taste/**',
    ],
  },
  js.configs.recommended,
  eslintReact.configs.recommended,
  importConfigs['flat/recommended'],
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        ...globals.browser,
        ...globals.es2021,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      ciel: cielPlugin,
    },
    settings: {
      'import-x/resolver': {
        node: {
          extensions: ['.js', '.jsx', '.json'],
        },
      },
    },
    rules: {
      'no-prototype-builtins': 'off',
      'import-x/no-unresolved': [
        'warn',
        {
          ignore: ['\\.svg', 'virtual:'],
        },
      ],
      '@eslint-react/set-state-in-effect': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'off',
      '@eslint-react/no-array-index-key': 'off',
      '@eslint-react/exhaustive-deps': [
        'warn',
        { additionalHooks: '(useCatchCallback|useAsyncTask)$' },
      ],
      'ciel/no-banned-palette-or-fonts': 'error',
      'ciel/no-unscoped-hover': 'error',
      'ciel/no-mobile-flicker-apis': 'error',
      'ciel/no-digit-strip-number': 'error',
    },
  },
  {
    files: [
      'src/common/components/**/*.{js,jsx}',
      'src/main/**/*.{js,jsx}',
      'src/other/**/*.{js,jsx}',
      'src/reports/**/*.{js,jsx}',
      'src/settings/**/*.{js,jsx}',
      'src/login/**/*.{js,jsx}',
    ],
    rules: {
      'ciel/no-hardcoded-hex': 'error',
    },
  },
  {
    files: ['src/map/**/*.{js,jsx}'],
    rules: {
      'ciel/no-map-raster-invert': 'error',
    },
  },
  {
    files: [
      'src/common/components/ActivityRibbon.jsx',
      'src/other/ReplayPage.jsx',
      'src/other/replay/**/*.{js,jsx}',
    ],
    rules: {
      'ciel/no-scrubber-min-stub': 'error',
    },
  },
  {
    files: ['scripts/**/*.{js,mjs}'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'ciel/no-banned-palette-or-fonts': 'off',
    },
  },
  prettierRecommended,
];
