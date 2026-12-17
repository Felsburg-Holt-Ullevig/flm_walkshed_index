# Data and service adapters

Purpose: Describes the data and service adapter boundary and implemented adapters.
Status: Current
Read when: Adding or changing adapters that load packages, basemaps or service data.
Skip when: Working on pure domain calculations.

Place GIS-service access, prepared-package loading, import/export, and storage implementations here when introduced. Validate external input at the boundary and translate it into the domain's types. Keep service-specific payloads out of authoritative calculations.

Coverage, pagination, incomplete responses, cancellation, schema/version compatibility, and failures need explicit behavior. See [data contract](../../docs/data-contract.md).

Implemented network loading: `network-package.ts` validates shared schemas and cross-file invariants before exposing pure graph inputs. `generated/` types derive from the schema sources and are checked with `pnpm schema:check`. `traverse.ts` coordinates a cancellable worker; `reachable-result.ts` binds computed output to the validated manifest. See `pipeline/browser-network-review.md`.

Basemaps: `basemaps/` defines the selectable basemaps. `oit-vector.ts` validates the style document published by the State of Colorado OIT vector tile service and converts it to prefixed MapLibre sources and layers; `oit-raster.ts` describes the OIT dynamic map service as image tiles. Overlays never depend on a basemap. See [decision 0014](../../docs/decisions/0014-map-renderer-and-provisional-basemap.md).

FeatureServer street layer: `featureserver/client.ts` reads a user-configured ArcGIS FeatureServer line layer: it checks the layer metadata, fetches pages by object id with a request timeout and cancellation, and validates every page at runtime before use; failures are reported, never replaced by partial results. `featureserver/layer.ts` converts validated line features (required `highway` field, optional name, sidewalk, footway and node identifier fields) into the domain's street features. A user-set address is held per browser by `storage/walkshed-source-store.ts`; production builds otherwise use the ArcGIS Online pedestrian network layer ([decision 0034](../../docs/decisions/0034-reconciled-analysis-workspace.md)). `featureserver/display-network.ts` and `network-scope.ts` fetch the same layer's streets for the pedestrian-network display ([decision 0031](../../docs/decisions/0031-viewport-pedestrian-network-layer.md)). The layer's coverage is not established. See [decision 0017](../../docs/decisions/0017-experimental-browser-walkshed-polygons.md).

Workspace files and storage ([decisions 0032](../../docs/decisions/0032-required-concept-workflows.md) and [0034](../../docs/decisions/0034-reconciled-analysis-workspace.md)): `station-file.ts` reads stop files (CSV, GeoJSON, KML, zipped shapefile) within size and record limits; `transit-file.ts` reads optional transit inputs; `project-file.ts` validates, reads and writes `flm-concept-project` files; `results-export.ts` writes XLSX, CSV, zipped-shapefile and GeoJSON exports; `storage/locations-store.ts` keeps stops and their numbering in browser storage; `places-index.ts` loads the shipped place-name file; `local-search.ts` is a development-only intersection search.
