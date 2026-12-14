// Pure documentation-convention checks. Every function takes file contents as
// strings and returns findings; nothing here reads the file system or Git.
// The command-line entry point is scripts/docs-check.mjs.

/** @typedef {{ file: string, line: number, check: string, message: string }} Finding */

export const STATUS_VALUES = [
  'Current',
  'Implemented',
  'Proposed',
  'Historical record',
  'Superseded by',
];

/** Lines read for the standard header block. */
export const HEADER_WINDOW = 12;

const DECISION_RECORD = /^docs\/decisions\/(\d{4})-[a-z0-9-]+\.md$/;
const ANY_DECISION_FILE = /^docs\/decisions\/\d{4}-.*\.md$/;
const BRIEF_README = /^docs\/design\/briefs\/(\d{4})-[^/]+\/README\.md$/;

const HEADER_EXEMPT = new Set([
  'README.md',
  'SECURITY.md',
  'docs/design/README.md',
  // Byte-pinned by pipeline/fixtures/routing-reference-acceptance-v1.json;
  // any edit, a header included, fails the pipeline tests.
  'pipeline/routing-reference-spec.md',
]);

/**
 * Whether a tracked Markdown file needs the standard header and an entry in
 * the documentation index.
 * @param {string} path repository-relative path with forward slashes
 */
export function needsHeader(path) {
  if (!path.endsWith('.md')) return false;
  if (HEADER_EXEMPT.has(path)) return false;
  if (path.startsWith('.github/')) return false;
  const base = path.split('/').pop();
  if (base === 'CLAUDE.md' || base === 'AGENTS.md') return false;
  if (ANY_DECISION_FILE.test(path)) return false;
  return true;
}

/**
 * Per-file opt-outs: `<!-- docs-check: ignore <check> <reason> -->`.
 * @param {string} file
 * @param {string} text
 * @returns {{ ignored: Set<string>, findings: Finding[] }}
 */
export function parseIgnores(file, text) {
  const ignored = new Set();
  /** @type {Finding[]} */
  const findings = [];
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    for (const match of line.matchAll(/<!--\s*docs-check:\s*ignore\s+(\S+)\s*(.*?)\s*-->/g)) {
      const check = match[1] ?? '';
      if ((match[2] ?? '') === '') {
        findings.push({
          file,
          line: index + 1,
          check: 'ignore',
          message: `Ignore comment for "${check}" gives no reason.`,
        });
      } else ignored.add(check);
    }
  });
  return { ignored, findings };
}

/**
 * Lines of a Markdown document with fenced code blocks blanked out, so that
 * line numbers stay correct.
 * @param {string} text
 */
export function proseLines(text) {
  const lines = text.split('\n');
  let fence = '';
  return lines.map((line) => {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence === '') {
      if (marker) {
        fence = marker[1] ?? '';
        return '';
      }
      return line;
    }
    if (
      marker &&
      (marker[1] ?? '').startsWith(fence[0] ?? '') &&
      (marker[1] ?? '').length >= fence.length
    ) {
      fence = '';
    }
    return '';
  });
}

/**
 * GitHub heading anchor for heading text, before duplicate numbering.
 * @param {string} heading
 */
export function slugify(heading) {
  return heading
    .replace(/<[^>]*>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, (char) => (char === '_' ? '_' : ''))
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

/**
 * All anchors a document provides: heading slugs (with GitHub's -1, -2
 * suffixes for repeats) and explicit HTML id/name attributes.
 * @param {string} text
 */
export function anchors(text) {
  const result = new Set();
  /** @type {Map<string, number>} */
  const seen = new Map();
  for (const line of proseLines(text)) {
    const heading = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      const slug = slugify(heading[1] ?? '');
      const count = seen.get(slug) ?? 0;
      result.add(count === 0 ? slug : `${slug}-${count}`);
      seen.set(slug, count + 1);
    }
    for (const match of line.matchAll(/<a\s+[^>]*(?:id|name)="([^"]+)"/g)) {
      result.add(match[1] ?? '');
    }
  }
  return result;
}

/**
 * Inline and reference-style link targets outside code, with line numbers.
 * @param {string} text
 * @returns {{ line: number, target: string }[]}
 */
