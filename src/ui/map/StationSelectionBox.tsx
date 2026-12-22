import { type PointerEvent, useEffect, useRef, useState } from 'react';

type Point = { x: number; y: number };
type Box = { left: number; top: number; width: number; height: number };

function rectangle(start: Point, end: Point): Box {
  return {
    left: Math.min(start.x, end.x),
    top: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

function position(event: PointerEvent<HTMLDivElement>): Point {
  const bounds = event.currentTarget.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(bounds.width, event.clientX - bounds.left)),
    y: Math.max(0, Math.min(bounds.height, event.clientY - bounds.top)),
  };
}

export function StationSelectionBox({
  onFinish,
  onWheel,
}: {
  onFinish: (box: Box | null) => void;
  onWheel: (event: WheelEvent) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const start = useRef<Point | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    const element = surface.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      // Keep the selection box anchored to the map while a box is being drawn.
      if (!start.current) onWheel(event);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [onWheel]);
  return (
    <div
      ref={surface}
      className="station-selection-box"
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = position(event);
      }}
      onPointerMove={(event) => {
        if (start.current && event.currentTarget.hasPointerCapture(event.pointerId))
          setBox(rectangle(start.current, position(event)));
      }}
      onPointerUp={(event) => {
        if (!start.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const area = rectangle(start.current, position(event));
        onFinish(area.width >= 3 && area.height >= 3 ? area : null);
      }}
      onPointerCancel={() => onFinish(null)}
    >
      {box ? (
        <div style={box} />
      ) : (
        <span className="visually-hidden" role="status">
          Drag a box around stop dots
        </span>
      )}
    </div>
  );
}
