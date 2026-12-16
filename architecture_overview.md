# Architecture overview

Updated: December 8, 2026. Status: required concept workflows (decision 0024), following the stage-one analysis workspace (decision 0022) with retained map/data integration; experimental browser walkshed polygons from a street layer served by a FeatureServer (decision 0017), alongside: browser map shell with a provisional State of Colorado basemap, browser foundation plus offline source inspection, synthetic-verified extraction/GeoPackage export, supervised synthetic KMZ review packages, experimental pedestrian classification and graph assembly, browser package loading/reachability, and synthetic-verified Census ingestion wiring. Gate 2 is accepted for its documented prototype scope. Pedestrian policy 0.3 now incorporates the accepted kerb refinement for a general pedestrian walkshed; prior 0.2 evidence is historical. Task 5.1's package contract, fixture and provisional limits are accepted; Task 5.2 builds validated ignored local releases. Task 5.3 computes source-node reachability in a browser worker; Gate 5A is accepted for the synthetic local workflow. Task 5.5 completed authenticated local Census ingestion after method/source acceptance: 576 block groups joined with zero mismatches, and both vintage-specific GeoPackages reopened successfully. Population is available; all requested household/no-vehicle fields were null and remain unavailable. Regional analytical promotion remains pending.

## Implemented structure

The default React workspace retains the accepted muted blues and map dimensions.
A full-width workflow bar switches among Add Stops, Create Walksheds, and Run
Index Analysis while retaining the shared map. Add Stops includes local CSV,
GeoJSON, KML and zipped-shapefile import with validation preview, duplicate
review, atomic append/replace and undo. Create Walksheds exposes editing and
draft moves for existing stops through the same location history and result
invalidation paths. Zoom and fit sit above the map scale. Pan and selection stay
in the upper-left toolbar across the three steps.
Map creation and coordinate editing, explicit draft moves, place-search confirmation,
resizable panels, independent network display and keyboard alternatives remain.
The Denver, Steamboat Springs and Granby test-station controls are available in
both development and production builds; switching examples preserves custom stations.

Developer Settings occupies the sidebar footer across all three steps. The street
source accepts an optional session-only HTTPS token for both the analysis worker
and the independent network display. The worker reports traffic for the current
source and the production service worker measures basemap traffic. These counters
and credentials are excluded from version 1 project files. The sample index
starts enabled for concept review and can be disabled in Developer Settings.

The local development search reads named street intersections prepared from
the configured pedestrian GeoPackage. It can also read a local address index.
The browser only requests local index files and requires an explicit station
confirmation. Development indexes are excluded from production builds. See
DEVELOPER.md for coverage and preparation.

The pedestrian display has no minimum zoom after walkshed generation. Visible
polygon envelopes are grouped where they overlap and queried separately to avoid downloading gaps between
distant stations, with the existing shared page/feature/cache limits. A status bar
below Generate Walksheds starts immediately with generation and shows Developing
pedestrian network throughout worker processing, display retrieval and map
preparation, followed by readiness. Numeric worker messages are omitted from the
ordinary panel; developer diagnostics retain them. The solid indicator travels left to right,
flowing fully off the right edge before re-entering from the left. It disappears
after the first successful load for that source and generated walkshed scope;
panning refreshes data silently without restarting the indicator. Manual map
navigation also dismisses an unfinished initial indicator, while retrieval continues
without claiming readiness. Dismissal follows a generation token established
before geometry exists, so later display stages cannot restart a dismissed bar.
A new source or generation starts a new initial load. Reduced-motion users see a
static indicator while developing. It has no counters or
extra details. Error and empty-view messages remain in the map notice. The bar
does not estimate a percentage or affect analysis-worker progress.

Time/Distance, crossing delay and automatic updates after the first run feed the existing
experimental geometry worker through validated settings. Without a configured
street source, clearly labeled illustrative shapes support concept review.
An optional developer-local GeoPackage setting starts the read-only loopback
FeatureServer alongside Vite and supplies its first line layer as the default.
The configured local source takes precedence at startup. Developer Settings in
the sidebar can override it for the current tab. Production builds exclude the local default.
Index Analysis is a separate initiated stage using labeled samples across the
0–100 range. Samples depend on station identity and eligibility.
Configure Walksheds offers spatial export after generation. The bottom results
panel appears once index results are available.
Comparison, sortable scores, independent export selection, map score display,
overlap picking and Station Detail share one persistent map workspace. An
explicit illustrative buffer is offered for confirmed absent nearby network,
never for retrieval failure. Settings associated with retained results remain
available in project files and export metadata. Cancellation preserves valid prior results.

