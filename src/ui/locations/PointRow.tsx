import type { RefObject } from 'react';
import type { Location } from '../../domain/locations';
import { MenuButton } from '../layout/MenuButton';
import { PointForm } from './PointForm';

export function PointRow({
  point,
  number,
  selected,
  editing,
  rowRef,
  onSelect,
  onStartEdit,
  onZoom,
  onDelete,
  onEdit,
  onCloseEdit,
}: {
  point: Location;
  number: number;
  selected: boolean;
  editing: boolean;
  rowRef: RefObject<HTMLLIElement | null> | undefined;
  onSelect: () => void;
  onStartEdit: () => void;
  onZoom: () => void;
  onDelete: () => void;
  onEdit: (name: string, lng: number, lat: number) => void;
  onCloseEdit: () => void;
}) {
  const actionsId = `actions-${point.id}`;
  const selectId = `select-${point.id}`;
  return (
    <li className="point-row" ref={rowRef} data-selected={selected || undefined}>
      <div className="point-row__main">
        <button
          type="button"
          className="location-row point-row__select"
          id={selectId}
          aria-pressed={selected}
          onClick={onSelect}
        >
          <span className="location-number point-badge" aria-hidden="true">
            {number}
          </span>
          <span className="point-row__text">
            <span className="location-name point-row__name">
              {point.name}
              {selected && <span className="point-row__tag"> · Selected</span>}
            </span>
            <span className="location-coords point-row__coords">
              {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
            </span>
          </span>
        </button>
        <MenuButton
          id={actionsId}
          label={`Actions for ${point.name}`}
          items={[
            { label: 'Edit', run: onStartEdit },
            { label: 'Zoom To', run: onZoom },
            { label: 'Delete', run: onDelete },
          ]}
        />
      </div>
      {editing && (
        <PointForm
          point={point}
          onSave={(name, lng, lat) => {
            onEdit(name, lng, lat);
            document.getElementById(selectId)?.focus();
          }}
          onClose={() => {
            onCloseEdit();
            document.getElementById(`${actionsId}-trigger`)?.focus();
          }}
        />
      )}
    </li>
  );
}
