# Architecture overview

Purpose: Describes the implemented structure, data flow, dependencies and deployment behavior of the application and offline pipeline.
Status: Current
Read when: Planning or changing project structure, data flow, adapters, workers or deployment.

Updated: December 17, 2026. Status: reconciled analysis workspace ([decision 0034](docs/decisions/0034-reconciled-analysis-workspace.md)), built on the stage-one workspace and required concept workflows (decisions 0030 to 0032). The browser still generates experimental walkshed polygons from a configured FeatureServer street layer (decision 0017) and shows a provisional State of Colorado basemap. The separate offline prototype supports source inspection, synthetic-verified extraction and GeoPackage export, supervised synthetic KMZ review, experimental pedestrian classification and graph assembly, browser package loading and reachability, and synthetic-verified Census ingestion wiring. Gate 2 is accepted for its documented prototype scope. Pedestrian policy 0.3 now incorporates the accepted kerb refinement for a general pedestrian walkshed; prior 0.2 evidence is historical. Task 5.1's package contract, fixture and provisional limits are accepted; Task 5.2 builds validated ignored local releases. Task 5.3 computes source-node reachability in a browser worker; Gate 5A is accepted for the synthetic local workflow. Task 5.5 completed authenticated local Census ingestion after method/source acceptance: 576 block groups joined with zero mismatches, and both vintage-specific GeoPackages reopened successfully. Population is available; all requested household/no-vehicle fields were null and remain unavailable. Regional analytical promotion remains pending.

## Implemented structure

The workspace header uses a grey background and a provisional CDOT logo served from the application base path ([decision 0024](docs/decisions/0024-grey-header-cdot-logo-and-muted-blue-accent.md)). Muted blue identifies interface controls. Text uses a dark slate ink and keyboard focus a dark blue; these workspace colours are provisional ([decision 0034](docs/decisions/0034-reconciled-analysis-workspace.md)) and are named properties at the top of `src/ui/shell/workspace.css`. Stop markers are navy with a white ring. Map colours are set in `src/ui/map/palette.ts`.

This is one code repository containing a React + TypeScript + Vite web scaffold and an isolated Python package for offline data preparation. The analysis workspace is described under its own heading below. The experimental network-review harness remains available at `?view=network-review`. The harness fetches a user-selected package through a validated adapter and computes source-node reachability and partial source intervals in a dedicated worker. The local review server exposes only a small synthetic package. The browser computes experimental walkshed polygons only from the configured street layer (not from prepared network packages); it does not compute population or scores. A separate local experimental GIS workflow now builds corridor comparisons and passes geometry measurements to pure TypeScript allocation functions. The Python package validates its environment/configuration, samples local OSM and Census files, inventories local sources, extracts an inventory-linked source subset, exports canonical records to an inspectable GeoPackage, produces supervised KML/KMZ review packages with companion source evidence, and classifies canonical ways and referenced nodes under the accepted experimental pedestrian policy. The evaluator is pure Python; its source adapter streams audit layers and reconciled summaries without using geometry. A separate graph adapter consumes the classification and canonical sources to build and verify directed arcs and GIS views. Task 5.5 adds a strict Census API/cache adapter, quartet normalization, county geometry validation, one-to-one ACS join checks and separate local Census outputs. Extraction, GeoPackage export, KMZ export, pedestrian classification, graph assembly and Census ingestion wiring have synthetic test coverage. The accepted local OSM hash is pinned in an ignored run configuration. A fresh regional inventory, extraction and GeoPackage export have completed; all 23 delivered regional cases passed by developer report; Gate 2 is accepted with documented limitations. Census/catalog hashes are authorized and pinned in an ignored local configuration.

CI always checks the web app in Chromium against a generated and validated synthetic network fixture. The full Windows Python suite and its repeat-build comparison run for pipeline, shared-contract or build-dependency changes, or on manual dispatch. Deployment requires passing web checks and a passing offline check when it applies.

### Analysis workspace