File adapters own station/transit imports, XLSX/CSV/SHP/GeoJSON generation and
bounded AJV validation for local concept project files. Project New/Open/Save
preserves inputs, saved geometry/results and presentation state, with unsaved-work
protection and no automatic browser recovery. Saved source URLs are identity
metadata and are not silently adopted for network access. Export snapshots
preserve subset scores/ranks and identify unavailable method/data vintages.
See [decision 0024](docs/decisions/0024-required-concept-workflows.md) for format,
dependency and methodological limits. Earlier stage-one deferrals are historical.

The independent `?view=network-review` harness, offline Python preparation,
experimental routing packages and Census ingestion retain their existing
contracts and approval boundaries. No regional analytical promotion is implied.

```text
index.html -> src/main.tsx -> src/ui/App.tsx -> shell/AppShell.tsx (default)
                                                -> network-review/NetworkReview.tsx (?view=network-review)
                              + styles.css

src/ui/map/                  MapLibre wrapper, style composition and independent viewport pedestrian-network display
src/ui/locations/            station inputs, coordinate editor and dot-marker overlay with enlarged pointer targets
src/ui/workspace/            modal dialog, local Project menu and accessible panel resizing
src/ui/results/              illustrative index lifecycle, comparison/detail, transit inputs and exports
src/adapters/station-file.ts local station-file parsing, projection and runtime validation
src/adapters/project-file.ts closed concept-project validation and downloads
src/adapters/results-export.ts XLSX/CSV/shapefile/GeoJSON and ZIP packaging
src/ui/shell/workspace.css   stage-one workspace layout and component styles
src/ui/search/               place search combobox
src/domain/place-search.ts   place-name matching and ranking
src/adapters/places-index.ts validated loading of the shipped place-name file for search
src/domain/locations.ts      location list reducer with bounded undo history
src/adapters/storage/        validated, versioned browser storage of locations
src/adapters/basemaps/       basemap registry; OIT vector style adapter and OIT dynamic map service tiles;
                             style variants (muted, dark, high contrast, minimal, walking, tinted), walkshed
                             label preset and place-name layers
src/ui/walkshed/            user settings, separate developer tools, state hook and map overlays
src/application/walkshed/   worker protocol, worker client, build engine and square store for background street downloads
src/workers/walkshed.ts     module worker: street downloads, graph build and polygon calculation off the page's main thread
src/adapters/featureserver/ FeatureServer client (paged queries, runtime validation), street conversion and bounded display-network cache
src/adapters/storage/walkshed-source-store.ts  street-source address kept per browser
src/domain/walkshed/        pure snapping, graph, shortest-path flood, sampling, contouring and result modules
src/domain/prefetch-grid.ts fixed square grid used to plan background street downloads
tools/featureserver/        local read-only FeatureServer for a GeoPackage, fixture builder and 20 server checks (developer tool, not part of the app)
public/fonts/                self-hosted Noto Sans label glyphs (SIL OFL)
public/data/                 place-label points built by scripts/build-place-labels.mjs (Census, USGS GNIS, OpenStreetMap)
public/sw.js                 service worker caching basemap responses between visits (production builds)

src/domain/                  pure source-node shortest paths, source interval union, allocation totals and paired rates
src/adapters/                bounded package loading, shared schema validation, identity checks and worker coordination
pipeline/src/flm_pipeline/   source inspection, GIS smoke, source inventory, extraction/export, KMZ inspection, pedestrian classification/audit, directed graph assembly, and fixed-grid walk-tile export/verification
pipeline/tools/package_network.py   offline schema/content/GIS validation, synthetic package generation, and supervised local frozen-graph packaging
pipeline/tools/build_walk_tiles.py  offline fixed-grid tile build from the accepted Denver package, with independent reopened-output checks
pipeline/tests/              Python config/runtime/GIS/inventory/extraction/export/supervisor/pedestrian-policy/graph tests
data/                        small-fixture/catalog policy documented; datasets pending
```

Experimental walkshed polygons (dependency and runtime): `@turf/*` packages pinned at exactly 7.5.1 supply the geometry operations. Analytical operations run in a separate worker chunk; the page also uses the existing buffer package to prepare the display-only network boundary. The page owns the settings, drawing and timing; the worker downloads street lines, builds the graph and returns band polygons and, on request, reachable street lines. The map shows them as two overlays added through style composition: a fill beneath basemap labels and a debug street-line layer that is off by default. The concept may retain these geometry results in a local project file and automatically rerun initiated stages after valid committed changes (decision 0024). Full record and limits: [decision 0017](docs/decisions/0017-experimental-browser-walkshed-polygons.md).

