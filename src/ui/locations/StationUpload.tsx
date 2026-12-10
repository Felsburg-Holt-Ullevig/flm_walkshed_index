import { useEffect, useRef, useState } from 'react';
import { readStationFile } from '../../adapters/station-file';
import { type Location, MAX_LOCATIONS } from '../../domain/locations';
import {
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
  onImport: (stations: Location[], mode: 'append' | 'replace') => void;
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
  const edit = (key: string, change: Partial<StationCandidate>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
  return (
    <Modal title="Upload Station File" onClose={onClose}>
      <fieldset
        className="upload-drop"
        aria-label="Station file drop area"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void read(event.dataTransfer.files[0]);
        }}
      >
        <label>
          Choose station file
          <input
            type="file"
            accept=".zip,.geojson,.json,.csv,.kml"
            onChange={(event) => {
              void read(event.currentTarget.files?.[0]);
              event.currentTarget.value = '';
            }}
          />
        </label>
        <p className="hint">Drop a zipped shapefile, GeoJSON, CSV or KML here.</p>
      </fieldset>
      <details>
        <summary>File requirements</summary>
        <p>
          Point stations only. ZIP: matching .shp, .shx, .dbf and .prj files. CSV: longitude,
          latitude and optional name/id columns in WGS 84 decimal degrees. Maximum file size: 5 MB;
          maximum workspace: {MAX_LOCATIONS} stations.
        </p>
        <a
          href="data:text/csv;charset=utf-8,id%2Cname%2Clongitude%2Clatitude%0A001%2CStation%20A%2C-105%2C39.753%0A"
          download="station-template.csv"
        >
          Download CSV template
        </a>
      </details>
      {locations.length > 0 && (
        <fieldset>
          <legend>Existing stations</legend>
          <label className="check">
            <input
              type="radio"
              name="station-import-mode"
              checked={mode === 'append'}
              onChange={() => setMode('append')}
            />
            Append to {locations.length} stations
          </label>
          <label className="check">
            <input
              type="radio"
              name="station-import-mode"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
            />
            Replace existing stations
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
            {name} · {valid} valid · {rows.length - valid} need correction · {selected.length}{' '}
            selected
          </p>
          <div className="upload-preview">
            <table>
              <caption className="visually-hidden">Review station records before importing</caption>
              <thead>
                <tr>
                  <th>Include</th>
                  <th>Name</th>
                  <th>Longitude</th>
                  <th>Latitude</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {preview.map(({ row, issue, duplicate, included }, index) => {
                  return (
                    <tr key={row.key}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Include record ${index + 1}`}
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
                      <td>
                        <input
                          aria-label={`Name for record ${index + 1}`}
                          value={row.name}
                          placeholder="Automatic name"
                          onChange={(event) => edit(row.key, { name: event.currentTarget.value })}
                        />
                        <small>{row.sourceId && `ID ${row.sourceId}`}</small>
                      </td>
                      <td>
                        <input
                          aria-label={`Longitude for record ${index + 1}`}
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
                          aria-label={`Latitude for record ${index + 1}`}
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
                        {issue ?? (duplicate ? 'Possible duplicate — include to keep' : 'Ready')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {total > MAX_LOCATIONS && (
        <p role="alert">
          Select at most {MAX_LOCATIONS - (mode === 'append' ? locations.length : 0)} incoming
          stations, or choose Replace.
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
          {selected.length || ''} {selected.length === 1 ? 'station' : 'stations'}
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