The header holds the CDOT logo, the title, an editable project name and file status, a Project menu, Save and Help & Resources. Save downloads a local file and can be used again without editing. The project name indicates unsaved changes separately. Help & Resources opens three local dialogs and links to the User Guide and Methodology. At phone width the project controls and links sit behind a Menu button. A workflow bar switches among Stops, Walksheds and Index Analysis while one map stays in place. Each sidebar places its primary action below the settings. After generation, current eligible walksheds enable navigation to Index Analysis independently of the street overlay. Developer Settings sits at the foot of the sidebar in every step.

- **Stops.** Users add stops on the map or from a file; Add Example Stops loads one of several fixed example sets. The stop list shows each stop's stable number and name; its actions are Zoom to, Rename (inline), Move (a draft saved or cancelled in the list) and Delete. Every stop change, including Clear All Stops and imports, goes through the pure reducer in `src/domain/locations.ts` and can be undone and redone. Numbers are never reused within a sequence; Clear All and Replace start again at 1 ([decision 0022](docs/decisions/0022-stable-point-numbers.md)). Browser storage version 2 keeps the stops and their numbering across reloads and migrates version 1.
- **Import.** `src/adapters/station-file.ts` reads CSV, GeoJSON, KML and zipped shapefiles within the limits in decision 0034. `src/domain/station-import.ts` checks coordinates and flags possible duplicates. The dialog previews every record before one undoable add or replace.
- **Walksheds.** Time or Distance settings, crossing delay and automatic updates feed the experimental geometry worker ([decision 0017](docs/decisions/0017-experimental-browser-walkshed-polygons.md)). The default street source is the pedestrian network layer on ArcGIS Online; `FLM_PUBLIC_NETWORK_URL` can override it at build time. Without a configured source, labelled illustrative shapes support review. A confirmed no-network result offers a labelled illustrative circular buffer; retrieval failures do not.
- **Index and results.** Run Index Analysis uses sample values whose illustrative status travels with the table, map, project files and exports ([decision 0032](docs/decisions/0032-required-concept-workflows.md)). The results drawer below the map has a frozen stop-number column, sortable scores, selection shared with the map and list, out-of-date markers, Stop Detail and export to XLSX, CSV, zipped shapefile and GeoJSON. The drawer can be dragged, reset and reopened.
- **Map.** Overlays provide place search, pan and box selection, zoom and fit, a legend (collapsed at phone width), the Layers list (opened above other content, with Simplified Basemap Labels) and dismissible status messages. Map and place-search retries reload the affected resource in place. Walking roads and trails use consistent styling with and without the network overlay ([decision 0038](docs/decisions/0038-consistent-walking-basemap-styling.md)). The optional street overlay reuses source lines from the current analysis worker. It subtracts downloaded rectangles before requesting missing areas. MapLibre simplifies continuous paths per zoom in background workers. Display limits retain available linework with a partial coverage label. See [decision 0037](docs/decisions/0037-network-display-reuse.md). The pedestrian network display ([decision 0031](docs/decisions/0031-viewport-pedestrian-network-layer.md)) is drawn in quiet grey and never feeds the analysis.
- **Local address search.** The development server adds Colorado OIT address suggestions to the existing place and stop search. The browser sends numbered street addresses to Colorado OIT and ZIP code, street and city queries to Esri World Geocoding. Esri results center the map and are used for temporary display. Add Stop Here explicitly creates a stop that can be saved with the project. Production builds keep the existing local place and stop search.
- **Project files.** `src/adapters/project-file.ts` reads and writes the `flm-concept-project` format with bounded Ajv validation. A file holds inputs, numbered stops, settings, saved geometry, illustrative results and presentation state, and never configures its saved source address for requests. When results prevent a full save, users can download a validated inputs-only project in the same format. The current workspace stays open and unsaved.

### Module map

