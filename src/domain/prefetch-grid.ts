/**
 * Fixed longitude/latitude square grid used to decide which street squares to
 * download. Pure: no DOM, timers, fetch or storage access.
 *
 * Grid positions are integers in units of 1e-7 degree so that square edges
 * compare exactly. Floating-point division is used only when a square is
 * converted back to degrees.
 */

/** [west, south, east, north] in degrees, WGS 84. */
export type Box = readonly [number, number, number, number];

export interface Square {
  col: number;
  row: number;
  key: string;
}

/** Grid units per degree. Integer arithmetic keeps square edges exact. */
export const SCALE = 1e7;

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LON_EQUATOR = 111.32;
// Below this cosine of latitude the east-west span is effectively unbounded,
// so the whole longitude range is used instead of dividing by a near-zero value.
const POLE_COS = 1e-6;

function isFiniteNumber(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

function clamp(v: number, lo: number, hi: number): number {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

// Rejects sizes that would produce a grid with no integer resolution.
function gridSize(sizeDeg: number): number {
  if (!isFiniteNumber(sizeDeg) || sizeDeg <= 0) throw new Error('Invalid square size');
  const s = Math.round(sizeDeg * SCALE);
  if (s < 1) throw new Error('Invalid square size');
  return s;
}

// Zero-width and zero-height boxes are valid; inverted boxes and boxes outside
// the globe are not.
function isBox(box: unknown): box is Box {
  if (!Array.isArray(box) || box.length !== 4) return false;
  const values: readonly unknown[] = box;
  const [w, s, e, n] = values;
  if (!isFiniteNumber(w) || !isFiniteNumber(s) || !isFiniteNumber(e) || !isFiniteNumber(n)) {
    return false;
  }
  return w <= e && s <= n && w >= -180 && e <= 180 && s >= -90 && n <= 90;
}

function gridX(lon: number): number {
  return Math.round((lon + 180) * SCALE);
}

function gridY(lat: number): number {
  return Math.round((lat + 90) * SCALE);
}

// An upper edge exactly on a grid line does not claim the next cell.
function lastIndex(lo: number, hi: number, s: number): number {
  if (hi > lo && hi % s === 0) return hi / s - 1;
  return Math.floor(hi / s);
}

export function squareKey(col: number, row: number): string {
  return `${col}_${row}`;
}

/** Squares covering a box, rows ascending then columns ascending. Invalid boxes give []. */
export function squaresForBox(box: unknown, sizeDeg: number): Square[] {
  const s = gridSize(sizeDeg);
  if (!isBox(box)) return [];
  const [west, south, east, north] = box;
  const x0 = gridX(west);
  const y0 = gridY(south);
  const x1 = gridX(east);
  const y1 = gridY(north);
  const colMin = Math.floor(x0 / s);
  const colMax = lastIndex(x0, x1, s);
  const rowMin = Math.floor(y0 / s);
  const rowMax = lastIndex(y0, y1, s);
  const out: Square[] = [];
  for (let row = rowMin; row <= rowMax; row++) {
    for (let col = colMin; col <= colMax; col++) {
      out.push({ col, row, key: squareKey(col, row) });
    }
  }
  return out;
}

/**
 * Union of squaresForBox over a list of boxes, without duplicates. The size is
 * checked before the list, so a bad size throws even for an empty or invalid list.
 */
export function squaresForBoxes(boxes: unknown, sizeDeg: number): Square[] {
  gridSize(sizeDeg);
  if (!Array.isArray(boxes)) return [];
  const list: readonly unknown[] = boxes;
  const seen = new Set<string>();
  const out: Square[] = [];
  for (const box of list) {
    for (const square of squaresForBox(box, sizeDeg)) {
      if (!seen.has(square.key)) {
        seen.add(square.key);
        out.push(square);
      }
    }
  }
  out.sort((a, b) => a.row - b.row || a.col - b.col);
  return out;
}

/** Bounds of one square in degrees, [west, south, east, north]. */
export function squareRect(
  col: number,
  row: number,
  sizeDeg: number,
): [number, number, number, number] {
  const s = gridSize(sizeDeg);
  return [
    (col * s) / SCALE - 180,
    (row * s) / SCALE - 90,
    ((col + 1) * s) / SCALE - 180,
    ((row + 1) * s) / SCALE - 90,
  ];
}

/**
 * Box extending km in each direction from a point. Near a pole, or where the
 * east-west span would exceed 180 degrees, the whole longitude range is used.
 * Null for non-finite input or a negative distance.
 */
export function reachBox(
  lon: number,
  lat: number,
  km: number,
): [number, number, number, number] | null {
  if (!isFiniteNumber(lon) || !isFiniteNumber(lat) || !isFiniteNumber(km) || km < 0) return null;
  const dLat = km / KM_PER_DEG_LAT;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const dLon = km / (KM_PER_DEG_LON_EQUATOR * cosLat);
  let w = -180;
  let e = 180;
  if (cosLat >= POLE_COS && dLon <= 180) {
    w = lon - dLon;
    e = lon + dLon;
  }
  return [
    clamp(w, -180, 180),
    clamp(lat - dLat, -90, 90),
    clamp(e, -180, 180),
    clamp(lat + dLat, -90, 90),
  ];
}

/**
 * Squares sorted by the distance from each square's centre to the point. The
 * east-west difference is scaled by cos(lat). Ties are broken by key. The input
 * array is not changed.
 */
export function orderByDistance(
  squares: readonly Square[],
  lon: number,
  lat: number,
  sizeDeg: number,
): Square[] {
  gridSize(sizeDeg);
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const items = squares.map((sq) => {
    const r = squareRect(sq.col, sq.row, sizeDeg);
    const dx = ((r[0] + r[2]) / 2 - lon) * cosLat;
    const dy = (r[1] + r[3]) / 2 - lat;
    return { sq, key: sq.key, d2: dx * dx + dy * dy };
  });
  items.sort((a, b) => {
    if (a.d2 !== b.d2) return a.d2 < b.d2 ? -1 : 1;
    if (a.key !== b.key) return a.key < b.key ? -1 : 1;
    return 0;
  });
  return items.map((it) => it.sq);
}

function isMarked(set: Readonly<Record<string, boolean>> | null, key: string): boolean {
  return set?.[key] === true;
}

/**
 * The first `max` squares, in input order, that are neither ready nor marked
 * bad. A max that is not a positive integer means no limit.
 */
export function squaresToFetch<T extends { key: string }>(
  squares: readonly T[],
  readySet: Readonly<Record<string, boolean>> | null,
  badSet: Readonly<Record<string, boolean>> | null,
  max: number,
): T[] {
  const limit = Number.isInteger(max) && max > 0 ? max : Infinity;
  const out: T[] = [];
  for (const sq of squares) {
    if (out.length >= limit) break;
    if (isMarked(readySet, sq.key) || isMarked(badSet, sq.key)) continue;
    out.push(sq);
  }
  return out;
}

/**
 * Rectangle formed by all squares covering a box, with edges rounded to the
 * grid precision. Null when the box is invalid.
 */
export function coverRect(box: unknown, sizeDeg: number): [number, number, number, number] | null {
  const squares = squaresForBox(box, sizeDeg);
  const first = squares[0];
  const last = squares[squares.length - 1];
  if (first === undefined || last === undefined) return null;
  const a = squareRect(first.col, first.row, sizeDeg);
  const b = squareRect(last.col, last.row, sizeDeg);
  const round = (v: number): number => Math.round(v * SCALE) / SCALE;
  return [round(a[0]), round(a[1]), round(b[2]), round(b[3])];
}
