import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { MAX_DISTANCE_MILES, MIN_DISTANCE_MILES } from '../../domain/walkshed/settings';

export interface DebugLocationRow {
  id: string;
  name: string;
  status: string;
  detail: string;
  outdated: boolean;
}

export interface WalkshedPanelProps {
  mode: 'time' | 'distance';
  onMode: (mode: 'time' | 'distance') => void;
  distanceText: string;
  distanceMiles: number;
  distanceError: string | null;
  onDistanceText: (text: string) => void;
  crossingText: string;
  crossingError: string | null;
  onCrossingText: (text: string) => void;
  autoUpdate: boolean;
  onAutoUpdate: (on: boolean) => void;
  developer?: boolean;
  sourceUrl: string | null;
  sourceCheck: { state: 'idle' | 'checking' | 'ok' | 'error'; text: string };
  /** Returns an error text, or null when the address was saved. */
  onSaveSource: (url: string) => string | null;
  onUseLocalSource: (() => void) | null;
  minutesText: string;
  sliderMinutes: number;
  onMinutesText: (v: string) => void;
  minutesError: string | null;
  speedText: string;
  sliderSpeed: number;
  sliderCrossing: number;
  onSpeedText: (v: string) => void;
  onReset: () => void;
  speedError: string | null;
  canBuild: boolean;
  running: boolean;
  hasResults: boolean;
  stale: boolean;
  onBuild: () => void;
  onCancel: () => void;
  onClear: () => void;
  exportAction?: { enabled: boolean; open: () => void };
  networkStatus?: ReactNode;
  bufferAction?: { ids: readonly string[]; open: (id: string) => void };
  status: { kind: 'idle' | 'running' | 'done' | 'error'; text: string };
  debug: {
    showStreets: boolean;
    onShowStreets: (on: boolean) => void;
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

function AssumptionSlider({
  label,
  value,
  min,
  max,
  increment,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  increment: number;
  onChange: (value: string) => void;
}) {
  const change = (next: number) =>
    onChange(String(Math.min(max, Math.max(min, Number(next.toFixed(3))))));
  return (
    <label className="time-slider">
      <span className="visually-hidden">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step="any"
        value={value}
        onChange={(event) =>
          change(Math.round(Number(event.currentTarget.value) / increment) * increment)
        }
        onKeyDown={(event) => {
          const direction = ['ArrowRight', 'ArrowUp'].includes(event.key)
            ? 1
            : ['ArrowLeft', 'ArrowDown'].includes(event.key)
              ? -1
              : 0;
          if (direction) {
            event.preventDefault();
            // Avoid treating a value on a decimal tick as slightly above or below it.
            const position = Number((value / increment).toPrecision(15));
            change(
              (direction > 0 ? Math.floor(position) + 1 : Math.ceil(position) - 1) * increment,
            );
          }
        }}
      />
    </label>
  );
}

export function WalkshedPanel(props: WalkshedPanelProps) {
  const { sourceUrl, sourceCheck, status, debug } = props;
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const ids = useId();
  const sourceErrorId = `${ids}-source-error`;
  const minutesErrorId = `${ids}-minutes-error`;
  const distanceErrorId = `${ids}-distance-error`;
  const speedErrorId = `${ids}-speed-error`;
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
    const error = props.onSaveSource(draft);
    if (error === null) close();
    else setFormError(error);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    close();
  };

  if (props.developer)
    return (
      <details className="developer-settings panel-options">
        <summary>Developer Settings</summary>
        <section className="walkshed panel-content" aria-label="Developer tools">
          <p className="walkshed-source">Street source: {sourceUrl ?? 'not set'}</p>
          {sourceCheck.state !== 'idle' && <p className="hint">{sourceCheck.text}</p>}
          <div className="button-row">
            <button
              ref={toggle}
              type="button"
              aria-expanded={formOpen}
              onClick={formOpen ? close : open}
            >
              Set street source…
            </button>
          </div>
          {formOpen && (
            <form
              className="walkshed-source-form"
              onSubmit={submit}
              onKeyDown={onKeyDown}
              noValidate
            >
              <label>
                Street layer address
                <input
                  ref={input}
                  type="url"
                  value={draft}
                  aria-describedby={formError ? sourceErrorId : undefined}
                  onChange={(e) => setDraft(e.currentTarget.value)}
                />
              </label>
              {formError && (
                <p id={sourceErrorId} className="field-error" role="alert">
                  {formError}
                </p>
              )}
              <div className="button-row">
                <button type="submit">Save</button>
                <button type="button" onClick={close}>
                  Cancel
                </button>
              </div>
            </form>
          )}
          <details className="walkshed-debug">
            <summary>Debug</summary>
            <label className="check">
              <input
                type="checkbox"
                checked={debug.showStreets}
                onChange={(e) => debug.onShowStreets(e.currentTarget.checked)}
              />
              Show reachable streets
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={debug.showDownloaded}
                onChange={(e) => debug.onShowDownloaded(e.currentTarget.checked)}
              />
              Show downloaded streets
            </label>
            <p>{debug.timing ?? 'No build yet.'}</p>
            <ul>
              {debug.sourceLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p>{debug.squaresLine}</p>
            {debug.locations.length > 0 && (
              <table>
                <caption>Locations</caption>
                <thead>
                  <tr>
                    <th scope="col">Location</th>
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
                Download walksheds (GeoJSON)
              </button>
            </div>
            <p className="hint">
              After a build, click a street on the map, or enter its object id, to see its details.
            </p>
            <form className="walkshed-inspect" onSubmit={submitInspect}>
              <label>
                Street object id
                <input
                  inputMode="numeric"
                  value={inspectText}
                  onChange={(e) => setInspectText(e.currentTarget.value)}
                />
              </label>
              <button type="submit" disabled={!debug.canInspect || !inspectValid}>
                Inspect street
              </button>
            </form>
          </details>
        </section>
      </details>
    );
  const rejected = props.running
    ? []
    : debug.locations.filter((row) => row.status === 'Rejected' && !row.outdated);
  return (
    <div className="workflow-step walkshed-section">
      <div className="walkshed panel-content">
        <p className="hint step-instruction">
          Choose a walking time or distance, then select Generate Walksheds.
        </p>
        <fieldset className="budget-mode" aria-label="Walking budget mode">
          <button
            type="button"
            aria-pressed={props.mode === 'time'}
            onClick={() => props.onMode('time')}
          >
            Time
          </button>
          <button
            type="button"
            aria-pressed={props.mode === 'distance'}
            onClick={() => props.onMode('distance')}
          >
            Distance
          </button>
        </fieldset>
        <div hidden={props.mode !== 'time'}>
          <label className="walkshed-field">
            Walk time (minutes)
            <input
              inputMode="numeric"
              value={props.minutesText}
              aria-invalid={props.minutesError ? true : undefined}
              aria-describedby={props.minutesError ? minutesErrorId : undefined}
              onChange={(e) => props.onMinutesText(e.currentTarget.value)}
            />
          </label>
          <AssumptionSlider
            label="Walking time slider"
            min={1}
            max={60}
            increment={5}
            value={props.sliderMinutes}
            onChange={props.onMinutesText}
          />
          <div className="slider-bounds" aria-hidden="true">
            <span>1 min</span>
            <span>60 min</span>
          </div>
          {props.minutesError && (
            <p id={minutesErrorId} className="field-error">
              {props.minutesError}
            </p>
          )}
        </div>
        <div hidden={props.mode !== 'distance'}>
          <label className="walkshed-field">
            Walking distance (miles)
            <input
              inputMode="decimal"
              value={props.distanceText}
              aria-invalid={!!props.distanceError}
              aria-describedby={props.distanceError ? distanceErrorId : undefined}
              onChange={(event) => props.onDistanceText(event.currentTarget.value)}
            />
          </label>
          <AssumptionSlider
            label="Walking distance slider"
            min={MIN_DISTANCE_MILES}
            max={MAX_DISTANCE_MILES}
            increment={0.25}
            value={props.distanceMiles}
            onChange={props.onDistanceText}
          />
          <div className="slider-bounds" aria-hidden="true">
            <span>¼ mi</span>
            <span>{MAX_DISTANCE_MILES} mi</span>
          </div>
          {props.distanceError && (
            <p id={distanceErrorId} role="alert" className="field-error">
              {props.distanceError}
            </p>
          )}
        </div>
        <details className="advanced-settings">
          <summary>
            <span className="advanced-settings-label">Advanced settings</span>
          </summary>
          {props.mode === 'time' && (
            <>
              <label className="walkshed-field">
                <strong>Walking speed (mph)</strong>
                <input
                  inputMode="decimal"
                  value={props.speedText}
                  aria-invalid={props.speedError ? true : undefined}
                  aria-describedby={props.speedError ? speedErrorId : undefined}
                  onChange={(e) => props.onSpeedText(e.currentTarget.value)}
                />
              </label>
              {props.speedError && (
                <p id={speedErrorId} className="field-error">
                  {props.speedError}
                </p>
              )}
              <AssumptionSlider
                label="Walking speed slider"
                min={0.5}
                max={6}
                increment={0.1}
                value={props.sliderSpeed}
                onChange={props.onSpeedText}
              />
              <div className="slider-bounds">
                <span>0.5 mph</span>
                <span>6 mph</span>
              </div>
              <p className="hint research-note">Walking speed research link coming soon.</p>
              <label className="walkshed-field">
                <strong>Street-crossing delay (seconds)</strong>
                <input
                  inputMode="numeric"
                  value={props.crossingText}
                  aria-invalid={!!props.crossingError}
                  onChange={(event) => props.onCrossingText(event.currentTarget.value)}
                />
              </label>
              {props.crossingError && (
                <p role="alert" className="field-error">
                  {props.crossingError}
                </p>
              )}
              <AssumptionSlider
                label="Street-crossing delay slider"
                min={0}
                max={60}
                increment={1}
                value={props.sliderCrossing}
                onChange={props.onCrossingText}
              />
              <div className="slider-bounds">
                <span>0 sec</span>
                <span>60 sec</span>
              </div>
              <p className="hint research-note">Street-crossing delay research link coming soon.</p>
            </>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={props.autoUpdate}
              onChange={(event) => props.onAutoUpdate(event.currentTarget.checked)}
            />
            Automatically Update Results
          </label>
          <button type="button" onClick={props.onReset}>
            Reset defaults
          </button>
        </details>
        <div className="button-row">
          {props.running ? (
            <button type="button" onClick={props.onCancel}>
              Cancel
            </button>
          ) : (
            <button type="button" disabled={!props.canBuild} onClick={props.onBuild}>
              {props.hasResults && props.stale ? 'Update Walksheds' : 'Generate Walksheds'}
            </button>
          )}
          <button
            type="button"
            disabled={!props.hasResults || props.running}
            onClick={props.onClear}
          >
            Clear walksheds
          </button>
        </div>
        {props.networkStatus}
        {props.hasResults && props.exportAction && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={props.exportAction.open}
            disabled={!props.exportAction.enabled}
          >
            Export Walksheds
          </button>
        )}
        {(props.networkStatus === undefined || status.kind !== 'running') && (
          <p
            role="status"
            className={`walkshed-status${status.kind === 'done' || status.kind === 'idle' ? ' visually-hidden' : ''}`}
            data-kind={status.kind}
          >
            {status.text}
          </p>
        )}
        {rejected.length > 0 && (
          <ul className="walkshed-rejections" aria-label="Stations without walksheds">
            {rejected.map((row) => (
              <li key={row.id}>
                <strong>{row.name}</strong>
                <div>{row.detail}</div>
                {props.bufferAction?.ids.includes(row.id) && (
                  <button type="button" onClick={() => props.bufferAction?.open(row.id)}>
                    Generate Circular Buffer
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {status.kind === 'error' && props.onUseLocalSource && (
          <button type="button" onClick={props.onUseLocalSource}>
            Use local pedestrian network
          </button>
        )}
      </div>
    </div>
  );
}