```text
index.html -> src/main.tsx -> src/ui/App.tsx -> shell/AppShell.tsx (default)
                                                -> network-review/NetworkReview.tsx (?view=network-review)
                              + styles.css (shared tokens) and shell/workspace.css (workspace palette and components)

src/ui/shell/                workspace shell: header, workflow bar, map overlays and results drawer
src/ui/workspace/            Project actions, shared header dropdowns, modal dialog and resize handle
src/ui/results/              results table, Stop Detail, exports, transit inputs and sample index
src/application/workspace-document.ts  project document assembly for save and open
src/adapters/project-file.ts versioned local project files, bounded validation and download
src/adapters/results-export.ts  XLSX, CSV, zipped shapefile and GeoJSON exports
src/domain/station-import.ts stop candidate rules and duplicate comparison
src/adapters/station-file.ts bounded local CSV, GeoJSON, KML and zipped-shapefile readers
src/adapters/transit-file.ts transit input file reader
src/ui/map/                  MapLibre wrapper, style composition (basemap + application overlays), map palette,
                             pedestrian-network display layer
src/ui/breakpoints.ts        phone breakpoint and reduced-motion queries shared by scripts (stylesheets are checked against it)
src/ui/timing.ts             named delays for automatic updates, searches and map animation
src/ui/locations/            stop list, rename, upload dialog and numbered-marker overlay
src/ui/search/               place search combobox
src/domain/place-search.ts   place-name matching and ranking
src/adapters/places-index.ts validated loading of the shipped place-name file for search
src/domain/locations.ts      location list reducer with bounded undo history
src/adapters/storage/        validated, versioned browser storage of locations
src/adapters/basemaps/       basemap registry; OIT vector style adapter and OIT dynamic map service tiles;
                             style variants (muted, dark, high contrast, minimal, walking, tinted), walkshed
                             label preset and place-name layers
src/ui/walkshed/            Create Walksheds panel, Developer Settings, street inspector, state hook and overlays (fill and debug street lines)
src/application/walkshed/   worker protocol, worker client, build engine and square store for background street downloads
src/workers/walkshed.ts     module worker: street downloads, graph build and polygon calculation off the page's main thread
src/adapters/featureserver/ FeatureServer client (paged queries, runtime validation), street-layer conversion and
                             the pedestrian-network display queries
src/adapters/local-search.ts development-only intersection search over a local network index
src/adapters/storage/walkshed-source-store.ts  street-source address kept per browser
src/domain/walkshed/        pure snapping, graph, shortest-path flood, sampling, contouring and result modules
src/domain/prefetch-grid.ts fixed square grid used to plan background street downloads
tools/featureserver/        local read-only FeatureServer for a GeoPackage, fixture builder and 20 server checks (developer tool, not part of the app)
public/fonts/                self-hosted Noto Sans label glyphs (SIL OFL)
public/data/                 place-label points built by scripts/build-place-labels.mjs (Census, USGS GNIS, OpenStreetMap)
public/sw.js                 service worker caching basemap responses between visits and counting basemap traffic (production builds)

src/domain/                  pure source-node shortest paths, source interval union, allocation totals and paired rates
src/adapters/                bounded package loading, shared schema validation, identity checks and worker coordination
pipeline/src/flm_pipeline/   source inspection, GIS smoke, source inventory, extraction/export, KMZ inspection, pedestrian classification/audit, directed graph assembly, and fixed-grid walk-tile export/verification
pipeline/tools/package_network.py   offline schema/content/GIS validation, synthetic package generation, and supervised local frozen-graph packaging
pipeline/tools/build_walk_tiles.py  offline fixed-grid tile build from the accepted Denver package, with independent reopened-output checks
pipeline/tests/              Python config/runtime/GIS/inventory/extraction/export/supervisor/pedestrian-policy/graph tests
data/                        small-fixture/catalog policy documented; datasets pending
```

Experimental walkshed polygons (dependency and runtime): `@turf/*` packages pinned at exactly 7.5.1 supply the geometry operations and are imported only by worker-side code, so the worker is a separate chunk downloaded when the page first starts it. The page owns the settings, drawing and timing; the worker downloads street lines, builds the graph and returns band polygons and, on request, reachable street lines. The map shows them as overlays added through style composition: a fill and outline beneath basemap labels and debug street-line layers that are off by default. After the first explicit Create Walksheds, changes to stops or settings regenerate the walksheds automatically, and project files can save the geometry ([decision 0032](docs/decisions/0032-required-concept-workflows.md)). Full record and limits: [decision 0017](docs/decisions/0017-experimental-browser-walkshed-polygons.md).