export function links(text) {
  const result = [];
  const lines = proseLines(text);
  lines.forEach((raw, index) => {
    const line = raw.replace(/`[^`]*`/g, '');
    for (const match of line.matchAll(/\]\(\s*(<[^>]*>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g)) {
      result.push({ line: index + 1, target: (match[1] ?? '').replace(/^<|>$/g, '') });
    }
    const reference = /^\s{0,3}\[[^\]]+\]:\s*(\S+)/.exec(line);
    if (reference) result.push({ line: index + 1, target: reference[1] ?? '' });
  });
  return result;
}

/**
 * Resolve a relative link from one repository file to another.
 * @param {string} from repository-relative path of the linking file
 * @param {string} target link target without the anchor
 */
export function resolvePath(from, target) {
  const parts = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const segment of target.replace(/^\//, '').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return parts.join('/');
}

/**
 * @param {string} target
 */
function isExternal(target) {
  return /^[a-z][a-z0-9+.-]*:/i.test(target);
}

/**
 * Check every relative link in one file against the set of tracked files.
 * @param {string} file
 * @param {string} text
 * @param {Map<string, string>} markdown tracked Markdown contents by path
 * @param {Set<string>} tracked all tracked paths
 * @returns {Finding[]}
 */
export function checkLinks(file, text, markdown, tracked) {
  /** @type {Finding[]} */
  const findings = [];
  /** @type {Map<string, Set<string>>} */
  const anchorCache = new Map();
  const anchorsOf = (/** @type {string} */ path) => {
    let set = anchorCache.get(path);
    if (!set) {
      set = anchors(path === file ? text : (markdown.get(path) ?? ''));
      anchorCache.set(path, set);
    }
    return set;
  };
  for (const { line, target } of links(text)) {
    if (target === '' || isExternal(target)) continue;
    const hashAt = target.indexOf('#');
    const rawPath = hashAt === -1 ? target : target.slice(0, hashAt);
    const anchor = hashAt === -1 ? '' : target.slice(hashAt + 1);
    let path = file;
    if (rawPath !== '') {
      let decoded = rawPath;
      try {
        decoded = decodeURIComponent(rawPath);
      } catch {
        // Keep the raw path; it is reported as missing below if it does not exist.
      }
      path = resolvePath(file, decoded);
      const isFolder = [...tracked].some((p) => p.startsWith(`${path}/`));
      if (!tracked.has(path) && !isFolder) {
        findings.push({
          file,
          line,
          check: 'links',
          message: `Link target not tracked: ${target}`,
        });
        continue;
      }
      if (isFolder && !tracked.has(path)) {
        const readme = `${path}/README.md`;
        if (anchor !== '' && tracked.has(readme)) path = readme;
        else continue;
      }
    }
    if (
      anchor !== '' &&
      path.endsWith('.md') &&
      !anchorsOf(path).has(decodeURIComponentSafe(anchor))
    ) {
      findings.push({ file, line, check: 'links', message: `Anchor not found: ${target}` });
    }
  }
  return findings;
}

/** @param {string} value */
function decodePath(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** @param {string} value */
function decodeURIComponentSafe(value) {
  try {
    return decodeURIComponent(value).toLowerCase();
  } catch {
    return value.toLowerCase();
  }
}

/**
 * Canonical status value at the start of a Status line, or null.
 * @param {string} status text after "Status:"
 */
export function statusValue(status) {
  const text = status.trim();
  for (const value of STATUS_VALUES) {
    if (
      text === value ||
      text.startsWith(`${value}.`) ||
      text.startsWith(`${value} `) ||
      text.startsWith(`${value};`)
    ) {
      if (value === 'Superseded by' && !text.startsWith('Superseded by ')) continue;
      return value;
    }
  }
  return null;
}

/**
 * Parse the standard header block from a document.
 * @param {string} text
 * @returns {{ purpose?: { line: number, text: string }, status?: { line: number, text: string }, readWhen?: { line: number, text: string } }}
 */
export function parseHeader(text) {
  /** @type {ReturnType<typeof parseHeader>} */
  const header = {};
  proseLines(text)
    .slice(0, HEADER_WINDOW)
    .forEach((line, index) => {
      const match = /^(Purpose|Status|Read when):\s*(.*)$/.exec(line);
      if (!match) return;
      const entry = { line: index + 1, text: (match[2] ?? '').trim() };
      if (match[1] === 'Purpose') header.purpose ??= entry;
      else if (match[1] === 'Status') header.status ??= entry;
      else header.readWhen ??= entry;
    });
  return header;
}

/**
 * Check the standard header block of one document.
 * @param {string} file
 * @param {string} text
 * @param {Set<string>} tracked
 * @returns {Finding[]}
 */
export function checkHeader(file, text, tracked) {
  /** @type {Finding[]} */
  const findings = [];
  const header = parseHeader(text);
  const missing = [];
  if (!header.purpose?.text) missing.push('Purpose');
  if (!header.status?.text) missing.push('Status');
  if (!header.readWhen?.text) missing.push('Read when');
  if (missing.length > 0) {
    findings.push({
      file,
      line: 1,
      check: 'headers',
      message: `Missing header line(s) in the first ${HEADER_WINDOW} lines: ${missing.join(', ')}.`,
    });
  }
  if (header.status?.text) {
    const value = statusValue(header.status.text);
    if (value === null) {
      findings.push({
        file,
        line: header.status.line,
        check: 'headers',
        message: `Status must start with one of: ${STATUS_VALUES.join(', ')}.`,
      });
    } else if (value === 'Superseded by') {
      const link = links(header.status.text)[0];
      const path = link ? resolvePath(file, link.target.split('#')[0] ?? '') : '';
      if (!link || !tracked.has(path)) {
        findings.push({
          file,
          line: header.status.line,
          check: 'headers',
          message: 'Superseded by must link to an existing document.',
        });
      }
    }
  }
  return findings;
}

/**
 * Split a Markdown table row into trimmed cells.
 * @param {string} line
 */
export function tableCells(line) {
  if (!/^\s*\|/.test(line)) return null;
  const cells = line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
  return cells;
}

/**
 * Check that the documentation index lists every document that needs a
 * header, that listed paths exist, and that listed statuses match headers.
 * @param {string} indexPath
 * @param {string} indexText
 * @param {Map<string, string>} markdown
 * @param {Set<string>} tracked
 * @returns {Finding[]}
 */
export function checkIndex(indexPath, indexText, markdown, tracked) {
  /** @type {Finding[]} */
  const findings = [];
  const listed = new Set();
  const lines = proseLines(indexText);
  lines.forEach((line, index) => {
    const cells = tableCells(line);
    for (const { target } of links(line)) {
      if (isExternal(target) || target.startsWith('#')) continue;
      const path = resolvePath(indexPath, decodePath(target.split('#')[0] ?? ''));
      listed.add(path);
      if (!cells || cells.length < 2) continue;
      if (!(cells[0] ?? '').includes(target)) continue;
      const shown = statusValue(cells[1] ?? '');
      if (shown === null) continue;
      const doc = markdown.get(path);
      const actual = doc === undefined ? null : statusValue(parseHeader(doc).status?.text ?? '');
      if (actual !== null && actual !== shown) {
        findings.push({
          file: indexPath,
          line: index + 1,
          check: 'index',
          message: `Status for ${path} is "${shown}" here but "${actual}" in the document.`,
        });
      }
    }
  });
  for (const path of [...markdown.keys()].sort()) {
    if (path === indexPath || !needsHeader(path)) continue;
    if (!listed.has(path)) {
      findings.push({ file: indexPath, line: 1, check: 'index', message: `Not listed: ${path}` });
    }
  }
  for (const path of listed) {
    if (!tracked.has(path) && ![...tracked].some((p) => p.startsWith(`${path}/`))) {
      findings.push({
        file: indexPath,
        line: 1,
        check: 'index',
        message: `Listed path not tracked: ${path}`,
      });
    }
  }
  return findings;
}

/**
 * Check decision record files and the decision index.
 * @param {Map<string, string>} markdown
 * @param {string} indexPath
 * @returns {Finding[]}
 */
export function checkDecisions(markdown, indexPath = 'docs/decisions/README.md') {
  /** @type {Finding[]} */
  const findings = [];
  const records = [...markdown.keys()].filter((p) => ANY_DECISION_FILE.test(p)).sort();
  /** @type {Map<string, { title: string, status: string, file: string }>} */
  const byNumber = new Map();
  records.forEach((file, position) => {
    const match = DECISION_RECORD.exec(file);
    if (!match) {
      findings.push({
        file,
        line: 1,
        check: 'decisions',
        message: 'Filename must be NNNN-lowercase-slug.md.',
      });
      return;
    }
    const number = match[1] ?? '';
    const expected = String(position + 1).padStart(4, '0');
    if (number !== expected) {
      findings.push({
        file,
        line: 1,
        check: 'decisions',
        message: `Expected number ${expected}; numbers must be contiguous from 0001.`,
      });
    }
    const lines = (markdown.get(file) ?? '').split('\n');
    const title = new RegExp(`^# ${number}\\. (.+)$`).exec(lines[0] ?? '');
    if (!title) {
      findings.push({
        file,
        line: 1,
        check: 'decisions',
        message: `First line must be "# ${number}. Title".`,
      });
    }
    const statusLine = lines.find((line) => line.startsWith('Status: '));
    const dateLine = lines.find((line) => line.startsWith('Date: '));
    if (!statusLine)
      findings.push({ file, line: 1, check: 'decisions', message: 'Missing "Status:" line.' });
    if (!dateLine || !/^Date: \d{4}-\d{2}-\d{2}$/.test(dateLine)) {
      findings.push({
        file,
        line: 1,
        check: 'decisions',
        message: 'Missing or malformed "Date: YYYY-MM-DD" line.',
      });
    }
    byNumber.set(number, {
      title: title?.[1] ?? '',
      status: (statusLine ?? '').replace(/^Status: /, ''),
      file,
    });
  });

  const indexText = markdown.get(indexPath);
  if (indexText === undefined) {
    findings.push({
      file: indexPath,
      line: 1,
      check: 'decisions',
      message: 'Decision index missing.',
    });
    return findings;
  }
  /** @type {Map<string, number>} */
  const rows = new Map();
  const indexLines = proseLines(indexText);
  const header = indexLines.map(tableCells).find((cells) => cells?.[0] === 'No.');
  const titleColumn = header?.indexOf('Title') ?? 1;
  const statusColumn = header?.indexOf('Status') ?? 2;
  indexLines.forEach((line, index) => {
    const cells = tableCells(line);
    if (!cells || !/^\d{4}$/.test(cells[0] ?? '')) return;
    const number = cells[0] ?? '';
    rows.set(number, (rows.get(number) ?? 0) + 1);
    const record = byNumber.get(number);
    if (!record) {
      findings.push({
        file: indexPath,
        line: index + 1,
        check: 'decisions',
        message: `Row ${number} has no record file.`,
      });
      return;
    }
    const titleCell = cells[titleColumn] ?? '';
    const linkText = /^\[(.*)\]\(([^)]+)\)$/.exec(titleCell);
    if (!linkText || linkText[1] !== record.title) {
      findings.push({
        file: indexPath,
        line: index + 1,
        check: 'decisions',
        message: `Title for ${number} does not match the record ("${record.title}").`,
      });
    } else if (resolvePath(indexPath, linkText[2] ?? '') !== record.file) {
      findings.push({
        file: indexPath,
        line: index + 1,
        check: 'decisions',
        message: `Link for ${number} does not point to ${record.file}.`,
      });
    }
    if ((cells[statusColumn] ?? '') !== record.status) {
      findings.push({
        file: indexPath,
        line: index + 1,
        check: 'decisions',
        message: `Status for ${number} does not match the record ("${record.status}").`,
      });
    }
  });
  for (const [number, record] of byNumber) {
    const count = rows.get(number) ?? 0;
    if (count !== 1) {
      findings.push({
        file: record.file,
        line: 1,
        check: 'decisions',
        message: `Expected one index row for ${number}; found ${count}.`,
      });
    }
  }
  return findings;
}

