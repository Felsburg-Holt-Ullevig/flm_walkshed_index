import { useEffect, useRef, useState } from 'react';
import { readStationFile } from '../../adapters/station-file';
import { type Location, MAX_LOCATIONS, type NewLocation } from '../../domain/locations';
import {
  MAX_IMPORT_RECORDS,
  possibleDuplicate,
  type StationCandidate,
  stationIssue,
} from '../../domain/station-import';
import { Modal } from '../workspace/Modal';

export function StationUpload({
  locations,
  onImport,
  onClose,
}: {
  locations: readonly Location[];
  onImport: (stations: NewLocation[], mode: 'append' | 'replace') => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<StationCandidate[]>([]);
  const [selectionOverrides, setSelectionOverrides] = useState<Map<string, boolean>>(new Map());
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  useEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  const read = async (file: File | undefined) => {
    if (!file) return;
    const request = ++sequence.current;
    setLoading(true);
    setError(null);
    setRows([]);
    setSelectionOverrides(new Map());
    setName(file.name);
    try {
      const next = await readStationFile(file);
      if (sequence.current !== request) return;
      setRows(next);
    } catch (cause) {
      if (sequence.current === request)
        setError(cause instanceof Error ? cause.message : 'Could not read this file.');
    } finally {
      if (sequence.current === request) setLoading(false);
    }
  };
  // Default selections follow the same validation as the row status. Explicit choices
  // stay with the file while switching modes, and invalid rows cannot be imported.
  const previous: { sourceId?: string; lng: number | null; lat: number | null }[] =
    mode === 'append' ? [...locations] : [];
  const preview = rows.map((row) => {
    const issue = stationIssue(row);
    const duplicate = possibleDuplicate(row, previous);
    const included = !issue && (selectionOverrides.get(row.key) ?? !duplicate);
    previous.push(row);
    return { row, issue, duplicate, included };
  });
  const selected = preview.filter((record) => record.included).map((record) => record.row);
  const total = selected.length + (mode === 'append' ? locations.length : 0);
  const valid = preview.filter((record) => !record.issue).length;
  const duplicates = preview.filter((record) => !record.issue && record.duplicate).length;
  const edit = (key: string, change: Partial<StationCandidate>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
  return (
    <Modal title="Upload Stop File" onClose={onClose}>
      <fieldset
        className="upload-drop"
        aria-label="Stop file drop area"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void read(event.dataTransfer.files[0]);
        }}
      >
        <label>
          Choose stop file
          <input
            type="file"
            accept=".zip,.geojson,.json,.csv,.kml"
            onChange={(event) => {
              void read(event.currentTarget.files?.[0]);
              event.currentTarget.value = '';
            }}
          />
        </label>
        <p className="hint">Drop a zipped shapefile, CSV, GeoJSON or KML file here.</p>
      </fieldset>
      <p className="hint">
        One point per record in WGS 84 decimal degrees (a shapefile may use any coordinate system
        its .prj file defines). Up to 5 MB and {MAX_IMPORT_RECORDS.toLocaleString('en-US')} records
        per file. Up to {MAX_LOCATIONS} stops per project.
      </p>
      <details className="upload-formats">
        <summary>File format examples</summary>
        <h3>CSV</h3>
        <pre>{'id,name,latitude,longitude\n001,Transit Center,39.7527,-104.9992'}</pre>
        <p>
          Latitude: latitude, lat, y. Longitude: longitude, lng, lon, x. Name and ID are optional:
          name, stop_name or station_name; id, stop_id or station_id.
        </p>
        <a href={`${import.meta.env.BASE_URL}stop-upload-template.csv`} download>
          Download CSV template
        </a>
        <p>Replace the sample row with your stops.</p>
        <h3>GeoJSON</h3>
        <p>Use a FeatureCollection of Points. Longitude comes first.</p>
        <pre>{`{
  "type": "FeatureCollection",
  "features": [{
    "type": "Feature",
    "properties": {"name": "Transit Center"},
    "geometry": {
      "type": "Point",
      "coordinates": [-104.9992, 39.7527]
    }
  }]
}`}</pre>
        <h3>KML</h3>
        <p>Use one Point per Placemark. Longitude comes first.</p>
        <pre>{`<kml xmlns="http://www.opengis.net/kml/2.2">
  <Placemark>
    <name>Transit Center</name>
    <Point>
      <coordinates>-104.9992,39.7527</coordinates>
    </Point>
  </Placemark>
</kml>`}</pre>
        <h3>Zipped shapefile</h3>
        <p>
          A .zip holding one point shapefile with its matching .shp, .shx, .dbf and .prj files. The
          .prj identifies the coordinate system.
        </p>
      </details>
      {locations.length > 0 && (
        <fieldset>
          <legend>Existing stops</legend>
          <label className="check">
            <input
              type="radio"
              name="station-import-mode"
              checked={mode === 'append'}
              onChange={() => setMode('append')}
            />
            Append to {locations.length} stops
          </label>
          <label className="check">
            <input
              type="radio"
              name="station-import-mode"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
            />
            Replace existing stops
          </label>
        </fieldset>
      )}
      {loading && <p role="status">Reading {name}…</p>}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <>
          <p role="status">
            {name} · {valid} valid · {rows.length - valid} need correction
            {duplicates > 0 &&
              ` · ${duplicates} possible ${duplicates === 1 ? 'duplicate' : 'duplicates'}`}{' '}
            · {selected.length} selected
          </p>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: The scrollable table needs a keyboard focus target. */}
          <section className="upload-preview" aria-label="File records" tabIndex={0}>
            <table>
              <caption className="visually-hidden">Review stop records before importing</caption>
              <thead>
                <tr>
                  <th scope="col">Include</th>
                  <th scope="col">Record</th>
                  <th scope="col">Name</th>
                  <th scope="col">Longitude</th>
                  <th scope="col">Latitude</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {preview.map(({ row, issue, duplicate, included }) => {
                  return (
                    <tr key={row.key}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Include record ${row.record}`}
                          checked={included}
                          disabled={!!issue}
                          onChange={(event) => {
                            const checked = event.currentTarget.checked;
                            setSelectionOverrides((current) =>
                              new Map(current).set(row.key, checked),
                            );
                          }}
                        />
                      </td>
                      <td>{row.record}</td>
                      <td>
                        <input
                          aria-label={`Name for record ${row.record}`}
                          value={row.name}
                          placeholder="Automatic name"
                          onChange={(event) => edit(row.key, { name: event.currentTarget.value })}
                        />
                        <small>{row.sourceId && `ID ${row.sourceId}`}</small>
                      </td>
                      <td>
                        <input
                          aria-label={`Longitude for record ${row.record}`}
                          inputMode="decimal"
                          value={row.lng ?? ''}
                          disabled={!!row.issue}
                          onChange={(event) =>
                            edit(row.key, {
                              lng:
                                event.currentTarget.value.trim() === ''
                                  ? null
                                  : Number(event.currentTarget.value),
                            })
                          }
                        />
                      </td>
                      <td>
                        <input
                          aria-label={`Latitude for record ${row.record}`}
                          inputMode="decimal"
                          value={row.lat ?? ''}
                          disabled={!!row.issue}
                          onChange={(event) =>
                            edit(row.key, {
                              lat:
                                event.currentTarget.value.trim() === ''
                                  ? null
                                  : Number(event.currentTarget.value),
                            })
                          }
                        />
                      </td>
                      <td>
                        {issue ??
                          (duplicate
                            ? included
                              ? 'Possible duplicate · included'
                              : 'Possible duplicate · check Include to import'
                            : 'Ready')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      )}
      {total > MAX_LOCATIONS && (
        <p role="alert" className="field-error">
          Select at most {MAX_LOCATIONS - (mode === 'append' ? locations.length : 0)} records, or
          choose Replace. The limit is {MAX_LOCATIONS} stops.
        </p>
      )}
      <div className="button-row">
        <button
          type="button"
          className="primary"
          disabled={loading || selected.length === 0 || total > MAX_LOCATIONS}
          onClick={() => {
            onImport(
              selected.map((row) => ({
                id: crypto.randomUUID(),
                name: row.name,
                lng: row.lng as number,
                lat: row.lat as number,
                ...(row.sourceId ? { sourceId: row.sourceId } : {}),
              })),
              mode,
            );
            onClose();
          }}
        >
          {mode === 'replace' && locations.length > 0 ? 'Replace' : 'Import'}{' '}
          {selected.length || ''} {selected.length === 1 ? 'stop' : 'stops'}
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
