import { useEffect, useRef, useState } from 'react';
import { defaultPointName, type Location, MAX_LOCATIONS } from '../../domain/locations';
import { IconPlus } from '../icons';
import { StepSection } from '../layout/StepSection';
import { AddByCoordinates } from './AddByCoordinates';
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
  onClear: () => void;
}

export function PointsStep(props: LocationsPanelProps) {
  const { locations, selectedId, addMode } = props;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [coordinatesOpen, setCoordinatesOpen] = useState(false);
  const uploadDialog = useRef<HTMLDialogElement>(null);
  const uploadTrigger = useRef<HTMLButtonElement>(null);
  const coordinatesTrigger = useRef<HTMLButtonElement>(null);
  const closeCoordinates = () => {
    setCoordinatesOpen(false);
    coordinatesTrigger.current?.focus();
  };
  const full = locations.length >= MAX_LOCATIONS;
  const [filter, setFilter] = useState('');
  const shown = locations.filter((location) =>
    location.name.trim().toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()),
  );
  const selectedRow = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (selectedId) selectedRow.current?.scrollIntoView({ block: 'nearest' });
    if (selectedId !== editingId) setEditingId(null);
  }, [selectedId, editingId]);

  return (
    <StepSection
      id="step-points"
      title="Points"
      initiallyOpen
      summary={locations.length === 1 ? '1 point' : `${locations.length} points`}
    >
      <div className="points-panel">
        <div className="button-row point-actions">
          <button
            type="button"
            className="button button--primary button--large"
            aria-pressed={addMode}
            id="add-point"
            disabled={full && !addMode}
            onClick={props.onToggleAddMode}
          >
            <IconPlus /> Add Point
          </button>
          <button
            type="button"
            className="button button--large"
            ref={coordinatesTrigger}
            disabled={full && !coordinatesOpen}
            aria-expanded={coordinatesOpen}
            aria-controls="add-by-coordinates"
            onClick={() => (coordinatesOpen ? closeCoordinates() : setCoordinatesOpen(true))}
          >
            Add by Coordinates
          </button>
          <button
            type="button"
            className="button button--large"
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
        {coordinatesOpen && (
          <AddByCoordinates
            nextName={defaultPointName(props.nextNumber)}
            disabled={full}
            onAdd={props.onAddCoordinates}
            onClose={closeCoordinates}
          />
        )}
        {full && <p className="hint">Maximum of {MAX_LOCATIONS} points reached.</p>}
        {locations.length === 0 ? (
          <p className="hint">No points yet.</p>
        ) : (
          <>
            <div className="points-filter">
              <label htmlFor="points-filter">Filter Points</label>
              <div className="points-filter__row">
                <input
                  id="points-filter"
                  type="search"
                  className="field-input"
                  placeholder="Name"
                  aria-describedby="points-filter-count"
                  value={filter}
                  onChange={(event) => setFilter(event.currentTarget.value)}
                />
                <span id="points-filter-count">
                  {shown.length} of {locations.length} {locations.length === 1 ? 'point' : 'points'}
                </span>
              </div>
            </div>
            {shown.length === 0 ? (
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
                      editing={selected && editingId === location.id}
                      rowRef={selected ? selectedRow : undefined}
                      onSelect={() => props.onSelect(selected ? null : location.id)}
                      onStartEdit={() => {
                        props.onSelect(location.id);
                        setEditingId(location.id);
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
                          document
                            .getElementById(next ? `select-${next.id}` : 'add-point')
                            ?.focus(),
                        );
                      }}
                      onEdit={(name, lng, lat) => {
                        props.onEdit(location.id, name, lng, lat);
                        setEditingId(null);
                      }}
                      onCloseEdit={() => setEditingId(null)}
                    />
                  );
                })}
              </ol>
            )}
          </>
        )}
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
          <button type="button" disabled={locations.length === 0} onClick={props.onClear}>
            Clear All
          </button>
        </div>
      </div>
    </StepSection>
  );
}