/**
 * Check that the briefs index and brief folders agree.
 * @param {Map<string, string>} markdown
 * @param {string} indexPath
 * @returns {Finding[]}
 */
export function checkBriefs(markdown, indexPath = 'docs/design/briefs/README.md') {
  /** @type {Finding[]} */
  const findings = [];
  const indexText = markdown.get(indexPath) ?? '';
  const linked = new Set(
    links(indexText).map(({ target }) => resolvePath(indexPath, target.split('#')[0] ?? '')),
  );
  for (const path of markdown.keys()) {
    if (BRIEF_README.test(path) && !linked.has(path)) {
      findings.push({
        file: indexPath,
        line: 1,
        check: 'briefs',
        message: `Brief not indexed: ${path}`,
      });
    }
  }
  for (const path of linked) {
    if (/^docs\/design\/briefs\/\d{4}-/.test(path) && !markdown.has(path)) {
      findings.push({
        file: indexPath,
        line: 1,
        check: 'briefs',
        message: `Indexed brief missing: ${path}`,
      });
    }
  }
  return findings;
}

const VOLATILE_DECISION_LINE = /^(Status|Date): |<!--\s*docs-check:\s*ignore\b/;

/**
 * An accepted decision record may change only its Status and Date lines.
 * @param {string} file
 * @param {string} baseText
 * @param {string} headText
 * @returns {Finding[]}
 */
