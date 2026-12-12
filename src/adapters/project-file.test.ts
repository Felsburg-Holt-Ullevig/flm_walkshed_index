import { expect, it } from 'vitest';
import { MAX_LOCATIONS } from '../domain/locations';
import {
  MAX_PROJECT_BYTES,
  PROJECT_FORMAT,
  type ProjectInputs,
  parseProject,
  projectFileName,
  serializeProject,
} from './project-file';

const input: ProjectInputs = {
  name: 'US 85 Stations',
  points: {
    nextNumber: 12,
    locations: [
      { id: 'point-a', number: 2, name: 'South', lng: -104.99, lat: 39.75 },
      { id: 'point-b', number: 7, name: 'North', lng: -105.04, lat: 40 },
    ],
  },
  walkshed: { visibleMinutes: 20, walkSpeedMph: 3.4 },
};
const savedAt = new Date('2026-12-11T18:04:05.000Z');
const text = serializeProject(input, savedAt, '6a71bcc');
const doc = JSON.parse(text);
const parseChanged = (changes: Record<string, unknown>) =>
  parseProject(JSON.stringify({ ...doc, ...changes }));

it('round-trips the named inputs and preserves nonconsecutive point numbers', () => {
  expect(doc).toStrictEqual({
    format: PROJECT_FORMAT,
    version: 1,
    savedAt: savedAt.toISOString(),
    appCommit: '6a71bcc',
    ...input,
  });
  expect(parseProject(text)).toEqual({ ok: true, project: input });
});

it('trims the name and ignores extra fields throughout the project', () => {
  expect(
    parseChanged({
      name: ` ${input.name}  `,
      source: { url: 'https://streets.example.test/', token: 'example' },
      points: {
        ...input.points,
        locations: input.points.locations.map((location) => ({
          ...location,
          selected: true,
        })),
        unknown: 'ignored',
      },
      walkshed: { ...input.walkshed, geometry: {} },
    }),
  ).toEqual({ ok: true, project: input });
});

it.each(['{', 'null', '[]', '{"format":"other","version":9}'])(
  'rejects text outside the project format (%s)',
  (source) =>
    expect(parseProject(source)).toEqual({
      ok: false,
      error: 'This is not a walkshed project file.',
    }),
);

it('rejects files over one million UTF-8 bytes before parsing', () => {
  const heavy = JSON.stringify({ ...doc, extra: 'é'.repeat(MAX_PROJECT_BYTES / 2) });
  expect(heavy.length).toBeLessThan(MAX_PROJECT_BYTES);
  expect(parseProject(heavy)).toEqual({
    ok: false,
    error: 'Project files must be 1 MB or smaller.',
  });
});

it('reports a newer format separately', () => {
  expect(parseChanged({ version: 2 })).toEqual({
    ok: false,
    error: 'This project was saved by a newer version of the application.',
  });
});

it.each([
  ['version', { version: 0 }],
  ['version', { version: '1' }],
  ['savedAt', { savedAt: 'missing date' }],
  ['appCommit', { appCommit: '' }],
  ['name', { name: '   ' }],
  ['name', { name: 'a'.repeat(101) }],
  ['points', { points: null }],
  ['points', { points: { ...input.points, nextNumber: 7 } }],
  [
    'points',
    {
      points: {
        ...input.points,
        locations: Array(MAX_LOCATIONS + 1).fill(input.points.locations[0]),
      },
    },
  ],
  ['walkshed', { walkshed: null }],
  ['walkshed.visibleMinutes', { walkshed: { ...input.walkshed, visibleMinutes: 61 } }],
  ['walkshed.visibleMinutes', { walkshed: { ...input.walkshed, visibleMinutes: '20' } }],
  ['walkshed.walkSpeedMph', { walkshed: { ...input.walkshed, walkSpeedMph: 0 } }],
  ['walkshed.walkSpeedMph', { walkshed: { ...input.walkshed, walkSpeedMph: { toString: 'bad' } } }],
])('reports an invalid %s field', (field, patch) => {
  expect(parseChanged(patch)).toEqual({
    ok: false,
    error: `This project file is damaged: ${field} is invalid.`,
  });
});

it.each([
  ['duplicate ID', { id: 'point-a' }],
  ['duplicate number', { number: 2 }],
  ['number beyond nextNumber', { number: 13 }],
  ['blank name', { name: '   ' }],
  ['long name', { name: 'x'.repeat(201) }],
  ['out of bounds', { lng: -120 }],
])('rejects points with %s', (_, patch) => {
  const [first, second] = input.points.locations;
  expect(
    parseChanged({
      points: {
        ...input.points,
        locations: [first, { ...second, ...patch }],
      },
    }),
  ).toEqual({ ok: false, error: 'This project file is damaged: points is invalid.' });
});

it.each([
  [' US 85 Stations ', 'US 85 Stations.flm.json'],
  ['Café', 'Café.flm.json'],
  ['../../a:b*?', '-a-b-.flm.json'],
  ['...', 'Untitled Project.flm.json'],
  ['CON', '_CON.flm.json'],
  ['a'.repeat(100), `${'a'.repeat(80)}.flm.json`],
])('derives a portable file name from %s', (name, fileName) => {
  expect(projectFileName(name)).toBe(fileName);
});
