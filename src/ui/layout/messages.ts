export type MessageKind = 'mode' | 'error' | 'warning' | 'notice' | 'status';

interface MessageAction {
  label: string;
  run: () => void;
}

export interface MapMessage {
  id: string;
  kind: MessageKind;
  text: string;
  strong?: string;
  action?: MessageAction;
  hidden?: boolean;
}

export interface MessageInput {
  addMode: boolean;
  notice: { text: string; action?: MessageAction } | null;
  walkshedsStale: boolean;
  onUpdateWalksheds?: () => void;
  basemap: { kind: 'loading' | 'ready' | 'partial' | 'unavailable'; text: string };
}

export function selectMapMessages(input: MessageInput): MapMessage[] {
  const { addMode, notice, walkshedsStale, onUpdateWalksheds, basemap } = input;
  const messages: MapMessage[] = [];
  if (addMode) {
    messages.push({
      id: 'add-mode',
      kind: 'mode',
      text: 'Click the map to add a point. Press Esc to stop.',
    });
  }
  if (basemap.kind === 'unavailable') {
    messages.push({ id: 'basemap', kind: 'error', text: basemap.text });
  }
  if (walkshedsStale) {
    messages.push({
      id: 'stale',
      kind: 'warning',
      strong: 'Walksheds are out of date.',
      text: 'Inputs changed since the last run.',
      ...(onUpdateWalksheds && { action: { label: 'Update Walksheds', run: onUpdateWalksheds } }),
    });
  }
  if (basemap.kind === 'partial') {
    messages.push({ id: 'basemap', kind: 'warning', text: basemap.text });
  }
  if (notice && !addMode) {
    messages.push({ id: 'notice', kind: 'notice', ...notice });
  }
  if (basemap.kind === 'loading' || basemap.kind === 'ready') {
    messages.push({
      id: 'basemap',
      kind: 'status',
      text: basemap.text,
      ...(basemap.kind === 'ready' && { hidden: true }),
    });
  }
  return messages;
}
