import type { ReactNode } from 'react';
import { IconLayers } from '../icons';
import { Popover } from '../layout/Popover';

export function MapLayersPopover({ children }: { children: ReactNode }) {
  return (
    <Popover id="map-layers" label="Map Layers" icon={<IconLayers />}>
      <fieldset id="map-layers" className="map-layers" aria-labelledby="map-layers-title">
        <h2 id="map-layers-title">Map Layers</h2>
        {children}
      </fieldset>
    </Popover>
  );
}
