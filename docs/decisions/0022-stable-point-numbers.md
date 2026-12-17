# 0022. Stable point numbers as display labels

Status: Accepted for the prototype; applies to stops under [0034](0034-reconciled-analysis-workspace.md)
Date: 2026-12-10

## Context

Map markers, point rows and notices refer to the same point. Numbers based on list position change when points are deleted. Default names such as “Point 3” can also repeat after Clear All.

## Decision

- Assign each point a number on creation. It keeps that number through renaming, moving, reloads and restoration through undo or redo.
- Within a numbering sequence, new points never take a number already assigned. Deleting a point or undoing an addition leaves a gap. Clear All starts a new sequence at 1. Undoing Clear All restores the previous points and their sequence.
- The point number and its default name are display labels. The internal point ID identifies the point in the application. Future export contracts must specify a separate identifier for joins and cross-run comparisons. They may include “Point 3” as a human-readable label.
- Upgrade version 1 browser storage to version 2. Preserve IDs, names and coordinates. Keep unique numbers recoverable from default-form names below the legacy counter. Assign numbers to the remaining points and store the explicit numbers and next counter in version 2.

## Alternatives considered

- List positions keep the sequence compact but change existing labels after deletions.
- A counter that never resets keeps growing across unrelated sets and still cannot guarantee unique labels across browsers.

## Consequences

Point references stay consistent across the map and sidebar. Gaps are expected within a sequence, and the same display label can refer to different points across Clear All, browsers or exports.

## Revisit when

Saved project or export contracts need to define point identity across devices, sessions or analysis runs.
