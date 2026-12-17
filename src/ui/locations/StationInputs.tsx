import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  defaultStopName,
  type Location,
  MAX_LOCATIONS,
  type NewLocation,
} from '../../domain/locations';
import { StationUpload } from './StationUpload';

function RenameForm({
  stop,
  onRename,
  onDone,
}: {
  stop: Location;
  onRename: (name: string) => void;
  onDone: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, []);
  const finish = (save: boolean) => {
    if (finished.current) return;
    const name = input.current?.value.trim() ?? '';
    if (save && !name) {
      input.current?.setCustomValidity('Enter a name.');
      input.current?.reportValidity();
      return;
    }
    finished.current = true;
    if (save && name !== stop.name) onRename(name);
    onDone();
  };
  return (
    <form
      className="location-row stop-rename"
      onSubmit={(event) => {
        event.preventDefault();
        finish(true);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      }}
    >
      <span className="location-number" aria-hidden="true">
        {stop.number}
      </span>
      <input
        ref={input}
        type="text"
        className="stop-rename-input"
        aria-label="Stop name"
        defaultValue={stop.name}
        maxLength={200}
        autoComplete="off"
        enterKeyHint="done"
        required
        onChange={(event) => event.currentTarget.setCustomValidity('')}
        onBlur={(event) => {
          if (event.currentTarget.value.trim()) finish(true);
          else finish(false);
        }}
      />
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
  onRename: (id: string, name: string) => void;
  onStartMove: (location: Location) => void;
  onFinishMove: (save: boolean) => void;
  onRemove: (id: string) => void;
};

type StopEntryProps = {
  editOnly?: false;
  storageAvailable: boolean;
  addMode: boolean;
  onToggleAddMode: () => void;
  onImport: (stations: NewLocation[], mode: 'append' | 'replace', fileName: string) => void;
  undoChange: string | undefined;
  redoChange: string | undefined;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
};

export function StationInputs(props: StopEditingProps & (StopEntryProps | { editOnly: true })) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [actionsId, setActionsId] = useState<string | null>(null);
  const actionsControl = useId();
  const actionsPopover = useRef<HTMLFieldSetElement>(null);
  useLayoutEffect(() => {
    if (!actionsId) return;
    const menu = actionsPopover.current;
    const trigger = document.getElementById(`${actionsControl}-trigger-${actionsId}`);
    if (!menu || !trigger) return;
    menu.showPopover();
    const position = (event?: Event) => {
      if (event?.target === menu || !menu.matches(':popover-open')) return;
      const anchor = trigger.getBoundingClientRect();
      const { width, height } = menu.getBoundingClientRect();
      const viewport = document.documentElement;
      if (event && (anchor.bottom <= 0 || anchor.top >= viewport.clientHeight)) {
        menu.hidePopover();
        return;
      }
      const gap = 4;
      menu.style.left = `${Math.max(gap, Math.min(anchor.right - width, viewport.clientWidth - width - gap))}px`;
      const maxTop = viewport.clientHeight - height - gap;
      const preferredTop =
        anchor.bottom + gap <= maxTop ? anchor.bottom + gap : anchor.top - height - gap;
      menu.style.top = `${Math.max(gap, Math.min(preferredTop, maxTop))}px`;
    };
    position();
    menu.querySelector('button')?.focus({ preventScroll: true });
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [actionsControl, actionsId]);
  const focusActions = (id: string) =>
    document.getElementById(`${actionsControl}-trigger-${id}`)?.focus();
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const listId = useId();
  const [listHeight, setListHeight] = useState<number | null>(null);
  const [listOverflows, setListOverflows] = useState(false);
  const drag = useRef<{ y: number; height: number; limit: number; moved: boolean } | null>(null);
  useEffect(() => {
    if (!props.locations.length) setListHeight(null);
  }, [props.locations.length]);
  const addTrigger = useRef<HTMLButtonElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const selectedRow = useRef<HTMLLIElement>(null);
  const full = props.locations.length >= MAX_LOCATIONS;
  useEffect(() => {
    if (props.selectedId) selectedRow.current?.scrollIntoView({ block: 'nearest' });
    setRenamingId(null);
    setActionsId(null);
  }, [props.selectedId]);
  const matchesFilter = (name: string) =>
    name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
  const filtered = props.locations.filter((station) => matchesFilter(station.name));
  // A stop added or imported while filtering would be hidden, so the filter clears.
  const knownIds = useRef(new Set(props.locations.map(({ id }) => id)));
  useEffect(() => {
    const added = props.locations.filter(({ id }) => !knownIds.current.has(id));
    knownIds.current = new Set(props.locations.map(({ id }) => id));
    const query = filter.trim().toLocaleLowerCase();
    if (query && added.some(({ name }) => !name.toLocaleLowerCase().includes(query))) setFilter('');
  }, [props.locations, filter]);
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
    <section
      className="locations"
      aria-label={props.editOnly ? 'Edit Existing Stops' : 'Stop inputs'}
    >
      {!props.editOnly && (
        <>
          <p className="hint step-instruction">
            Add stops on the map, upload a file, or load example stops.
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
            {filter.trim() && (
              <span id={`${listId}-shown`} className="station-filter-count">
                {' '}
                · {filtered.length} shown
              </span>
            )}
          </div>
          <label className="station-filter">
            <input
              type="search"
              aria-label="Search stop name"
              placeholder="Search stop name"
              aria-describedby={filter.trim() ? `${listId}-shown` : undefined}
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
          {filtered.map((station, index) => {
            const selected = station.id === props.selectedId;
            return (
              <li
                key={station.id}
                ref={selected ? selectedRow : undefined}
                data-selected={selected || undefined}
                data-checked={props.checkedIds.includes(station.id) || undefined}
              >
                <div className="stop-row">
                  {renamingId === station.id ? (
                    <RenameForm
                      stop={station}
                      onRename={(name) => props.onRename(station.id, name)}
                      onDone={() => {
                        setRenamingId(null);
                        focusActions(station.id);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="location-row"
                      aria-pressed={selected}
                      aria-description={
                        station.name === defaultStopName(station.number)
                          ? undefined
                          : `Stop number ${station.number}`
                      }
                      onClick={() => props.onSelect(selected ? null : station.id)}
                    >
                      <span className="location-number" aria-hidden="true">
                        {station.number}
                      </span>
                      <span className="location-name">{station.name}</span>
                    </button>
                  )}
                  <button
                    id={`${actionsControl}-trigger-${station.id}`}
                    className="stop-action-trigger"
                    type="button"
                    aria-label={`Actions for ${station.name}`}
                    aria-expanded={actionsId === station.id}
                    aria-controls={actionsId === station.id ? actionsControl : undefined}
                    onClick={() => {
                      setRenamingId(null);
                      setActionsId(actionsId === station.id ? null : station.id);
                    }}
                  >
                    <span aria-hidden="true">⋯</span>
                  </button>
                </div>
                {actionsId === station.id && (
                  <fieldset
                    id={actionsControl}
                    aria-label="Stop actions"
                    className="stop-actions-popover"
                    ref={actionsPopover}
                    popover="auto"
                    onToggle={(event) => {
                      if (!event.currentTarget.matches(':popover-open'))
                        setActionsId((current) => (current === station.id ? null : current));
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Escape') return;
                      event.stopPropagation();
                      setActionsId(null);
                      focusActions(station.id);
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActionsId(null);
                        props.onZoomTo(station);
                        focusActions(station.id);
                      }}
                    >
                      Zoom to
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActionsId(null);
                        setRenamingId(station.id);
                      }}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      disabled={!!props.moving}
                      onClick={() => {
                        setActionsId(null);
                        props.onStartMove(station);
                        focusActions(station.id);
                      }}
                    >
                      Move
                    </button>
                    <button
                      type="button"
                      disabled={!!props.moving}
                      onClick={(event) => {
                        setActionsId(null);
                        props.onRemove(station.id);
                        // Focus moves to the next stop, or the previous one at the end.
                        const neighbor = filtered[index + 1] ?? filtered[index - 1];
                        const summary = event.currentTarget
                          .closest('details')
                          ?.querySelector('summary');
                        requestAnimationFrame(() => {
                          if (neighbor) focusActions(neighbor.id);
                          else if (!props.editOnly) addTrigger.current?.focus();
                          else if (summary?.isConnected) summary.focus();
                          else
                            document
                              .querySelector<HTMLElement>('.analysis-tabs [aria-selected="true"]')
                              ?.focus();
                        });
                      }}
                    >
                      Delete
                    </button>
                  </fieldset>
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
      {!props.editOnly && (props.locations.length > 0 || props.undoChange || props.redoChange) && (
        <div className="stop-history button-row">
          <button
            ref={undoButton}
            type="button"
            disabled={!props.undoChange || !!props.moving}
            aria-label={props.undoChange ? `Undo: ${props.undoChange}` : 'Undo'}
            title={props.undoChange ? `Undo: ${props.undoChange}` : undefined}
            onClick={props.onUndo}
          >
            Undo
          </button>
          <button
            type="button"
            disabled={!props.redoChange || !!props.moving}
            aria-label={props.redoChange ? `Redo: ${props.redoChange}` : 'Redo'}
            title={props.redoChange ? `Redo: ${props.redoChange}` : undefined}
            onClick={props.onRedo}
          >
            Redo
          </button>
          <button
            className="danger"
            type="button"
            disabled={!props.locations.length || !!props.moving}
            onClick={() => {
              props.onClear();
              setFilter('');
              requestAnimationFrame(() => undoButton.current?.focus());
            }}
          >
            Clear All Stops
          </button>
        </div>
      )}
      {!props.editOnly && !props.storageAvailable && (
        <p className="hint storage-warning">
          Browser storage is unavailable; stops will not be kept after reload.
        </p>
      )}
    </section>
  );
}
