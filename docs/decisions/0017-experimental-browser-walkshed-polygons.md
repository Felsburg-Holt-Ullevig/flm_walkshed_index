# 0017. Experimental browser walkshed polygons from a FeatureServer street layer

Status: Accepted for experimental development; display colours superseded by [0021](0021-neutral-walkshed-fill-with-outline.md) and download limits by [0028](0028-parallel-street-downloads.md); default walk time, saved results and automatic updates amended by [0032](0032-required-concept-workflows.md), and the default street source by [0034](0034-reconciled-analysis-workspace.md)
Date: 2026-12-04

## Context
Developers need to see walkshed polygons around user-placed locations before the prepared network packages and the authoritative method are complete. A pedestrian street layer is available as an ArcGIS FeatureServer, including a local server for testing (`tools/featureserver/`). This record fixes the inputs, method, display and runtime of an experimental in-browser walkshed so that its outputs are reproducible and comparable. The full specification is `docs/walkshed/implementation-plan.md` (decisions D1–D20) with reference code and recorded outputs in `docs/walkshed/reference-code.md`.

## Decision

**Source.**
- One FeatureServer line layer, entered as an address of the form `…/FeatureServer/<n>` with no query or fragment.
- The address is stored per browser (`localStorage`, key `flm-walkshed-index:walkshed-source`), never in a shared file. There is no default source.
- Optional credentials for secured layers follow [decision 0023](0023-session-only-arcgis-street-source-tokens.md).
- Fields: `highway` is required. `name`, `sidewalk`, `footway`, `way_id`, `from_node_id` and `to_node_id` are optional; missing optional fields are reported in the Debug section.
- Every line is walkable; no class-based blocking.

**Snapping.**
- Follows decision 0011: nearest point on any street segment within 500 international feet (0.1524 km), inclusive.
- Ties go to the greater snap-point latitude, then the lower segment index.
- No connection cost is charged. A location with no street in range is rejected with a reason, and the others continue.

**Walking cost.**
- Speed 2.8 mph by default (valid 0.5–6.0).
- Edge lengths are haversine distances with Earth radius 6,371,008.8 m.
- Nodes join where coordinates agree to six decimals. Features are sorted by object id before the graph is built, so download order cannot change the result. Node-identifier splits and merges are reported, never repaired.
- Crossing delays exist in the code but are fixed at 0 s for major and minor crossings. Zero delay gives results identical to no delay.

**Polygon method.**
- A budget-limited shortest-path search from the snapped origin.
- Travel times are sampled along reached streets and extended off-street up to 330 ft. A travel-time grid is contoured into a band per budget.
- The band is refined: holes under 10 acres are filled, the shape is rounded by 330 ft, then simplified and smoothed.
- The grid is 80 ft, scaled up with the square root of the budget beyond 1.25 km, and capped at 250,000 cells.
- Parts under 0.5 acre are removed. A budget whose area falls below that limit reports no reachable area instead of a substitute shape.

**Display.**
- One visible walk-time field (default 15 minutes, whole minutes 1–60). The two hidden budgets are empty, so one band is built per location.
- Fill `#1e40af` at opacity 0.30, beneath basemap labels, with no outline.
- Overlap flattening is implemented but switched off, with no control.
- Reachable streets are a debug layer, off by default: green `#16a34a`, 2 px.
- Downloaded streets (every loaded street) are a second debug layer, also off by default: violet `#7c3aed`, 1.5 px, beneath the reachable streets.
- Both street layers draw above the whole basemap, labels included, each with a 1 px white casing. Basemap road lines are interleaved with early label layers, so street lines placed beneath the first label were partly painted over.
- Street inspection (debug): after a build, clicking a street in either debug layer, or entering its object id in the Debug section, opens a details card over the map. The card shows:
  - the layer's attributes as downloaded, with missing optional fields marked
  - length, vertices, end nodes with their segment counts, and other nodes within 1 m that are not joined
  - the download squares
  - for each built location, the walk minutes at both ends and whether the street was reached, partly reached, connected but beyond the walk time, or not connected

  The card stays open until it is closed, Escape is pressed, another street is inspected, or a new build or Clear runs. It can be copied as JSON. Inspection changes no results.

