import { useEffect, useId, useRef, useState } from 'react';
import type { StreetDetail } from '../../application/walkshed/protocol';
import { type EndNode, REACH_TEXT } from '../../domain/walkshed/inspect';

export type Inspection =
  | { fsId: number; state: 'loading' }
  | { fsId: number; state: 'missing' }
  | { fsId: number; state: 'error'; error: string }
  | { fsId: number; state: 'ready'; detail: StreetDetail };

export interface InspectionContext {
  runId: number;
  sourceUrl: string;
  walkMinutes: number;
  walkSpeedMph: number;
  /** Location names by id. */
  names: ReadonlyMap<string, string>;
}

interface StreetInspectorProps {
  inspection: Inspection;
  context: InspectionContext;
  onClose: () => void;
}

const fieldText = (value: unknown): string =>
  value === null || value === undefined
    ? '(null)'
    : typeof value === 'string'
      ? value === ''
        ? '(empty)'
        : value
      : JSON.stringify(value);

const minutesText = (m: number | null) => (m === null ? 'not reached' : `${m.toFixed(1)} min`);

function endText(end: EndNode): string {
  const near = end.nearbyKeys.length
    ? ` · nearby unjoined nodes: ${end.nearbyKeys.join('; ')}`
    : '';
  return `${end.key} · ${end.degree} segment(s)${end.degree === 1 ? ' (dead end)' : ''}${near}`;
}

/** Everything the card shows, as one object for pasting into an issue. */
export function inspectionJson(detail: StreetDetail, context: InspectionContext): string {
  return JSON.stringify(
    {
      street: {
        objectId: detail.fsId,
        objectIdField: detail.objectIdField,
        fields: Object.fromEntries(detail.fields),
        missingOptional: detail.missingOptional,
        lengthFt: Math.round(detail.lengthFt * 10) / 10,
        vertexCount: detail.vertexCount,
        segmentCount: detail.segmentCount,
        squares: detail.squares,
        start: detail.start,
        end: detail.end,
      },
      walksheds: detail.locations.map((l) => ({
        location: context.names.get(l.locationId) ?? l.locationId,
        locationId: l.locationId,
        reach: l.reach,
        startMinutes: l.startMinutes === null ? null : Math.round(l.startMinutes * 100) / 100,
        endMinutes: l.endMinutes === null ? null : Math.round(l.endMinutes * 100) / 100,
        reachedVertices: l.reachedVertices,
        vertexCount: l.vertexCount,
        snapped: l.snapped,
      })),
      run: {
        runId: context.runId,
        sourceUrl: context.sourceUrl,
        walkMinutes: context.walkMinutes,
        walkSpeedMph: context.walkSpeedMph,
      },
    },
    null,
    2,
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard access can be refused (permissions, insecure origin); fall back to a selection.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

/**
 * Details of one street, docked over the map. It stays open, with selectable text, until it is
 * closed or replaced by another street; map clicks elsewhere leave it in place.
 */
export function StreetInspector({ inspection, context, onClose }: StreetInspectorProps) {
  const card = useRef<HTMLElement>(null);
  const headingId = useId();
  const [copied, setCopied] = useState('');

  // Rendered with the object id as its key, so each street opens a fresh card with focus.
  useEffect(() => {
    card.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const detail = inspection.state === 'ready' ? inspection.detail : null;
  const name = detail?.fields.find(([key]) => key === 'name')?.[1];
  const copy = (label: string, text: string) => {
    void copyText(text).then((ok) => setCopied(ok ? `${label} copied.` : 'Copy failed.'));
  };

  return (
    <section
      ref={card}
      className="street-inspector"
      role="dialog"
      aria-labelledby={headingId}
      tabIndex={-1}
      data-fsid={inspection.fsId}
    >
      <header>
        <h2 id={headingId}>
          Street {inspection.fsId}
          {typeof name === 'string' && name !== '' ? ` — ${name}` : ''}
        </h2>
        <button type="button" onClick={onClose} aria-label="Close street details">
          ×
        </button>
      </header>
      {inspection.state === 'loading' && <p>Loading…</p>}
      {inspection.state === 'missing' && (
        <p>No street with object id {inspection.fsId} is loaded for the last build.</p>
      )}
      {inspection.state === 'error' && <p className="field-error">{inspection.error}</p>}
      {detail && (
        <>
          <div className="button-row">
            <button type="button" onClick={() => copy('Details', inspectionJson(detail, context))}>
              Copy as JSON
            </button>
            <button type="button" onClick={() => copy('Object id', String(detail.fsId))}>
              Copy object id
            </button>
          </div>
          <p role="status" className="hint">
            {copied}
          </p>
          <h3>Walksheds ({context.walkMinutes} min)</h3>
          {detail.locations.length === 0 ? (
            <p>No walksheds were built in the last run.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">Location</th>
                  <th scope="col">Result</th>
                  <th scope="col">Start → end</th>
                </tr>
              </thead>
              <tbody>
                {detail.locations.map((l) => (
                  <tr key={l.locationId} data-reach={l.reach}>
                    <td>{context.names.get(l.locationId) ?? '(deleted)'}</td>
                    <td>
                      {REACH_TEXT[l.reach]} ({l.reachedVertices} of {l.vertexCount} vertices)
                      {l.snapped ? '. The location snapped onto this street.' : ''}
                    </td>
                    <td>
                      {minutesText(l.startMinutes)} → {minutesText(l.endMinutes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h3>Source fields</h3>
          <table>
            <tbody>
              {detail.fields.map(([key, value]) => (
                <tr key={key}>
                  <th scope="row">{key}</th>
                  <td>{fieldText(value)}</td>
                </tr>
              ))}
              {detail.missingOptional.map((key) => (
                <tr key={`missing-${key}`}>
                  <th scope="row">{key}</th>
                  <td>not in layer</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Geometry and graph</h3>
          <table>
            <tbody>
              <tr>
                <th scope="row">Length</th>
                <td>{detail.lengthFt.toFixed(1)} ft</td>
              </tr>
              <tr>
                <th scope="row">Vertices</th>
                <td>
                  {detail.vertexCount} ({detail.segmentCount} segment(s))
                </td>
              </tr>
              <tr>
                <th scope="row">Start node</th>
                <td>{endText(detail.start)}</td>
              </tr>
              <tr>
                <th scope="row">End node</th>
                <td>{endText(detail.end)}</td>
              </tr>
              <tr>
                <th scope="row">Download squares</th>
                <td>{detail.squares.join(', ')}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
