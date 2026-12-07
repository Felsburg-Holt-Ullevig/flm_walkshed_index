import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { type CoordinateField, parseCoordinates } from '../../domain/coordinates';
import type { Location } from '../../domain/locations';

type Field = 'name' | CoordinateField;
const coord = (value: number) => value.toFixed(5);

export function PointForm({
  point,
  nextName,
  disabled = false,
  onSave,
  onClose,
}: {
  point?: Location;
  nextName?: string;
  disabled?: boolean;
  onSave: (name: string, lng: number, lat: number) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const [values, setValues] = useState({
    name: point?.name ?? '',
    lat: point ? coord(point.lat) : '',
    lng: point ? coord(point.lng) : '',
  });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const inputs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  useEffect(() => inputs.current.name?.focus(), []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (disabled) return;
    const result = parseCoordinates(values.lat, values.lng);
    const name = values.name.trim();
    const nextErrors: Partial<Record<Field, string>> = result.ok ? {} : { ...result.errors };
    if (point && !name) nextErrors.name = 'Enter a name.';
    const first = (['name', 'lat', 'lng'] as const).find((field) => nextErrors[field]);
    setErrors(nextErrors);
    if (first || !result.ok) {
      if (first) requestAnimationFrame(() => inputs.current[first]?.focus());
      return;
    }
    onSave(
      name,
      point && values.lng === coord(point.lng) ? point.lng : result.lng,
      point && values.lat === coord(point.lat) ? point.lat : result.lat,
    );
    if (!point) {
      setValues({ name: '', lat: '', lng: '' });
      inputs.current.name?.focus();
    }
  };
  const field = (key: Field, label: string) => {
    const id = point ? `${titleId}-${key}` : `abc-${key}`;
    return (
      <div>
        <label className="field-label" htmlFor={id}>
          {label}
          {key === 'name' && !point && (
            <>
              {' '}
              <span className="field-label__optional">(optional)</span>
            </>
          )}
        </label>
        <input
          id={id}
          ref={(element) => {
            inputs.current[key] = element;
          }}
          className="field-input"
          autoComplete="off"
          spellCheck={key === 'name' ? undefined : false}
          inputMode={key === 'name' ? undefined : 'decimal'}
          placeholder={key === 'name' ? nextName : undefined}
          aria-invalid={errors[key] ? true : undefined}
          aria-describedby={errors[key] ? `${id}-error` : undefined}
          value={values[key]}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setValues((previous) => ({ ...previous, [key]: value }));
            setErrors((previous) => {
              const next = { ...previous };
              delete next[key];
              return next;
            });
          }}
        />
        {errors[key] && (
          <p className="field-error" id={`${id}-error`}>
            {errors[key]}
          </p>
        )}
      </div>
    );
  };
  return (
    <form
      className={point ? 'point-form location-edit' : 'point-form'}
      id={point ? undefined : 'add-by-coordinates'}
      aria-label={point ? `Edit ${point.name}` : undefined}
      aria-labelledby={point ? undefined : 'abc-title'}
      noValidate
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      {!point && (
        <h3 id="abc-title" className="point-form__title">
          Add by Coordinates
        </h3>
      )}
      {field('name', 'Name')}
      <div className="point-form__coordinates">
        {field('lat', 'Latitude')}
        {field('lng', 'Longitude')}
      </div>
      <div className="button-row">
        <button type="submit" className="button button--primary" disabled={disabled}>
          {point ? 'Save' : 'Add'}
        </button>
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