**Runtime.**
- All downloads and calculations run in one module worker. The page owns settings, drawing and timing.
- Results are not persisted, and nothing recalculates automatically. Changed inputs mark results out of date until the next Build.
- Background street downloads around locations are always on once a source is set:
  - 0.01° squares
  - 120 requests per minute
  - 80 squares per location
  - 4,000 squares and 400,000 features held
  - a 5-minute pause after an error
  - paused while the tab is hidden

**Dependency.**
- Eleven `@turf/*` packages pinned at exactly 7.5.1: `area`, `buffer`, `difference`, `helpers`, `intersect`, `isobands`, `point-grid`, `polygon-smooth`, `rewind`, `simplify`, `union`. Also `@types/geojson` 7946.0.16 as a development dependency.
- The version is pinned exactly for two reasons:
  - The recorded expected outputs were produced with 7.5.1.
  - `@turf/area` 7.x measures about 0.22 % smaller than 6.x releases for the same polygon, because it uses a different Earth radius. Other version changes can move outlines.
- Dependabot ignores major `@turf/*` updates. Any version change re-records the expected outputs first.
- Licences of the packages added to the production tree:
  - **MIT:** all `@turf/*` 7.5.1 packages, `polyclip-ts`, `bignumber.js`, `point-in-polygon-hao`, `rbush`
  - **BSD-3-Clause:** `d3-array`, `d3-geo`, and `splaytree-ts` (whose package metadata misspells the licence as "BDS-3-Clause")
  - **ISC:** `quickselect`, `tinyqueue`, `internmap`
  - **Unlicense:** `robust-predicates`
  - **`(EDL-1.0 OR EPL-1.0)`:** `@turf/jsts` and `jsts`, used by `@turf/buffer`. This project uses them under EDL-1.0, a BSD-style licence.
- Bundle effect: Turf is imported only by the worker. The main entry chunk grows from 434.87 kB (134.44 kB gzip) to 460.41 kB (141.94 kB gzip) for the walkshed panel, state, street inspection and worker client, and contains no Turf code. The emitted worker chunk is 418.07 kB (107.84 kB gzip), most of it the buffer operation's geometry dependencies; it is downloaded when the page first starts the worker.
- Performance: measured only on the synthetic test fixture served locally (one location about 1.3–4 s from a cold start, 50 locations about 2.9 s). Build times and worker memory with a regional street layer have not been measured.

## Alternatives considered
- Wait for prepared network packages and the authoritative method: delays any visual check of walkshed behaviour.
- Calculate on the page's main thread: large builds would freeze the map.
- Turf 6.5.0: an older major release; 7.5.1 is current and its individual packages keep only the modules used.
- Allow semver ranges for Turf: patch releases could move polygon outlines and invalidate the expected outputs without notice.
- Circular buffers around locations: not a network walkshed, and AGENTS.md forbids substituting them for failed analysis.

## Consequences
- **Experimental, not authoritative.** The methodology (`docs/methodology.md`) and requirements are unchanged by this record. The method owner's approval is still required before any result is treated as authoritative.
- **Coverage.** The street layer's coverage and attribute quality are not established. Results are only as complete as the layer.
- **Browser access.** A page served over `https://`, such as the hosted development preview, may be blocked from calling a local `http://127.0.0.1` server. Testing uses `pnpm dev`.
- **Data exposure.** Download requests reveal the areas around locations to the street layer's server.
- **Code size.** Adds about two dozen small runtime packages (listed above) to the dependency tree.

## Revisit when
The method owner approves or replaces the walkshed method; prepared network packages replace the FeatureServer source; a production FeatureServer is chosen; a Turf release is needed for a fix; or measured build times or worker size are unacceptable.
