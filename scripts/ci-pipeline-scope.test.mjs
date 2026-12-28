import { expect, it } from 'vitest';
import { hasPipelineInputChange } from './ci-pipeline-scope.mjs';

it('skips the Python suite for web, CI wiring, and documentation changes', () => {
  expect(
    hasPipelineInputChange([
      'src/ui/search/PlaceSearch.tsx',
      'vite.config.ts',
      '.github/workflows/ci.yml',
      'tests/dev-search/search.spec.ts',
      'pipeline/README.md',
    ]),
  ).toBe(false);
});

it.each([
  'pipeline/src/flm_pipeline/graph.py',
  'pipeline/requirements-win-py312.lock.txt',
  'contracts/network-package/v1/manifest.schema.json',
  'scripts/allocate-experiment.mjs',
  'src/domain/allocation.ts',
  'pnpm-lock.yaml',
  '.node-version',
])('runs the Python suite when %s changes', (path) => {
  expect(hasPipelineInputChange([path])).toBe(true);
});

it('distinguishes manifest dependency changes from new web test scripts', () => {
  const changed = (before, after) =>
    hasPipelineInputChange(['package.json'], (revision) => (revision === 'base' ? before : after));
  expect(changed({ scripts: {} }, { scripts: { 'test:dev-search': 'playwright test' } })).toBe(
    false,
  );
  expect(changed({ dependencies: { ajv: '8.0.0' } }, { dependencies: { ajv: '8.20.0' } })).toBe(
    true,
  );
  expect(changed({ packageManager: 'pnpm@11.0.0' }, { packageManager: 'pnpm@11.25.0' })).toBe(true);
});
