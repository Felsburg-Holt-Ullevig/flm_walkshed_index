# 0034. Reconciled analysis workspace

Status: Accepted for the prototype
Date: 2026-12-17

## Context

Two versions of the workspace were developed in parallel. `main` carried decisions 0020 to 0027 for points, upload, sample values and project files. The design-integration workspace carried decisions 0030 to 0032 for the tabbed analysis steps and their workflows. Several rules in the two sets contradict each other, so one combined interface needs one set of rules.

## Decision

The design-integration workspace (decisions 0030 to 0032) is the base. The following rules replace or amend the earlier records named in each item.

- **Adding stops.** Stops are added on the map or from a file. Add by Coordinates is removed, which supersedes [0020](0020-add-points-by-coordinates.md). Upload File is the keyboard route for adding stops.
- **Stop list.** Each stop keeps a stable number as in [0022](0022-stable-point-numbers.md), with "Stop" in place of "Point" ([0033](0033-stop-as-the-interface-term.md)). Rows have no separators. A stop's actions are Zoom To, Rename (inline text editing), Move and Delete.
- **Undo and redo.** Every stop change, including Clear All Stops and file imports, can be undone and redone from the stop list or with Ctrl+Z and Ctrl+Y.
- **Saved stops.** Stops and their numbering are kept in browser storage and restored after a reload, as on `main`. This replaces the sentence in [0032](0032-required-concept-workflows.md) that there is no automatic recovery. Walksheds, index values and settings are not restored this way.
- **Walk settings.** The workspace settings in 0032 apply: Time or Distance, a 10-minute default walk time, 0.5-mile default distance, 2.8 mph and no crossing delay by default.
- **Updates.** Automatic updates are on by default. A change to stops or settings regenerates the stages already run. The first walkshed generation and the first index run remain explicit actions. This replaces "only on explicit user action" in requirement R-08.
- **Stops that fail.** When a confirmed no-network result leaves a stop without a walkshed, the user may draw a labelled illustrative circular buffer, as in 0032. Retrieval failures never offer one.
- **Pedestrian network.** The network display (decision [0031](0031-viewport-pedestrian-network-layer.md)) is drawn in a quiet grey, `#8f99a3`. The ArcGIS Online layer configured at build time is the only pedestrian network source; no separately hosted copy is used.
- **Sample index.** Sample index values follow 0032: on by default, without "(Sample)" column labels, and allowed on the map, in project files and in exports, where they travel with their illustrative status. This supersedes [0026](0026-sample-index-values-for-interface-testing.md).
- **Project files.** Project files use the `flm-concept-project` format from 0032, with stop numbers added. Files in the `flm-walkshed-project` format from `main` are not read. This supersedes [0027](0027-local-project-files-for-inputs.md).
- **Upload.** One import dialog combines both versions and supersedes [0025](0025-point-file-upload.md):
  - Formats: CSV, GeoJSON, KML and zipped shapefile, in WGS 84 decimal degrees (shapefiles are reprojected).
  - Limits: 5 MB per file, 2,000 records per file and 100 stops in the workspace.
  - The preview lists every record. CSV record numbers are the line in the file.
  - Possible duplicates match by source ID or by coordinates rounded to five decimal places. They start unselected.
  - A source ID is kept as a string of up to 200 characters for matching. It is not the stop's identifier.
  - Add or Replace is one undoable action. Add continues the numbering. Replace starts again at 1.
  - A template CSV is offered.
- **Results.** The results table has a frozen, sortable "No." column. Rows follow map selection. Rows whose walkshed is out of date are marked. The drawer can be resized, reset and reopened by dragging.
- **Map messages.** Basemap and network-layer messages can be dismissed. As on `main`, adding, deleting, importing or clearing stops shows a message with Undo, and opening a project reports its stop count. These messages clear at the next stop change, so Undo always reverses the change the message names. Choosing a search result that is not a stop offers Add Stop Here.
- **Layers.** The Layers list adds Simplified Basemap Labels and opens above other content so it is never clipped.
- **Phone layout.** At phone width the project controls and guidance links sit behind a Menu button. A larger-screen notice can be dismissed for the visit. The legend starts collapsed.
- **Walkshed legend.** The legend entry reads "Walkshed". The unscored fill keeps the slate from [0021](0021-neutral-walkshed-fill-with-outline.md); the outline is the workspace's muted blue at 2.5px, not 0021's 1.5px slate (see the palette question below). Scored walksheds take the score colours.
- **Header.** No preview or beta label is shown, consistent with [0024](0024-grey-header-cdot-logo-and-muted-blue-accent.md). The example stops have no testing label either. The browser tab names the project.
- **Other details from `main`.**
  - Create Walksheds says why it is unavailable when there are no stops or a move is in progress.
  - Deleting a stop moves focus to the next stop.
  - While the stop list is filtered, its count shows how many stops are shown. A new stop the filter would hide clears the filter.
  - Help lists the keyboard shortcuts.
  - The search field has a search icon.
  - The pointer over the map is an arrow until a drag starts.
