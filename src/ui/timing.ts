/** Interface delays, in milliseconds. */

export const NOTICE_DURATION_MS = {
  project: 5000,
  single: 8000,
  bulk: 10000,
};

/** Desktop sidebar slide in either direction. */
export const SIDEBAR_SLIDE_MS = 200;

/** Wait after the last settings change before an automatic walkshed or index update. */
export const AUTO_UPDATE_DELAY_MS = 450;
/** Wait for repeated zooming, panning and panel resizing to stop before loading the network. */
export const NETWORK_LAYER_DELAY_MS = 400;
/** Wait after the last keystroke before searching places. */
export const PLACE_SEARCH_DELAY_MS = 200;
/** Simulated run time of the sample index, so its progress state is visible. */
export const SAMPLE_INDEX_DELAY_MS = 800;
/** Length of map pans and eases when motion is allowed. */
export const MAP_ANIMATION_MS = 350;
/** Simulated run time of the illustrative walkshed build, so its progress state is visible. */
export const SAMPLE_BUILD_DELAY_MS = 650;