`AGENTS.md` is the shared agent policy. `CLAUDE.md` imports it. `DEVELOPER.md` is the human workflow guide; `docs/requirements.md` lists requirements by ID; `docs/validation.md` is the shared verification matrix and `docs/validation-records.md` holds task-specific evidence. `docs/README.md` indexes every guidance document and gives agents a reading route per task type; `src/domain/`, `src/ui/`, `pipeline/` and `docs/design/` carry short scoped `AGENTS.md` files ([decision 0029](docs/decisions/0029-documentation-headers-and-reading-routes.md)). Detailed local planning reports are excluded from Git pending publication review.

Public change descriptions and comments use neutral technical language focused on outcomes, rationale, verification, and limitations. The shared policy and PR checklist define that writing standard.

## Toolchain and build

- Node and pnpm versions are pinned in `.node-version` and `package.json`; `pnpm-lock.yaml` records the dependency graph. [DEVELOPER.md](DEVELOPER.md) holds setup commands.
- React, TypeScript (native compiler), Vite, the official React plugin, and Biome (lint and format) form the initial toolchain; `package.json` is authoritative for exact versions.
- TypeScript is strict, with unchecked-index and exact-optional-property checks. It emits no sibling JavaScript files.
- TypeScript checks run under four configurations: browser app (`tsconfig.json`), build tooling (`tsconfig.node.json`), domain modules without DOM or Node APIs (`tsconfig.domain.json`), and tests (`tsconfig.tests.json`).
- `pnpm build` typechecks and generates static output in `dist/`. The build uses relative asset paths (`base: './'`), suitable for root or subdirectory hosting; `BASE_PATH` overrides it for a host requiring an absolute base. The relative base must be checked on the eventual host.
- The About This Tool dialog shows the short commit identifier of the build.
- Local development and build previews bind to loopback on ports 5173 and 4173.
- GitHub CI installs from the frozen lockfile, lints, checks documentation conventions (`pnpm docs:check`, `scripts/docs-check.mjs`), and runs the production build. Deployment to the Pages preview runs only after verification succeeds and publishes the verified build. Actions are pinned to verified commit revisions.
- Offline preparation uses a separate `pipeline/` Python package and a hash-locked Windows x86-64 / CPython 3.12.14 environment. Its `doctor`, bounded `smoke`, full `inventory`, pinned `extract`, `export`, `earth-export`, `classify`, and `graph` commands validate local setup, GIS round-trips, source hashes, archive integrity, Census identifiers, OSM counts, source-network references, inspection layers, and experimental pedestrian classifications. Earth export preserves IDs/tags/coordinates/references, applies explicit size limits, reopens and reconciles KML, and promotes only validated packages under process-tree timeout/RSS supervision. The graph command builds and validates an experimental directed multigraph. The Task 4.4 runner traverses accepted frozen graphs and writes diagnostic reachability evidence. Task 5.2's `pipeline/tools/package_network.py` validates the accepted raw OSM hash and frozen upstream reports, builds JSON/GIS/QA/attribution packages, applies the shared schemas plus cross-file checks, and atomically promotes new ignored release IDs. The package is a source-node diagnostic with coverage unestablished; no browser feature or complete-coverage guarantee is implied. Large raw and generated GIS files remain ignored.

## Boundaries for subsequent work

The [environment/source readiness review](pipeline/readiness-review.md) records Gate 1 acceptance for contract development with documented limitations. Discovery inventory is not accepted extraction input until source identities are reviewed and pinned. GitHub CI preserves frontend checks and now runs locked Python tests plus two synthetic package build/validation runs; it does not download regional data. Frontend Vitest/Playwright policy remains separate.

