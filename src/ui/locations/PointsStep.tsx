import { useEffect, useRef, useState } from 'react';
import { defaultPointName, type Location, MAX_LOCATIONS } from '../../domain/locations';
import { IconMapPin } from '../icons';
import { Dialog } from '../layout/Dialog';
import { StepSection } from '../layout/StepSection';
import { AddByCoordinates } from './AddByCoordinates';
import { PointForm } from './PointForm';
import { PointRow } from './PointRow';
import { type ImportedPoint, UploadPointsDialog } from './UploadPointsDialog';

interface LocationsPanelProps {
  nextNumber: number;
  onImport: (points: ImportedPoint[], replace: boolean, fileName: string) => void;
  onAddCoordinates: (lng: number, lat: number, name: string) => void;
  locations: readonly Location[];
  selectedId: string | null;
  addMode: boolean;
  undoChange: string | undefined;
  redoChange: string | undefined;
  onToggleAddMode: () => void;
  onSelect: (id: string | null) => void;
  onZoomTo: (location: Location) => void;
  onEdit: (id: string, name: string, lng: number, lat: number) => void;
  onRemove: (id: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  canClear: boolean;
  onClear: () => void;
}

export function PointsStep(props: LocationsPanelProps) {
  const { locations, selectedId, addMode } = props;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [coordinatesOpen, setCoordinatesOpen] = useState(false);
  const clearDialog = useRef<HTMLDialogElement>(null);
  const clearTrigger = useRef<HTMLButtonElement>(null);
  const addTrigger = useRef<HTMLButtonElement>(null);
  const uploadDialog = useRef<HTMLDialogElement>(null);
  const uploadTrigger = useRef<HTMLButtonElement>(null);
  const coordinatesTrigger = useRef<HTMLButtonElement>(null);
  const closeCoordinates = () => {
    setCoordinatesOpen(false);
    coordinatesTrigger.current?.focus();
  };
  const full = locations.length >= MAX_LOCATIONS;
  const [filter, setFilter] = useState('');
  const matchesFilter = (name: string) =>
    name.trim().toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
  const shown = locations.filter((location) => matchesFilter(location.name));
  const editingPoint =
    editingId === selectedId ? locations.find((location) => location.id === editingId) : undefined;
  const selectedRow = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (selectedId && !editingId) selectedRow.current?.scrollIntoView({ block: 'nearest' });
    if (selectedId !== editingId) setEditingId(null);
  }, [selectedId, editingId]);

  return (
    <StepSection id="step-points" title="Add Points" initiallyOpen>
      <div className="points-panel">
        <div className="button-row point-actions">
          <button
            type="button"
            className="button button--map-action button--large"
            aria-pressed={addMode}
            id="add-point"
            ref={addTrigger}
            disabled={full && !addMode}
            onClick={props.onToggleAddMode}
          >
            <IconMapPin size={18} /> Add on Map
          </button>
          <button
            type="button"
            className="button"
            ref={coordinatesTrigger}
            disabled={full && !coordinatesOpen}
            aria-expanded={coordinatesOpen}
            aria-controls="add-by-coordinates"
            onClick={() => {
              if (coordinatesOpen) {
                closeCoordinates();
              } else {
                setEditingId(null);
                setCoordinatesOpen(true);
              }
            }}
          >
            Coordinates
          </button>
          <button
            type="button"
            className="button"
            ref={uploadTrigger}
            aria-haspopup="dialog"
            onClick={() => uploadDialog.current?.showModal()}
          >
            Upload File
          </button>
        </div>
        <UploadPointsDialog
          dialog={uploadDialog}
          locations={locations}
          onClose={() => uploadTrigger.current?.focus()}
          onImport={(points, replace, fileName) => {
            setFilter('');
            props.onImport(points, replace, fileName);
          }}
        />
        {full && <p className="hint">Maximum of {MAX_LOCATIONS} points reached.</p>}
        {locations.length > 0 && (
          <div className="points-filter">
            <label htmlFor="points-filter">Filter Points</label>
            <input
              id="points-filter"
              type="search"
              className="field-input"
              placeholder="Name"
              aria-describedby={filter.trim() ? 'points-filter-count' : undefined}
              value={filter}
              onChange={(event) => setFilter(event.currentTarget.value)}
            />
            {filter.trim() && (
              <span id="points-filter-count">
                {shown.length} of {locations.length} {locations.length === 1 ? 'point' : 'points'}
              </span>
            )}
          </div>
        )}
        {editingPoint ? (
          <PointForm
            key={editingPoint.id}
            point={editingPoint}
            onSave={(name, lng, lat) => {
              props.onEdit(editingPoint.id, name, lng, lat);
              setEditingId(null);
              (
                document.getElementById(`select-${editingPoint.id}`) ??
                document.getElementById('points-filter')
              )?.focus();
            }}
            onClose={() => {
              setEditingId(null);
              (
                document.getElementById(`actions-${editingPoint.id}-trigger`) ??
                document.getElementById('points-filter')
              )?.focus();
            }}
          />
        ) : coordinatesOpen ? (
          <AddByCoordinates
            nextName={defaultPointName(props.nextNumber)}
            disabled={full}
            onAdd={(lng, lat, name) => {
              if (!matchesFilter(name || defaultPointName(props.nextNumber))) setFilter('');
              props.onAddCoordinates(lng, lat, name);
            }}
            onClose={closeCoordinates}
          />
        ) : null}
        {locations.length > 0 &&
          (shown.length === 0 ? (
            <p className="hint">No points match “{filter.trim()}”.</p>
          ) : (
            <ol className="location-list point-list" aria-label="Points">
              {shown.map((location, visibleIndex) => {
                const selected = location.id === selectedId;
                return (
                  <PointRow
                    key={location.id}
                    point={location}
                    selected={selected}
                    rowRef={selected ? selectedRow : undefined}
                    onSelect={() => props.onSelect(selected ? null : location.id)}
                    onStartEdit={() => {
                      setCoordinatesOpen(false);
                      props.onSelect(location.id);
                      setEditingId(location.id);
                    }}
                    onRename={(name) => {
                      props.onEdit(location.id, name, location.lng, location.lat);
                      if (!matchesFilter(name)) {
                        document.getElementById('points-filter')?.focus();
                      }
                    }}
                    onZoom={() => {
                      props.onSelect(location.id);
                      props.onZoomTo(location);
                    }}
                    onDelete={() => {
                      props.onRemove(location.id);
                      if (locations.length === 1) setFilter('');
                      const next = shown[visibleIndex + 1] ?? shown[visibleIndex - 1];
                      requestAnimationFrame(() =>
                        document.getElementById(next ? `select-${next.id}` : 'add-point')?.focus(),
                      );
                    }}
                  />
                );
              })}
            </ol>
          ))}
        <div className="button-row point-history">
          <button
            type="button"
            disabled={!props.undoChange}
            aria-label={props.undoChange ? `Undo: ${props.undoChange}` : 'Undo'}
            title={props.undoChange ? `Undo: ${props.undoChange}` : undefined}
            onClick={props.onUndo}
          >
            Undo
          </button>
          <button
            type="button"
            disabled={!props.redoChange}
            aria-label={props.redoChange ? `Redo: ${props.redoChange}` : 'Redo'}
            title={props.redoChange ? `Redo: ${props.redoChange}` : undefined}
            onClick={props.onRedo}
          >
            Redo
          </button>
          <button
            type="button"
            ref={clearTrigger}
            aria-haspopup="dialog"
            disabled={!props.canClear}
            onClick={() => clearDialog.current?.showModal()}
          >
            Clear All
          </button>
        </div>
      </div>
      <Dialog
        dialog={clearDialog}
        titleId="clear-points-title"
        descriptionId="clear-points-description"
        onClose={() => {
          const trigger = props.canClear ? clearTrigger : addTrigger;
          trigger.current?.focus();
        }}
      >
        <h2 id="clear-points-title">Clear All?</h2>
        <p id="clear-points-description">
          This removes all points, walksheds, and index results. Undo restores points only.
        </p>
        <footer className="clear-points-actions">
          <button type="button" className="button" onClick={() => clearDialog.current?.close()}>
            Cancel
          </button>
          <button
            type="button"
            className="button button--danger"
            onClick={() => {
              clearDialog.current?.close();
              setFilter('');
              props.onClear();
            }}
          >
            Clear All
          </button>
        </footer>
      </Dialog>
    </StepSection>
  );
}
