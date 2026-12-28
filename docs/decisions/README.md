# Decision records

Purpose: Explains how decision records are written and indexes every accepted record.
Status: Current
Read when: Adding a decision record, or checking whether a decision already governs a task.

Each record states what was decided, the alternatives, the consequences, and what would reopen the decision.

- Add a record when a decision changes architecture, process or policy.
- Never change an accepted record's meaning. Add a new record and mark the old one `Superseded by NNNN`.
- Task status belongs in issues and pull requests, not here.

## Template

```markdown
# NNNN. Title

Status: Accepted | Superseded by NNNN
Date: YYYY-MM-DD

## Context
What required a decision, in two to four sentences.

## Decision
What was decided.

## Alternatives considered
Each alternative and why it was not chosen, one line each.

## Consequences
What this enables, what it costs, and what follows from it.

## Revisit when
The concrete condition that would reopen the decision.
```

## Index

Each Rule cell summarizes the record. Open the full record when a task touches its subject or its "Revisit when" condition.

| No. | Title | Rule | Status | Date |
|---|---|---|---|---|
| 0001 | [Single repository for application, preparation pipeline, and contracts](0001-single-repository-for-application-preparation-pipeline-and-contracts.md) | Keep the application, the pipeline and the contract documents in one repository while one team owns them. | Accepted | 2026-10-29 |
| 0002 | [Public source repository and public development preview](0002-public-source-repository-and-public-development-preview.md) | Keep the source repository and the GitHub Pages preview public. | Accepted | 2026-10-29 |
| 0003 | [Frontend toolchain](0003-frontend-toolchain.md) | React, strict TypeScript and Vite on Node 24, with pnpm 11, exact versions and one lockfile. | Accepted | 2026-10-29 |
| 0004 | [TypeScript 7 compiler](0004-typescript-7-compiler.md) | Use TypeScript 7 for typechecking. | Accepted | 2026-10-29 |
| 0005 | [Biome for linting and formatting](0005-biome-for-linting-and-formatting.md) | Biome 2.x with the recommended preset and a `src/domain/` import restriction; Markdown is not formatted. | Accepted | 2026-10-29 |
| 0006 | [Test tooling introduced with the first testable behavior](0006-test-tooling-introduced-with-the-first-testable-behavior.md) | Vitest for unit and integration tests and Playwright for browser tests, each installed with the first behavior to test. | Accepted | 2026-10-29 |
| 0007 | [Preview hosting, relative base path, and deploy gating](0007-preview-hosting-relative-base-path-and-deploy-gating.md) | Pages deploys the verified build from `main` only after `Verify foundation` passes, with relative asset paths and the build commit shown. | Accepted | 2026-10-29 |
| 0008 | [Review, merge, and attribution policy](0008-review-merge-and-attribution-policy.md) | The lead approves others' work and the lead's PRs merge after CI; agents never merge; AI use is disclosed once in the README; no tool trailers; noreply commit identities. | Accepted | 2026-10-29 |
| 0009 | [Methodology without a reference model](0009-methodology-without-a-reference-model.md) | The written methodology, once approved, is checked by hand calculations, an independent reproduction and expert map review. | Accepted | 2026-10-29 |
| 0010 | [General pedestrian walkshed and kerb policy](0010-general-pedestrian-walkshed-and-kerb-policy.md) | Policy 0.3 lets general pedestrian routes cross `barrier=kerb` nodes unless an explicit restriction applies; wheelchair routing needs its own decision. | Accepted for experimental scope | 2026-11-03 |
| 0011 | [User-defined origins and initial snapping rules](0011-user-defined-origins-and-snapping.md) | Snap each point to the nearest eligible walkable location within 500 feet (straight line, no walk time charged); reject the point with a reason if none is in range. | Accepted initial product rules; implementation pending | 2026-11-09 |
| 0012 | [Plan A offline reference tests](0012-plan-a-reference-tests.md) | Plan A reference tests use 2.8 mph, international feet, six fixed origins, geodesic distances to 0.000001 foot, an inclusive 500-foot limit and fixed tie-breaks. | Accepted for experimental testing | 2026-11-11 |
| 0013 | [Census indicator definitions and deferred methods](0013-census-indicator-definitions-and-deferred-methods.md) | Use the listed 2024 ACS five-year indicators; a missing value makes the result incomplete; combine areas by summing numerators and denominators. | Accepted definitions; analytical implementation pending | 2026-11-12 |
| 0014 | [Map renderer and provisional basemap](0014-map-renderer-and-provisional-basemap.md) | MapLibre GL JS at an exact version, with the OIT vector tile basemap by default, requested directly from the browser; points and walksheds survive basemap changes. | Accepted for the prototype; production basemap use pending State of Colorado OIT confirmation | 2026-11-25 |
| 0015 | [Basemap styles, labels and caching](0015-basemap-styles-labels-and-caching.md) | Bundle label glyphs, cache the vector basemap in a production service worker, rewrite the published style into variants, and draw place names from a project file. | Accepted for the prototype; typography and data-source approval pending; traffic counting added by [0028](0028-parallel-street-downloads.md); Walking focus roads and trails amended by [0035](0035-walking-basemap-roads-and-trails.md) | 2026-11-25 |
| 0016 | [Remove the "Add at center" button](0016-remove-add-at-center-button.md) | No "Add at center" button; add points by map click or place search, then edit them. | Accepted for the prototype; keyboard alternative from 0020 removed by [0034](0034-reconciled-analysis-workspace.md) | 2026-11-30 |
| 0017 | [Experimental browser walkshed polygons from a FeatureServer street layer](0017-experimental-browser-walkshed-polygons.md) | Build experimental walksheds in a browser worker from one FeatureServer street layer, with Turf pinned at 7.5.1 and results never saved. | Accepted for experimental development; display colours superseded by [0021](0021-neutral-walkshed-fill-with-outline.md) and download limits by [0028](0028-parallel-street-downloads.md); default walk time, saved results and automatic updates amended by [0032](0032-required-concept-workflows.md), and the default street source by [0034](0034-reconciled-analysis-workspace.md) | 2026-12-04 |
| 0018 | [Workspace layout and interface design guidelines](0018-workspace-layout-and-interface-design.md) | Fixed workspace regions, CDOT typography, Developer Settings for debug tools and Undo instead of confirmation; changing regions, colour roles, terms or the undo rule needs a new decision. | Accepted for the prototype; header colour, logo, environment label and control colour superseded by 0024; sidebar headings replaced by the tabbed steps of [0030](0030-stage-one-analysis-workspace.md) | 2026-12-07 |
| 0019 | ["Point" as the interface term for user-defined origins](0019-point-as-the-interface-term.md) | Interface text says "point"; code, storage and requirements keep their current terms until the data model is revised. | Superseded by 0033 | 2026-12-07 |
| 0020 | [Add points by typed coordinates](0020-add-points-by-coordinates.md) | Add by Coordinates takes an optional name and decimal latitude and longitude, validated in `src/domain/coordinates.ts`, and adds the point as an undoable action. | Superseded by 0034 | 2026-12-07 |
| 0021 | [Neutral walkshed fill with an outline](0021-neutral-walkshed-fill-with-outline.md) | Slate walkshed fill (`#475569`, opacity 0.18) with a 1.5 px outline beneath labels, a layer toggle and the legend entry "Network Walkshed (Unscored)". | Accepted for experimental development; legend label and outline amended by [0034](0034-reconciled-analysis-workspace.md) | 2026-12-07 |
| 0022 | [Stable point numbers as display labels](0022-stable-point-numbers.md) | Each point keeps a stable display number, never reused within a sequence; the internal ID, not the number, identifies the point. | Accepted for the prototype; applies to stops under [0034](0034-reconciled-analysis-workspace.md) | 2026-12-10 |
| 0023 | [Session-only ArcGIS street-source tokens](0023-session-only-arcgis-street-source-tokens.md) | Hold an ArcGIS token in tab memory only, send it in a header to the configured layer over HTTPS, and keep it out of storage, logs and messages. | Accepted for experimental development | 2026-12-10 |
| 0024 | [Grey header, CDOT logo and muted blue accent](0024-grey-header-cdot-logo-and-muted-blue-accent.md) | Grey header with the CDOT logo, navy text and focus ring, muted blue controls, and no preview wording. | Accepted for the prototype; title, link and focus colours replaced by the provisional workspace palette of [0034](0034-reconciled-analysis-workspace.md) | 2026-12-11 |
| 0025 | [Point file upload](0025-point-file-upload.md) | Read CSV, GeoJSON and KML point files in the browser within size limits, preview every record, and add or replace points in one undoable action. | Superseded by 0034 | 2026-12-11 |
| 0026 | [Sample index values for interface testing](0026-sample-index-values-for-interface-testing.md) | Sample index values exist only in Developer Settings, are labelled "(Sample)", and are never mapped, saved or exported. | Superseded by 0034 | 2026-12-11 |
| 0027 | [Local project files for inputs](0027-local-project-files-for-inputs.md) | `.flm.json` project files hold inputs only, are validated whole before use, and exclude credentials and results. | Superseded by 0034 | 2026-12-11 |
| 0028 | [Parallel street downloads](0028-parallel-street-downloads.md) | Builds download 4 squares at once; background downloads allow 2 in flight and 300 starts a minute, with backoff; results do not depend on download order. | Accepted for experimental development; ArcGIS Online quota confirmation pending | 2026-12-11 |
| 0029 | [Documentation headers and reading routes](0029-documentation-headers-and-reading-routes.md) | Guidance documents carry header lines, `docs/README.md` indexes them with reading routes, and `pnpm docs:check` enforces this in CI. | Accepted | 2026-12-14 |
| 0030 | [Stage-one analysis workspace](0030-stage-one-analysis-workspace.md) | Tabbed Add Stops, Create Walksheds and Run Index Analysis steps share one persistent map; earlier stage-one deferrals are superseded by 0032. | Accepted for the stage-one prototype | 2026-12-07 |
| 0031 | [Viewport pedestrian-network display](0031-viewport-pedestrian-network-layer.md) | After generation, draw the configured street layer for the visible walkshed areas as an independent, toggleable display that never feeds the analysis. | Accepted for the local prototype | 2026-12-07 |
| 0032 | [Required concept workflows](0032-required-concept-workflows.md) | Stop imports with preview, time or distance settings, automatic updates, comparison, detail, export and local project files, with illustrative shapes and samples labelled as such. | Implemented for local interface review; analytical promotion pending; saved stops and upload rules amended by [0034](0034-reconciled-analysis-workspace.md) | 2026-12-08 |
| 0033 | ["Stop" as the interface term for user-defined origins](0033-stop-as-the-interface-term.md) | Interface text and export headers say "stop"; code identifiers and storage keys keep their current terms. | Accepted | 2026-12-17 |
| 0034 | [Reconciled analysis workspace](0034-reconciled-analysis-workspace.md) | The design-integration workspace is the base; stops keep stable numbers, full undo and browser storage; upload, sample values and project files follow the workspace rules, superseding 0020 and 0025 to 0027. | Accepted for the prototype | 2026-12-17 |
| 0037 | [Network display reuse](0037-network-display-reuse.md) | Reuse covered street geometry and simplify the display by zoom. | Accepted for the local prototype | 2026-12-22 |
| 0035 | [Walking basemap roads and trails](0035-walking-basemap-roads-and-trails.md) | In Walking focus, local roads start no later than COTREX trails, and trails keep the published width in light green at every zoom, with a Trails legend sample. | Accepted for the prototype; trail width and colour superseded by [0036](0036-walking-basemap-overview-emphasis.md) | 2026-12-14 |
| 0036 | [Walking basemap overview emphasis](0036-walking-basemap-overview-emphasis.md) | In Walking focus, mute Interstate shields and space them out below zoom 11, omit rail ties and fade rail at overview zooms, and draw trails wider and darker at overview zooms, easing to the close-up green by zoom 17; the background is `#F5F5F5`. | Accepted for the prototype; trail treatment superseded by [0038](0038-consistent-walking-basemap-styling.md) | 2026-12-17 |
| 0038 | [Consistent Walking basemap styling](0038-consistent-walking-basemap-styling.md) | Keep Walking roads and trails visually consistent as the pedestrian network is toggled. | Accepted for the prototype | 2026-12-28 |
