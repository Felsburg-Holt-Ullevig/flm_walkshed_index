// Checks Markdown documentation conventions: standard headers, relative links,
// the documentation index, decision records and the design briefs index.
// With DOCS_CHECK_BASE set to a Git ref, it also checks that accepted decision
// records and requirement IDs are unchanged relative to that ref.
// The conventions are described in docs/README.md.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import {
  checkDecisionUnchanged,
  checkRequirementIds,
  checkTree,
  parseIgnores,
} from './docs-check/checks.mjs';

const git = (/** @type {string[]} */ args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });

const tracked = new Set(git(['ls-files', '-z']).split('\0').filter(Boolean));
/** @type {Map<string, string>} */
const markdown = new Map();
for (const path of [...tracked].filter((p) => p.endsWith('.md')).sort()) {
  try {
    markdown.set(path, readFileSync(path, 'utf8').replace(/\r\n/g, '\n'));
  } catch {
    // A tracked file deleted in the working tree is not checked.
    tracked.delete(path);
  }
}

const findings = checkTree(markdown, tracked);

const base = process.env.DOCS_CHECK_BASE ?? '';
if (base === '') {
  console.log('Base-branch checks skipped: DOCS_CHECK_BASE is not set.');
} else {
  /** @param {string} path */
  const atBase = (path) => {
    try {
      return git(['show', `${base}:${path}`]).replace(/\r\n/g, '\n');
    } catch {
      return null;
    }
  };
  for (const [path, text] of markdown) {
    if (!/^docs\/decisions\/\d{4}-.*\.md$/.test(path)) continue;
    if (parseIgnores(path, text).ignored.has('decision-unchanged')) continue;
    const before = atBase(path);
    if (before !== null) findings.push(...checkDecisionUnchanged(path, before, text));
  }
  const requirements = 'docs/requirements.md';
  const before = atBase(requirements);
  const now = markdown.get(requirements);
  if (before !== null && now !== undefined) {
    findings.push(...checkRequirementIds(requirements, before, now));
  }
}

for (const f of findings) console.log(`${f.file}:${f.line}: [${f.check}] ${f.message}`);
if (findings.length > 0) {
  console.log(
    `\n${findings.length} documentation finding(s). See docs/README.md for the conventions.`,
  );
  process.exit(1);
}
console.log(`Documentation conventions: ${markdown.size} Markdown files checked, no findings.`);
