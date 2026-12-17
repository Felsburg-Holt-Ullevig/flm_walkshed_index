# Requirements

Purpose: Lists the stable requirement IDs and scope of what the finished application must do.
Status: Current
Read when: Referencing or updating a requirement, or checking the scope of a task.

Requirement IDs are stable; do not renumber them. Reference them in issues and pull requests. Status values: Not started, In progress, Met (link the evidence), Deferred (link the decision).

| ID | Requirement | Status | Evidence / notes |
|---|---|---|---|
| R-01 | **Deployment.** The application builds to static files that run from a CDOT-managed host, including from a subdirectory. A deployment to an approved CDOT test URL demonstrates this, including range-request data loading, a web worker, and a file download. | Not started | The GitHub Pages preview is a development preview, not CDOT deployment evidence. |
| R-02 | **Methodology.** A written, versioned, approved specification defines the pedestrian network, station access, walking costs, analytical area, indicators, normalization, sub-indices, and total index. | Not started | [Methodology](methodology.md) |
| R-03 | **Data preparation.** A reproducible offline pipeline produces versioned display (PMTiles), routing, and indicator products described by a release manifest. Scoring runs in the browser unless a decision record approves otherwise. | Not started | [Data contract](data-contract.md) |
| R-04 | **Station input.** Users create, move, and delete custom analysis points representing stations, stops or other locations, using map clicks or latitude/longitude entry, and import point files. Invalid, duplicate, and out-of-coverage records are reported without discarding current work. Optional ridership and forecast fields are accepted, and results state when they are absent. | In progress: map click, rename, move, delete and CSV/GeoJSON/KML/zipped-shapefile upload; ridership fields not started. Latitude/longitude entry was removed by [decision 0034](decisions/0034-reconciled-analysis-workspace.md); the requirement wording awaits the owner's review. | Supported formats: see open scope items. |
| R-05 | **Results and exports.** A linked map and accessible tables show individual metrics, sub-indices, and the total index. Exports include tabular data, GIS geometry, and a printable accessible PDF report stating sources, data years, settings, method version, and limitations. | In progress: linked map and results table with selection, sorting and Stop Detail; XLSX, CSV, zipped-shapefile and GeoJSON exports of geometry and illustrative values; approved metrics and the PDF report not started | Browser print alone does not satisfy the PDF requirement. Sample index values ([decisions 0032](decisions/0032-required-concept-workflows.md) and [0034](decisions/0034-reconciled-analysis-workspace.md)) are illustrative and do not satisfy this requirement. |
| R-06 | **Verification.** Benchmark, functional, accessibility, performance, browser-compatibility, and user-acceptance evidence is recorded. | Not started | [Validation](validation.md) |
| R-07 | **Handoff.** A maintainer can build the application, prepare a sample data release, deploy, and roll back using repository documentation alone. User guidance accompanies the release. | Not started | [Developer guide](../DEVELOPER.md) |
| R-08 | **Workflow behavior.** Walkshed generation and analysis run only on explicit user action. Changing an input marks existing results stale. Sessions can be saved to and restored from a local versioned file. Results distinguish per-station totals from combined unique coverage. | In progress: the first generation and index run are explicit and later changes update them automatically ([decision 0034](decisions/0034-reconciled-analysis-workspace.md); the requirement wording awaits the owner's review); out-of-date marking; save/restore to a local versioned file; combined coverage not started | [Decision 0034](decisions/0034-reconciled-analysis-workspace.md) |
| R-09 | **Accessibility.** The application and its PDF output conform to WCAG 2.1 Level AA at minimum, as required for Colorado state agencies (HB21-1110 and OIT accessibility standards); the engineering target is WCAG 2.2 Level AA, consistent with Section 508. Every map action has a keyboard-operable alternative that does not require the map. | In progress: Upload File is the keyboard route for adding stops (decision 0034); moving a stop still needs the map; conformance not claimed | Automated checks alone do not establish conformance. |

## Open scope items

Decide these before implementing the affected feature; record the decision and update this file.

- **File formats:** stop upload accepts CSV, GeoJSON, KML and zipped shapefile, in WGS 84 decimal degrees with shapefiles reprojected ([decision 0034](decisions/0034-reconciled-analysis-workspace.md)). Results export to XLSX, CSV, zipped shapefile and GeoJSON ([decision 0032](decisions/0032-required-concept-workflows.md)). The PDF report format remains open.
- **Supported browsers:** list to be agreed with CDOT, including Microsoft Edge.
- **Supported input envelope:** maximum station count and acceptable time to results, set from measured performance evidence.

## Enhancements (not baseline)

Do not implement without an approved issue: multiple time budgets, slope or weather adjustments, user-drawn barriers or network exclusions, additional datasets, and transit travelsheds.


## Pedestrian analysis scope

The primary analytical product is a simple general pedestrian walkshed. Wheelchair-specific routing, ratings and accessibility documentation are outside the primary scope. Existing raw accessibility attributes may be retained without new acquisition or dedicated calculations. This analytical scope does not change requirement R-09 for application and report accessibility. See [decision 0010](decisions/0010-general-pedestrian-walkshed-and-kerb-policy.md).


## Initial origin connection rules

[Decision 0011](decisions/0011-user-defined-origins-and-snapping.md) records the
accepted 500-foot nearest-walkable-segment/node rule, straight-line distance
selection, no access-time charge, and flagged rejection when no candidate is
within range. Successful snapping requires no user-facing flag. These are
specified product requirements; coordinate-origin browser implementation remains
pending. Verified station entrances are not required for user-defined points.
