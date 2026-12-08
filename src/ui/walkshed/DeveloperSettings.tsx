import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';

export interface DebugLocationRow {
  name: string;
  status: string;
  detail: string;
}

export interface WalkshedPanelProps {
  /** Whether the section starts expanded; it stays under the user's control afterwards. */
  defaultOpen?: boolean;
  sourceUrl: string | null;
  sourceCheck: { state: 'idle' | 'checking' | 'ok' | 'error'; text: string };
  /** Returns an error text, or null when the address was saved. */
  onSaveSource: (url: string, token: string) => string | null;
  minutesText: string;
  onMinutesText: (v: string) => void;
  minutesError: string | null;
  speedText: string;
  onSpeedText: (v: string) => void;
  speedError: string | null;
  canBuild: boolean;
  running: boolean;
  hasResults: boolean;
  stale: boolean;
  onBuild: () => void;
  onCancel: () => void;
  onClear: () => void;
  status: { kind: 'idle' | 'running' | 'done' | 'error'; text: string };
  debug: {
    showStreets: boolean;
    onShowStreets: (on: boolean) => void;
    showSnapConnections: boolean;
    onShowSnapConnections: (on: boolean) => void;
    showDownloaded: boolean;
    onShowDownloaded: (on: boolean) => void;
    canInspect: boolean;
    onInspect: (fsId: number) => void;
    timing: string | null;
    sourceLines: readonly string[];
    squaresLine: string;
    locations: readonly DebugLocationRow[];
    canDownload: boolean;
    onDownload: () => void;
  };
}

const EXAMPLE_SOURCE =
  'http://127.0.0.1:8086/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0';

export function DeveloperSettings(props: WalkshedPanelProps) {
  const { sourceUrl, sourceCheck, debug } = props;
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const tokenInput = useRef<HTMLInputElement>(null);
  const ids = useId();
  const sourceErrorId = `${ids}-source-error`;

  const [inspectText, setInspectText] = useState('');
  const inspectId = Number(inspectText.trim());
  const inspectValid = inspectText.trim() !== '' && Number.isInteger(inspectId);
  const submitInspect = (event: FormEvent) => {
    event.preventDefault();
    if (inspectValid && debug.canInspect) debug.onInspect(inspectId);
  };

  useEffect(() => {
    if (formOpen) input.current?.focus();
  }, [formOpen]);

  const open = () => {
    // Reopening starts from the saved value, never an abandoned edit.
    setDraft(sourceUrl ?? EXAMPLE_SOURCE);
    setFormError(null);
    setFormOpen(true);
  };
  const close = () => {
    setFormOpen(false);
    setFormError(null);
    toggle.current?.focus();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const error = props.onSaveSource(draft, tokenInput.current?.value ?? '');
    if (error === null) close();
    else setFormError(error);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    close();
  };

  return (
    // Narrow screens stack the panel above the map, so the section can start collapsed there.
    <details className="dev-settings">
      <summary>Developer Settings</summary>
      <div className="panel-content">
        <p className="walkshed-source">Street source: {sourceUrl ?? 'not set'}</p>
        {sourceCheck.state !== 'idle' && <p className="hint">{sourceCheck.text}</p>}
        <div className="button-row">
          <button
            ref={toggle}
            type="button"
            aria-expanded={formOpen}
            onClick={formOpen ? close : open}
          >
            Set Street Source…
          </button>
        </div>
        {formOpen && (
          <form className="walkshed-source-form" onSubmit={submit} onKeyDown={onKeyDown} noValidate>
            <label>
              Street Layer Address
              <input
                ref={input}
                type="url"
                value={draft}
                aria-describedby={formError ? sourceErrorId : undefined}
                onChange={(e) => setDraft(e.currentTarget.value)}
              />
            </label>
            <label>
              ArcGIS Access Token (optional)
              <input ref={tokenInput} type="password" autoComplete="off" />
            </label>
            <p className="hint">Enter a token for this session. Saving a blank token removes it.</p>
            {formError && (
              <p id={sourceErrorId} className="field-error" role="alert">
                {formError}
              </p>
            )}
            <div className="button-row">
              <button type="submit" disabled={props.running}>
                Save
              </button>
              <button type="button" onClick={close}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <label className="check">
          <input
            type="checkbox"
            checked={debug.showStreets}
            onChange={(e) => debug.onShowStreets(e.currentTarget.checked)}
          />
          Show Reachable Streets
        </label>
        <label className="check snap-connections-check">
          <input
            type="checkbox"
            checked={debug.showSnapConnections}
            disabled={!debug.showStreets}
            onChange={(e) => debug.onShowSnapConnections(e.currentTarget.checked)}
          />
          Show Snap Connections
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={debug.showDownloaded}
            onChange={(e) => debug.onShowDownloaded(e.currentTarget.checked)}
          />
          Show Downloaded Streets
        </label>
        <p className="dev-timing">{debug.timing ?? 'No run yet.'}</p>
        <ul>
          {debug.sourceLines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="dev-squares">{debug.squaresLine}</p>
        {debug.locations.length > 0 && (
          <table>
            <caption>Points</caption>
            <thead>
              <tr>
                <th scope="col">Point</th>
                <th scope="col">Result</th>
                <th scope="col">Detail</th>
              </tr>
            </thead>
            <tbody>
              {debug.locations.map((row, index) => (
                // Names can repeat, so the position disambiguates.
                // biome-ignore lint/suspicious/noArrayIndexKey: rows are a static snapshot
                <tr key={`${index}-${row.name}`}>
                  <td>{row.name}</td>
                  <td>{row.status}</td>
                  <td>{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="button-row">
          <button type="button" disabled={!debug.canDownload} onClick={debug.onDownload}>
            Download Walksheds (GeoJSON)
          </button>
        </div>
        <p className="hint">
          After a run, click a street on the map, or enter its object ID, to see its details.
        </p>
        <form className="walkshed-inspect" onSubmit={submitInspect}>
          <label>
            Street Object ID
            <input
              inputMode="numeric"
              value={inspectText}
              onChange={(e) => setInspectText(e.currentTarget.value)}
            />
          </label>
          <button type="submit" disabled={!debug.canInspect || !inspectValid}>
            Inspect Street
          </button>
        </form>
      </div>
    </details>
  );
}
