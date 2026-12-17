# 0022. Stage-one analysis workspace

Status: Accepted for the stage-one prototype
Date: 2026-12-07

## Context

The original shell tested basemap and street-layer integration. Its layout is not
the intended application interface. A usable workspace must expose station input,
walking settings and geometry review while retaining the experimental integrations.

## Decision

- Use a persistent map with a guided left sidebar and a results area below the map.
  Provide bounded pointer and keyboard resizing and collapse controls. Use a
  stacked layout on narrow screens and retain essential non-drag controls.
- Use **Station** in user-facing input controls. Internal location identifiers and
  the street-source storage format remain compatible with existing adapters.
- Add stations by map placement, place-search confirmation or typed WGS 84
  decimal degrees. Typed coordinates use the existing Colorado-with-margin bounds;
  those bounds are input checks, not evidence of network coverage.
- A map move is a draft until explicitly saved. Cancel or Escape restores the
  original coordinates without changing the analysis inputs or undo history.
- Confirm Clear All before removing stations and calculated geometry. Retain
  walking settings. Undo station removal does not restore cleared geometry.
- Open at Colorado statewide extent. Keep the basemap adapter, attribution,
  label sources, FeatureServer validation and paging, worker, background downloads,
  cancellation and street diagnostics. Navigation never defines analytical coverage.
- Keep source configuration and diagnostics in a separate Developer Settings
  section. Do not install a shared default street source or embed a private URL.
- Use neutral slate polygon styling with outlines until scoring is implemented.
  This supersedes only the fill styling in decision 0017. Calculations, geometry
  expectations and experimental limitations do not change.
- Draw station markers as unnumbered dots, retaining a larger transparent pointer
  target and a distinct selected outline. Station names remain in the station list.
- Provide geometry status by station and the existing GeoJSON download in the
  results area. Conservatively disable all geometry downloads during processing,
  a draft move or any stale state. Per-station export eligibility is deferred.
- Keep station state in the current tab. Do not automatically recover station
  lists from the old browser cache. Street-source configuration remains a separate
  browser-local setting. Clearly disclose that project files are not implemented.

## Stage boundaries

This stage has manual generation and updates. Full project-file exchange,
station-file import, automatic recalculation, distance mode, additional walking
assumptions, viewport network display, polygon inspection, comparison/detail
results, export selection, additional formats, transit inputs and index scoring
remain later stages. Disabled controls identify unavailable project and index
features without simulating them. No score, coverage or production acceptance is
implied by this workspace.

The previously reported origin costing, pedestrian eligibility and disconnected
snap concerns remain separate analytical work. This interface change does not
resolve or approve those methods. Production endpoints and service licensing
remain subject to the existing data and deployment decisions.

## Verification

Use the shared validation matrix. Cover typed input, draft move cancellation,
clear confirmation, keyboard resizing and focus, layer visibility, filtering and
fit-to-all, and existing synthetic FeatureServer generation/failure/cancel paths.
Inspect desktop and narrow layouts, including zoom-equivalent reflow and forced
colors. Keep private source documents and local screenshots outside public Git.

## Consequences

The workspace establishes locations for later features without treating the
integration-test interface as a design constraint. It introduces no runtime
dependency and does not replace the working street-layer or worker implementation.
Project-file persistence and final analytical acceptance remain incomplete.

## Concept refinement (December 8, 2026)

The user authorized fixes within the existing first-pass concept, followed by a
guided review. Keep the accepted muted blue palette and map sizing. Remove
repeated workspace explanations; keep essential errors/state visible and longer
limitations in Help. The tab-only preservation disclosure remains concise.

Walking-setting text drafts retain the last valid settings on invalid entry.
Canceling a walking-settings rerun restores the previous calculated time/speed;
initial cancellation retains its inputs. Add reset to the existing experimental
defaults and visible time bounds without changing accepted cost assumptions.
The geometry summary shows calculated settings and accurate station status,
including pending initial generation. Export blocking remains conservative.

Refine existing station inspection with offscreen panning, temporary reveal of
hidden inspected features, and polygon highlighting. Retain unnumbered dot
markers; add collision-aware names at local scale and prioritize the selected
name at every scale. This supersedes the earlier list-only name treatment.
Direct polygon picking, overlap choice and full Station Detail remain deferred.
The lower-left legend is compact/collapsible, collapsed before generation, with
space reserved separately from map notices and attribution.

The direct GeoJSON export adds explicit geometry/status/app identity and null
unestablished method/data-vintage fields. It remains a polygon-only experimental
download; station-point products and the final export contract are not promoted.
Scoring, data policies, geometry algorithms, network display scope in decision
0023, source configuration, imports and project-file scope are unchanged.
