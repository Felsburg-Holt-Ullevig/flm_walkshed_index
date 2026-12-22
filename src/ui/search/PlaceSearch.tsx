import { type KeyboardEvent, useEffect, useId, useMemo, useState } from 'react';
import { localMatches, localQuery } from '../../adapters/local-search';
import { kindLabel, MIN_QUERY_LENGTH, type Place, searchPlaces } from '../../domain/place-search';
import { PLACE_SEARCH_DELAY_MS } from '../timing';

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
  const localSearch = import.meta.env.DEV && !!__LOCAL_WALKSHED_SOURCE__;
  const request = useMemo(
    () => (localSearch && open ? localQuery(query) : null),
    [localSearch, open, query],
  );
  const [response, setResponse] = useState<{
    query: string;
    items: Place[];
    error?: string;
  } | null>(null);
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      localMatches(request, controller.signal).then(
        (items) => {
          if (!controller.signal.aborted) setResponse({ query, items });
        },
        () => {
          if (!controller.signal.aborted)
            setResponse({
              query,
              items: [],
              error: request.address
                ? 'Address search is unavailable.'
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
  const local = request && response?.query === query ? response : null;
  const placeResults = useMemo(() => searchPlaces(places, query), [places, query]);
  const results = local?.items.length ? local.items : placeResults;
  const searching = query.trim().length >= MIN_QUERY_LENGTH;
  const expanded = open && searching;
  useEffect(() => {
    if (expanded && active >= 0) {
      document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [active, expanded, id]);

  const choose = (place: Place) => {
    setQuery(place.name);
    setOpen(false);
    onChoose(place);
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
      if (expanded) {
        event.stopPropagation();
        setOpen(false);
      } else {
        setQuery('');
      }
    }
  };

  let summary = '';
  if (request && !results.length)
    summary = !local ? 'Searching…' : (local.error ?? 'No matches found.');
  else if (unavailable && !results.length) summary = 'Place search is unavailable.';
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
        placeholder={localSearch ? 'Search addresses, places or stops' : 'Search places or stops'}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? `${id}-option-${active}` : undefined}
        value={query}
        onFocus={() => {
          onFocus();
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          setQuery(event.currentTarget.value);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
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
            key={`${place.kind}:${place.locationId ?? place.name}:${place.lng}:${place.lat}`}
            id={`${id}-option-${index}`}
            role="option"
            aria-selected={index === active}
            // Keeps focus in the input so the list does not close before the click lands.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(place)}
          >
            <span className="option-name">{place.name}</span>
            <span className="option-kind">
              {place.kind === 'intersection'
                ? `${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`
                : kindLabel(place.kind)}
            </span>
          </div>
        ))}
      </div>
      <p
        className={
          (unavailable && !results.length) || (expanded && !results.length)
            ? 'search-error'
            : 'visually-hidden'
        }
        aria-live="polite"
      >
        {summary}
        {unavailable && !results.length && !request && (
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
        )}
      </p>
    </div>
  );
}
