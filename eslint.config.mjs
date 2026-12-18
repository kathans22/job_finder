import js from '@eslint/js'
import ts from 'typescript-eslint'
import globals from 'globals'

export default [
  { ignores: ['**/node_modules/**','**/dist/**'] },
  {
    files: ['**/*.mjs'],
    languageOptions: { globals: globals.node },
    rules: js.configs.recommended.rules
  },
  ...ts.configs.recommended.map(config => ({ ...config, files: ['**/*.ts','**/*.tsx'] })),
  {
    files: ['**/*.ts','**/*.tsx'],
    rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] }
  }
]
