import { type ChangeEvent, type RefObject, useMemo, useRef, useState } from 'react';
import { readPointFile } from '../../adapters/point-file';
import { MAX_LOCATIONS } from '../../domain/locations';
import { candidateIssue, coordinateKey, type PointCandidate } from '../../domain/point-import';
import { Dialog } from '../layout/Dialog';

export interface ImportedPoint {
  lng: number;
  lat: number;
  name: string;
}

type FileRead =
  | { kind: 'empty' }
  | { kind: 'reading'; name: string }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; name: string; candidates: PointCandidate[] };

interface UploadPointsDialogProps {
  dialog: RefObject<HTMLDialogElement | null>;
  locations: readonly ImportedPoint[];
  onClose: () => void;
  onImport: (points: ImportedPoint[], replace: boolean, fileName: string) => void;
}

function preview(candidates: readonly PointCandidate[], existing: readonly ImportedPoint[]) {
  const seen = new Set(existing.map(coordinateKey));
  return candidates.map((candidate) => {
    const issue = candidateIssue(candidate);
    const { lng, lat, name } = candidate;
    const point = issue === null && lng !== null && lat !== null ? { lng, lat, name } : null;
    const key = coordinateKey(candidate);
    const duplicate = point !== null && key !== null && seen.has(key);
    if (key !== null) seen.add(key);
    return {
      candidate,
      point,
      duplicate,
      status: issue ?? (duplicate ? 'Possible duplicate' : 'Ready'),
    };
  });
}

function fileSummary(name: string, rows: ReturnType<typeof preview>): string {
  const duplicates = rows.filter((row) => row.duplicate).length;
  const invalid = rows.filter((row) => row.point === null).length;
  const ready = rows.length - duplicates - invalid;
  const parts = [
    `${name}: ${rows.length} ${rows.length === 1 ? 'record' : 'records'} · ${ready} ready`,
  ];
  if (duplicates)
    parts.push(`${duplicates} possible ${duplicates === 1 ? 'duplicate' : 'duplicates'}`);
  if (invalid) parts.push(`${invalid} ${invalid === 1 ? 'needs' : 'need'} correction`);
  return parts.join(' · ');
}

const coordinate = (value: number | null) =>
  value !== null && Number.isFinite(value) ? value.toFixed(5) : '—';

export function UploadPointsDialog({
  dialog,
  locations,
  onClose,
  onImport,
}: UploadPointsDialogProps) {
  const [file, setFile] = useState<FileRead>({ kind: 'empty' });
  const [replace, setReplace] = useState(false);
  const [choices, setChoices] = useState<Record<number, boolean>>({});
  const readId = useRef(0);
  const rows = useMemo(
    () => (file.kind === 'ready' ? preview(file.candidates, replace ? [] : locations) : []),
    [file, locations, replace],
  );
  const included = (row: (typeof rows)[number]) =>
    row.point !== null && (choices[row.candidate.record] ?? !row.duplicate);
  const points = rows.flatMap((row) => (row.point && included(row) ? [row.point] : []));
  const capacity = MAX_LOCATIONS - (replace ? 0 : locations.length);
  const overLimit = points.length > capacity;
  const count = `${points.length} ${points.length === 1 ? 'Point' : 'Points'}`;

  async function read(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!selected) return;
    const id = ++readId.current;
    setChoices({});
    setFile({ kind: 'reading', name: selected.name });
    try {
      const candidates = await readPointFile(selected);
      if (id === readId.current && dialog.current?.open) {
        setFile({ kind: 'ready', name: selected.name, candidates });
      }
    } catch (error) {
      if (id === readId.current && dialog.current?.open) {
        setFile({
          kind: 'error',
          message: error instanceof Error ? error.message : 'Could not read the file.',
        });
      }
    }
  }

  function close() {
    readId.current++;
    setFile({ kind: 'empty' });
    setReplace(false);
    setChoices({});
    onClose();
  }

  return (
    <Dialog dialog={dialog} titleId="upload-title" onClose={close}>
      <h2 id="upload-title">Upload File</h2>
      <form
        className="upload-points"
        onSubmit={(event) => {
          event.preventDefault();
          if (file.kind !== 'ready' || points.length === 0 || overLimit) return;
          onImport(points, replace, file.name);
          dialog.current?.close();
        }}
      >
        <label className="field-label" htmlFor="point-file">
          Point File
        </label>
        <input
          id="point-file"
          className="field-input"
          type="file"
          accept=".csv,.geojson,.json,.kml"
          aria-describedby={
            file.kind === 'error' ? 'point-file-hint point-file-error' : 'point-file-hint'
          }
          aria-invalid={file.kind === 'error' || undefined}
          onChange={(event) => void read(event)}
        />
        <p id="point-file-hint" className="field-hint">
          CSV, GeoJSON or KML in WGS 84 decimal degrees. Up to 5 MB and 2,000 records.
        </p>
        {file.kind === 'reading' && <p role="status">Reading {file.name}…</p>}
        {file.kind === 'error' && (
          <p id="point-file-error" className="field-error" role="alert">
            {file.message}
          </p>
        )}
        {file.kind === 'ready' && (
          <>
            <p role="status">{fileSummary(file.name, rows)}</p>
            {locations.length > 0 && (
              <fieldset>
                <legend>Current Points</legend>
                <label className="check">
                  <input
                    type="radio"
                    name="point-import-mode"
                    checked={!replace}
                    onChange={() => setReplace(false)}
                  />
                  Add to Current Points ({locations.length})
                </label>
                <label className="check">
                  <input
                    type="radio"
                    name="point-import-mode"
                    checked={replace}
                    onChange={() => setReplace(true)}
                  />
                  Replace Current Points
                </label>
              </fieldset>
            )}
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: The scrollable table needs a keyboard focus target. */}
            <section className="upload-preview" aria-label="File records" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Include</th>
                    <th scope="col">Record</th>
                    <th scope="col">Name</th>
                    <th scope="col">Latitude</th>
                    <th scope="col">Longitude</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const { candidate, point, status } = row;
                    return (
                      <tr key={candidate.record}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Include record ${candidate.record}`}
                            checked={included(row)}
                            disabled={!point}
                            onChange={(event) => {
                              const checked = event.currentTarget.checked;
                              setChoices((previous) => ({
                                ...previous,
                                [candidate.record]: checked,
                              }));
                            }}
                          />
                        </td>
                        <td>{candidate.record}</td>
                        <td>
                          {candidate.name || (
                            <span className="upload-preview__automatic">Automatic</span>
                          )}
                        </td>
                        <td className="upload-preview__coordinate">{coordinate(candidate.lat)}</td>
                        <td className="upload-preview__coordinate">{coordinate(candidate.lng)}</td>
                        <td>{status}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          </>
        )}
        {overLimit && (
          <p className="field-error" role="alert">
            Select at most {capacity} records. The limit is {MAX_LOCATIONS} points.
          </p>
        )}
        <footer>
          <button type="button" className="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button
            type="submit"
            className="button button--primary"
            disabled={file.kind !== 'ready' || points.length === 0 || overLimit}
          >
            {replace ? 'Replace with' : 'Add'} {count}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
