<!-- Draft for brief 0001. On placement set "Status: Accepted for the prototype" and delete this comment. Links are written for docs/decisions/. -->
# 0020. Add points by typed coordinates

Status: Proposed
Date: 2026-12-07

## Context
[Decision 0016](0016-remove-add-at-center-button.md) removed "Add at center" and left keyboard users unable to add a point anywhere except a named place. It named an "Add by coordinates" entry as the intended keyboard alternative. [Decision 0011](0011-user-defined-origins-and-snapping.md) already describes origins as "map click or latitude/longitude entry". Requirement R-09 requires a keyboard-operable, non-map alternative for every map action.

## Decision
- **Entry point.** The Points step offers **Add by Coordinates** beside **Add Point**. It opens an inline form:
  - an optional name
  - Latitude and Longitude as separate decimal-degree fields
  - **Add** and **Cancel**
- **Parsing.** Pure domain code (`src/domain/coordinates.ts`) parses and validates the input.
  - It accepts an ASCII or typographic minus sign.
  - It rejects other formats (degree symbols, commas, exponents).
  - It applies the existing location bounds (latitude 34.5 to 43.5, longitude −112.5 to −97.5).
- **Error messages.** Each message is attached to its field. The common mistakes have specific messages:
  - a positive longitude, with the corrected value suggested
  - swapped latitude and longitude
- **After a valid entry:**
  - The point is added through the existing undoable reducer, with the given name or the next default name.
  - It is selected and the map moves to it.
  - The form stays open and clears, for entering several points in a row.
- **Moving and editing.** A point's coordinates can still be changed by its Edit action. This is the keyboard alternative to dragging a marker.

## Alternatives considered
- **A single "lat, lng" field:** faster to paste, but harder to tie errors to a part, and ambiguous about order.
- **Degrees-minutes-seconds input:** uncommon for the intended data sources. It can be added to the parser later.
- **Restore "Add at center" with a crosshair:** imprecise and still pointer-oriented in practice.
- **Rely on file import:** not yet available, and not a substitute for single-point entry.

## Consequences
- Keyboard-only users can add, edit, select, zoom to and delete points without the map. R-09 can move from "Not started" to "In progress". Conformance is still not claimed.
- Decision 0016's pending consequence is resolved. Its status line records this.
- Snapping is unchanged: typed points snap as clicked points do (decision 0017 for the experimental walkshed).

## Revisit when
Point import is added and needs the same parser; users need other coordinate formats or projected coordinates; or an accessibility review finds the form insufficient.
