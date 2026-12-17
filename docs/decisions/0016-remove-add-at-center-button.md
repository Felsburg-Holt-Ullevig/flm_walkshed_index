# 0016. Remove the "Add at center" button

Status: Accepted for the prototype; keyboard alternative from 0020 removed by [0034](0034-reconciled-analysis-workspace.md)
Date: 2026-11-30

## Context
The Locations panel offered "Add on map" (click the map) and "Add at center" (a point at the current map centre). No record explains the second button. It is the only control that placed an arbitrary point without a pointer. It was imprecise, because the map centre is not marked, and it duplicated "Add on map" for pointer users.

## Decision
Remove "Add at center". Locations are added by clicking the map in add mode, or by choosing a place in the place search and accepting the offer to add a location there. A location's name and coordinates remain editable afterwards.

## Alternatives considered
- Keep the button with a visible centre crosshair: still redundant for pointer users.
- Replace it with an "Add by coordinates" entry, which matches the wording of [decision 0011](0011-user-defined-origins-and-snapping.md) ("map click or latitude/longitude entry"): not done now; it is the intended keyboard alternative.

## Consequences
- A keyboard-only user can add a point only at a named place from the shipped place-name file, then edit its coordinates. Adding an arbitrary point without a pointer is not available, so requirement R-09 ("every map action has a keyboard-operable alternative that does not require the map") is not met for that action until an alternative exists. R-09 is not yet claimed as met.
- Browser tests add locations by map click or through place search.

## Revisit when
Adding coordinate entry, or before any accessibility conformance claim.
