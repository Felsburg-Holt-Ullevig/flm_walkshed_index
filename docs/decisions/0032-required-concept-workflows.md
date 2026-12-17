# 0032. Required concept workflows

Status: Implemented for local interface review; analytical promotion pending; saved stops and upload rules amended by [0034](0034-reconciled-analysis-workspace.md)
Date: 2026-12-08

The concept includes required input, settings, processing, comparison, detail,
export and local-project interactions. Earlier stage-one deferrals in decision
0030 no longer describe the interface scope. The accepted blue palette, 304 px
sidebar, 56 px header and initial 180 px results content height are retained.

Station imports use local adapters for CSV, GeoJSON, KML and zipped point
shapefiles. A preview reports invalid records and possible duplicates before an
atomic append/replace operation. Source IDs remain strings. ZIP requires a CRS
file; the shapefile decoder transforms supported source projections to WGS 84.
File limits are provisional: 5 MB compressed, 20 MB expanded, 2,000 source rows
and 100 workspace stations. Colorado-with-margin coordinate validation is not
an approved network-coverage test.

Time and Distance controls, crossing delay and automatic updates are present.
Distance uses the existing engine's distance budget through unit conversion and
ignores speed/crossing assumptions. Existing time defaults remain unchanged;
distance and delay bounds are provisional. Initial geometry and index runs are
separate explicit actions. Automatic changes affect stages already initiated.

With a configured street source, generation retains the experimental worker.
Without one, labeled illustrative shapes support interface review. Index values
are illustrative samples. With at least two eligible stations, each score
column spans 0–100. A single eligible station gets 100. Raw metrics
without an approved integration remain unavailable. A confirmed no-network
outcome offers an explicit illustrative circular buffer; HTTP/retrieval failures
do not. Its displayed radius follows the proposed distance or time-times-speed
relationship, without crossing delay; this is not methodology approval.

Local `.flm.json` files use a closed, bounded, runtime-validated concept format
(`flm-concept-project`, version 1), independent of analytical network packages.
They include inputs, settings, saved geometry, illustrative results, transit and
presentation state. Unsupported or invalid files leave the workspace intact.
Opening a file never configures its saved source URL for remote requests.
There is no automatic recovery or server-side project persistence. Final public
project compatibility/migration and an authoritative schema remain pending.

Exports use a frozen workspace snapshot and preserve full-comparison ranks for
subsets. XLSX has Summary, Station results, Settings and Data sources sheets;
CSV, zipped shapefile and GeoJSON are also available. Missing scores remain
missing; invalid/outdated polygons are omitted. Geometry type and illustrative
status travel with outputs. Multi-format ZIPs include a text summary; individual
exports offer a companion summary. PDF remains visibly unavailable pending scope
disposition, rather than being presented as browser printing.

## Dependencies

- `shpjs` 6.2.0: MIT; required for local shapefile decoding/reprojection, loaded
  only when importing a ZIP. Its emitted chunk is 105.49 kB / 32.06 kB gzip.
- `@mapbox/shp-write` 0.4.3: required for real GIS export, loaded on demand.
  The installed LICENSE contains the BSD three-clause terms; its package
  metadata says BSD-2-Clause. Preserve the installed license and all three
  conditions. Its emitted chunk is 147.06 kB / 51.30 kB gzip.
- `fflate` 0.8.4: MIT; bounded local ZIP packaging and XLSX container writing.
- The import-only transitive `but-unzip` dependency is Apache-2.0. Notices for
  these file-format libraries and their dependencies are shipped in
  `public/file-format-licenses.txt`.

The main application chunk increased from 781.12 kB to approximately 855.51 kB
minified across the complete workflow change (not solely dependencies).
Map/worker chunks retain the existing large-chunk warning. These measurements
are local production-build evidence, not a performance acceptance threshold.

The interface does not establish scoring rules, buffer/network comparability,
regional accuracy, accessibility conformance or production readiness. Those
approval and validation gates remain in force.
