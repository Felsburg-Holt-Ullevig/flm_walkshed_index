import { type ReactNode, useId, useState } from 'react';
import { MAX_DISTANCE_MILES, MIN_DISTANCE_MILES } from '../../domain/walkshed/settings';
import type {
  DeveloperSettingsProps as DeveloperProps,
  DebugLocationRow as DeveloperRow,
} from './DeveloperSettings';

export interface DebugLocationRow extends DeveloperRow {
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

  sourceUrl: string | null;
  sourceCheck: { state: 'idle' | 'checking' | 'ok' | 'error'; text: string };
  /** Returns an error text, or null when the address was saved. */
  onSaveSource: DeveloperProps['onSaveSource'];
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
  debug: Omit<DeveloperProps['debug'], 'locations'> & { locations: readonly DebugLocationRow[] };
}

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
        step={increment === 1 ? 1 : 'any'}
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
  const { status, debug } = props;
  const ids = useId();
  const [advanced, setAdvanced] = useState(false);
  const minutesErrorId = `${ids}-minutes-error`;
  const distanceErrorId = `${ids}-distance-error`;
  const speedErrorId = `${ids}-speed-error`;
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
          <div className="slider-bounds time-ticks" aria-hidden="true">
            <span>1 min</span>
            {[15, 30, 45].map((minutes) => (
              <span key={minutes} style={{ left: `${((minutes - 1) / 59) * 100}%` }}>
                {minutes}
              </span>
            ))}
            <span>60</span>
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

        {props.mode === 'time' && (
          <section className="advanced-settings">
            <h3>
              <button
                type="button"
                className="settings-toggle"
                aria-expanded={advanced}
                aria-controls={`${ids}-assumptions`}
                onClick={() => setAdvanced(!advanced)}
              >
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="m5 3 5 5-5 5" />
                </svg>
                <span>
                  Optional Settings:<small>Walking Speed and Crossing Delay</small>
                </span>
              </button>
            </h3>
            <div id={`${ids}-assumptions`} hidden={!advanced} className="advanced-fields">
              <div className="assumption-group">
                <label className="walkshed-field">
                  <span>Walking speed (mph)</span>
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
              </div>
              <div className="assumption-group">
                <label className="walkshed-field">
                  <span>Street crossing delay (seconds)</span>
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
                  label="Street crossing delay slider"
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
                <p className="hint research-note">
                  Street crossing delay research link coming soon.
                </p>
              </div>

              <button type="button" onClick={props.onReset}>
                Reset defaults
              </button>
            </div>
          </section>
        )}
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
