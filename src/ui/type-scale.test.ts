import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sheets = ['src/ui/styles.css', 'src/ui/shell/workspace.css'];
const scale = { small: 0.75, body: 0.8125, large: 1, icon: 1.25 };

describe('type scale', () => {
  it('defines four sizes, none below 12px', () => {
    const base = readFileSync('src/ui/styles.css', 'utf8');
    for (const [name, rem] of Object.entries(scale)) {
      expect(base).toContain(`--type-${name}: ${rem}rem;`);
      expect(rem).toBeGreaterThanOrEqual(0.75);
    }
  });

  it('uses only the named sizes in rules', () => {
    for (const sheet of sheets) {
      const values = [...readFileSync(sheet, 'utf8').matchAll(/font-size:\s*([^;]+);/g)].map(
        (match) => (match[1] ?? '').trim(),
      );
      expect(values.length).toBeGreaterThan(0);
      const allowed = new Set([
        'inherit',
        ...Object.keys(scale).map((name) => `var(--type-${name})`),
      ]);
      expect(
        values.filter((value) => !allowed.has(value)),
        sheet,
      ).toEqual([]);
    }
  });
});