The offline [source-network contract](pipeline/source-network-contract.md) defines canonical raw JSONL records, complete-way selection, relation limitations, and derived GeoPackage inspection layers. The [extractor brief](pipeline/extractor-implementation-brief.md) and `extract` command implement the source subset with inventory linkage, SQLite-backed indexes, reopened-output validation, and atomic promotion. The `export` command checks extraction provenance and hashes, writes the five contract layers, verifies reopened geometries/fields/counts, and records duplicate, repeated-reference, and zero-length diagnostics inside a supervised worker. Its parent promotes a validated directory atomically and writes the completion report last. Worker preflight, construction and verification use configured timeout and sampled process-tree RSS limits; parent promotion/report I/O is outside that measurement. Synthetic fixtures cover the extraction-to-GeoPackage workflow. The accepted local OSM input has completed these prerequisites under the recorded frozen code identity. This inspection product is separate from a future browser routing format.

The [GIS review procedure](pipeline/gis-review.md) defines source-object inspection and finding dispositions. A synthetic regression verifies source-shared junctions and disconnected geometric crossings/coincident IDs through export. Task 2.4r removes attached-way location caching, streams canonical reopen validation through a disk-backed ID index, enforces canonical string ID types, and supervises GeoPackage construction/verification in a worker. The [readiness review](pipeline/readiness-review.md) records checks and remaining resource limitations. One regional run now has measured resource evidence in the readiness review; the 23 delivered regional cases passed by developer report and Gate 2 is accepted with documented limitations.

The [Google Earth inspection specification](pipeline/google-earth-inspection-spec.md) defines a derived local KML/KMZ view, topology/diagnostic synthetic package profiles, companion source evidence, and a synthetic-first manual trial. The [user guide](pipeline/google-earth-user-guide.md) assigns human setup/review steps. The exporter and synthetic package generation are implemented; the user has reported passing topology selection, coincident-node, junction, bridge/tunnel, and boundary checks; diagnostic checks also pass by user report; descriptions now place review fields before technical details; the developer approved the revised display. Canonical JSONL and GeoPackage retain their existing roles, and the browser application is unchanged. The core exporter rejects packages exceeding its trial caps. A separate versioned [case-only delivery adapter](pipeline/regional-case-delivery-spec.md) now creates explicitly partial regional views with whole-way preservation, file membership, omission evidence and independently reopened output checks. Complete canonical and GeoPackage products remain separate. It adds no runtime dependency.

Authoritative walking costs, aggregation, normalization, and scoring belong in pure domain modules independent of React and GIS service payloads. Adapters validate external values and translate them into explicit typed inputs. UI code collects settings and renders outcomes.

`src/application/` and `src/workers/` coordinate the experimental walkshed worker and the package traversal harness. An authoritative analysis job will also need identified data and method versions, in addition to progress, cancellation, out-of-date and failure states and protection against an older result overwriting a newer one.

Data preparation should remain an offline workflow. The current pipeline inspects sources and extracts a regional source subset; routing connectivity, display tiles, and analytical indicator data remain separate products connected through a future versioned manifest. Large inputs/archives belong in approved external storage; only small cleared fixtures and metadata belong in normal Git.

The experimental walk-tile adapter writes closed-cell 0.01-degree network tiles from the existing accepted Denver package. It preserves whole source segments and joins by source node IDs, validates JSON Schemas, verifies complete tile membership and directed connectivity, and reports plain/gzip size measurements. Its manifest declares lengths in international feet and an exact default speed of 2.8 mph (`default_speed_mph`), with coverage unestablished and redistribution uncleared. Coordinates remain longitude/latitude in degrees. This separate data format has no reader integration; see [pipeline/walk-tiles.md](pipeline/walk-tiles.md). The [version 0 reader guide](contracts/walk-tiles/v0/README.md) specifies fields, boundary handling and graph reconstruction with a saved-data worked example.

