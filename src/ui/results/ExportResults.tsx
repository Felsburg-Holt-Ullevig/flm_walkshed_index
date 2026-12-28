import { useRef, useState } from 'react';
import { downloadLocal, safeFilename } from '../../adapters/project-file';
import {
  buildResultArtifact,
  type ExportArtifact,
  type ExportFormat,
  exportSummary,
  packageArtifacts,
} from '../../adapters/results-export';
import type { WorkspaceDocument } from '../../application/workspace-document';
import { Modal } from '../workspace/Modal';

function localExportDate(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function ExportResults({
  getProject,
  selected,
  eligibleIds,
  indexEligible,
  onClose,
}: {
  getProject: () => WorkspaceDocument;
  selected: readonly string[];
  eligibleIds: readonly string[];
  indexEligible: boolean;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [formats, setFormats] = useState<ExportFormat[]>([indexEligible ? 'xlsx' : 'geojson']);
  const [filename, setFilename] = useState(
    `${safeFilename(getProject().name)}_${localExportDate()}`,
  );
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [successful, setSuccessful] = useState<ExportArtifact[]>([]);
  const closeButton = useRef<HTMLButtonElement>(null);
  const sequence = useRef(0);
  const snapshot = useRef<WorkspaceDocument | null>(null);
  const snapshotIds = useRef<string[]>([]);
  const snapshotEligible = useRef<string[]>([]);
  const snapshotName = useRef('');
  const failedFormats = useRef<ExportFormat[]>([]);
  const project = getProject();
  const ids = scope === 'all' ? project.locations.locations.map((row) => row.id) : [...selected];
  const complete = ids.filter((id) => eligibleIds.includes(id)).length;
  const label =
    scope === 'all'
      ? `All Stops (${ids.length})`
      : `Selected Stops Only (${ids.length} of ${project.locations.locations.length})`;
  const download = (files: readonly ExportArtifact[]) => {
    const saved = snapshot.current;
    if (!saved || !files.length) return;
    if (files.length === 1 && files[0]) downloadLocal(files[0].name, files[0].bytes, files[0].type);
    else
      downloadLocal(
        `${safeFilename(filename)}.zip`,
        packageArtifacts(files, exportSummary(saved, snapshotIds.current)),
        'application/zip',
      );
  };
  const run = async (retry = false) => {
    const request = ++sequence.current;
    if (!retry) {
      const current = getProject();
      snapshot.current = structuredClone(current);
      snapshotIds.current = [...ids];
      snapshotEligible.current = [...eligibleIds];
      snapshotName.current = safeFilename(filename);
    }
    const saved = snapshot.current;
    if (!saved) return;
    const requestedFormats = retry ? [...failedFormats.current] : [...formats];
    failedFormats.current = [];
    closeButton.current?.focus();
    setRunning(true);
    setErrors([]);
    const files: ExportArtifact[] = retry ? [...successful] : [];
    setSuccessful(files);
    const failed: string[] = [];
    for (const [i, format] of requestedFormats.entries()) {
      if (sequence.current !== request) return;
      setProgress(`Preparing ${format.toUpperCase()} · ${i + 1} of ${requestedFormats.length}`);
      await new Promise((resolve) => setTimeout(resolve, 0));
      try {
        const file = await buildResultArtifact(
          format,
          saved,
          snapshotIds.current,
          snapshotEligible.current,
          snapshotName.current,
        );
        if (sequence.current !== request) return;
        files.push(file);
        setSuccessful([...files]);
      } catch (cause) {
        failedFormats.current.push(format);
        console.warn('Results export failed', format, cause);
        failed.push(`Could not prepare the ${format.toUpperCase()} file.`);
      }
    }
    if (sequence.current !== request) return;
    setRunning(false);
    setErrors(failed);
    setProgress(failed.length ? 'Select Retry Failed Formats to try again.' : 'Download prepared.');
    if (!failed.length) download(files);
  };
  return (
    <Modal
      title="Export Results"
      onClose={() => {
        sequence.current++;
        onClose();
      }}
    >
      <fieldset disabled={running}>
        <legend>Stops to Include</legend>
        <label className="check">
          <input
            type="radio"
            name="export-scope"
            checked={scope === 'all'}
            onChange={() => setScope('all')}
          />
          All Stops ({project.locations.locations.length})
        </label>
        <label className="check">
          <input
            type="radio"
            name="export-scope"
            disabled={!selected.length}
            checked={scope === 'selected'}
            onChange={() => setScope('selected')}
          />
          Selected Stops Only ({selected.length} of {project.locations.locations.length})
        </label>
      </fieldset>
      <fieldset disabled={running}>
        <legend>File Formats</legend>
        {(
          [
            ['xlsx', 'Excel (.xlsx)'],
            ['csv', 'CSV (.csv)'],
            ['shp', 'Shapefile (.zip)'],
            ['geojson', 'GeoJSON (.geojson)'],
          ] as const
        ).map(([format, label]) => (
          <label className="check" key={format}>
            <input
              type="checkbox"
              checked={formats.includes(format)}
              disabled={(format === 'xlsx' || format === 'csv') && !indexEligible}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                setFormats((current) =>
                  checked ? [...current, format] : current.filter((item) => item !== format),
                );
              }}
            />
            {label}
          </label>
        ))}
        <label className="check">
          <input type="checkbox" disabled aria-describedby="export-pdf-reason" />
          PDF (.pdf)
        </label>
        <p id="export-pdf-reason" className="hint">
          PDF export is unavailable.
        </p>
      </fieldset>
      {!indexEligible && (
        <p className="hint">Run the Walkshed Index to export XLSX or CSV files.</p>
      )}
      <p>
        {complete} current walksheds · {ids.length - complete} incomplete or outdated
      </p>
      {project.index && <p className="hint">Index values are illustrative concept samples.</p>}
      <label>
        File Name
        <input
          value={filename}
          disabled={running}
          onChange={(event) => setFilename(event.currentTarget.value)}
        />
      </label>
      {progress && <p role="status">{progress}</p>}
      {errors.length > 0 && (
        <div role="alert">
          {errors.map((error) => (
            <p key={error}>{error}</p>
          ))}
        </div>
      )}
      <div className="button-row">
        {running ? (
          <button
            type="button"
            onClick={() => {
              sequence.current++;
              setRunning(false);
              setProgress('Export canceled. Completed files remain available.');
            }}
          >
            Cancel Export
          </button>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={!formats.length || !ids.length || !complete || !filename.trim()}
            onClick={() => {
              void run();
            }}
          >
            {`Download Results — ${label}`}
          </button>
        )}
        {successful.length > 0 && !running && (
          <button type="button" onClick={() => download(successful)}>
            Download Prepared Files
          </button>
        )}
        {errors.length > 0 && !running && (
          <button
            type="button"
            onClick={() => {
              void run(true);
            }}
          >
            Retry Failed Formats
          </button>
        )}
        {successful.length > 0 && !running && (
          <button
            type="button"
            onClick={() => {
              if (snapshot.current)
                downloadLocal(
                  `${snapshotName.current}-summary.txt`,
                  exportSummary(snapshot.current, snapshotIds.current),
                  'text/plain;charset=utf-8',
                );
            }}
          >
            Download Analysis Summary
          </button>
        )}
        <button
          ref={closeButton}
          type="button"
          onClick={() => {
            sequence.current++;
            onClose();
          }}
        >
          Close
        </button>
      </div>
    </Modal>
  );
}
