import { describe, expect, it } from 'vitest';
import {
  anchors,
  checkBriefs,
  checkDecisions,
  checkDecisionUnchanged,
  checkHeader,
  checkIndex,
  checkLinks,
  checkRequirementIds,
  checkTree,
  links,
  needsHeader,
  parseIgnores,
  slugify,
  statusValue,
} from './checks.mjs';

const header = (status = 'Current') =>
  `# Title\n\nPurpose: Says what it is for.\nStatus: ${status}\nRead when: Doing a thing.\n\nBody.\n`;

/** @param {Record<string, string>} files */
const tree = (files) => ({
  markdown: new Map(Object.entries(files)),
  tracked: new Set(Object.keys(files)),
});

describe('needsHeader', () => {
  it('exempts decision records, agent files, root README and templates', () => {
    expect(needsHeader('docs/decisions/0001-x.md')).toBe(false);
    expect(needsHeader('src/ui/AGENTS.md')).toBe(false);
    expect(needsHeader('CLAUDE.md')).toBe(false);
    expect(needsHeader('README.md')).toBe(false);
    expect(needsHeader('.github/pull_request_template.md')).toBe(false);
    expect(needsHeader('pipeline/routing-reference-spec.md')).toBe(false);
    expect(needsHeader('docs/validation.md')).toBe(true);
    expect(needsHeader('pipeline/README.md')).toBe(true);
  });
});

describe('headers', () => {
  it('accepts a complete header with a detailed status', () => {
    expect(checkHeader('a.md', header('Current. Accepted for experiments.'), new Set())).toEqual(
      [],
    );
  });

  it('reports missing lines', () => {
    const findings = checkHeader('a.md', '# Title\n\nStatus: Current\n', new Set());
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('Purpose, Read when');
  });

  it('reports a header that starts after the twelfth line', () => {
    const late = `# Title\n${'\n'.repeat(12)}${header().slice(9)}`;
    expect(checkHeader('a.md', late, new Set())[0]?.check).toBe('headers');
  });

  it('ignores header-like lines inside code fences', () => {
    const fenced = '# Title\n\n```\nPurpose: x\nStatus: Current\nRead when: y\n```\n';
    expect(checkHeader('a.md', fenced, new Set())).toHaveLength(1);
  });

  it('rejects an unknown status value', () => {
    expect(checkHeader('a.md', header('Draft'), new Set())[0]?.message).toContain(
      'Status must start',
    );
  });

  it('requires Superseded by to link to a tracked document', () => {
    expect(
      checkHeader('a/old.md', header('Superseded by [new](new.md)'), new Set(['a/new.md'])),
    ).toEqual([]);
    expect(
      checkHeader('a/old.md', header('Superseded by [new](gone.md)'), new Set(['a/new.md'])),
    ).toHaveLength(1);
  });

  it('reads status values', () => {
    expect(statusValue('Implemented. Phases 0–6')).toBe('Implemented');
    expect(statusValue('Historical record')).toBe('Historical record');
    expect(statusValue('Currently drafted')).toBeNull();
  });
});

describe('links and anchors', () => {
  it('makes GitHub-style heading anchors, numbering repeats', () => {
    expect(slugify('5.3 Waiting while Run downloads')).toBe('53-waiting-while-run-downloads');
    expect(slugify('Use `pnpm` (local)')).toBe('use-pnpm-local');
    expect([...anchors('# A\n## Same\n## Same\n<a id="custom"></a>\n')]).toEqual([
      'a',
      'same',
      'same-1',
      'custom',
    ]);
  });

  it('skips code spans and fenced code when collecting links', () => {
    const text = 'See [a](a.md) and `[b](b.md)`.\n```\n[c](c.md)\n```\n[ref]: d.md\n';
    expect(links(text).map((l) => l.target)).toEqual(['a.md', 'd.md']);
  });

  it('accepts tracked targets, folders and existing anchors', () => {
    const { markdown, tracked } = tree({
      'docs/a.md': '# A\n## Part two\n',
      'docs/sub/b.md': '# B\n',
    });
    const text = '[x](a.md#part-two) [y](sub/) [z](https://example.com) [w](#local)\n## Local\n';
    expect(checkLinks('docs/c.md', text, markdown, tracked)).toEqual([]);
  });

  it('reports missing files and anchors', () => {
    const { markdown, tracked } = tree({ 'docs/a.md': '# A\n' });
    const findings = checkLinks(
      'docs/c.md',
      '[x](missing.md)\n[y](a.md#nope)\n',
      markdown,
      tracked,
    );
    expect(findings.map((f) => f.line)).toEqual([1, 2]);
  });
});

describe('ignore comments', () => {
  it('requires a reason', () => {
    const ok = parseIgnores('a.md', '<!-- docs-check: ignore links legacy template text -->');
    expect([...ok.ignored]).toEqual(['links']);
    expect(parseIgnores('a.md', '<!-- docs-check: ignore links -->').findings).toHaveLength(1);
  });

  it('suppresses the named check for the file', () => {
    const files = {
      'docs/README.md': `${header()}[a](a.md)\n`,
      'docs/a.md': `${header()}[x](missing.md)\n<!-- docs-check: ignore links fixture -->\n`,
      'docs/decisions/README.md': '# D\n| No. | Title | Status | Date |\n',
    };
    const { markdown, tracked } = tree(files);
    expect(checkTree(markdown, tracked).filter((f) => f.check === 'links')).toEqual([]);
  });
});

