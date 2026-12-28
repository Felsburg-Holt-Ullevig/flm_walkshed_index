import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  type AddressSuggestion,
  isAddressQuery,
  isAreaQuery,
  resolveAddress,
  suggestAddresses,
  suggestAreas,
} from '../../adapters/colorado-address';
import { localMatches, localQuery } from '../../adapters/local-search';
import {
  kindLabel,
  MAX_RESULTS,
  MIN_QUERY_LENGTH,
  type Place,
  searchPlaces,
} from '../../domain/place-search';
import { PLACE_SEARCH_DELAY_MS } from '../timing';

type SearchOption = Place | AddressSuggestion;

interface PlaceSearchProps {
  places: readonly Place[];
  /** Set when the place names could not be loaded. */
  unavailable: boolean;
  onFocus: () => void;
  onChoose: (place: Place) => void;
}

/** ARIA 1.2 combobox with a list box of results. */
export function PlaceSearch({ places, unavailable, onFocus, onChoose }: PlaceSearchProps) {
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const addressSearch = import.meta.env.DEV;
  const intersections = import.meta.env.DEV && !!__LOCAL_WALKSHED_SOURCE__;
  const request = useMemo(() => {
    if (!open) return null;
    const intersection = intersections ? localQuery(query) : null;
    if (intersection?.first && intersection.second) {
      return { kind: 'intersection' as const, intersection };
    }
    if (!addressSearch) return null;
    if (isAreaQuery(query)) return { kind: 'area' as const };
    return isAddressQuery(query) ? { kind: 'address' as const } : null;
  }, [intersections, open, query]);
  const [response, setResponse] = useState<{
    query: string;
    items: SearchOption[];
    error?: string;
  } | null>(null);
  const pendingAddress = useRef<AbortController | null>(null);
  const [selectionStatus, setSelectionStatus] = useState('');
  useEffect(() => () => pendingAddress.current?.abort(), []);
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const matches =
        request.kind === 'address'
          ? suggestAddresses(query, controller.signal)
          : request.kind === 'area'
            ? suggestAreas(query, controller.signal)
            : localMatches(request.intersection, controller.signal);
      matches.then(
        (items) => {
          if (!controller.signal.aborted) setResponse({ query, items });
        },
        () => {
          if (!controller.signal.aborted)
            setResponse({
              query,
              items: [],
              error:
                request.kind === 'address'
                  ? 'Address search is unavailable.'
                  : request.kind === 'area'
                    ? 'Map search is unavailable.'
                    : 'Intersection search is unavailable.',
            });
        },
      );
    }, PLACE_SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [request, query]);
  const matches = request && response?.query === query ? response : null;
  const placeResults = useMemo(() => searchPlaces(places, query), [places, query]);
  const remoteResults = matches?.items ?? [];
  const reserved = request?.kind === 'area' ? (matches ? Math.min(remoteResults.length, 2) : 2) : 0;
  const results = [...placeResults.slice(0, MAX_RESULTS - reserved), ...remoteResults].slice(
    0,
    MAX_RESULTS,
  );
  const showLocalRetry = unavailable && !placeResults.length;
  const searching = query.trim().length >= MIN_QUERY_LENGTH;
  const expanded = open && searching;
  useEffect(() => {
    if (expanded && active >= 0) {
      document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [active, expanded, id]);

  const cancelAddress = () => {
    pendingAddress.current?.abort();
    pendingAddress.current = null;
    setSelectionStatus('');
  };

  const choosePlace = (place: Place) => {
    cancelAddress();
    setQuery(place.name);
    setOpen(false);
    onChoose(place);
  };

  const choose = async (option: SearchOption) => {
    if (!('magicKey' in option)) {
      choosePlace(option);
      return;
    }
    if (pendingAddress.current) return;
    const controller = new AbortController();
    pendingAddress.current = controller;
    setSelectionStatus('Finding location…');
    try {
      const place = await resolveAddress(option, controller.signal);
      if (controller.signal.aborted) return;
      if (place) choosePlace(place);
      else setSelectionStatus('That result could not be located. Try another match.');
    } catch {
      if (!controller.signal.aborted)
        setSelectionStatus('Could not locate that result. Try again.');
    } finally {
      if (pendingAddress.current === controller) pendingAddress.current = null;
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!searching || results.length === 0) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      // Moves through the results and back to the input (-1) at either end.
      setActive((index) => {
        const next = index + step;
        if (next >= results.length) return -1;
        return next < -1 ? results.length - 1 : next;
      });
    } else if (event.key === 'Enter') {
      const place = results[active] ?? (results.length > 0 ? results[0] : undefined);
      if (expanded && place) {
        event.preventDefault();
        choose(place);
      }
    } else if (event.key === 'Escape') {
      cancelAddress();
      if (expanded) {
        event.stopPropagation();
        setOpen(false);
      } else {
        setQuery('');
      }
    }
  };

  let summary = '';
  if (selectionStatus) summary = selectionStatus;
  else if (request && !results.length)
    summary = !matches ? 'Searching…' : (matches.error ?? 'No matches found.');
  else if (searching && open)
    summary =
      results.length === 0
        ? 'No matching places.'
        : `${results.length} ${results.length === 1 ? 'result' : 'results'}.`;

  return (
    <div className="place-search">
      <label className="visually-hidden" htmlFor={`${id}-input`}>
        Search Places
      </label>
      <span className="place-search__icon" aria-hidden="true">
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          focusable="false"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
      </span>
      <input
        id={`${id}-input`}
        type="search"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        placeholder={addressSearch ? 'Search addresses, places or stops' : 'Search places or stops'}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? `${id}-option-${active}` : undefined}
        value={query}
        onFocus={() => {
          onFocus();
          setOpen(true);
        }}
        onBlur={() => {
          cancelAddress();
          setOpen(false);
        }}
        onChange={(event) => {
          cancelAddress();
          setQuery(event.currentTarget.value);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      <div className="place-search__popup">
        <div
          id={listId}
          role="listbox"
          aria-label="Places"
          hidden={!expanded || results.length === 0}
        >
          {results.map((place, index) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: chosen from the input with arrow keys and Enter.
            // biome-ignore lint/a11y/useFocusableInteractive: focus stays in the input (aria-activedescendant).
            <div
              key={
                'magicKey' in place
                  ? place.magicKey
                  : `${place.kind}:${place.locationId ?? place.name}:${place.lng}:${place.lat}`
              }
              id={`${id}-option-${index}`}
              role="option"
              aria-selected={index === active}
              // Keeps focus in the input so the list does not close before the click lands.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(place)}
            >
              <span className="option-name">{place.name}</span>
              <span className="option-kind">
                {'magicKey' in place
                  ? kindLabel(place.kind ?? 'address')
                  : place.kind === 'intersection'
                    ? `${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`
                    : kindLabel(place.kind)}
              </span>
            </div>
          ))}
        </div>
        <p
          className={
            selectionStatus || showLocalRetry || (!results.length && expanded)
              ? 'search-error'
              : 'visually-hidden'
          }
          aria-live="polite"
        >
          {summary}
          {showLocalRetry && (
            <>
              {summary && ' '}Place search is unavailable.{' '}
              <button
                type="button"
                onClick={() => {
                  const input = document.getElementById(`${id}-input`);
                  if (input === document.activeElement) onFocus();
                  else input?.focus();
                }}
              >
                Retry Search
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
