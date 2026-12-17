import { useState } from 'react';
import { type Location, MAX_LOCATIONS, type NewLocation } from '../../domain/locations';

// Sampled every half mile from East 6th Avenue along the Denver street centerline.
// https://services-nocdn.arcgis.com/V6ZHFr6zdgNZuVG0/ArcGIS/rest/services/Denver_Streets_Centerline/FeatureServer/0
const denverCoordinates = [
  [-104.940653, 39.776102],
  [-104.940473, 39.768948],
  [-104.940581, 39.761782],
  [-104.940608, 39.754546],
  [-104.940635, 39.747309],
  [-104.940664, 39.740073],
  [-104.940678, 39.732836],
  [-104.940691, 39.7256],
] as const;

const steamboat = [
  // Lincoln Avenue near 8th Street, and the Safeway at 37500 US-40.
  { id: 'test-steamboat-downtown', name: 'Steamboat Downtown', lng: -106.835556, lat: 40.486874 },
  { id: 'test-steamboat-safeway', name: 'Steamboat Safeway', lng: -106.824148, lat: 40.465817 },
];

const granby = [
  { id: 'test-granby-1', name: 'Granby Stop 1', lng: -105.92678, lat: 40.07335 },
  { id: 'test-granby-2', name: 'Granby Stop 2', lng: -105.93235, lat: 40.08471 },
  { id: 'test-granby-3', name: 'Granby Stop 3', lng: -105.94644, lat: 40.10164 },
  { id: 'test-granby-4', name: 'Granby Stop 4', lng: -105.9014, lat: 40.12225 },
];

const denver = denverCoordinates.map(([lng, lat], index) => ({
  id: `test-denver-colorado-${index + 1}`,
  name: `Colorado Boulevard ${index + 1}`,
  lng,
  lat,
}));

const examples = [
  { id: 'urban', label: 'Urban: Denver Colorado Boulevard', points: denver, walkMinutes: 5 },
  { id: 'resort', label: 'Resort: Steamboat Springs', points: steamboat, walkMinutes: 10 },
  { id: 'rural', label: 'Rural: Granby', points: granby, walkMinutes: 10 },
] as const;
const presetIds = new Set(examples.flatMap(({ points }) => points.map(({ id }) => id)));

export function TestStationInputs({
  locations,
  moving,
  onReplace,
}: {
  locations: readonly Location[];
  moving: boolean;
  onReplace: (
    stations: readonly NewLocation[],
    presetIds: ReadonlySet<string>,
    walkMinutes: number,
  ) => void;
}) {
  const [example, setExample] = useState<(typeof examples)[number]>(examples[0]);
  const stations = example.points;
  const loaded = locations.filter(({ id }) => presetIds.has(id));
  const remainingCount = locations.length - loaded.length;
  const alreadyLoaded =
    loaded.length === stations.length &&
    stations.every(({ id }) => loaded.some((station) => station.id === id));
  return (
    <div className="test-stations">
      <h2 className="test-stations-heading">Beta Testing: Add Example Stops</h2>
      <div className="station-entry-actions">
        <label>
          Use these example stop locations for app testing
          <select
            value={example.id}
            onChange={(event) => {
              const selected = examples.find(({ id }) => id === event.currentTarget.value);
              if (selected) setExample(selected);
            }}
          >
            {examples.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          className="primary"
          type="button"
          disabled={
            moving ||
            stations.length === 0 ||
            alreadyLoaded ||
            remainingCount + stations.length > MAX_LOCATIONS
          }
          onClick={() => onReplace(stations, presetIds, example.walkMinutes)}
        >
          Add Example Stops
        </button>
      </div>
    </div>
  );
}