export function checkDecisionUnchanged(file, baseText, headText) {
  const baseStatus = baseText.split('\n').find((line) => line.startsWith('Status: ')) ?? '';
  if (/^Status: Proposed/.test(baseStatus)) return [];
  const strip = (/** @type {string} */ text) =>
    text
      .split('\n')
      .filter((line) => !VOLATILE_DECISION_LINE.test(line))
      .join('\n')
      .trimEnd();
  if (strip(baseText) === strip(headText)) return [];
  const base = baseText.split('\n').filter((line) => !VOLATILE_DECISION_LINE.test(line));
  const head = headText.split('\n');
  let line = 1;
  let b = 0;
  for (let h = 0; h < head.length; h++) {
    if (VOLATILE_DECISION_LINE.test(head[h] ?? '')) continue;
    if (head[h] !== base[b]) {
      line = h + 1;
      break;
    }
    b++;
    line = h + 2;
  }
  return [
    {
      file,
      line,
      check: 'decision-unchanged',
      message:
        'Accepted decision records may change only their Status and Date lines; add a new record instead.',
    },
  ];
}

/**
 * Requirement IDs in table order.
 * @param {string} text
 */
export function requirementIds(text) {
  return proseLines(text)
    .map((line) => /^\|\s*(R-\d+)\s*\|/.exec(line)?.[1])
    .filter((id) => id !== undefined);
}

