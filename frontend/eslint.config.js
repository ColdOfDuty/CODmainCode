import js from '@eslint/js'
import vue from 'eslint-plugin-vue'
import globals from 'globals'

export default [
  { ignores: ['dist/'] },
  js.configs.recommended,
  ...vue.configs['flat/essential'],
  {
    files: ['src/**/*.{js,vue}'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['vite.config.js','tests/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['tests/browser.mjs'],
    languageOptions: { globals: {document:'readonly',window:'readonly'} },
  },
]
