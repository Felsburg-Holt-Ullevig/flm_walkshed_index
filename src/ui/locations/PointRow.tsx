import { type RefObject, useEffect, useRef, useState } from 'react';
import { defaultPointName, type Location } from '../../domain/locations';
import { MenuButton } from '../layout/MenuButton';

export function PointRow({
  point,
  selected,
  rowRef,
  onSelect,
  onStartEdit,
  onRename,
  onZoom,
  onDelete,
}: {
  point: Location;
  selected: boolean;
  rowRef: RefObject<HTMLLIElement | null> | undefined;
  onSelect: () => void;
  onStartEdit: () => void;
  onRename: (name: string) => void;
  onZoom: () => void;
  onDelete: () => void;
}) {
  const actionsId = `actions-${point.id}`;
  const selectId = `select-${point.id}`;
  const [renaming, setRenaming] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!renaming) return;
    nameInput.current?.focus({ preventScroll: true });
    nameInput.current?.select();
  }, [renaming]);

  const finishRename = () => {
    document.getElementById(`${actionsId}-trigger`)?.focus({ preventScroll: true });
    setRenaming(false);
  };
  const badge = (
    <span className="location-number point-badge" aria-hidden="true">
      {point.number}
    </span>
  );
  return (
    <li className="point-row" ref={rowRef} data-selected={selected || undefined}>
      <div className="point-row__main">
        {renaming ? (
          <form
            className="location-row point-row__select point-row__rename"
            onSubmit={(event) => {
              event.preventDefault();
              const input = nameInput.current;
              const name = input?.value.trim();
              if (!name) {
                input?.setCustomValidity('Enter a name.');
                input?.reportValidity();
                return;
              }
              finishRename();
              onRename(name);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              finishRename();
            }}
          >
            {badge}
            <input
              ref={nameInput}
              type="text"
              className="field-input point-row__name-input"
              aria-label="Point name"
              defaultValue={point.name}
              autoComplete="off"
              enterKeyHint="done"
              required
              onChange={(event) => event.currentTarget.setCustomValidity('')}
              onBlur={() => setRenaming(false)}
            />
          </form>
        ) : (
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
            {badge}
            <span className="location-name point-row__name">{point.name}</span>
          </button>
        )}
        <MenuButton
          id={actionsId}
          label={`Actions for ${point.name}`}
          anchored
          items={[
            { label: 'Rename', run: () => setRenaming(true) },
            { label: 'Edit Coordinates', run: onStartEdit },
            { label: 'Zoom To', run: onZoom },
            { label: 'Delete Point', run: onDelete },
          ]}
        />
      </div>
    </li>
  );
}