Plan A's offline reference adapter adds coordinate snapping and distance-budget
traversal for the six testing locations in [decision 0012](docs/decisions/0012-plan-a-reference-tests.md).
`walk_reference.py` uses a foot-scaled WGS84 ellipsoid, global candidate lower
bounds, and a bounded convex-geodesic closest-position solver. Unresolved
thresholds, ties, and numerical positions fail explicitly. `walk_samples.py` and
`prepare_walk_samples.py` prepare separate bounded samples from the accepted local
OSM source. The named `plan-a-walk-reference-2.8-v1` cost setting uses exactly
2.8 mph while retaining policy 0.3 eligibility and historical settings.
`walk_reference_output.py` reconstructs disk tiles against source records and
writes reference JSON plus a reopened GeoPackage. This is an independent offline
comparison product; it adds no application routing engine, polygons, or Census
processing. See [reference usage](pipeline/walk-reference.md). Generated outputs
remain local experimental data with coverage unestablished. Separate source/size and independent validation tools check whole source pairs, imperial costs, serialized sizes, saved traversal results, and reopened GIS records. Viewing-application import and human visual review remain separate checks.

The [Larimer GIS pilot](pipeline/larimer-compact.md) uses the existing offline
OSM extraction, classification and graph stages with a separate county pilot
profile. The inclusive GeoPackage exports one line per eligible source segment
and one point per endpoint. The compactor prunes isolated service roads and
terminal vehicle-access branches while retaining links between walking routes
and mapped destinations. It joins compatible lines through degree-two nodes,
simplifies geometry at a 10-foot tolerance and keeps original summed walking
lengths. In the tagged build, differing OSM tag values keep lines separate.
Both exports reopen their line and node layers for verification. The compact
build also writes a removal layer and source-segment ledger. The files are for
local GIS inspection. The hosted ArcGIS round trip was set aside.

## Runtime analysis options

| Option | Description |
|---|---|
| A | Routing, aggregation, and scoring in the browser. This is the first candidate. |
| B | Browser application plus an existing approved routing or analysis service. |
| C | Browser application plus a custom backend. |

Move from A to B or C only through a decision record backed by measured evidence that A cannot meet agreed correctness or performance thresholds. Try partitioning, indexing, workers, and caching first.

## Where user data travels

Local file parsing stays in the browser: imported stop files and opened project files are read in the page, and saved projects and exports are downloaded as files. Stops and their numbering are kept in the browser's local storage. Place search matches the shipped place-name file in the browser. Basemap tile requests tell the State of Colorado and ArcGIS Online which map areas a user views; they carry no station coordinates. Label fonts and place-name points are served with the application. A service worker stores basemap responses in the browser's cache storage for up to seven days, and counts basemap requests and bytes for Developer Settings; it passes requests to the alternate raster basemap host straight to the network after counting them. Walkshed builds send location-area rectangles (small latitude/longitude squares around each stop, also downloaded in the background once a street source is available) to the street layer, so its host learns which areas are being analysed. Production builds use the pedestrian network layer on ArcGIS Online unless `FLM_PUBLIC_NETWORK_URL` names another at build time; a layer address the user sets in Developer Settings replaces it and is saved, normalized, in the browser's local storage. After generation, the pedestrian-network display ([decision 0031](docs/decisions/0031-viewport-pedestrian-network-layer.md)) requests the same layer's streets for the visible walkshed areas. The optional ArcGIS token stays in page and worker memory until reload, tab closure, replacement or clearing. It travels only in the authorization header of HTTPS requests to the configured layer for metadata and street queries. Authenticated requests bypass browser caches and the service worker, reject redirects, and use controlled error messages that omit raw service text. [Decision 0017](docs/decisions/0017-experimental-browser-walkshed-polygons.md) covers street-source requests, and [decision 0023](docs/decisions/0023-session-only-arcgis-street-source-tokens.md) covers credential handling. Do not describe the workflow as local-only when network calls carry analytical inputs.

## Provisional direction and open decisions

