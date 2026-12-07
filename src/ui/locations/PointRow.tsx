import type { RefObject } from 'react';
import { defaultPointName, type Location } from '../../domain/locations';
import { MenuButton } from '../layout/MenuButton';
import { PointForm } from './PointForm';

export function PointRow({
  point,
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
          aria-description={
            point.name === defaultPointName(point.number)
              ? undefined
              : `Point number ${point.number}`
          }
          onClick={onSelect}
        >
          <span className="location-number point-badge" aria-hidden="true">
            {point.number}
          </span>
          <span className="location-name point-row__name">{point.name}</span>
        </button>
        <MenuButton
          id={actionsId}
          label={`Actions for ${point.name}`}
          name={point.name}
          coordinates={`${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`}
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
