import type { Map as MapLibreMap } from 'maplibre-gl';

export const INTERSTATE_SPRITE = 'Highway - Labels/Interstate';
export const WALKING_INTERSTATE_SPRITE = 'app-walking-interstate';

/** Reuses the source sprite's silhouette, neutral border, and opacity at the original resolution. */
export function resolveWalkingInterstateShield(
  map: Pick<MapLibreMap, 'getImage' | 'hasImage' | 'addImage'>,
  id: string,
): void {
  if (id !== WALKING_INTERSTATE_SPRITE || map.hasImage(id)) return;
  const original = map.getImage(INTERSTATE_SPRITE);
  if (!original?.data) return;

  const { width, height } = original.data;
  const data = new Uint8Array(original.data.data);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    // Blend weakly saturated pixels to preserve neutral details and antialiased edges.
    const strength = Math.min(1, (Math.max(r, g, b) - Math.min(r, g, b)) / 48);
    const color = r > b ? [150, 86, 93] : [84, 101, 123];
    for (const [channel, target] of color.entries()) {
      const value = data[i + channel] ?? 0;
      data[i + channel] = Math.round(value + (target - value) * strength);
    }
  }
  map.addImage(id, { width, height, data }, { pixelRatio: original.pixelRatio });
}
