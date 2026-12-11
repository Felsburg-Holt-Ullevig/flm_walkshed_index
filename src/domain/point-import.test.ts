import { expect, it } from 'vitest';
import { candidateIssue, isPossibleDuplicate, type PointCandidate } from './point-import';

const point: PointCandidate = {
  record: 1,
  name: 'Denver',
  lng: -105.000001,
  lat: 39.750001,
  issue: null,
};

it('allows valid coordinates and an empty or 200-character name', () => {
  expect(candidateIssue(point)).toBeNull();
  expect(candidateIssue({ ...point, name: '' })).toBeNull();
  expect(candidateIssue({ ...point, name: 'a'.repeat(200) })).toBeNull();
});

it('reports geometry, coordinate, bounds and name issues in order', () => {
  expect(candidateIssue({ ...point, issue: 'Invalid geometry', lng: null })).toBe(
    'Invalid geometry',
  );
  expect(candidateIssue({ ...point, lng: null })).toBe('Latitude and longitude are required.');
  expect(candidateIssue({ ...point, lat: Number.POSITIVE_INFINITY })).toBe(
    'Latitude and longitude are required.',
  );
  expect(candidateIssue({ ...point, lng: -120, name: 'a'.repeat(201) })).toBe(
    'Outside the supported Colorado area.',
  );
  expect(candidateIssue({ ...point, name: 'a'.repeat(201) })).toBe(
    'Name must be 200 characters or fewer.',
  );
});

it('compares both coordinates at five decimal places', () => {
  expect(isPossibleDuplicate(point, [{ lng: -105.000004, lat: 39.750004 }])).toBe(true);
  expect(isPossibleDuplicate(point, [{ lng: -105.000006, lat: 39.750001 }])).toBe(false);
  expect(isPossibleDuplicate(point, [{ lng: -105.000001, lat: 39.750006 }])).toBe(false);
  expect(isPossibleDuplicate(point, [{ lng: null, lat: 39.750001 }])).toBe(false);
});