describe('documentation index', () => {
  const files = {
    'docs/README.md': `${header()}| Document | Status | Purpose |\n|---|---|---|\n| [A](a.md) | Current | A |\n`,
    'docs/a.md': header(),
    'docs/b.md': header('Proposed'),
  };

  it('reports unlisted documents', () => {
    const { markdown, tracked } = tree(files);
    const findings = checkIndex('docs/README.md', files['docs/README.md'], markdown, tracked);
    expect(findings.map((f) => f.message)).toEqual(['Not listed: docs/b.md']);
  });

  it('reports a status that differs from the document header', () => {
    const index = `${files['docs/README.md']}| [B](b.md) | Current | B |\n`;
    const { markdown, tracked } = tree({ ...files, 'docs/README.md': index });
    const findings = checkIndex('docs/README.md', index, markdown, tracked);
    expect(findings.map((f) => f.message)).toEqual([
      'Status for docs/b.md is "Current" here but "Proposed" in the document.',
    ]);
  });

  it('reports listed paths that do not exist', () => {
    const index = `${files['docs/README.md']}[B](b.md) [C](c.md)\n`;
    const { markdown, tracked } = tree({ ...files, 'docs/README.md': index });
    expect(checkIndex('docs/README.md', index, markdown, tracked).map((f) => f.message)).toEqual([
      'Listed path not tracked: docs/c.md',
    ]);
  });
});

describe('decision records', () => {
  const record = (number, title, status = 'Accepted') =>
    `# ${number}. ${title}\n\nStatus: ${status}\nDate: 2026-12-01\n\n## Decision\nText.\n`;
  const index = (rows) =>
    `# Decision records\n\n| No. | Title | Rule | Status | Date |\n|---|---|---|---|---|\n${rows.join('\n')}\n`;
  const row = (number, slug, title, status = 'Accepted') =>
    `| ${number} | [${title}](${number}-${slug}.md) | Rule. | ${status} | 2026-12-01 |`;

  it('accepts matching records and index rows', () => {
    const markdown = new Map([
      ['docs/decisions/0001-one.md', record('0001', 'One')],
      ['docs/decisions/0002-two.md', record('0002', 'Two', 'Superseded by 0003')],
      ['docs/decisions/0003-three.md', record('0003', 'Three')],
      [
        'docs/decisions/README.md',
        index([
          row('0001', 'one', 'One'),
          row('0002', 'two', 'Two', 'Superseded by 0003'),
          row('0003', 'three', 'Three'),
        ]),
      ],
    ]);
    expect(checkDecisions(markdown)).toEqual([]);
  });

  it('reports gaps, bad titles, missing lines and index mismatches', () => {
    const markdown = new Map([
      ['docs/decisions/0001-one.md', record('0001', 'One')],
      ['docs/decisions/0003-three.md', '# 3. Three\n\nStatus: Accepted\n'],
      [
        'docs/decisions/README.md',
        index([row('0001', 'one', 'Uno', 'Proposed'), row('0004', 'four', 'Four')]),
      ],
    ]);
    const messages = checkDecisions(markdown).map((f) => f.message);
    expect(messages).toContain('Expected number 0002; numbers must be contiguous from 0001.');
    expect(messages).toContain('First line must be "# 0003. Title".');
    expect(messages).toContain('Missing or malformed "Date: YYYY-MM-DD" line.');
    expect(messages).toContain('Row 0004 has no record file.');
    expect(messages).toContain('Title for 0001 does not match the record ("One").');
    expect(messages).toContain('Status for 0001 does not match the record ("Accepted").');
    expect(messages).toContain('Expected one index row for 0003; found 0.');
  });

  it('allows only Status and Date changes to an accepted record', () => {
    const before = record('0001', 'One');
    const statusOnly = before
      .replace('Status: Accepted', 'Status: Superseded by 0002')
      .replace('2026-12-01', '2026-12-09');
    expect(checkDecisionUnchanged('d.md', before, statusOnly)).toEqual([]);
    const reworded = before.replace('Text.', 'Different text.');
    const findings = checkDecisionUnchanged('d.md', before, reworded);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.line).toBe(7);
  });

  it('exempts records that were proposed on the base branch', () => {
    const before = record('0001', 'One', 'Proposed');
    expect(checkDecisionUnchanged('d.md', before, before.replace('Text.', 'New.'))).toEqual([]);
  });
});

describe('requirement IDs', () => {
  const table = (ids) =>
    `| ID | Requirement |\n|---|---|\n${ids.map((id) => `| ${id} | Text |`).join('\n')}\n`;

  it('allows added IDs', () => {
    expect(
      checkRequirementIds('r.md', table(['R-01', 'R-02']), table(['R-01', 'R-02', 'R-03'])),
    ).toEqual([]);
  });

  it('reports removed and reordered IDs', () => {
    expect(
      checkRequirementIds('r.md', table(['R-01', 'R-02']), table(['R-01']))[0]?.message,
    ).toContain('removed');
    expect(
      checkRequirementIds('r.md', table(['R-01', 'R-02']), table(['R-02', 'R-01']))[0]?.message,
    ).toContain('order');
  });
});

describe('design briefs index', () => {
  it('reports unindexed and missing briefs', () => {
    const markdown = new Map([
      [
        'docs/design/briefs/README.md',
        '| [0001](0001-a/README.md) |\n| [0003](0003-c/README.md) |\n',
      ],
      ['docs/design/briefs/0001-a/README.md', '# A'],
      ['docs/design/briefs/0002-b/README.md', '# B'],
    ]);
    expect(checkBriefs(markdown).map((f) => f.message)).toEqual([
      'Brief not indexed: docs/design/briefs/0002-b/README.md',
      'Indexed brief missing: docs/design/briefs/0003-c/README.md',
    ]);
  });
});