| Topic | Current position |
|---|---|
| Repository topology | One repository initially; preparation can split later through a stable contract |
| Runtime analysis | Browser processing is the first feasibility candidate; no engine is selected |
| Map | MapLibre GL JS renders the map. The default basemap is the Walking focus rendering of the State of Colorado OIT vector tile service (muted greys with coloured parks, water and trails; quieter Interstate shields, faded rail without ties, and trails that are wider at overview zooms, per [decision 0036](docs/decisions/0036-walking-basemap-overview-emphasis.md)), with five other restyled versions, including the muted greyscale one, the published style, the OIT dynamic map service and a plain background as alternates. Production use of the state service awaits OIT confirmation ([decision 0014](docs/decisions/0014-map-renderer-and-provisional-basemap.md)). Styles, labels, place names and caching are provisional ([decision 0015](docs/decisions/0015-basemap-styles-labels-and-caching.md)) |
| PMTiles | Planned display/preparation deliverable; routing representation remains unproven |
| Indicator access | Static indexed packages and approved feature services remain options |
| Session storage | Stops and their numbering are kept in browser storage, and `flm-concept-project` files save and restore a workspace locally ([decision 0034](docs/decisions/0034-reconciled-analysis-workspace.md)). The final session schema, compatibility between released versions and migration remain open |
| Methodology | No reference model exists; the method is specified in `docs/methodology.md` and approved by humans before it is authoritative |
| Hosting | A GitHub Pages workflow is configured for a public scaffold preview; CDOT-managed production hosting and staging remain pending |
| Accessibility/reporting | Acceptance criteria and a validated PDF path remain pending |
| Licensing/branding | Client/code/data/third-party distribution decisions remain pending |

The next useful technical slice is one station and a small approved geographic sample, with independently reviewed reachability/aggregation evidence. Do not label scaffold checks as analytical validation.

Update this file when implemented boundaries, toolchain, data flow, or deployment change. Use short [decision records](docs/decisions/README.md) for material accepted choices and keep task status in the issue/PR workflow.

## Current prototype status

The offline network and Census demonstration was accepted for experimental development on November 9, 2026. Locked-environment repetition reused frozen routing stages, repeated cached Census ingestion and spatial allocation, and matched GIS geometry, attributes and allocation results. Regional network coverage remains unestablished because unknown candidates, unsupported restrictions and unresolved relation members remain. Household/no-vehicle fields are unavailable; allocation uncertainty is not quantified. No authoritative FLM score is implemented.

The browser loads a versioned synthetic package through validated adapters and computes source-node reachability in a cancellable worker. Regional browser capacity, coordinate-origin interaction, sessions, map display products and production deployment remain open. The local GIS experiment produces corridor polygons and Census comparisons separately from the browser package.

[Decision 0011](docs/decisions/0011-user-defined-origins-and-snapping.md) specifies future user-defined origins: the closest walkable segment position or node within 500 feet, no connector-time deduction, northernmost snap point for exact distance ties, and flagged rejection when no candidate is within range. Successful snaps need no flag. This behavior is specified but not implemented in the browser harness. Historical 100-foot charged-access reference cases retain their accepted expectations.

Use the [prototype overview](docs/prototype-overview.md), [independent review guide](docs/independent-review.md), [pipeline commands](pipeline/README.md), [network contract](contracts/network-package/v1/README.md) and [allocation contract](contracts/allocation-experiment/v1/README.md) as current entry points. Local review packets and regional artifacts are excluded from Git; a public clone supports synthetic reproduction and needs separately supplied approved inputs for regional processing.


## CI runtime availability

The Windows CI job pins CPython 3.12.10 because actions/setup-python cannot
provide the local 3.12.14 build on the hosted Windows runner. Runtime validation
accepts exactly Windows x86-64 CPython 3.12.10 or 3.12.14. Existing CPython 3.12
wheel versions and SHA-256 locks remain unchanged; CI verifies their installation
and synthetic behavior on 3.12.10. Historical local results retain their recorded
3.12.14 environment identity. Other patch versions remain unsupported by doctor.

## Accepted Census definitions

[Decision 0013](docs/decisions/0013-census-indicator-definitions-and-deferred-methods.md) records the accepted initial Census indicator definitions and source geographies. Density remains contextual; spatial allocation, derived uncertainty, mixed-geography station aggregation and scoring methods remain deferred. These specifications do not change the historical ingestion allowlist or implemented data flow.
