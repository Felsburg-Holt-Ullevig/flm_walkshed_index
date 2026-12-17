# Data and service adapters

Purpose: Describes the data and service adapter boundary and implemented adapters.
Status: Current
Read when: Adding or changing adapters that load packages, basemaps or service data.
Skip when: Working on pure domain calculations.

Place GIS-service access, prepared-package loading, import/export, and storage implementations here when introduced. Validate external input at the boundary and translate it into the domain's types. Keep service-specific payloads out of authoritative calculations.

Coverage, pagination, incomplete responses, cancellation, schema/version compatibility, and failures need explicit behavior. No adapter or external endpoint is configured in the foundation. See [data contract](../../docs/data-contract.md).

Implemented network loading: `network-package.ts` validates shared schemas and cross-file invariants before exposing pure graph inputs. `generated/` types derive from the schema sources and are checked with `pnpm schema:check`. `traverse.ts` coordinates a cancellable worker; `reachable-result.ts` binds computed output to the validated manifest. See `pipeline/browser-network-review.md`.

Basemaps: `basemaps/` defines the selectable basemaps. `oit-vector.ts` validates the style document published by the State of Colorado OIT vector tile service and converts it to prefixed MapLibre sources and layers; `oit-raster.ts` describes the OIT dynamic map service as image tiles. Overlays never depend on a basemap. See [decision 0014](../../docs/decisions/0014-map-renderer-and-provisional-basemap.md).

FeatureServer street layer: `featureserver/client.ts` reads a user-configured ArcGIS FeatureServer line layer: it checks the layer metadata, fetches pages by object id with a request timeout and cancellation, and validates every page at runtime before use; failures are reported, never replaced by partial results. `featureserver/layer.ts` converts validated line features (required `highway` field, optional name, sidewalk, footway and node identifier fields) into the domain's street features. The address is held per browser by `storage/walkshed-source-store.ts`; there is no default. The layer's coverage is not established. See [decision 0017](../../docs/decisions/0017-experimental-browser-walkshed-polygons.md).
