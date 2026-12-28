import { execFileSync, spawnSync } from 'node:child_process';

// The Python suite invokes the shared allocation code through Node.
const sharedFiles = new Set([
  'scripts/allocate-experiment.mjs',
  'src/domain/allocation.ts',
  '.node-version',
  '.npmrc',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
]);
const dependencyKeys = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
  'engines',
  'packageManager',
  'pnpm',
];
function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function needsPipeline(base) {
  // Manual dispatch, a new branch, or a missing comparison commit should run all checks.
  if (!base || !/^[\da-f]{40}$/i.test(base) || /^0+$/.test(base)) return true;
  const comparison = spawnSync('git', ['cat-file', '-e', `${base}^{commit}`]);
  if (comparison.error) throw comparison.error;
  if (comparison.status !== 0) return true;

  const paths = git(['diff', '--name-only', '-z', '--no-renames', base, 'HEAD']).split('\0');
  return hasPipelineInputChange(paths, (revision) =>
    JSON.parse(git(['show', `${revision === 'base' ? base : 'HEAD'}:package.json`])),
  );
}

export function hasPipelineInputChange(paths, readManifest) {
  if (
    paths.some(
      (path) =>
        sharedFiles.has(path) ||
        path.startsWith('patches/') ||
        ((path.startsWith('pipeline/') || path.startsWith('contracts/')) && !path.endsWith('.md')),
    )
  ) {
    return true;
  }
  if (!paths.includes('package.json')) return false;
  const before = readManifest('base');
  const after = readManifest('head');
  return dependencyKeys.some((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}

if (import.meta.main) process.stdout.write(String(needsPipeline(process.argv[2])));
