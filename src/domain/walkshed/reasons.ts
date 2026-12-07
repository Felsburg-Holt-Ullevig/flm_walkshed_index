export type WalkshedFailure = 'no-street-within-500-ft' | 'no-reachable-area';

export const REASON_TEXT: Record<WalkshedFailure, string> = {
  'no-street-within-500-ft': 'No walkable street within 500 ft',
  'no-reachable-area': 'No reachable area (sparse or disconnected streets)',
};
