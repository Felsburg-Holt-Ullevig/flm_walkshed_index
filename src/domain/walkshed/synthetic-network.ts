import type { GraphInputFeature, Position } from './graph';

export const SYNTHETIC_ORIGIN = [-104.9896, 39.7502] as const;

const LON0 = -104.99 - 15 * 0.0012;
const LAT0 = 39.75 - 15 * 0.0009;

function point(i: number, j: number): Position {
  return [+(LON0 + i * 0.0012).toFixed(6), +(LAT0 + j * 0.0009).toFixed(6)];
}

// A 31 x 31 street grid with a gap in one row and one column, a mix of major and
// minor classes, and one diagonal footway. Used as the shared test network.
export function syntheticNetwork(): GraphInputFeature[] {
  const features: GraphInputFeature[] = [];
  let oid = 1;
  const line = (coordinates: Position[], highway: string): void => {
    features.push({
      properties: { highway, name: '', wayId: 30000000000 + oid, fsId: oid },
      geometry: { type: 'LineString', coordinates },
    });
    oid++;
  };
  for (let j = 0; j <= 30; j++) {
    const hw = j % 10 === 0 ? 'primary' : 'residential';
    if (j === 15) {
      line(
        Array.from({ length: 19 }, (_, i) => point(i, j)),
        hw,
      );
      line(
        Array.from({ length: 12 }, (_, k) => point(19 + k, j)),
        hw,
      );
    } else {
      line(
        Array.from({ length: 31 }, (_, i) => point(i, j)),
        hw,
      );
    }
  }
  for (let i = 0; i <= 30; i++) {
    const hw = i % 10 === 0 ? 'secondary' : 'residential';
    if (i === 10) {
      line(
        Array.from({ length: 21 }, (_, j) => point(i, j)),
        hw,
      );
      line(
        Array.from({ length: 6 }, (_, k) => point(i, 25 + k)),
        hw,
      );
    } else {
      line(
        Array.from({ length: 31 }, (_, j) => point(i, j)),
        hw,
      );
    }
  }
  line(
    Array.from({ length: 8 }, (_, k) => point(5 + k, 5 + k)),
    'footway',
  );
  return features;
}
