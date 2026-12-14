# Scoped instructions: `src/domain/`

These add to the root [`AGENTS.md`](../../AGENTS.md). Shared rules are not repeated here.

- Modules here are the authoritative calculations. They must not import React, the DOM, MapLibre, adapters, UI, application coordination or workers. Two checks enforce this: Biome `noRestrictedImports` (see `biome.json`) and `tsconfig.domain.json`, which has no DOM types.
- The walkshed modules may import the pinned `@turf/*` 7.5.1 packages and `geojson` types only ([decision 0017](../../docs/decisions/0017-experimental-browser-walkshed-polygons.md)).
- Units, missing data, coverage and method versions: follow "Architecture and analytical integrity" in the root `AGENTS.md`.
- Boundary and module list: [`README.md`](README.md).
- Reading route: "Domain calculation or scoring" in [`docs/README.md`](../../docs/README.md).
- Tests sit beside the module as `*.test.ts`. Do not change recorded expected values to clear a failure; see [validation](../../docs/validation.md) "Analytical benchmark governance".