`AGENTS.md` is the shared agent policy. `CLAUDE.md` imports it. `DEVELOPER.md` is the human workflow guide; `docs/requirements.md` lists requirements by ID; `docs/validation.md` is the shared verification matrix. Detailed local planning reports are excluded from Git pending publication review.

Public change descriptions and comments use neutral technical language focused on outcomes, rationale, verification, and limitations. The shared policy and PR checklist define that writing standard.

## Toolchain and build

- Node and pnpm versions are pinned in `.node-version` and `package.json`; `pnpm-lock.yaml` records the dependency graph. [DEVELOPER.md](DEVELOPER.md) holds setup commands.
- React, TypeScript (native compiler), Vite, the official React plugin, and Biome (lint and format) form the initial toolchain; `package.json` is authoritative for exact versions.
- TypeScript is strict, with unchecked-index and exact-optional-property checks. It emits no sibling JavaScript files.
- TypeScript checks run under three configurations: browser app (`tsconfig.json`), build tooling (`tsconfig.node.json`), and domain modules without DOM or Node APIs (`tsconfig.domain.json`).
- `pnpm build` typechecks and generates static output in `dist/`. The build uses relative asset paths (`base: './'`), suitable for root or subdirectory hosting; `BASE_PATH` overrides it for a host requiring an absolute base. The relative base must be checked on the eventual host.
- The sidebar and Help dialog show the short commit identifier of the build.
- Local development and build previews bind to loopback on ports 5173 and 4173.
- GitHub CI installs from the frozen lockfile, lints, and runs the production build. Deployment to the Pages preview runs only after verification succeeds and publishes the verified build. Actions are pinned to verified commit revisions.
- Offline preparation uses a separate `pipeline/` Python package and a hash-locked Windows x86-64 / CPython 3.12.14 environment. Its `doctor`, bounded `smoke`, full `inventory`, pinned `extract`, `export`, `earth-export`, `classify`, and `graph` commands validate local setup, GIS round-trips, source hashes, archive integrity, Census identifiers, OSM counts, source-network references, inspection layers, and experimental pedestrian classifications. Earth export preserves IDs/tags/coordinates/references, applies explicit size limits, reopens and reconciles KML, and promotes only validated packages under process-tree timeout/RSS supervision. The graph command builds and validates an experimental directed multigraph. The Task 4.4 runner traverses accepted frozen graphs and writes diagnostic reachability evidence. Task 5.2's `pipeline/tools/package_network.py` validates the accepted raw OSM hash and frozen upstream reports, builds JSON/GIS/QA/attribution packages, applies the shared schemas plus cross-file checks, and atomically promotes new ignored release IDs. The package is a source-node diagnostic with coverage unestablished; no browser feature or complete-coverage guarantee is implied. Large raw and generated GIS files remain ignored.

## Boundaries for subsequent work

The [environment/source readiness review](pipeline/readiness-review.md) records Gate 1 acceptance for contract development with documented limitations. Discovery inventory is not accepted extraction input until source identities are reviewed and pinned. GitHub CI preserves frontend checks and now runs locked Python tests plus two synthetic package build/validation runs; it does not download regional data. Frontend Vitest/Playwright policy remains separate.

The offline [source-network contract](pipeline/source-network-contract.md) defines canonical raw JSONL records, complete-way selection, relation limitations, and derived GeoPackage inspection layers. The [extractor brief](pipeline/extractor-implementation-brief.md) and `extract` command implement the source subset with inventory linkage, SQLite-backed indexes, reopened-output validation, and atomic promotion. The `export` command checks extraction provenance and hashes, writes the five contract layers, verifies reopened geometries/fields/counts, and records duplicate, repeated-reference, and zero-length diagnostics inside a supervised worker. Its parent promotes a validated directory atomically and writes the completion report last. Worker preflight, construction and verification use configured timeout and sampled process-tree RSS limits; parent promotion/report I/O is outside that measurement. Synthetic fixtures cover the extraction-to-GeoPackage workflow. The accepted local OSM input has completed these prerequisites under the recorded frozen code identity. This inspection product is separate from a future browser routing format.

The [GIS review procedure](pipeline/gis-review.md) defines source-object inspection and finding dispositions. A synthetic regression verifies source-shared junctions and disconnected geometric crossings/coincident IDs through export. Task 2.4r removes attached-way location caching, streams canonical reopen validation through a disk-backed ID index, enforces canonical string ID types, and supervises GeoPackage construction/verification in a worker. The [readiness review](pipeline/readiness-review.md) records checks and remaining resource limitations. One regional run now has measured resource evidence in the readiness review; the 23 delivered regional cases passed by developer report and Gate 2 is accepted with documented limitations.

