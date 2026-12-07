import { PointForm } from './PointForm';

export function AddByCoordinates({
  nextName,
  disabled,
  onAdd,
  onClose,
}: {
  nextName: string;
  disabled: boolean;
  onAdd: (lng: number, lat: number, name: string) => void;
  onClose: () => void;
}) {
  return (
    <PointForm
      nextName={nextName}
      disabled={disabled}
      onClose={onClose}
      onSave={(name, lng, lat) => onAdd(lng, lat, name)}
    />
  );
}