- **Interface palette.** The workspace colours are kept as they are, but which of them to keep is an open question: they were not chosen through a documented process. Every colour is now a named property at the top of `workspace.css`, so a later decision can revise them in one place. Brand properties are no longer redefined to hold other colours.
- **Type sizes.** Text uses four named sizes: 12, 13 and 16px, plus 20px for icon glyphs. The application and dialog titles become 16px, from about 17 and 19px, and the two sizes below 12px are removed. On a phone the logo is slightly narrower so the title stays on one line at 390px.
- **Named values.** Values that were repeated as literals now have one source each, with no change to behaviour:
  - The walk setting limits (1–60 minutes, 0.5–6 mph, 0–60 seconds of crossing delay) are exported from the walkshed settings module and used by the sliders, their bound labels, the error messages and the project-file schema.
  - Map colours are set once in `src/ui/map/palette.ts`, and the legend reads the same values. The unused band and street colours in the walkshed settings module are removed.
  - Corner radii, font weights, the focus ring, control sizes and stacking order are named properties, and the phone breakpoint is one script value that a test compares with the stylesheets. Two visible effects: map cards and the stop menu have 4px corners, from 5px, and text at weight 600 is set at 700, which is the same face in the brand font.
- **Step text.** Steps carry no instruction lines or "coming soon" placeholders; a hint appears only to say why an action is unavailable, as the design guidelines require.

## Alternatives considered

- Keep `main` as the base and port the workspace steps into it: rejected because most new workflows (time or distance, comparison, export) exist only in the workspace.
- Keep Add by Coordinates: rejected to keep one entry route beside the map and file upload.
- Read old `flm-walkshed-project` files: rejected because no project files from the earlier format are in use.
- Keep sample values off by default and labelled: rejected so that the index workflow can be reviewed without extra setup. The illustrative status still travels with results and exports.

## Consequences

- Adding a stop without the map now requires a file. Requirement R-09 needs a keyboard route for every map action. Moving a stop without the map is not yet available.
- Exports do not yet include the stop number.
- Sample index values appear by default, so reviewers must read the illustrative status in captions and exports.
- `main`'s Walking basemap treatments for Interstate shields, rail and trails are restored by [decision 0036](0036-walking-basemap-overview-emphasis.md).

## Dependencies

This change brings three runtime dependencies to `main`, as recorded in decision 0032:

- `shpjs` 6.2.0 (MIT) reads zipped shapefiles. It loads only when a ZIP is imported: 105.44 kB, 32.03 kB gzip.
- `@mapbox/shp-write` 0.4.3 writes zipped-shapefile exports. Its package metadata says BSD-2-Clause and its installed licence has the BSD three-clause terms; keep all three conditions. It loads on demand: 147.02 kB, 51.28 kB gzip.
- `fflate` 0.8.4 (MIT) packages ZIP and XLSX files.

Notices for these libraries and their transitive dependencies (among them `proj4`, `jszip` under its MIT option, `pako` and the Apache-2.0 `but-unzip`) ship in `public/file-format-licenses.txt`.

The main application chunk grows from 524.63 kB (161.51 kB gzip) on `main` to 904.68 kB (259.82 kB gzip). Most of the growth is the workspace itself (comparison, export, project files and Stop Detail), not the libraries. These are local production-build measurements, not a performance threshold.

## Revisit when

- The project lead chooses the interface palette: the greys, the warning amber, the green Export button, the walkshed outline and the button border, which is below 3:1.
- The methodology owner approves index values or a buffer comparison rule.
- Accessibility review asks for a keyboard route for adding or moving stops without the map.
- Project files must be shared between released versions.
