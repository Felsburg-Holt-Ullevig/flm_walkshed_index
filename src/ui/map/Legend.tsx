import { useState } from 'react';
import { IconChevronDown } from '../icons';

export function Legend({
  initiallyOpen,
  points,
  walksheds,
  generated,
}: {
  initiallyOpen: boolean;
  points: boolean;
  walksheds: boolean;
  generated: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <section className="legend" aria-label="Map Legend">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="legend-items"
        onClick={() => setOpen(!open)}
      >
        Legend <IconChevronDown />
      </button>
      <ul id="legend-items" hidden={!open}>
        {points && (
          <li>
            <span className="legend__point" aria-hidden="true" />
            Point
          </li>
        )}
        {points && (
          <li>
            <span className="legend__point legend__point--selected" aria-hidden="true" />
            Selected Point
          </li>
        )}
        {walksheds && (
          <li>
            <span className="legend__walkshed" aria-hidden="true" />
            {generated ? 'Network Walkshed (Unscored)' : 'Walkshed (Not Yet Generated)'}
          </li>
        )}
      </ul>
    </section>
  );
}
