import { StepSection } from '../layout/StepSection';

export function IndexAnalysisStep({
  enabled,
  hasRows,
  pointCount,
  stale,
  canRun,
  disabledReason,
  onRun,
}: {
  enabled: boolean;
  hasRows: boolean;
  pointCount: number;
  stale: boolean;
  canRun: boolean;
  disabledReason: string | null;
  onRun: () => void;
}) {
  if (!enabled)
    return <StepSection key="inactive" id="step-index" title="Run Index Analysis" inactive />;

  const count = `${pointCount} ${pointCount === 1 ? 'point' : 'points'}`;
  return (
    <StepSection
      key="enabled"
      id="step-index"
      title="Run Index Analysis"
      initiallyOpen
      summary={hasRows ? count : 'Not run'}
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
        <p role="status" className="walkshed-status">
          {hasRows ? `Sample index values calculated for ${count}.` : ''}
        </p>
      </div>
    </StepSection>
  );
}