The [Google Earth inspection specification](pipeline/google-earth-inspection-spec.md) defines a derived local KML/KMZ view, topology/diagnostic synthetic package profiles, companion source evidence, and a synthetic-first manual trial. The [user guide](pipeline/google-earth-user-guide.md) assigns human setup/review steps. The exporter and synthetic package generation are implemented; the user has reported passing topology selection, coincident-node, junction, bridge/tunnel, and boundary checks; diagnostic checks also pass by user report; descriptions now place review fields before technical details; the developer approved the revised display. Canonical JSONL and GeoPackage retain their existing roles, and the browser application is unchanged. The core exporter rejects packages exceeding its trial caps. A separate versioned [case-only delivery adapter](pipeline/regional-case-delivery-spec.md) now creates explicitly partial regional views with whole-way preservation, file membership, omission evidence and independently reopened output checks. Complete canonical and GeoPackage products remain separate. It adds no runtime dependency.

Authoritative walking costs, aggregation, normalization, and scoring belong in pure domain modules independent of React and GIS service payloads. Adapters validate external values and translate them into explicit typed inputs. UI code collects settings and renders outcomes.

Add an application coordination layer and worker directory when the first analysis job requires them. Jobs will need identifiable inputs/versions, progress, cancellation, stale/failed states, and protection from an older result overwriting a newer request. This behavior is not implemented in the foundation.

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

Local file parsing stays in the browser. Basemap tile requests tell the State of Colorado and ArcGIS Online which map areas a user views; they carry no station coordinates. Label fonts and place-name points are served with the application. A service worker stores basemap responses in the browser's cache storage for up to seven days. Geocoding and geometry-based service queries send locations to the external service. Walkshed builds send location-area rectangles (small latitude/longitude squares around each location, also downloaded in the background once a street source is set) to the street server whose address the user configured, so that server learns which areas are being analysed; the address is stored only in the user's browser. See [decision 0017](docs/decisions/0017-experimental-browser-walkshed-polygons.md). Do not describe the workflow as local-only when network calls carry analytical inputs.

## Provisional direction and open decisions

| Topic | Current position |
|---|---|
| Repository topology | One repository initially; preparation can split later through a stable contract |
| Runtime analysis | Browser processing is the first feasibility candidate; no engine is selected |
| Map | MapLibre GL JS renders the map. The default basemap is the Walking focus rendering of the State of Colorado OIT vector tile service (muted greys with coloured parks, water and trails), with five other restyled versions, including the muted greyscale one, the published style, the OIT dynamic map service and a plain background as alternates. Production use of the state service awaits OIT confirmation ([decision 0014](docs/decisions/0014-map-renderer-and-provisional-basemap.md)). Styles, labels, place names and caching are provisional ([decision 0015](docs/decisions/0015-basemap-styles-labels-and-caching.md)) |
| PMTiles | Planned display/preparation deliverable; routing representation remains unproven |
| Indicator access | Static indexed packages and approved feature services remain options |
| Session storage | Versioned local exchange/autosave design remains open |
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

## Separate team-review hosting

Static team-review snapshots can also be hosted with Sites independently of the
GitHub Pages deployment. On the design integration branch, Pages publishing requires a manual CI run on that branch and successful frontend and offline pipeline checks. A successful main deployment can replace the demonstration at the same URL. Source remains on a GitHub feature branch;
the separately published artifact is built with that source commit identifier.
Hosting manifests and archives stay in ignored `output/`. This adds no application
runtime dependency, public data release, or automatic deployment on source push.
Developer-local street services are excluded from production builds. The main
integration and GitHub Pages protection rules remain unchanged.

## Sites pedestrian-network hosting

A separate Sites Worker under `tools/network-host/` serves a read-only subset of
the FeatureServer protocol from immutable R2 spatial partitions. A standard-library
Python preparer preserves whole source lines and IDs from the local GeoPackage;
checksummed manifests bind them to its source hash. The browser's existing
FeatureServer adapter and analysis worker consume this service unchanged.
Production prototype builds default to the Colorado compact pedestrian network
on ArcGIS Online. `FLM_PUBLIC_NETWORK_URL` can override that default with a
validated HTTPS FeatureServer layer at build time.
Raw data, partition releases, hosting manifests and deployment archives stay in
ignored local directories. See decision 0025 for identity, activation, attribution,
coverage and prototype limits; this does not establish authoritative methodology.


Pedestrian display loading retains the union of complete cached areas and a
stable deduplicated street collection. Panning fetches only uncovered rectangles
and reuses existing map geometry on cache hits. The bounded cache retains up to
24 regions and 50,000 source records; source identity, cancellation and failure
handling remain independent of the analysis worker (decision 0023 amendment).
