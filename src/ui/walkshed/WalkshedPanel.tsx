import { type ReactNode, useId } from 'react';
import {
  MAX_CROSSING_SEC,
  MAX_DISTANCE_MILES,
  MAX_MINUTES,
  MAX_SPEED_MPH,
  MIN_CROSSING_SEC,
  MIN_DISTANCE_MILES,
  MIN_MINUTES,
  MIN_SPEED_MPH,
} from '../../domain/walkshed/settings';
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
  /** Why Create Walksheds is unavailable, when the reason is not a settings error. */
  buildBlockedReason?: string | null;
  running: boolean;
  hasResults: boolean;
  stale: boolean;
  onBuild: () => void;
  onCancel: () => void;
  onClear: () => void;
  stopEditor?: ReactNode;
  networkStatus?: ReactNode;
  bufferAction?: { ids: readonly string[]; open: (id: string) => void };
  status: {
    kind: 'idle' | 'running' | 'done' | 'error';
    text: string;
    retry?: boolean;
    report?: boolean;
  };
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

const MILE_FRACTIONS: Readonly<Record<number, string>> = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
const formatMiles = (miles: number) => `${MILE_FRACTIONS[miles] ?? miles} mi`;
const TIME_TICKS = [15, 30, 45];
const tickPosition = (minutes: number) =>
  `${((minutes - MIN_MINUTES) / (MAX_MINUTES - MIN_MINUTES)) * 100}%`;

export function WalkshedPanel(props: WalkshedPanelProps) {
  const { status, debug } = props;
  const ids = useId();
  const minutesErrorId = `${ids}-minutes-error`;
  const distanceErrorId = `${ids}-distance-error`;
  const rejected = props.running
    ? []
    : debug.locations.filter((row) => row.status === 'Rejected' && !row.outdated);
  const statusMessage = (props.networkStatus === undefined || status.kind !== 'running') && (
    <p
      role="status"
      className={`walkshed-status${status.kind === 'done' || status.kind === 'idle' ? ' visually-hidden' : ''}`}
      data-kind={status.kind}
    >
      {status.text}
    </p>
  );
  return (
    <div className="walkshed-section">
      <div className="walkshed panel-content">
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
            Walk Time (min)
            <input
              inputMode="numeric"
              value={props.minutesText}
              aria-invalid={props.minutesError ? true : undefined}
              aria-describedby={props.minutesError ? minutesErrorId : undefined}
              onChange={(e) => props.onMinutesText(e.currentTarget.value)}
            />
          </label>
          <AssumptionSlider
            label="Walking Time Slider"
            min={MIN_MINUTES}
            max={MAX_MINUTES}
            increment={5}
            value={props.sliderMinutes}
            onChange={props.onMinutesText}
          />
          <div className="slider-bounds time-ticks" aria-hidden="true">
            <span>{`${MIN_MINUTES} min`}</span>
            {TIME_TICKS.map((minutes) => (
              <span key={minutes} style={{ left: tickPosition(minutes) }}>
                {minutes}
              </span>
            ))}
            <span>{MAX_MINUTES}</span>
          </div>
          {props.minutesError && (
            <p id={minutesErrorId} className="field-error">
              {props.minutesError}
            </p>
          )}
        </div>
        <div hidden={props.mode !== 'distance'}>
          <label className="walkshed-field">
            Walking Distance (mi)
            <input
              inputMode="decimal"
              value={props.distanceText}
              aria-invalid={!!props.distanceError}
              aria-describedby={props.distanceError ? distanceErrorId : undefined}
              onChange={(event) => props.onDistanceText(event.currentTarget.value)}
            />
          </label>
          <AssumptionSlider
            label="Walking Distance Slider"
            min={MIN_DISTANCE_MILES}
            max={MAX_DISTANCE_MILES}
            increment={0.25}
            value={props.distanceMiles}
            onChange={props.onDistanceText}
          />
          <div className="slider-bounds" aria-hidden="true">
            <span>{formatMiles(MIN_DISTANCE_MILES)}</span>
            <span>{formatMiles(MAX_DISTANCE_MILES)}</span>
          </div>
          {props.distanceError && (
            <p id={distanceErrorId} role="alert" className="field-error">
              {props.distanceError}
            </p>
          )}
        </div>

        {status.kind === 'error' && statusMessage}
        {status.report && (
          <p className="hint">
            If the problem continues,{' '}
            <a
              href="https://github.com/Felsburg-Holt-Ullevig/flm_walkshed_index/issues/new/choose"
              target="_blank"
              rel="noreferrer"
            >
              report it to the project team on GitHub
            </a>
            .
          </p>
        )}
        {rejected.length > 0 && (
          <ul className="walkshed-rejections" aria-label="Stops without walksheds">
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
            Use Local Pedestrian Network
          </button>
        )}
        <WalkshedOptionalSettings {...props} />
        {props.stopEditor}
        {props.networkStatus}
        {status.kind !== 'error' && statusMessage}
      </div>
    </div>
  );
}

export function WalkshedAction(props: WalkshedPanelProps) {
  const { status } = props;
  return (
    <>
      {' '}
      {props.running ? (
        <button type="button" onClick={props.onCancel}>
          Cancel
        </button>
      ) : (
        <button
          type="button"
          className="primary"
          disabled={!props.canBuild}
          aria-describedby={
            !props.canBuild && props.buildBlockedReason ? 'build-blocked-reason' : undefined
          }
          onClick={props.onBuild}
        >
          {status.retry
            ? 'Retry Walksheds'
            : props.hasResults && props.stale
              ? 'Update Walksheds'
              : 'Create Walksheds'}
        </button>
      )}
      {!props.running && !props.canBuild && props.buildBlockedReason && (
        <p id="build-blocked-reason" className="hint">
          {props.buildBlockedReason}
        </p>
      )}
    </>
  );
}
function WalkshedOptionalSettings(props: WalkshedPanelProps) {
  const ids = useId();
  const speedErrorId = `${ids}-speed-error`;
  return (
    <details className="workflow-disclosure walkshed" hidden={props.mode !== 'time'}>
      <summary>Optional Settings</summary>
      <div className="advanced-fields">
        <div className="assumption-group">
          <label className="walkshed-field">
            <span>Walking Speed (mph)</span>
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
            label="Walking Speed Slider"
            min={MIN_SPEED_MPH}
            max={MAX_SPEED_MPH}
            increment={0.1}
            value={props.sliderSpeed}
            onChange={props.onSpeedText}
          />
          <div className="slider-bounds">
            <span>{`${MIN_SPEED_MPH} mph`}</span>
            <span>{`${MAX_SPEED_MPH} mph`}</span>
          </div>
        </div>
        <div className="assumption-group">
          <label className="walkshed-field">
            <span>Street Crossing Delay (sec)</span>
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
            label="Street Crossing Delay Slider"
            min={MIN_CROSSING_SEC}
            max={MAX_CROSSING_SEC}
            increment={1}
            value={props.sliderCrossing}
            onChange={props.onCrossingText}
          />
          <div className="slider-bounds">
            <span>{`${MIN_CROSSING_SEC} sec`}</span>
            <span>{`${MAX_CROSSING_SEC} sec`}</span>
          </div>
        </div>

        <button type="button" onClick={props.onReset}>
          Reset Defaults
        </button>
      </div>
    </details>
  );
}
