import { useRef } from 'react';

export function ResizeHandle({
  axis,
  value,
  min,
  max,
  onChange,
  onReset,
  onEnd,
  controls,
}: {
  axis: 'sidebar' | 'results';
  value: number;
  min: number;
  max: number;
  onChange: (value: number, startValue?: number) => void;
  controls: string;
  onReset: () => void;
  /** Called once when a pointer drag ends, with the last dragged value and the starting value. */
  onEnd?: (value: number, startValue: number) => void;
}) {
  const drag = useRef<{ position: number; value: number; last: number } | null>(null);
  const finish = () => {
    const ended = drag.current;
    drag.current = null;
    delete document.documentElement.dataset.panelResizing;
    if (ended) onEnd?.(ended.last, ended.value);
  };
  const clamp = (next: number) => Math.max(min, Math.min(max, next));
  const vertical = axis === 'sidebar';
  return (
    <hr
      className={`resize-handle resize-handle--${axis}`}
      tabIndex={0}
      aria-label={vertical ? 'Resize stop controls' : 'Resize results panel'}
      title="Drag or use arrows to resize. Double-click or press Enter to reset."
      onDoubleClick={onReset}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-controls={controls}
      aria-valuemin={Math.min(min, value)}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      aria-valuetext={`${Math.round(value)} pixels`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { position: vertical ? event.clientX : event.clientY, value, last: value };
        // The map keeps its content still while a panel is dragged (see MapView).
        document.documentElement.dataset.panelResizing = 'true';
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const delta = (vertical ? event.clientX : event.clientY) - drag.current.position;
        const next = drag.current.value + (vertical ? delta : -delta);
        const bounded = vertical ? clamp(next) : Math.max(0, Math.min(max, next));
        drag.current.last = bounded;
        onChange(bounded, drag.current.value);
      }}
      onPointerUp={(event) => {
        finish();
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          onReset();
          return;
        }
        const increase = vertical ? 'ArrowRight' : 'ArrowUp';
        const decrease = vertical ? 'ArrowLeft' : 'ArrowDown';
        if (![increase, decrease, 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        onChange(
          event.key === 'Home'
            ? min
            : event.key === 'End'
              ? max
              : clamp(value + (event.key === increase ? 10 : -10)),
        );
      }}
    />
  );
}
