import {
  type BudgetMode,
  DEFAULT_CROSSING_SEC,
  DEFAULT_DISTANCE_MILES,
  WALKSHED_DEFAULTS,
} from './settings';

export interface WorkspaceSettings {
  mode: BudgetMode;
  minutes: number;
  distanceMiles: number;
  speedMph: number;
  crossingSeconds: number;
  autoUpdate: boolean;
}
export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  mode: 'time',
  minutes: WALKSHED_DEFAULTS.visibleMinutes,
  distanceMiles: DEFAULT_DISTANCE_MILES,
  speedMph: WALKSHED_DEFAULTS.walkSpeedMph,
  crossingSeconds: DEFAULT_CROSSING_SEC,
  autoUpdate: true,
};

/** Unit conversion for the existing distance-cost engine; time-only controls do not enter Distance mode. */
export function geometryInputs(settings: WorkspaceSettings) {
  return settings.mode === 'distance'
    ? {
        visibleMinutes: (settings.distanceMiles / WALKSHED_DEFAULTS.walkSpeedMph) * 60,
        speedMph: WALKSHED_DEFAULTS.walkSpeedMph,
        crossing: { majorSec: 0, minorSec: 0 },
      }
    : {
        visibleMinutes: settings.minutes,
        speedMph: settings.speedMph,
        crossing: { majorSec: settings.crossingSeconds, minorSec: settings.crossingSeconds },
      };
}
