import { useRef } from 'react';

export function ResizeHandle({
  axis,
  value,
  min,
  max,
  onChange,
  onReset,
  controls,
}: {
  axis: 'sidebar' | 'results';
  value: number;
  min: number;
  max: number;
  onChange: (value: number, startValue?: number) => void;
  controls: string;
  onReset: () => void;
}) {
  const drag = useRef<{ position: number; value: number } | null>(null);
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
        drag.current = { position: vertical ? event.clientX : event.clientY, value };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const delta = (vertical ? event.clientX : event.clientY) - drag.current.position;
        const next = drag.current.value + (vertical ? delta : -delta);
        onChange(vertical ? clamp(next) : Math.max(0, Math.min(max, next)), drag.current.value);
      }}
      onPointerUp={(event) => {
        drag.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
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
