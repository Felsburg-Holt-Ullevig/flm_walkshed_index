import type { ReactNode } from 'react';
import { IconFit, IconMinus, IconPlus } from '../icons';
import { MapLayersPopover } from './MapLayersPopover';

export function MapControls({
  zoomIn,
  zoomOut,
  fit,
  hasPoints,
  children,
}: {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  hasPoints: boolean;
  children: ReactNode;
}) {
  return (
    <div className="map-controls">
      <div className="map-controls__zoom">
        <button type="button" aria-label="Zoom In" title="Zoom In" onClick={zoomIn}>
          <IconPlus />
        </button>
        <button type="button" aria-label="Zoom Out" title="Zoom Out" onClick={zoomOut}>
          <IconMinus />
        </button>
      </div>
      <button
        type="button"
        aria-label="Zoom to All Points"
        title="Zoom to All Points"
        disabled={!hasPoints}
        onClick={fit}
      >
        <IconFit />
      </button>

      <MapLayersPopover>{children}</MapLayersPopover>
    </div>
  );
}
