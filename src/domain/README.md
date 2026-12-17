# Domain boundary

Purpose: Describes the pure domain-logic boundary and implemented modules.
Status: Current
Read when: Adding or changing authoritative calculations under `src/domain/`.
Skip when: Working on adapters or UI only.

Place authoritative walking-cost, spatial aggregation, normalization, and scoring logic here when introduced. Keep it independent of React, the DOM, map engines, storage, and external service response formats. Use explicit validated inputs and structured results/errors. Units and method/data versions must be documented.

No approved method or benchmark exists yet; the modules below are experimental or support the interface. Add meaningful independent/unit fixtures alongside each calculation. See [methodology](../../docs/methodology.md) and [validation](../../docs/validation.md).

Implemented: `reachability.ts` performs source-node shortest paths and source-oriented interval union on explicit feet/seconds inputs. It has no browser or adapter dependencies. `reachability.test.ts` checks literal expectations; adapter tests also compare four accepted Python references. Worker coordination belongs outside this directory.


`allocation.ts` implements experimental area/representative-point weights, nullable additive totals, paired household rates and unique-union bookkeeping. Geometry measurements and source-format validation are adapter responsibilities; this module imports no GIS, browser, storage or service code. Derived uncertainty remains unquantified.

The walkshed modules under `src/domain/walkshed/` are pure. They may import `@turf/*` 7.5.1 packages as a geometry library and `geojson` types, and never import adapters, UI or workers. Their method and pinned library version are recorded in [decision 0017](../../docs/decisions/0017-experimental-browser-walkshed-polygons.md). `walkshed/settings.ts` holds the walk setting limits and defaults and their parsers, and `walkshed/input-mode.ts` the Time or Distance settings ([decision 0032](../../docs/decisions/0032-required-concept-workflows.md)).

Workspace rules: `locations.ts` is the stop list reducer with stable numbers and bounded undo history ([decision 0034](../../docs/decisions/0034-reconciled-analysis-workspace.md)); `station-import.ts` checks imported stop candidates and flags possible duplicates; `place-search.ts` matches and ranks place names; `prefetch-grid.ts` plans background street downloads ([decision 0028](../../docs/decisions/0028-parallel-street-downloads.md)).
