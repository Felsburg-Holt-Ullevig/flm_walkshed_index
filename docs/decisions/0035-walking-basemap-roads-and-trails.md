# 0035. Walking basemap roads and trails

Status: Accepted for the prototype
Date: 2026-12-14

## Context

In the Walking focus basemap ([decision 0015](0015-basemap-styles-labels-and-caching.md)), local roads appeared later than COTREX trails, and trails were drawn with an eased width that differed from local roads. Reviewers could see trails without the streets that connect them.

## Decision

- In Walking focus, local-road lines begin no later than the earliest COTREX trail line in the loaded style. Earlier roadway visibility is kept. The published style currently starts trails at zoom 13.5894 and local roads at 13.8524; the walking variant aligns both at 13.5894.
- Trail start zoom, label thresholds and the other basemap variants do not change.
- Trail lines use the close-up light green (`#8FC79B`) at every zoom. The width multiplier and zoom easing are removed, so trails keep the published 1.33333 px width and match local roads at every zoom. Trail-name text keeps its dark green.
- The map legend shows a Trails line sample in the same colour when the Walking focus basemap is on.

Road and trail geometry was confirmed in the Steamboat source tiles at zooms 13 and 14.

## Alternatives considered

- Keep the published road start zoom: rejected because trails then appear without connecting streets.
- Keep the eased trail width: rejected because trails then read as more important than local roads.

## Consequences

These are presentation changes only. They do not change pedestrian-network analysis or data. The trail easing on `main` is not used in the reconciled workspace ([decision 0034](0034-reconciled-analysis-workspace.md)).

## Revisit when

- OIT changes the trail or local-road layers or their zoom ranges.
- Reviewers find the aligned roads too dense at zoom 13.5 to 14.
