export default [{
  files: ['server.js', 'build.js', 'open-kernel.js', 'aletheia-api.js', 'tests/**/*.cjs'],
  languageOptions: { ecmaVersion: 'latest' },
  rules: {
    'no-dupe-args': 'error',
    'no-dupe-keys': 'error',
    'no-duplicate-case': 'error',
    'no-func-assign': 'error',
    'no-self-assign': 'error',
    'no-unreachable': 'error',
    'no-unsafe-finally': 'error',
    'use-isnan': 'error',
    'valid-typeof': 'error',
  },
}];
