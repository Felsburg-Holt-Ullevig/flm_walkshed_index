import type { LocationSet } from '../domain/locations';
import type { WorkspaceSettings } from '../domain/walkshed/input-mode';
import type { SavedWalkshed } from './walkshed/protocol';

export interface ConceptIndexRow {
  stationId: string;
  overall: number | null;
  components: [number | null, number | null, number | null];
}
export interface TransitDataset {
  name: string;
  records: { id: string; value: number | null }[];
}
export interface WorkspaceView {
  bounds: [number, number, number, number];
  zoom: number;
  layers: { stations: boolean; walksheds: boolean; basemap: boolean; network: boolean };
  sidebarOpen: boolean;
  resultsOpen: boolean;
  sidebarWidth: number;
  resultsHeight: number;
  selectedId: string | null;
  detailId: string | null;
  exportIds: string[];
  mappedIndex: string;
  sortKey: string;
  sortDirection: 'ascending' | 'descending';
  columns: string[];
}
export interface WorkspaceDocument {
  format: 'flm-concept-project';
  version: 1;
  appVersion: string;
  name: string;
  locations: LocationSet;
  settings: WorkspaceSettings;
  run: SavedWalkshed | null;
  view: WorkspaceView;
  index: { rows: ConceptIndexRow[]; signature: string; illustrative: true } | null;
  transit: { existing: TransitDataset | null; forecast: TransitDataset | null };
}
