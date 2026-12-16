import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { parseCoordinates } from '../../domain/coordinates';
import { type Location, MAX_LOCATIONS } from '../../domain/locations';
import { Modal } from '../workspace/Modal';
import { StationUpload } from './StationUpload';
import { TestStationInputs } from './TestStationInputs';

function StationForm({
  location,
  onSave,
  onCancel,
}: {
  location: Location;
  onSave: (name: string, lng: number, lat: number) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(location.name);
  const [lat, setLat] = useState(location.lat.toFixed(5));
  const [lng, setLng] = useState(location.lng.toFixed(5));
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const errorId = useId();
  useEffect(() => first.current?.focus(), []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError('Enter a name.');
    const parsed = parseCoordinates(lat, lng);
    if (!parsed.ok) return setError(parsed.error);
    onSave(
      name.trim(),
      lng === location.lng.toFixed(5) ? location.lng : parsed.lng,
      lat === location.lat.toFixed(5) ? location.lat : parsed.lat,
    );
  };
  return (
    <form
      className="station-form"
      onSubmit={submit}
      noValidate
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <label>
        Name
        <input ref={first} value={name} onChange={(event) => setName(event.currentTarget.value)} />
      </label>
      <div className="coordinate-fields">
        <label>
          Latitude
          <input
            inputMode="decimal"
            value={lat}
            aria-describedby={error ? errorId : undefined}
            aria-invalid={error ? true : undefined}
            onChange={(event) => {
              setLat(event.currentTarget.value);
              setError(null);
            }}
          />
        </label>
        <label>
          Longitude
          <input
            inputMode="decimal"
            value={lng}
            aria-describedby={error ? errorId : undefined}
            aria-invalid={error ? true : undefined}
            onChange={(event) => {
              setLng(event.currentTarget.value);
              setError(null);
            }}
          />
        </label>
      </div>
      <p className="hint">WGS 84 decimal degrees. Example: 39.753, -105.000.</p>
      {error && (
        <p id={errorId} role="alert" className="field-error">
          {error}
        </p>
      )}
      <div className="button-row">
        <button type="submit" className="primary">
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

type StopEditingProps = {
  checkedIds: readonly string[];
  locations: readonly Location[];
  selectedId: string | null;
  moving: Location | null;
  onSelect: (id: string | null) => void;
  onZoomTo: (location: Location) => void;
  onEdit: (id: string, name: string, lng: number, lat: number) => void;
  onStartMove: (location: Location) => void;
  onFinishMove: (save: boolean) => void;
};

type StopEntryProps = {
  editOnly?: false;
  clearNotice?: { count: number; undo: () => void } | null;
  addMode: boolean;
  undoChange: string | undefined;
  redoChange: string | undefined;
  onToggleAddMode: () => void;
  onImport: (stations: Location[], mode: 'append' | 'replace') => void;
  onReplaceTestStations: (stations: readonly Location[], presetIds: ReadonlySet<string>) => void;
  onRemove: (id: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
};

export function StationInputs(props: StopEditingProps & (StopEntryProps | { editOnly: true })) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [actionsId, setActionsId] = useState<string | null>(null);
  const actionsControl = useId();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const listId = useId();
  const [listHeight, setListHeight] = useState<number | null>(null);
  const [listOverflows, setListOverflows] = useState(false);
  const drag = useRef<{ y: number; height: number; limit: number; moved: boolean } | null>(null);
  useEffect(() => {
    if (!props.locations.length) setListHeight(null);
  }, [props.locations.length]);
  const [confirmClear, setConfirmClear] = useState(false);
  const addTrigger = useRef<HTMLButtonElement>(null);
  const editTrigger = useRef<HTMLButtonElement>(null);
  const selectedRow = useRef<HTMLLIElement>(null);
  const onRemove = props.editOnly ? undefined : props.onRemove;
  const full = props.locations.length >= MAX_LOCATIONS;
  useEffect(() => {
    if (props.selectedId) selectedRow.current?.scrollIntoView({ block: 'nearest' });
    setEditingId(null);
    setActionsId(null);
  }, [props.selectedId]);
  const filtered = props.locations.filter((station) =>
    station.name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()),
  );
  useEffect(() => {
    const el = list.current;
    if (!el || !filtered.length) return;
    const measure = () => setListOverflows(el.scrollHeight > el.clientHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const row of Array.from(el.children)) observer.observe(row);
    measure();
    return () => observer.disconnect();
  }, [filtered.length]);
  return (
    <section className="locations" aria-label={props.editOnly ? 'Edit stops' : 'Stop inputs'}>
      {props.editOnly ? (
        <h3>Edit stops</h3>
      ) : (
        <>
          <p className="hint step-instruction">
            Add stops on the map, upload a file, or load a test example.
          </p>
          <div className="station-entry-actions station-tools">
            <button
              type="button"
              ref={addTrigger}
              aria-pressed={props.addMode}
              disabled={!props.addMode && (full || !!props.moving)}
              onClick={props.onToggleAddMode}
            >
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                {' '}
                <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
                <circle cx="12" cy="10" r="2.5" />
              </svg>{' '}
              {props.addMode ? 'Done adding' : 'Add on Map'}
            </button>
            <button type="button" disabled={!!props.moving} onClick={() => setUploadOpen(true)}>
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
                fill="none"
              >
                <path d="M2 7V5a1 1 0 0 1 1-1h6l2 2h10a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7Z" />
                <path d="M2 9h20" />
              </svg>{' '}
              Upload File
            </button>
          </div>
          {uploadOpen && (
            <StationUpload
              locations={props.locations}
              onImport={props.onImport}
              onClose={() => setUploadOpen(false)}
            />
          )}
          {full && <p className="hint">Maximum of {MAX_LOCATIONS} stops reached.</p>}
        </>
      )}
      {props.locations.length > 0 && (
        <>
          <div className="station-count">
            {props.locations.length} {props.locations.length === 1 ? 'stop' : 'stops'} added
          </div>
          <label className="station-filter">
            <input
              type="search"
              aria-label="Search stop name"
              placeholder="Search stop name"
              value={filter}
              onChange={(event) => setFilter(event.currentTarget.value)}
            />
          </label>
        </>
      )}
      {props.moving && (
        <div className="move-notice" role="status">
          <strong>Moving {props.moving.name}</strong>
          <div className="location-coords">
            {props.moving.lat.toFixed(5)}, {props.moving.lng.toFixed(5)}
          </div>
          <p>
            Drag its marker or click the map. Save to apply, or cancel to keep its original
            position.
          </p>
          <div className="button-row">
            <button type="button" className="primary" onClick={() => props.onFinishMove(true)}>
              Save move
            </button>
            <button type="button" onClick={() => props.onFinishMove(false)}>
              Cancel move
            </button>
          </div>
        </div>
      )}
      {props.locations.length > 0 && (
        <ol
          ref={list}
          id={listId}
          className="location-list"
          style={listHeight === null ? undefined : { maxHeight: listHeight }}
        >
          {filtered.map((station) => {
            const selected = station.id === props.selectedId;
            return (
              <li
                key={station.id}
                ref={selected ? selectedRow : undefined}
                data-selected={selected || undefined}
                data-checked={props.checkedIds.includes(station.id) || undefined}
              >
                <button
                  type="button"
                  className="location-row"
                  aria-pressed={selected}
                  onClick={() => props.onSelect(selected ? null : station.id)}
                >
                  <span className="location-number" aria-hidden="true">
                    {props.locations.indexOf(station) + 1}
                  </span>
                  <span className="location-name">{station.name}</span>
                </button>
                {selected && editingId !== station.id && (
                  <div className="button-row location-actions">
                    <button type="button" onClick={() => props.onZoomTo(station)}>
                      Zoom to
                    </button>
                    <button
                      ref={editTrigger}
                      type="button"
                      aria-label={`Actions for ${station.name}`}
                      aria-expanded={actionsId === station.id}
                      aria-controls={actionsId === station.id ? actionsControl : undefined}
                      onClick={() => setActionsId(actionsId === station.id ? null : station.id)}
                    >
                      <span aria-hidden="true">⋯</span>
                    </button>
                    {actionsId === station.id && (
                      <fieldset
                        id={actionsControl}
                        aria-label="Stop actions"
                        className="button-row stop-action-options"
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.stopPropagation();
                            setActionsId(null);
                            editTrigger.current?.focus();
                          }
                        }}
                      >
                        <button
                          type="button"
                          disabled={!!props.moving}
                          onClick={() => {
                            setActionsId(null);
                            setEditingId(station.id);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={!!props.moving}
                          onClick={() => {
                            setActionsId(null);
                            props.onStartMove(station);
                          }}
                        >
                          Move
                        </button>
                        {onRemove && (
                          <button
                            type="button"
                            disabled={!!props.moving}
                            onClick={() => {
                              setActionsId(null);
                              onRemove(station.id);
                              addTrigger.current?.focus();
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </fieldset>
                    )}
                  </div>
                )}
                {selected && editingId === station.id && (
                  <StationForm
                    location={station}
                    onSave={(name, lng, lat) => {
                      props.onEdit(station.id, name, lng, lat);
                      setEditingId(null);
                      requestAnimationFrame(() => editTrigger.current?.focus());
                    }}
                    onCancel={() => {
                      setEditingId(null);
                      requestAnimationFrame(() => editTrigger.current?.focus());
                    }}
                  />
                )}
              </li>
            );
          })}
        </ol>
      )}
      {filtered.length > 0 && (listOverflows || listHeight !== null) && (
        <button
          type="button"
          className="station-list-resize"
          aria-controls={listId}
          aria-expanded={listHeight !== null}
          aria-label={listHeight === null ? 'Expand stop list' : 'Restore compact stop list'}
          title="Drag to resize, click to expand or restore, or use the up and down arrows"
          onPointerDown={(event) => {
            const el = list.current;
            if (!el || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              y: event.clientY,
              height: el.offsetHeight,
              limit: el.scrollHeight + 2,
              moved: false,
            };
          }}
          onPointerMove={(event) => {
            const start = drag.current;
            if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const delta = event.clientY - start.y;
            if (!start.moved && Math.abs(delta) < 4) return;
            start.moved = true;
            setListHeight(Math.max(72, Math.min(start.limit, start.height + delta)));
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onClick={(event) => {
            if (!event.detail || !drag.current?.moved) {
              setListHeight(listHeight === null ? (list.current?.scrollHeight ?? 0) + 2 : null);
            }
            drag.current = null;
          }}
          onKeyDown={(event) => {
            const el = list.current;
            if (!el || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const target = el.offsetHeight + (event.key === 'ArrowDown' ? 36 : -36);
            setListHeight(
              event.key === 'Home'
                ? null
                : event.key === 'End'
                  ? el.scrollHeight + 2
                  : Math.max(72, Math.min(el.scrollHeight + 2, target)),
            );
          }}
        >
          <span aria-hidden="true" />
        </button>
      )}
      {props.locations.length > 0 && !filtered.length && (
        <p className="hint" role="status">
          No stop names match.
        </p>
      )}
      {!props.editOnly && (
        <>
          <div className="button-row station-history">
            <button
              type="button"
              disabled={!props.undoChange || !!props.moving}
              aria-label={props.undoChange ? `Undo: ${props.undoChange}` : 'Undo'}
              onClick={props.onUndo}
            >
              Undo
            </button>
            <button
              type="button"
              disabled={!props.redoChange || !!props.moving}
              aria-label={props.redoChange ? `Redo: ${props.redoChange}` : 'Redo'}
              onClick={props.onRedo}
            >
              Redo
            </button>
            <button
              className="danger"
              type="button"
              disabled={!props.locations.length || !!props.moving}
              onClick={() => setConfirmClear(true)}
            >
              Clear All
            </button>
          </div>
          {props.clearNotice && !props.locations.length && (
            <div className="clear-stops-status">
              <span role="status">
                Cleared {props.clearNotice.count} {props.clearNotice.count === 1 ? 'stop' : 'stops'}
                .
              </span>{' '}
              <button type="button" onClick={props.clearNotice.undo}>
                Undo
              </button>
            </div>
          )}
          {confirmClear && (
            <Modal title="Clear all stops?" onClose={() => setConfirmClear(false)}>
              <p>Remove all stops and their walksheds? Your walking settings will be retained.</p>
              <div className="button-row">
                <button type="button" onClick={() => setConfirmClear(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    props.onClear();
                    setConfirmClear(false);
                    setFilter('');
                  }}
                >
                  Clear all stops
                </button>
              </div>
            </Modal>
          )}
          <TestStationInputs
            locations={props.locations}
            moving={!!props.moving}
            onReplace={(stations, presetIds) => {
              setFilter('');
              props.onReplaceTestStations(stations, presetIds);
            }}
          />
        </>
      )}
    </section>
  );
}