/**
 * Requirement IDs on the base branch must survive in the same order.
 * @param {string} file
 * @param {string} baseText
 * @param {string} headText
 * @returns {Finding[]}
 */
export function checkRequirementIds(file, baseText, headText) {
  /** @type {Finding[]} */
  const findings = [];
  const head = requirementIds(headText);
  let cursor = 0;
  for (const id of requirementIds(baseText)) {
    const at = head.indexOf(id);
    if (at === -1) {
      findings.push({
        file,
        line: 1,
        check: 'requirement-ids',
        message: `Requirement ${id} was removed or renumbered.`,
      });
    } else if (at < cursor) {
      findings.push({
        file,
        line: 1,
        check: 'requirement-ids',
        message: `Requirement ${id} moved out of order.`,
      });
    } else cursor = at;
  }
  return findings;
}

/**
 * Run every check that needs only the current tree.
 * @param {Map<string, string>} markdown tracked Markdown contents by path
 * @param {Set<string>} tracked all tracked paths
 * @returns {Finding[]}
 */
export function checkTree(markdown, tracked) {
  /** @type {Finding[]} */
  const findings = [];
  for (const [file, text] of markdown) {
    const { ignored, findings: ignoreFindings } = parseIgnores(file, text);
    findings.push(...ignoreFindings);
    if (!ignored.has('links')) findings.push(...checkLinks(file, text, markdown, tracked));
    if (needsHeader(file) && !ignored.has('headers'))
      findings.push(...checkHeader(file, text, tracked));
  }
  const index = markdown.get('docs/README.md');
  if (index === undefined) {
    findings.push({
      file: 'docs/README.md',
      line: 1,
      check: 'index',
      message: 'Documentation index missing.',
    });
  } else findings.push(...checkIndex('docs/README.md', index, markdown, tracked));
  findings.push(...checkDecisions(markdown));
  findings.push(...checkBriefs(markdown));
  return findings;
}
