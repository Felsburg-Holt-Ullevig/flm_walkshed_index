import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAP_COLORS, mapColorProperties, withAlpha } from './palette';

const sheets = ['src/ui/styles.css', 'src/ui/shell/workspace.css'].map((path) =>
  readFileSync(path, 'utf8'),
);
const css = sheets.join('\n');
const defined = (name: string) =>
  new RegExp(`(^|[\\s;{])${name}\\s*:\\s*([^;]+);`, 'm').exec(css)?.[2]?.trim();
const provided = Object.keys(mapColorProperties());

describe('map palette', () => {
  it('is the only source of the map colours the stylesheets use', () => {
    for (const name of provided) expect(defined(name), name).toBeUndefined();
    const used = new Set([...css.matchAll(/var\((--map-[a-z-]+)\)/g)].map((match) => match[1]));
    for (const name of used) {
      expect(provided.includes(name ?? '') || defined(name ?? '') !== undefined, name).toBe(true);
    }
  });

  it('keeps the brand and ink values the stylesheets also use', () => {
    expect(MAP_COLORS.highlight).toBe(defined('--cdot-orange'));
    expect(MAP_COLORS.label).toBe(defined('--workspace-ink')?.split(' ')[0]);
  });

  it('gives the legend the fill the map draws', () => {
    expect(withAlpha('#475569', 0.18)).toBe('rgb(71 85 105 / 18%)');
    expect(mapColorProperties()).toMatchObject({ '--map-walkshed-fill': 'rgb(71 85 105 / 18%)' });
  });
});
