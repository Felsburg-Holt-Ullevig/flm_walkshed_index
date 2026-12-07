<!-- Draft for brief 0001. On placement set "Status: Accepted for experimental development" and delete this comment. Links are written for docs/decisions/. -->
# 0021. Neutral walkshed fill with an outline

Status: Proposed
Date: 2026-12-07

## Context
[Decision 0017](0017-experimental-browser-walkshed-polygons.md) draws experimental walkshed polygons in blue `#1e40af` at opacity 0.30 with no outline. Under the adopted interface colours ([decision 0018](0018-workspace-layout-and-interface-design.md)), navy marks points and actions. A saturated blue fill competes with the navy markers and implies a meaning before any scoring method exists. Without an outline, overlapping polygons and edges against busy basemaps are hard to read.

## Decision
This supersedes only the fill colour, opacity and outline in 0017's "Display" section. Everything else in 0017 stands.

- **Fill.** Band colours become slate: `#475569` for the visible band, with `#64748b` and `#94a3b8` reserved for the hidden bands. Fill opacity is 0.18.
- **Outline.** A line layer on the same source, in the band colour, 1.5px wide and fully opaque, directly above the fill. Fill and outline both stay beneath basemap labels.
- **Toggle.** The Walksheds layer can be hidden from the Map Layers control. Debug street layers keep their colours and controls.
- **Legend.** The legend shows the walkshed swatch as "Network Walkshed (Unscored)".

## Alternatives considered
- **Keep blue `#1e40af`:** clashes with navy markers and suggests a classification.
- **Orange or amber fill:** conflicts with selection and warning colours.
- **Outline only, no fill:** overlapping areas and covered extent are harder to judge.
- **A score palette now:** there is no approved scoring method to give colours meaning.

## Consequences
- Walksheds read as neutral geometry beneath navy points. Overlaps show as darker areas with visible edges.
- Values change in `src/domain/walkshed/settings.ts` (`BAND_COLORS`, `FILL_OPACITY`), and `src/ui/walkshed/overlay.ts` adds the outline layer. No calculation or stored data changes.
- Screenshots of earlier builds no longer match the current display.

## Revisit when
An index or scoring method is approved and needs a classed palette; hidden bands become visible and need clearer separation; or user review shows the fill is too faint on any supported basemap style.
