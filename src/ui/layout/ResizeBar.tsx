import { useLayoutEffect, useRef, useState } from 'react';

const KEYBOARD_STEP = 10;

export function ResizeBar({
  axis,
  onResize,
}: {
  axis: 'sidebar' | 'drawer';
  onResize: (value: number | undefined) => void;
}) {
  const sidebar = axis === 'sidebar';
  const panelId = sidebar ? 'panel' : 'drawer-panel';
  const handle = useRef<HTMLHRElement>(null);
  const panelRef = useRef<Element>(null);
  const drag = useRef<{
    pointerId: number;
    position: number;
    value: number;
    lastValue: number;
  } | null>(null);
  const [size, setSize] = useState({ value: 0, min: 0, max: 0 });

  useLayoutEffect(() => {
    const workspace = handle.current?.closest('.app-body');
    const panel = workspace?.querySelector(`#${panelId}`);
    if (!workspace || !panel) return;
    panelRef.current = panel;

    const measure = () => {
      const max = sidebar
        ? Math.max(280, Math.min(540, Math.floor(workspace.clientWidth * 0.45)))
        : Math.floor(workspace.clientHeight * 0.55);
      const min = sidebar ? 280 : 0;
      const bounds = panel.getBoundingClientRect();
      const value = Math.min(
        max,
        Math.max(min, Math.round(sidebar ? bounds.width : bounds.height)),
      );
      setSize((previous) =>
        previous.value === value && previous.min === min && previous.max === max
          ? previous
          : { value, min, max },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(workspace);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [panelId, sidebar]);

  const clamp = (value: number) => Math.max(size.min, Math.min(size.max, value));
  const currentValue = () => {
    const bounds = panelRef.current?.getBoundingClientRect();
    return bounds ? clamp(Math.round(sidebar ? bounds.width : bounds.height)) : size.value;
  };
  const step = (delta: number) => {
    onResize(clamp(currentValue() + delta));
  };

  return (
    <hr
      ref={handle}
      className={`resize-bar resize-bar--${axis}`}
      tabIndex={0}
      aria-label={sidebar ? 'Resize analysis sidebar' : 'Resize Results drawer'}
      aria-orientation={sidebar ? 'vertical' : 'horizontal'}
      aria-controls={panelId}
      aria-valuemin={size.min}
      aria-valuemax={size.max}
      aria-valuenow={size.value}
      aria-valuetext={`${size.value} pixels`}
      title="Double-click to reset size"
      onDoubleClick={() => onResize(undefined)}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        const value = currentValue();
        drag.current = {
          pointerId: event.pointerId,
          position: sidebar ? event.clientX : event.clientY,
          value,
          lastValue: value,
        };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (start?.pointerId === event.pointerId) {
          const delta = sidebar ? event.clientX - start.position : start.position - event.clientY;
          const value = clamp(start.value + delta);
          if (value !== start.lastValue) {
            start.lastValue = value;
            onResize(value);
          }
        }
      }}
      onLostPointerCapture={(event) => {
        if (drag.current?.pointerId === event.pointerId) drag.current = null;
      }}
      onKeyDown={(event) => {
        const decrease = sidebar ? 'ArrowLeft' : 'ArrowDown';
        const increase = sidebar ? 'ArrowRight' : 'ArrowUp';
        switch (event.key) {
          case decrease:
            step(-KEYBOARD_STEP);
            break;
          case increase:
            step(KEYBOARD_STEP);
            break;
          case 'Enter':
            onResize(undefined);
            break;
          case 'Home':
            onResize(size.min);
            break;
          case 'End':
            onResize(size.max);
            break;
          default:
            return;
        }
        event.preventDefault();
      }}
    />
  );
}
