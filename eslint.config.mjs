import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import ts from 'typescript-eslint';
import movement from './scripts/movement-lint.mjs';

function restrictCoreImports(directory, depth) {
  return {
    files: ['src/game/' + directory + '/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          regex: '^(\\.\\./){' + depth + ',}(types|utils)(/.*)?$',
          message: 'Use @core-types or @engine/utils for core imports.',
        }],
      }],
    },
  };
}

export default defineConfig(
  {
    files: ['src/game/**/*.ts'],
    extends: [js.configs.recommended, ...ts.configs.recommended, prettier],
    languageOptions: { ecmaVersion: 2020, globals: globals.browser },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'error',
      complexity: ['error', 10],
      'max-depth': ['error', 3],
      'max-lines-per-function': ['error', { max: 50, skipBlankLines: true, skipComments: true }],
      'no-restricted-imports': ['error', {
        paths: ['src/types', 'src/utils', '@types', '@coreTypes'],
        patterns: ['src/types/**', 'src/utils/**'],
      }],
    },
  },
  restrictCoreImports('moves', 2),
  restrictCoreImports('effectResolver', 4),
  {
    files: ['src/game/**/*.test.ts'],
    rules: { 'max-lines-per-function': 'off' },
  },
  {
    files: ['src/game/**/*.ts'],
    ignores: ['src/game/movement/**', 'src/game/test/**', 'src/game/**/*.test.ts'],
    plugins: { movement },
    rules: {
      'movement/no-direct-zone-writes': 'error',
      'movement/no-legacy-atom-imports': 'error',
    },
  },
);
