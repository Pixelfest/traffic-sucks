import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

// Simulation code must stay deterministic and renderer-free (docs/adr/0002, docs/adr/0003).
const simFiles = ['src/sim/**/*.ts', 'src/plugins/*/sim/**/*.ts', 'src/scenarios/**/*.ts'];

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: simFiles,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['three', 'three/*'], message: 'Simulation code must not depend on Three.js.' },
            { group: ['preact', 'preact/*', 'i18next'], message: 'Simulation code must not depend on UI.' },
            {
              group: ['**/render/**', '**/ui/**'],
              message: 'Simulation code must not import render or UI code.',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded Rng so Attempts stay reproducible.' },
        { object: 'Date', property: 'now', message: 'Use simulation time, not wall-clock time.' },
        { object: 'performance', property: 'now', message: 'Use simulation time, not wall-clock time.' },
      ],
    },
  },
  {
    // The worker shell paces ticks in real time; the simulation itself never reads the clock.
    files: ['src/sim/worker.ts'],
    rules: { 'no-restricted-properties': 'off' },
  },
);
