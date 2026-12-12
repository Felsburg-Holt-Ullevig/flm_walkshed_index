import { useEffect, useState } from 'react';
import { MAX_MINUTES, parseMinutes } from '../../domain/walkshed/settings';
import { Disclosure } from '../layout/Disclosure';
import { StepSection } from '../layout/StepSection';
import type { WalkshedPanelProps } from './DeveloperSettings';

const WALK_TIME_TICKS = [15, 30, 45, 60];

export function WalkshedSettingsStep(props: WalkshedPanelProps & { pointCount: number }) {
  const parsed = parseMinutes(props.minutesText);
  const validMinutes = parsed.ok ? parsed.value : null;
  const [lastMinutes, setLastMinutes] = useState(validMinutes ?? 15);
  useEffect(() => {
    if (validMinutes !== null) setLastMinutes(validMinutes);
  }, [validMinutes]);
  const stale = props.hasResults && props.stale;
  const hasRejectedPoints = props.debug.locations.some(
    ({ result }) => result.status === 'Rejected',
  );
  const disabledReason =
    props.pointCount === 0
      ? 'Add at least one point.'
      : props.sourceUrl === null
        ? 'Set a street source in Developer Settings to generate walksheds.'
        : null;

  return (
    <StepSection
      id="step-walkshed"
      title="Create Walksheds"
      initiallyOpen={props.defaultOpen ?? true}
      summary={
        props.minutesError || props.speedError
          ? 'Check settings'
          : `${props.minutesText} min · ${props.speedText} mph`
      }
    >
      <div className="walkshed">
        <label className="field-label" id="walk-time-label" htmlFor="walk-time-number">
          Walk Time
        </label>
        <div className="walk-time__row">
          <div className="walk-time__scale">
            <input
              type="range"
              className="walk-time__slider"
              min={1}
              max={MAX_MINUTES}
              step={1}
              aria-labelledby="walk-time-label"
              aria-valuetext={`${lastMinutes} minutes`}
              value={lastMinutes}
              onChange={(event) => props.onMinutesText(event.currentTarget.value)}
            />
            <div className="walk-time__ticks" aria-hidden="true">
              {WALK_TIME_TICKS.map((minutes) => (
                <span
                  key={minutes}
                  style={{ left: `${((minutes - 1) / (MAX_MINUTES - 1)) * 100}%` }}
                >
                  {minutes}
                </span>
              ))}
            </div>
          </div>
          <input
            id="walk-time-number"
            className="field-input walk-time__number"
            type="text"
            inputMode="numeric"
            maxLength={2}
            value={props.minutesText}
            aria-invalid={props.minutesError ? true : undefined}
            aria-describedby={
              props.minutesError ? 'walk-time-unit walk-time-error' : 'walk-time-unit'
            }
            onChange={(event) => props.onMinutesText(event.currentTarget.value)}
          />
          <span id="walk-time-unit">min</span>
        </div>
        {props.minutesError && (
          <p id="walk-time-error" className="field-error">
            {props.minutesError}
          </p>
        )}
        <Disclosure
          id="advanced-settings"
          className="advanced-settings"
          label={
            props.speedError ? 'Show Advanced Settings · Check speed' : 'Show Advanced Settings'
          }
          expandedLabel="Hide Advanced Settings"
        >
          <label className="walkshed-field">
            Walking Speed (mph)
            <input
              inputMode="decimal"
              value={props.speedText}
              aria-invalid={props.speedError ? true : undefined}
              aria-describedby={
                props.speedError ? 'walk-speed-hint walk-speed-error' : 'walk-speed-hint'
              }
              onChange={(event) => props.onSpeedText(event.currentTarget.value)}
            />
          </label>
          <p id="walk-speed-hint" className="field-hint">
            0.5 to 6.0 mph. Default 2.8.
          </p>
          {props.speedError && (
            <p id="walk-speed-error" className="field-error">
              {props.speedError}
            </p>
          )}
        </Disclosure>
        {props.running ? (
          <button type="button" className="button button--block" onClick={props.onCancel}>
            Cancel
          </button>
        ) : (
          <button
            type="button"
            className="button button--primary button--large button--block"
            disabled={!props.canBuild}
            onClick={props.onBuild}
          >
            {stale ? 'Update Walksheds' : 'Generate Walksheds'}
          </button>
        )}
        {!props.running && !props.canBuild && disabledReason && (
          <p className="field-hint">{disabledReason}</p>
        )}
        <p
          role="status"
          className={
            props.status.kind === 'done' && !hasRejectedPoints
              ? 'walkshed-status visually-hidden'
              : 'walkshed-status'
          }
          data-kind={props.status.kind}
        >
          {props.status.text}
        </p>
      </div>
    </StepSection>
  );
}
