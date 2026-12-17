/**
 * The phone-width breakpoint (design guidelines, section 2.3). Media queries cannot read custom
 * properties, so the stylesheets write it as `(max-width: 48rem)` and `(min-width: 48.01rem)`;
 * a unit test checks that they match this value.
 */
export const NARROW_MAX_REM = 48;
export const NARROW_QUERY = `(max-width: ${NARROW_MAX_REM}rem)`;
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export const isNarrow = () => window.matchMedia(NARROW_QUERY).matches;
export const motionAllowed = () => !window.matchMedia(REDUCED_MOTION_QUERY).matches;
