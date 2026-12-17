import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NARROW_MAX_REM } from './breakpoints';

const sheets = ['src/ui/styles.css', 'src/ui/shell/workspace.css'];
const css = sheets.map((sheet) => readFileSync(sheet, 'utf8')).join('\n');
const scale = { small: 0.75, body: 0.8125, large: 1, icon: 1.25 };

/** Every value a property takes in rules, leaving out custom property definitions. */
function values(property: string): string[] {
  const pattern = new RegExp(`(?<![-\\w])${property}:\\s*([^;]+);`, 'g');
  return [...css.matchAll(pattern)].map((match) => (match[1] ?? '').trim());
}

/** Values of a property that are not one of its named tokens or an allowed keyword. */
function strays(property: string, prefix: string, allowed: readonly string[] = []): string[] {
  return values(property).filter(
    (value) => !new RegExp(`^var\\(--${prefix}[a-z-]*\\)$`).test(value) && !allowed.includes(value),
  );
}

describe('type scale', () => {
  it('defines four sizes, none below 12px', () => {
    const base = readFileSync('src/ui/styles.css', 'utf8');
    for (const [name, rem] of Object.entries(scale)) {
      expect(base).toContain(`--type-${name}: ${rem}rem;`);
      expect(rem).toBeGreaterThanOrEqual(0.75);
    }
  });

  it('uses only the named sizes in rules', () => {
    expect(values('font-size').length).toBeGreaterThan(0);
    const allowed = new Set([
      'inherit',
      ...Object.keys(scale).map((name) => `var(--type-${name})`),
    ]);
    expect(values('font-size').filter((value) => !allowed.has(value))).toEqual([]);
  });
});

describe('named tokens', () => {
  it('uses named weights, radii, layers and focus values in rules', () => {
    expect(strays('font-weight', 'weight-')).toEqual([]);
    expect(strays('border-radius', 'radius', ['0'])).toEqual([]);
    expect(strays('z-index', 'layer-')).toEqual([]);
    expect(strays('outline-offset', 'focus-offset')).toEqual([]);
    expect(values('outline').filter((value) => /\d/.test(value))).toEqual([]);
  });
});

describe('breakpoints', () => {
  it('writes the phone breakpoint as the value the script uses', () => {
    const queries = [...css.matchAll(/@media[^{]*\((max|min)-width:\s*([\d.]+)(\w+)\)/g)];
    expect(queries.length).toBeGreaterThan(0);
    for (const [query, , , unit] of queries) expect(unit, query).toBe('rem');
    const phone = queries.filter(([, , value]) => Math.floor(Number(value)) === NARROW_MAX_REM);
    expect(phone.length).toBeGreaterThan(0);
    for (const [query, bound, value] of phone) {
      expect(Number(value), query).toBe(bound === 'max' ? NARROW_MAX_REM : NARROW_MAX_REM + 0.01);
    }
  });
});
