import { StepSection } from '../layout/StepSection';

export function IndexAnalysisStep({
  enabled,
  hasRows,
  pointCount,
  stale,
  canRun,
  disabledReason,
  onRun,
  onClear,
}: {
  enabled: boolean;
  hasRows: boolean;
  pointCount: number;
  stale: boolean;
  canRun: boolean;
  disabledReason: string | null;
  onRun: () => void;
  onClear: () => void;
}) {
  if (!enabled)
    return <StepSection key="inactive" id="step-index" title="Index Analysis" inactive />;

  return (
    <StepSection
      key="enabled"
      id="step-index"
      title="Index Analysis"
      initiallyOpen
      summary={hasRows ? `Sample values · ${pointCount} points` : 'Not run'}
      status={
        <>
          <span className="pill pill--neutral">Sample</span>
          {stale && <span className="pill pill--warning">Out of Date</span>}
        </>
      }
    >
      <div className="walkshed">
        <button
          type="button"
          className="button button--primary button--large button--block"
          disabled={!canRun}
          aria-describedby={disabledReason ? 'sample-index-disabled' : undefined}
          onClick={onRun}
        >
          {stale ? 'Update Index' : 'Run Index'}
        </button>
        {!canRun && disabledReason && (
          <p id="sample-index-disabled" className="field-hint">
            {disabledReason}
          </p>
        )}
        {hasRows && (
          <button type="button" className="link-button" onClick={onClear}>
            Clear Index
          </button>
        )}
        <p role="status" className="walkshed-status">
          {hasRows ? `Sample index values calculated for ${pointCount} points.` : ''}
        </p>
      </div>
    </StepSection>
  );
}
