# Walkshed polygons from a FeatureServer street layer: implementation plan

Purpose: Records the plan and task cards for producing walkshed polygons from a FeatureServer street layer.
Status: Implemented. Phases 0–6, experimental. Performance against a real street layer not yet measured (T6.3).
Read when: Tracing why the walkshed engine is structured as it is.
Skip when: Starting new work; use the [architecture overview](../../architecture_overview.md) and [decision 0017](../decisions/0017-experimental-browser-walkshed-polygons.md).

Prepared: 2026-12-04. Approver: project lead (developer approval of the
provisional settings below; see decision record 0017 to be written in T2.2).

Companion files:

- [reference-code.md](reference-code.md): the JavaScript reference
  implementation to port, with recorded outputs used as test expectations.
  Implementing agents have no other source for this logic.
- `tools/featureserver/`: a read-only local FeatureServer for GeoPackage
  files, its fixture generator and its check script, already copied into the
  repository and passing its 20 checks on Linux. Phase 1 tidies them.

## 1. Outcome

A user sets a street-layer address (a FeatureServer line layer, such as the
local server at
`http://127.0.0.1:8086/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0`),
enters a walk time and a walking speed, and presses **Build walksheds**. Every
location in the Locations list gets one walkshed polygon drawn on the map. The
sidebar shows how long the build took. Street squares around locations are
downloaded in the background before the user presses Build.

### In scope

- One street source: an ArcGIS-style FeatureServer line layer, address entered
  by the user and remembered per browser.
- Background street prefetch (always on, no user control).
- Network graph, origin snapping (decision 0011), budget-limited shortest-path
  search, travel-time contour polygon, polygon cleanup.
- One visible walk-time field; two hidden budgets fixed at "none".
- Hidden settings: shape (10 acres, 80 ft, 330 ft), crossing delays (0 s),
  flatten overlaps (off).
- Map display of one polygon per location; optional reachable-streets debug
  layer.
- Stale-result handling, Clear, Cancel, timing readout, debug report, and a
  debug GeoJSON download for manual comparison.
- Work runs in a dedicated web worker.

### Out of scope (do not build)

- Other street sources, saving the street network in browser storage, saving
  walkshed results across reloads.
- Visible network layers (download area, walk network, sidewalk coverage),
  street exclusion, connectors.
- Area/population tables, legends, layer list entries, per-polygon hide or
  delete, multi-band display, outline styles, palettes.
- Any change to `src/domain/reachability.ts`, the network-review harness or
  the network package format.

## 2. Fixed decisions

Every task card relies on these. A card never overrides them; if one seems
wrong, stop and report.

| ID | Decision |
|---|---|
| D1 | **Street source:** one FeatureServer line layer. Address must match `^https?://host[/path]/FeatureServer/<n>` with no query or fragment (reference R12 `parseLayerUrl`). Stored per browser in `localStorage` key `flm-walkshed-index:walkshed-source`, never in any shared file. No default source; the address field is prefilled with `http://127.0.0.1:8086/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0` the first time it opens. |
| D2 | **Field mapping:** preset `pedestrian-network`: `highway` required; `name`, `sidewalk`, `footway`, `way_id`, `from_node_id`, `to_node_id` optional. A missing required field fails the build with the metadata error text. Missing optional fields are listed in the Debug section and the build proceeds. |
| D3 | **Snapping (decision 0011):** nearest point on any street segment within **500 international feet (0.1524 km), inclusive**; ties: smaller distance, then greater snap-point latitude, then lower segment index (segments ordered by object id). No connection distance or time is charged. A location with no street within 500 ft is rejected with the reason "No walkable street within 500 ft"; other locations continue. |
| D4 | **Walk time:** one visible field, default **15** minutes, whole minutes 1–60. Hidden budgets `[null, null]` (constant). Active budgets = R17 `activeBudgets([visible, ...hidden])`. Displayed band = the band whose minutes equal the visible value. |
| D5 | **Walking speed:** default **2.8 mph**, valid 0.5–6.0. Budget km = `(speedMph * 1.609344) * (minutes / 60)`. |
| D6 | **Geometry library:** individual `@turf/*` packages pinned at exactly **7.5.1** (the version the expected outputs in reference-code.md R18 were recorded with): `area`, `buffer`, `difference`, `helpers` (`featureCollection`), `intersect`, `isobands`, `point-grid`, `polygon-smooth`, `rewind`, `simplify`, `union`; plus dev dependency `@types/geojson` **7946.0.16** for the GeoJSON types (`import type { … } from 'geojson'`). Use named imports (`import { union } from '@turf/union'`). `union`, `difference` and `intersect` take one FeatureCollection (reference-code.md "How to use"). Imported only by worker-side code (domain shape/display modules and the engine), never by UI code except as `import type`, so the main bundle does not grow. A version change re-records R18 first. Dependabot ignores major updates for `@turf/*`. |
| D7 | **Worker:** one long-lived module worker (`src/workers/walkshed.ts`) owns the square store, background downloads, street graph and all calculations. The UI thread owns settings, rendering and timing. Messages are typed in `src/application/walkshed/protocol.ts`. |
| D8 | **Walkability:** every line in the layer is walkable. No class-based blocking. |
| D9 | **Graph:** nodes join where coordinates agree to 6 decimals (`toFixed(6)` keys). Edge weights are haversine kilometres computed exactly as `@turf/distance` does (R2). Features are sorted by object id (`fsId`) ascending before building, so download order never changes the graph. Node-id mismatches (splits/merges) are reported in Debug, never repaired. |
| D10 | **Hidden shape settings:** fill holes < 10 acres, grid 80 ft, off-street reach 330 ft (also the rounding radius); grid scaling reference distance 1.25 km; grid cell cap 250,000 (R8, R9). |
| D11 | **Hidden crossing delays:** major 0 s, minor 0 s, applied by node tier (R10). Zero must give results identical to no penalty. |
| D12 | **Display:** one fill polygon per location (the displayed band). Fill colour by band index from `["#1e40af", "#3b82f6", "#93c5fd"]` (the single band is index 0, `#1e40af`), fill opacity 0.30, no outline. Fill and reachable streets draw beneath basemap labels; location markers stay on top. |
| D13 | **Flatten overlaps:** implemented (R11) behind the constant `flattenOverlaps: false`; no UI. |
| D14 | **Reachable streets (debug):** off by default; a checkbox in Debug. Lines whose both ends are within the displayed budget, plus the two snap stubs (R8). Green `#16a34a`, width 1.5, opacity 0.85. Requested from the worker only while the checkbox is on. The checkbox keeps its state across builds. |
| D15 | **Prefetch:** always enabled once a source is set. Square size 0.01°. Reach per location = speed × largest active budget + 0.1524 km. Limits per R15. Paused while the tab is hidden. |
| D16 | **Stale results:** results are kept with the input signature of each location. A deleted location's polygon disappears at once (undo brings it back). An added or moved location, or a change to minutes, speed or source, shows "Out of date — build again." Nothing recalculates automatically (requirement R-08). |
| D17 | **Every Build recomputes every location.** Streets are reused when the loaded area already covers the build (R16). |
| D18 | **Timing:** total = Build click to the map's next `idle` event after the new polygons are applied. Worker reports streets, network-build and walkshed times; "drawing and messages" = total − worker time. |
| D19 | **Results are not persisted.** A reload shows no polygons until Build. |
| D20 | **Writing:** code comments, docs, commit messages and the decision record describe functionality, code and outputs. They never name or describe another application as the origin of this code. |

## 3. Architecture

### Data flow

```text
UI thread                                         Worker (src/workers/walkshed.ts)
---------                                         --------------------------------
AppShell ── useWalkshed() ── WalkshedClient ──postMessage──► WalkshedEngine
  │  settings, locations, source                             ├─ SquareStore (prefetch queue + LRU store)
  │                                                          │    └─ FeatureServerClient (fetch, paging)
  │                                                          ├─ street graph (domain/walkshed/graph)
  │                                                          ├─ computeWalkshed per location (domain)
  │                                                          └─ display features (domain/walkshed/display)
  │  ◄── progress / result / squares status ─────────────────┘
  ├─ WalkshedPanel (sidebar)
  └─ MapView overlays: mergeOverlays(walkshedOverlay(...), locationsOverlay(...))
```

### File map (new unless marked)

```text
src/domain/prefetch-grid.ts              square grid arithmetic (R14)
src/domain/walkshed/settings.ts          constants, defaults, budgets, validation, signatures
src/domain/walkshed/results.ts           which results are shown / stale
src/domain/walkshed/distance.ts          haversine km (R2)
src/domain/walkshed/crossing-cost.ts     node tiers and penalties (R10)
src/domain/walkshed/graph.ts             street graph (R3, R4 grid)
src/domain/walkshed/snap.ts              origin snapping with decision 0011 rules (R4)
src/domain/walkshed/flood.ts             heap, flood, origin connection (R5, R6)
src/domain/walkshed/samples.ts           contour samples (R7)
src/domain/walkshed/shape.ts             contour tracing and cleanup, Turf (R9)
src/domain/walkshed/compute.ts           one walkshed (R8)
src/domain/walkshed/display.ts           fill features, flatten, unions, Turf (R11)
src/domain/walkshed/synthetic-network.ts test network generator (R18), used by tests only
src/adapters/featureserver/layer.ts      address, metadata, URLs, page checks, field mapping (R12)
src/adapters/featureserver/client.ts     requests and square downloads (R13)
src/adapters/storage/walkshed-source-store.ts   remembered layer address
src/application/walkshed/square-store.ts square store and background queue (R15)
src/application/walkshed/protocol.ts     worker message types
src/application/walkshed/engine.ts       worker-side state and build flow (R16)
src/application/walkshed/client.ts       UI-thread wrapper around the worker
src/workers/walkshed.ts                  worker entry: dispatch to the engine
src/ui/walkshed/WalkshedPanel.tsx        sidebar section
src/ui/walkshed/overlay.ts               map layers for fill and streets
src/ui/walkshed/use-walkshed.ts          React hook: client lifecycle, state, timing
src/ui/map/compose-style.ts      (edit)  mergeOverlays
src/ui/map/MapView.tsx           (edit)  MapController.whenIdle
src/ui/shell/AppShell.tsx        (edit)  panel placement, overlay merge, wiring
src/ui/styles.css                (edit)  .walkshed styles
tools/featureserver/*            (staged) local server, fixture, checks
tests/browser/featureserver-server.ts   starts the real local server for browser tests
tests/browser/walkshed.spec.ts           end-to-end checks
docs/decisions/0017-experimental-browser-walkshed-polygons.md
```

Each `*.ts` module with logic gets a colocated `*.test.ts` (Vitest includes
`src/**/*.test.ts`).

### Layering rules

- `src/domain/**` imports only other domain modules and `@turf/*`. No DOM,
  timers, `fetch`, `performance` or storage (the domain TypeScript
  configuration has no DOM library). Timing is measured through an injected
  `now: () => number`.
- `src/adapters/featureserver/**` may use `fetch`, `AbortController` and
  timers; it imports no React or map code.
- `src/application/walkshed/**` coordinates; the engine and square store run
  inside the worker. `client.ts` runs on the UI thread and must not import
  Turf or any domain module that imports Turf (check with the build output in
  T4.3).
- UI code imports `client.ts`, `protocol.ts` (types), `settings.ts` and
  `results.ts` only.

### Worker protocol (fixed in T4.3; summarized here for the UI cards)

UI → worker:

| Message | Fields | Reply |
|---|---|---|
| `configure` | `url: string \| null` | none |
| `setPoints` | `points: {lng, lat}[]`, `reachKm: number` | none |
| `setHidden` | `hidden: boolean` | none |
| `checkSource` | `requestId`, `url` | `sourceChecked` |
| `build` | `runId`, `request: BuildRequest` | `progress`*, then `built` |
| `cancel` | `runId` | (the `built` reply carries `cancelled: true`) |
| `display` | `requestId`, `runId`, `locationIds: string[]` | `displayed` |
| `streets` | `requestId`, `runId`, `locationIds: string[]` | `streetsReady` |

Worker → UI also sends `squares` (background status) whenever the store
changes, at most twice a second.

```ts
interface BuildRequest {
  locations: { id: string; name: string; lng: number; lat: number }[];
  visibleMinutes: number;
  hiddenMinutes: readonly (number | null)[];
  walkSpeedMph: number;
  shape: { holeAcres: number; gridFt: number; offStreetFt: number };
  crossing: { majorSec: number; minorSec: number };
  flattenOverlaps: boolean;
}
type BuildReply =
  | { type: 'built'; runId: number; ok: true; entries: EntryReport[]; fill: FillFeature[];
      timings: { workerMs: number; streetsMs: number; networkMs: number; walkshedsMs: number };
      streets: StreetsReport }
  | { type: 'built'; runId: number; ok: false; cancelled: boolean; error: string;
      timings: { workerMs: number } };
interface EntryReport {
  locationId: string;
  status: 'ok' | 'rejected';
  reason: string | null;                  // user text when rejected
  snap: { lng: number; lat: number; distFt: number; fsId: number } | null;
  nodeCount: number;
  gridFtPlanned: number | null;
  gridFtUsed: number | null;
  timings: { snapMs: number; floodMs: number; shapeMs: number };
}
interface StreetsReport {
  reused: boolean;                         // true: the loaded streets already covered the build
  features: number; requests: number; pages: number;
  squaresReady: number; squaresTotal: number;
  downloadMs: number; buildMs: number;
  nodeCheck: boolean; splits: number; merges: number;
  missingOptional: string[];
}
// FillFeature: GeoJSON Feature<Polygon|MultiPolygon> with properties
// { locationId: string | null, minutes: number, bandIdx: number }
// (locationId is null only for flattened fills).
```

## 4. How agents work on this plan

### Model classes

| Class | Model | Use for |
|---|---|---|
| Orchestrator / integrator | Opus | Phase 0, every review gate, commits, cards marked Opus, final verification. |
| Implementer | Sonnet | Cards marked Sonnet: well-specified modules touching a few files. |
| Structural | Haiku at `high` or `xhigh` effort | Cards marked Haiku: exact ports with recorded expectations, storage adapters, docs, tooling. |

Run parallel agents only on disjoint files. The orchestrator checks every
"Read first" and "Files" entry against the repository before launching a card
(names drift; a card that names something that does not exist is fixed
first).

### Rules block (paste at the top of every agent prompt)

```text
RULES
1. Read AGENTS.md, architecture_overview.md, docs/walkshed/implementation-plan.md
   sections 2-4, the task card, and every file under "Read first" before editing.
2. Do NOT commit, push, switch branches, or run git commands other than
   `git status` and `git diff`. The orchestrator commits after review.
3. Change only the files listed in the card. If another file seems to need a
   change, stop and report.
4. Never edit an existing test or expected value to make it pass. Report
   actual versus expected instead.
5. If a "Done when" command fails, fix YOUR code at most twice, then stop and
   report the full failing output.
6. TypeScript is strict (noUncheckedIndexedAccess, exactOptionalPropertyTypes,
   verbatimModuleSyntax). No `any`, no `@ts-ignore`, no non-null assertions
   unless the card allows them.
7. Comments explain why, not what. Never mention plan phases, task ids, other
   applications, or where code was ported from.
8. No new dependencies beyond those the card names.
9. Report: FILES / COMMANDS (last output line of each) / DEVIATIONS / QUESTIONS.
```

### Review gate (orchestrator, after every phase)

1. Re-run every "Done when" command of the phase yourself.
2. Run `pnpm lint`, `pnpm typecheck` and `pnpm test`; for phases 5–6 also
   `pnpm build` and `pnpm test:browser`.
3. Read the diff against the card and decisions D1–D20, especially numeric
   constants and comparison operators against reference-code.md.
4. Search the diff for wording that names another application (D20).
5. For UI phases, inspect the running app at desktop (1366×800) and narrow
   (390 and 320 px) widths and with the keyboard only.
6. Send-backs go to a fresh agent with the original card plus a numbered fix
   list. A second failed attempt is done by the orchestrator.

### Commits

- Branch: the session's assigned feature branch. One commit per phase after
  its review gate passes; never start a phase on an uncommitted tree.
- Identity (AGENTS.md): set once with
  `git config user.name "Casey Walrath"` and
  `git config user.email "256605663+caseywalrath@users.noreply.github.com"`.
- Neutral technical messages. **No attribution trailers, "generated by"
  lines or session links** (AGENTS.md "Attribution and identity").
- Body lists checks run with pass / fail / not run.
- Append to the progress log (section 8) in the same commit.

## 5. Phases and task cards

Dependency order: 0 → 1 → 2 → 3 → 4 → 5 → 6. Within Phase 3, T3.1–T3.4 run in
parallel; T3.5 and T3.7 may run in parallel after T3.4; T3.6 follows T3.5;
T3.8 follows T3.6 and T3.7. Within Phase 4, T4.1 and T4.2 run in parallel;
T4.3 follows both. Within Phase 5, T5.1 and T5.2 run in parallel; T5.3 may run
in parallel with them; T5.4 follows all three.

---

### Phase 0 — Setup and baseline (Opus, orchestrator)

**T0.1 Toolchain and baseline**

1. Ensure Node 24.19.0 and pnpm 11.25.0 are on `PATH` (`engineStrict` rejects
   others). In a container with another Node, install 24.19.0 from
   nodejs.org into a tools directory and put it first on `PATH`, then
   `npm install -g pnpm@11.25.0`.
2. `pnpm install --frozen-lockfile`.
3. Baseline: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`,
   `pnpm test:browser` (the browser suite needs `pnpm build` first and a
   Chromium; if the pinned Playwright cannot find one, record how it was
   provided). Record pass/fail of each in the progress log. A failing
   baseline is reported to the user before any work starts.
4. `node tools/featureserver/server-check.mjs` → `PASS — 20/20 checks passed`
   (needs `python3`). `pnpm lint` is expected to exit 0 with 7 unused-variable
   warnings in `tools/featureserver/server-check.mjs` until T1.1; record it.
5. Set the git identity (section 4).

---

### Phase 1 — Local server tool (Haiku)

**T1.1 Tidy the local FeatureServer tool**

1. **Goal:** make the staged tool run on Windows and Linux, pass lint, and
   document its use with this application.
2. **Read first:** `tools/featureserver/README.md`,
   `tools/featureserver/server-check.mjs` (search `spawnSync("python3"` and
   `"python3",`), `package.json` (`"scripts"`), `biome.json`.
3. **Files you may change:** `tools/featureserver/server-check.mjs`,
   `tools/featureserver/README.md`, `package.json`. Do not change any `.py`
   file.
4. **Contract:**
   - In `server-check.mjs`, add near the other constants:
     `const PYTHON = process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');`
     and use `PYTHON` in all three places that spawn `"python3"`. Change the
     header line "Needs python3 on PATH" to "Needs Python 3.9 or newer
     (`python3`, or `python` on Windows; set PYTHON to override)". Keep the
     20 check names, `TOTAL = 20` and the last-line format.
   - Add script `"test:featureserver": "node tools/featureserver/server-check.mjs"`
     to `package.json`, after `"test:browser"`.
   - README: keep every existing section. Replace the 8085 examples in "Start
     it" with `--port 8086` and the service name `CO_pedestrian_network_compact`
     (add `--service-name CO_pedestrian_network_compact` to the command). Add a
     section "Using it with this application" after "What to paste into the
     app": run `pnpm dev`, open `http://127.0.0.1:5173/`, open **Walksheds →
     Set street source…**, paste the Layer 0 address, Save. Add a section
     "Test fixture and checks": `python3 -I tools/featureserver/make_fixture.py <out.gpkg>`
     builds an 18-edge test GeoPackage; `pnpm test:featureserver` runs the 20
     server checks. In "If the browser blocks the requests", say the
     development preview on GitHub Pages may be blocked and to use `pnpm dev`.
   - Clear the 7 Biome unused-variable warnings in `server-check.mjs` (unused
     `catch` bindings and similar) by removing the binding (`catch {`) or
     prefixing an underscore; no behavior change.
5. **Edge cases:** 1. `PYTHON` unset on Linux → `python3`. 2. `PYTHON` set →
   used verbatim. 3. Windows without `PYTHON` → `python`.
6. **Steps:** edit; run `pnpm format`; run the commands below.
7. **Done when:**
   - `pnpm test:featureserver` → last line `PASS — 20/20 checks passed`.
   - `pnpm lint` → exits 0 with no warnings in `tools/featureserver/`.
8. **Stop and report if:** lint reports a rule violation in
   `server-check.mjs` that needs a behavior change to fix; any check fails.

---

### Phase 2 — Dependencies and decision record

**T2.1 Add Turf 7.5.1 packages (Haiku)**

1. **Goal:** add the pinned geometry packages and stop Dependabot proposing
   their next major.
2. **Read first:** `package.json`, `pnpm-workspace.yaml` (`saveExact: true`),
   `.github/dependabot.yml`.
3. **Files you may change:** `package.json`, `pnpm-lock.yaml` (through pnpm
   only), `.github/dependabot.yml`.
4. **Contract:**
   - Run exactly:
     `pnpm add @turf/area@7.5.1 @turf/buffer@7.5.1 @turf/difference@7.5.1 @turf/helpers@7.5.1 @turf/intersect@7.5.1 @turf/isobands@7.5.1 @turf/point-grid@7.5.1 @turf/polygon-smooth@7.5.1 @turf/rewind@7.5.1 @turf/simplify@7.5.1 @turf/union@7.5.1`
     then
     `pnpm add -D @types/geojson@7946.0.16`
   - Every added `@turf/*` version in `package.json` reads exactly `"7.5.1"`
     and `@types/geojson` reads `"7946.0.16"` (no `^`).
   - In `.github/dependabot.yml`, under the npm `ignore:` list, add:
     ```yaml
           # Walkshed polygons are pinned to the geometry library version their
           # reference outputs were recorded with (decision 0017).
           - dependency-name: "@turf/*"
             update-types: ["version-update:semver-major"]
     ```
5. **Edge cases:** 1. pnpm refuses because of a release-age or build-script
   policy → stop and report the message.
6. **Done when:** `pnpm install --frozen-lockfile` exits 0; `pnpm lint` exits 0;
   `pnpm build` exits 0; `pnpm licenses list --prod` output is pasted into the
   report (the orchestrator records the licenses in 0017).
7. **Stop and report if:** any version other than 7.5.1 resolves for the
   eleven named `@turf/*` packages, or pnpm installs more than one version of
   any `@turf/*` package (`pnpm why @turf/helpers` shows only 7.5.1).

**T2.2 Decision record and requirement notes (Opus)**

Write `docs/decisions/0017-experimental-browser-walkshed-polygons.md` in the
style of the existing records (read `docs/decisions/README.md`, 0011, 0014).
Content: status "Accepted for experimental development (developer approval,
2026-12-04)"; the decisions D1–D19 in prose grouped as source, snapping
(defer to 0011), walking cost (2.8 mph, haversine, 6-decimal joins, zero
crossing delays), polygon method (contour tracing, 10 acres / 80 ft / 330 ft,
grid scaling, cell cap), display (one visible budget, hidden budgets none,
colour, flatten off), runtime (worker, no persistence, prefetch limits),
dependency (Turf 7.5.1 packages and `@types/geojson`, licenses from T2.1,
why the version is pinned exactly: the expected outputs were recorded with
it, and `@turf/area` 7.x measures about 0.22 % smaller than 6.x releases;
bundle effect filled in after T4.3); limitations (experimental, not authoritative; method
owner approval still required before results are authoritative; methodology
and requirements unchanged; coverage of the street layer unestablished;
browser access to a local server from the hosted preview may be blocked). Add
the record to `docs/decisions/README.md`'s list. In `src/domain/README.md` add
one paragraph: the walkshed modules under `src/domain/walkshed/` are pure and
may import `@turf/*` 7.5.1 as a geometry library and `geojson` types; they never import adapters,
UI or workers. Done when `pnpm lint` exits 0.

**Review gate 2**, then commit.

---

### Phase 3 — Pure engines

All Phase 3 files live under `src/domain/` except T3.3 (adapters). All tests
are Vitest (`import { describe, expect, it } from 'vitest'`). Expected values
come from reference-code.md R18/R19 or from hand calculation; never from
running the new code.

**T3.1 Settings and result state (Haiku)**

1. **Goal:** constants, defaults, budget normalization, input validation,
   signatures, and the shown/stale view.
2. **Read first:** reference-code.md R1, R17; `src/domain/locations.ts`
   (style); `src/domain/locations.test.ts` (test style).
3. **Files:** `src/domain/walkshed/settings.ts`, `settings.test.ts`,
   `src/domain/walkshed/results.ts`, `results.test.ts`.
4. **Contract (`settings.ts`):**
   ```ts
   export const KM_PER_MILE = 1.609344;
   export const FT_TO_KM = 0.0003048;
   export const M2_PER_ACRE = 4046.86;
   export const MAX_MINUTES = 60;
   export const SNAP_MAX_FT = 500;
   export const SNAP_MAX_KM = 0.1524;            // literal, not computed
   export const GRID_REFERENCE_KM = 1.25;
   export interface ShapeSettingsFt { holeAcres: number; gridFt: number; offStreetFt: number }
   export interface ShapeSettingsKm { holeAcres: number; roundKm: number; gridKm: number; offStreetKm: number }
   export interface CrossingSettings { majorSec: number; minorSec: number }
   export const WALKSHED_DEFAULTS: {
     readonly visibleMinutes: 15;
     readonly hiddenMinutes: readonly (number | null)[];   // [null, null]
     readonly walkSpeedMph: 2.8;
     readonly shape: Readonly<ShapeSettingsFt>;            // { holeAcres: 10, gridFt: 80, offStreetFt: 330 }
     readonly crossing: Readonly<CrossingSettings>;        // { majorSec: 0, minorSec: 0 }
     readonly flattenOverlaps: false;
   };
   export const BAND_COLORS: readonly string[];            // ['#1e40af', '#3b82f6', '#93c5fd']
   export const FILL_OPACITY = 0.3;
   export const STREETS_COLOR = '#16a34a';
   export function activeBudgets(visible: number, hidden: readonly (number | null)[]): number[];
   export function budgetKm(minutes: number, speedMph: number): number; // (speedMph * KM_PER_MILE) * (minutes / 60)
   export function reachKm(maxMinutes: number, speedMph: number): number; // speedMph * KM_PER_MILE * (maxMinutes / 60) + SNAP_MAX_KM
   export function shapeKm(shape: ShapeSettingsFt): ShapeSettingsKm;    // R1 walkShapeFor
   export function parseMinutes(text: string): { ok: true; value: number } | { ok: false; error: string };
   export function parseSpeed(text: string): { ok: true; value: number } | { ok: false; error: string };
   export interface SignatureInput {
     visibleMinutes: number; hiddenMinutes: readonly (number | null)[]; walkSpeedMph: number;
     sourceUrl: string; shape: ShapeSettingsFt; crossing: CrossingSettings;
   }
   export function locationSignature(location: { lng: number; lat: number }, s: SignatureInput): string;
   ```
   - `activeBudgets`: R17 with `fallback = visible` capped at 60.
   - `parseMinutes`: trimmed text; must match `/^\d+$/`; 1 ≤ n ≤ 60; error
     text exactly `Enter whole minutes from 1 to 60.`
   - `parseSpeed`: trimmed; `Number(text)`; finite; 0.5 ≤ v ≤ 6; empty text is
     invalid; error text exactly `Enter a walking speed from 0.5 to 6 mph.`
   - `locationSignature` = `[lng.toFixed(6), lat.toFixed(6),
     activeBudgets(...).join(','), String(walkSpeedMph), sourceUrl,
     `${shape.holeAcres}:${shape.gridFt}:${shape.offStreetFt}`,
     `${crossing.majorSec}:${crossing.minorSec}`].join('|')`.
5. **Contract (`results.ts`):**
   ```ts
   export interface RunEntry { locationId: string; signature: string; status: 'ok' | 'rejected' }
   export interface RunRecord { runId: number; entries: RunEntry[] }
   export interface ResultView { shownIds: string[]; stale: boolean }
   export function resultView(
     run: RunRecord | null,
     locations: readonly { id: string; lng: number; lat: number }[],
     input: SignatureInput,
   ): ResultView;
   ```
   - `run === null` → `{ shownIds: [], stale: false }`.
   - `shownIds`: ids of `ok` entries whose location still exists, in entry
     order.
   - `stale`: true when any current location has no entry, or any current
     location's `locationSignature` differs from its entry's signature.
     Deleted locations never make the view stale.
6. **Edge cases (tests, all required):**
   1. `activeBudgets(15, [null, null])` → `[15]`.
   2. `activeBudgets(45, [15, 30])` → `[15, 30, 45]`.
   3. `activeBudgets(30, [30, null])` → `[30]`.
   4. `activeBudgets(90, [null])` → `[60]`.
   5. `budgetKm(15, 2.8)` → `1.1265408` (exact `toBe`).
   6. `reachKm(15, 2.8)` → `1.2789408` to 12 decimals (`toBeCloseTo(…, 12)`).
   7. `shapeKm({holeAcres: 10, gridFt: 80, offStreetFt: 330})` →
      `{holeAcres: 10, roundKm: 0.100584, gridKm: 0.024384, offStreetKm: 0.100584}`
      (`toBeCloseTo` 12 decimals for the km values).
   8. `shapeKm({holeAcres: 0, gridFt: 80, offStreetFt: 330}).holeAcres` → `0`.
   9. `parseMinutes` accepts `"15"`, `" 60 "`, `"1"`; rejects `""`, `"0"`,
      `"61"`, `"15.5"`, `"-5"`, `"abc"`, `"1e1"`.
   10. `parseSpeed` accepts `"2.8"`, `"0.5"`, `"6"`; rejects `""`, `"0.4"`,
       `"6.1"`, `"abc"`, `"Infinity"`.
   11. `locationSignature({lng: -104.9896, lat: 39.7502}, defaults with url "u")`
       → `-104.989600|39.750200|15|2.8|u|10:80:330|0:0`.
   12. `resultView`: run with A ok, B rejected; locations A, B unchanged →
       `{shownIds: ['A'], stale: false}`.
   13. Same run, A deleted → `{shownIds: [], stale: false}`.
   14. Same run, C added → `stale: true`, `shownIds: ['A']`.
   15. Same run, B moved → `stale: true`.
   16. Same run, speed changed → `stale: true`.
7. **Done when:** `pnpm test` passes including the new files; `pnpm typecheck`
   and `pnpm lint` exit 0.
8. **Stop and report if:** a floating-point expectation above fails.

**T3.2 Prefetch grid (Haiku)**

1. **Goal:** port R14 to `src/domain/prefetch-grid.ts`.
2. **Read first:** reference-code.md R14, R19 (prefetch table).
3. **Files:** `src/domain/prefetch-grid.ts`, `src/domain/prefetch-grid.test.ts`.
4. **Contract:**
   ```ts
   export type Box = readonly [number, number, number, number];   // [w, s, e, n]
   export interface Square { col: number; row: number; key: string }
   export const SCALE = 1e7;
   export function squareKey(col: number, row: number): string;
   export function squaresForBox(box: unknown, sizeDeg: number): Square[];
   export function squaresForBoxes(boxes: unknown, sizeDeg: number): Square[];
   export function squareRect(col: number, row: number, sizeDeg: number): [number, number, number, number];
   export function reachBox(lon: number, lat: number, km: number): [number, number, number, number] | null;
   export function orderByDistance(squares: readonly Square[], lon: number, lat: number, sizeDeg: number): Square[];
   export function squaresToFetch<T extends { key: string }>(squares: readonly T[], readySet: Readonly<Record<string, boolean>> | null, badSet: Readonly<Record<string, boolean>> | null, max: number): T[];
   export function coverRect(box: unknown, sizeDeg: number): [number, number, number, number] | null;
   ```
   Throws `Error('Invalid square size')` exactly as R14. Arithmetic identical.
5. **Edge cases:** every R19 prefetch row is a test; plus `squaresForBox(null, 0.01)`
   → `[]`; `squaresForBox([1, 0, 0, 1], 0.01)` (w > e) → `[]`;
   `reachBox(0, 0, -1)` → `null`; `squaresToFetch(list, null, null, 0)` →
   all items; `squaresForBoxes('x', 0.01)` → `[]`; `squaresForBoxes([], 0)`
   throws.
6. **Done when:** `pnpm test`, `pnpm typecheck`, `pnpm lint` pass.

**T3.3 FeatureServer layer functions (Haiku)**

1. **Goal:** port R12 to `src/adapters/featureserver/layer.ts`.
2. **Read first:** reference-code.md R12, R19 (FeatureServer table and
   `toRoadGeoJSON` case).
3. **Files:** `src/adapters/featureserver/layer.ts`, `layer.test.ts`.
4. **Contract:**
   ```ts
   export const WAYID_BASE = 30000000000;
   export const DEFAULT_PRESET = 'pedestrian-network';
   export const LAYER_ADDRESS_ERROR = 'Enter a layer address ending in /FeatureServer/<number>';
   export type Position = [number, number];
   export interface StreetProperties { highway: string; name: string; sidewalk: string; footway: string; wayId: number; fsId: number }
   export interface StreetFeature {
     type: 'Feature';
     geometry: { type: 'LineString'; coordinates: Position[] } | { type: 'MultiLineString'; coordinates: Position[][] };
     properties: StreetProperties;
   }
   export interface StreetCollection { type: 'FeatureCollection'; features: StreetFeature[] }
   export type ParsedUrl = { ok: true; base: string; layerId: number } | { ok: false; error: string };
   export type MetadataCheck =
     | { ok: true; objectIdField: string; maxRecordCount: number; outFields: string[]; missingOptional: string[] }
     | { ok: false; error: string };
   export interface ConversionReport { features: number; duplicates: number; skipped: number; nodeCheck: boolean; splits: number; merges: number }
   export function parseLayerUrl(url: unknown): ParsedUrl;
   export function checkMetadata(meta: unknown, presetName: string): MetadataCheck;
   export function pageUrl(base: string, bbox: readonly number[], offset: number | null | undefined, objectIdField: string, outFields: readonly string[], pageSize: number): string;
   export function hasMore(page: unknown): boolean;
   export function validatePage(page: unknown, objectIdField: string): { ok: true } | { ok: false; error: string };
   export function toStreetFeatures(features: readonly unknown[], presetName: string, objectIdField: string): { collection: StreetCollection; report: ConversionReport };
   ```
   `toStreetFeatures` is R12 `toRoadGeoJSON` without the `foot` property.
   Messages are byte-identical to R12.
5. **Edge cases:** every R19 FeatureServer row and the `toRoadGeoJSON` case
   (as `toStreetFeatures`); plus `pageUrl` throws `Invalid bbox` for
   `[0, 0, 0]`, `Invalid layer address` for `''`, `Invalid page size` for
   `0`; `hasMore({properties: {exceededTransferLimit: true}})` → `true`;
   `hasMore({exceededTransferLimit: 'true'})` → `false`; `validatePage`
   with a MultiLineString whose inner line has `[1, 'a']` → malformed;
   `checkMetadata(null, p)` → `layer metadata is not a JSON object`;
   `checkMetadata(M, 'other')` → `unknown field preset other`;
   M with `fields` not an array → `layer metadata has no field list`; M with
   no OID field and `objectIdField: ''` → `layer has no object ID field`.
6. **Done when:** `pnpm test`, `pnpm typecheck`, `pnpm lint` pass.

**T3.4 Distance and crossing cost (Haiku)**

1. **Goal:** port R2 and R10 (functions only; the tier map builder is in T3.5).
2. **Files:** `src/domain/walkshed/distance.ts`, `distance.test.ts`,
   `src/domain/walkshed/crossing-cost.ts`, `crossing-cost.test.ts`.
3. **Contract:**
   ```ts
   // distance.ts
   export function distanceKm(from: readonly [number, number], to: readonly [number, number]): number;
   // crossing-cost.ts
   export type Tier = 'major' | 'minor';
   export function roadTier(hwy: string | null | undefined): Tier;
   export function nodeTier(hwyList: readonly string[] | null | undefined): Tier | null;
   export function penaltyKm(tier: Tier | null, settings: { majorSec?: number; minorSec?: number; speedKmh?: number }): number;
   export function crossingPenaltyKm(c: { majorSec: number; minorSec: number }, speedKmh: number): { major: number; minor: number };
   ```
   `distanceKm` uses `((d % 360) * Math.PI) / 180` and the factor
   `6371008.8 / 1000` exactly as R2.
4. **Edge cases:** R2 table (`toFixed(12)` equality); R19 crossing-cost
   values (`toBe` for the two penalties); `distanceKm(p, p)` → `0`.
5. **Done when:** `pnpm test`, `pnpm typecheck`, `pnpm lint` pass.

**T3.5 Street graph and snapping (Sonnet)**

1. **Goal:** port R3 and R4 with the decision 0011 changes.
2. **Read first:** reference-code.md R3, R4, R10 (`buildNodeTierMap`), R18
   (generator and cases A, E, G, H); `docs/decisions/0011-user-defined-origins-and-snapping.md`;
   T3.3 `layer.ts` (types), T3.4 files.
3. **Files:** `src/domain/walkshed/graph.ts`, `graph.test.ts`,
   `src/domain/walkshed/snap.ts`, `snap.test.ts`,
   `src/domain/walkshed/synthetic-network.ts`.
4. **Contract:**
   ```ts
   // graph.ts
   export type Position = readonly [number, number];
   export interface Edge { node: string; weight: number; hwy: string }
   export interface Segment {
     startKey: string; endKey: string; startCoord: Position; endCoord: Position;
     hwy: string; wayId: number | null; fsId: number; name: string;
   }
   export interface WalkGraph {
     adjacency: Map<string, Edge[]>;
     segments: Segment[];
     segGrid: Map<string, number[]>;
     gridLatDeg: number; gridLngDeg: number;
     nodeTier: Map<string, 'major' | 'minor'>;
     featureCount: number;
   }
   export interface GraphInputFeature {        // structurally compatible with StreetFeature
     geometry: { type: 'LineString'; coordinates: readonly Position[] } | { type: 'MultiLineString'; coordinates: readonly (readonly Position[])[] } | null;
     properties: { highway?: string; name?: string; wayId?: number | null; fsId: number };
   }
   export function nodeKey(c: Position): string;
   export function keyToCoord(key: string): [number, number];
   export function buildGraph(features: readonly GraphInputFeature[]): WalkGraph;
   // snap.ts
   export interface SnapResult {
     coord: [number, number]; key: string;
     segStartKey: string; segEndKey: string; segStartCoord: Position; segEndCoord: Position;
     distKm: number; segmentIndex: number; fsId: number;
   }
   export function snapToNetwork(graph: WalkGraph, lngLat: Position, maxKm: number): SnapResult | null;
   ```
   - `buildGraph` copies and sorts the input by `fsId` ascending (stable for
     equal ids) before the R3 loop; it never mutates its input. Edges carry no
     coordinates (the flood does not use them). `nodeTier` is built from the
     finished adjacency with R10 `buildNodeTierMap` using `nodeTier` from
     `crossing-cost.ts`.
   - Grid cell sizes are stored on the graph object, not module variables.
   - `snapToNetwork` follows R4 with the FLM changes 1–4. `maxKm` is passed by
     the caller (`SNAP_MAX_KM`); the comparison is `distKm > maxKm` rejects.
   - `synthetic-network.ts` exports `syntheticNetwork(): GraphInputFeature[]`
     (R18 generator, 65 features, `fsId` 1..65) and
     `SYNTHETIC_ORIGIN = [-104.9896, 39.7502] as const`.
5. **Edge cases (tests):**
   1. Synthetic network: `featureCount` 65 and `adjacency.size === 961`
      (31 × 31 grid; the split lines and the diagonal reuse grid nodes).
   2. Two lines meeting at coordinates equal to 6 decimals but differing at
      the 7th share one node.
   3. A MultiLineString contributes segments for each part, none between parts.
   4. A feature with `geometry: null` or a one-position line adds nothing but
      counts in `featureCount`.
   5. Input order reversed gives identical `segments` order (sorted by fsId).
   6. Snap case A: key `-104.989600,39.750000`, `distKm` within 1e-9 of
      `0.0221148`.
   7. Case E: on a node → `distKm === 0`, key `-104.990000,39.750000`.
   8. Case G with `SNAP_MAX_KM` → `null`; with `maxKm = 0.5` → `distKm`
      within 1e-9 of `0.256762418`.
   9. Case H → `null` for both limits.
   10. Tie north/south: query `[0, 0]`; segment X along lat 0.25 from
       lng -1 to 1 (fsId 2), segment Y along lat -0.25 (fsId 1). Result is X
       (snap lat 0.25) whichever order the features are given.
   11. Tie same point: two identical segments with fsId 7 and 3 → result
       `fsId === 3`.
   12. Inclusive limit: find `d` from an unlimited call, then
       `snapToNetwork(g, q, d)` is not null and `snapToNetwork(g, q, d * (1 - 1e-12))`
       is null.
   13. Empty network → `null`.
6. **Done when:** `pnpm test`, `pnpm typecheck`, `pnpm lint` pass.
7. **Stop and report if:** case A or G values differ beyond the stated
   tolerance.

**T3.6 Flood, origin connection and samples (Sonnet)**

1. **Goal:** port R5, R6, R7.
2. **Read first:** reference-code.md R5, R6, R7, R18; T3.5 files.
3. **Files:** `src/domain/walkshed/flood.ts`, `flood.test.ts`,
   `src/domain/walkshed/samples.ts`, `samples.test.ts`.
4. **Contract:**
   ```ts
   // flood.ts
   export class MinHeap<T extends { dist: number }> { push(item: T): void; pop(): T | undefined; size(): number }
   export interface Penalty { major: number; minor: number }
   export function floodFromSeeds(graph: WalkGraph, seeds: readonly { key: string; dist: number }[], budgetKm: number, penaltyKm: Penalty | null): Map<string, number>;
   export interface FloodResult { distMap: Map<string, number>; snap: SnapResult; snapMs: number; floodMs: number }
   export function runWalkFlood(graph: WalkGraph, lngLat: Position, budgetKm: number,
     opts: { penaltyKm: Penalty | null; snapMaxKm: number; now?: () => number }): FloodResult | null;
   // samples.ts
   export type Sample = [number, number, number];
   export function contourSamples(graph: WalkGraph, costs: ReadonlyMap<string, number>, maxCost: number, stepKm: number, costPerKm: number, partialEdges: boolean): Sample[];
   ```
   - `runWalkFlood` returns `null` when the graph is empty, `budgetKm <= 0`
     (or not a number), or snapping fails. Temporary node injection and
     removal follow R6 exactly, inside `try/finally`. After the call the
     adjacency must equal its state before the call (same keys, same edge
     arrays in the same order).
   - `now` defaults to `() => 0`.
   - Use the `has()` form for settled distances (R5 port note).
5. **Edge cases (tests):**
   1. Hand network: three nodes in a line A–B–C with weights given directly
      (build with `buildGraph` from two short lines and read the weights);
      flood from A with budget exactly `w(AB)` reaches A and B, not C
      (`newDist > budget` prunes; equal is kept).
   2. Seeds: two seeds; a node closer to the second seed gets the second
      seed's distance.
   3. Penalty: a T-junction node (3 edges, one `primary`) gets the major
      penalty added on arrival; with `{major: 0, minor: 0}` the map equals
      the no-penalty map.
   4. R18 case A: `distMap.size === 246`; case C (penalty from
      `crossingPenaltyKm({majorSec: 30, minorSec: 10}, 2.8 * 1.609344)`):
      `187`; case E: `265`.
   5. Adjacency unchanged after case A (compare a deep copy taken before).
   6. Adjacency unchanged when the snap point is an existing node (case E).
   7. `contourSamples` on a single 100 m segment with both ends reached at
      cost 0 and 0.1: with `stepKm = 0.025`, `partialEdges = true`, returns
      the 2 node samples plus the interior samples `n − 1` where
      `n = Math.ceil(L / 0.025)` (compute `L` with the R7 formula in the test).
   8. One end unreached: `partialEdges = false` → only node samples;
      `true` → interior samples with cost `cA + t`.
   9. Samples above `maxCost` are dropped.
6. **Done when:** `pnpm test`, `pnpm typecheck`, `pnpm lint` pass.

**T3.7 Boundary shape (Sonnet)**

1. **Goal:** port R9 to TypeScript with `@turf/*` 7.5.1 named imports.
2. **Read first:** reference-code.md "How to use this file" and R9;
   `node_modules/@turf/isobands/dist/esm/index.d.ts`,
   `node_modules/@turf/buffer/dist/esm/index.d.ts`,
   `node_modules/@turf/union/dist/esm/index.d.ts`,
   `node_modules/@turf/intersect/dist/esm/index.d.ts` (7.5.1 signatures).
3. **Files:** `src/domain/walkshed/shape.ts`, `shape.test.ts`.
4. **Contract:**
   ```ts
   import type { Feature, MultiPolygon, Polygon } from 'geojson';
   export type PolygonFeature = Feature<Polygon | MultiPolygon>;
   export const SAMPLE_STEP_CELLS = 2;
   export const MAX_CELLS = 250000;
   export function fillHoles(feature: PolygonFeature, holeAcres: number): PolygonFeature;
   export function selfIntersects(feature: PolygonFeature | null | undefined): boolean;
   export function refine(feature: PolygonFeature, opts: { holeAcres: number; roundKm: number }): PolygonFeature;
   export function contour(samples: readonly Sample[], budgets: readonly number[],
     opts: { gridKm: number; offStreetKm: number; costPerKm: number; holeAcres: number; roundKm: number }):
     { bands: (PolygonFeature | null)[]; gridKmUsed: number; gridKmPlanned: number };
   export function scaledGridKm(gridKm: number, ratio: number): number;
   ```
   Every `try/catch` fallback in R9 is kept: a failing step returns the
   previous step's output and never throws. Arithmetic, constants and step
   order are identical to R9. Type assertions (`as`) are allowed only at Turf
   call boundaries where the 7.5.1 typings are wider than the runtime result;
   comment each one.
5. **Edge cases (tests):**
   1. `scaledGridKm(0.024384, 1)` → `0.024384`; ratio `0.5` → `0.024384`;
      ratio `4` → `0.048768`; ratio `0` → `0.024384`.
   2. `selfIntersects` false for a unit square, true for a bow-tie
      `[[0,0],[1,1],[1,0],[0,1],[0,0]]`, false for `null`.
   3. `fillHoles` on a 1 km square with a 100 m square hole (≈2.5 acres) and
      `holeAcres 10` drops the hole; with `holeAcres 1` keeps it; with `0`
      keeps it.
   4. `contour([], [1], …)` → `{bands: [null]}`.
   5. Samples along a straight 1 km line at costs 0..1 with budgets `[0.5, 1]`:
      two non-null bands; area(band 0) < area(band 1); band 0 lies within
      band 1 (`@turf/intersect` area ≥ 99.9 % of band 0).
   6. `refine` never returns null for a valid square input.
6. **Done when:** `pnpm test`, `pnpm typecheck`, `pnpm lint` pass.
7. **Stop and report if:** a Turf 7.5.1 import fails to resolve in Vitest or
   `pnpm typecheck` rejects a Turf or `geojson` type under
   `tsconfig.domain.json`.

**T3.8 One walkshed and display features (Sonnet)**

1. **Goal:** port R8 and R11; verify parity with R18.
2. **Read first:** reference-code.md R8, R11, R18; T3.5–T3.7 files;
   `settings.ts`.
3. **Files:** `src/domain/walkshed/compute.ts`, `compute.test.ts`,
   `src/domain/walkshed/display.ts`, `display.test.ts`.
4. **Contract:**
   ```ts
   // compute.ts
   export type LineFeature = { type: 'Feature'; properties: Record<string, never>; geometry: { type: 'LineString'; coordinates: [number, number][] } };
   export interface WalkshedRequest {
     origin: Position; budgetsKm: readonly number[];       // ascending, at least one
     streetsBudgetKm: number;                               // displayed band
     shape: ShapeSettingsKm; penaltyKm: Penalty | null; snapMaxKm: number; now?: () => number;
   }
   export interface Band { budgetKm: number; polygon: PolygonFeature | null; nodeCount: number }
   export type WalkshedResult =
     | { ok: true; bands: Band[]; reachableStreets: LineFeature[]; reachableCount: number; snap: SnapResult;
         gridKmPlanned: number; gridKmUsed: number; timings: { snapMs: number; floodMs: number; shapeMs: number } }
     | { ok: false; reason: 'no-street-within-500-ft' | 'no-reachable-area'; timings: { snapMs: number; floodMs: number; shapeMs: number } };
   export function computeWalkshed(graph: WalkGraph, req: WalkshedRequest): WalkshedResult;
   export const REASON_TEXT: Record<'no-street-within-500-ft' | 'no-reachable-area', string>;
   //   'No walkable street within 500 ft' / 'No reachable area (sparse or disconnected streets)'
   // display.ts
   export interface DisplayEntry { locationId: string; bands: { minutes: number; polygon: PolygonFeature | null }[] }
   // Feature, Polygon, MultiPolygon: `import type` from 'geojson'
   export type FillFeature = Feature<Polygon | MultiPolygon, { locationId: string | null; minutes: number; bandIdx: number }>;
   export function foldUnion(polys: readonly PolygonFeature[]): PolygonFeature | null;
   export function ringFeatures(entries: readonly DisplayEntry[]): FillFeature[];
   export function buildTierUnions(entries: readonly DisplayEntry[]): { minutes: number; tierIdx: number; union: PolygonFeature }[];
   export function flattenedFeatures(entries: readonly DisplayEntry[]): FillFeature[];
   export function fillFeatures(entries: readonly DisplayEntry[], flatten: boolean): FillFeature[];
   ```
   - `computeWalkshed` floods once at the largest budget; reachable streets
     use `streetsBudgetKm` (both ends `<=` it; stubs when the snap segment end
     is `<=` it). Returns `no-street-within-500-ft` when `runWalkFlood`
     returns null for a snap failure, `no-reachable-area` when the SMALLEST
     band's polygon is null.
   - `ringFeatures` sets `locationId`; `flattenedFeatures` sets it to `null`.
5. **Edge cases (tests):**
   1. R18 case A with `budgetsKm [1.1265408]`, `streetsBudgetKm` the same,
      `shapeKm(defaults)`, `penaltyKm null`, `snapMaxKm SNAP_MAX_KM`:
      `reachableCount 246`, `reachableStreets.length 451`, `gridKmPlanned`
      and `gridKmUsed` `0.024384`, one band: Polygon, 1 part, 0 holes, area
      within ±0.05 % of 2,685,477 m² (`@turf/area`), bbox within ±0.000002°
      of R18. Report the exact vertex count you get (expected 325); a
      different count is reported, not failed.
   2. Case B (three budgets): band areas within ±0.05 % of R18; `gridKmUsed`
      `0.04009442902027576` (±1e-12).
   3. Case C (penalty): area within ±0.05 % of 2,059,248.
   4. Case D (zero penalty): identical JSON to case A.
   5. Case G → `{ok: false, reason: 'no-street-within-500-ft'}`; case H same.
   6. Synthetic network, origin `SYNTHETIC_ORIGIN`, `budgetsKm [0.01]` and
      `streetsBudgetKm 0.01` → `{ok: false, reason: 'no-reachable-area'}`
      (a 10 m reach is below the 0.5-acre speck limit; the reference gives a
      null polygon with 1 node reached).
   7. `ringFeatures` with one entry of bands 15 and 30 → two features, the
      30-minute one first with `bandIdx 1`, its area ≈ area(30) − area(15).
   8. `fillFeatures(entries, true)` with two overlapping single-band entries of
      equal minutes → one feature, `locationId null`, area ≈ union area.
   9. `foldUnion([])` → `null`.
6. **Done when:** `pnpm test`, `pnpm typecheck`, `pnpm lint` pass; the report
   lists the actual areas, vertex counts and bboxes for cases A, B, C, E.
7. **Stop and report if:** case A or B misses its tolerance.

**Review gate 3 (Opus):** in addition to section 4, compare each ported
function line by line with reference-code.md (constants, `<` vs `<=`, loop
bounds, fallbacks), confirm no domain file imports DOM or timer APIs, and run
`pnpm typecheck` (all four configurations). Commit.

---

### Phase 4 — Worker and street loading

**T4.1 FeatureServer client (Sonnet)**

1. **Goal:** port R13 as a class usable inside the worker.
2. **Read first:** reference-code.md R13; T3.3 `layer.ts`.
3. **Files:** `src/adapters/featureserver/client.ts`, `client.test.ts`.
4. **Contract:**
   ```ts
   export const FAILED = 'Street download failed: ';
   export const STOPPED = 'Street download stopped: ';
   export type FetchLike = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
   export interface SquarePayload { features: unknown[]; objectIdField: string }
   export type SquareResult =
     | { ok: true; payload: SquarePayload; requests: number; pages: number }
     | { ok: false; error: string; tooBig?: true; requests: number; pages: number };
   export class FeatureServerClient {
     constructor(fetchImpl?: FetchLike);
     checkLayer(url: string, signal: AbortSignal | null, timeoutMs: number): Promise<MetadataCheck>;   // fetches `${url}?f=json`; never rejects; network errors become { ok: false, error }
     fetchSquare(url: string, rect: readonly number[], signal: AbortSignal | null, opts: { pageCap: number; timeoutMs: number }): Promise<SquareResult>; // never rejects
     lastMetadata(url: string): MetadataCheck | null;   // cached result for url, for the debug report
   }
   ```
   - The metadata cache is per client instance, keyed by `url`; `checkLayer`
     refreshes it.
   - User text identical to R13 (`could not reach <host> — is the street
     server running? (<message>)`, `<what> timed out after <s> s`,
     `<what> returned HTTP <status>`, `<what>: response is not JSON`,
     `<what>: server error <code> <message> (<details>)`, `object id <id> was
     sent twice`, `server reported more features but sent none`).
5. **Edge cases (tests, with a fake `fetchImpl` serving canned pages and
   `vi.useFakeTimers()` for timeouts):**
   1. Two pages (first with `exceededTransferLimit: true`) → all features,
      `requests 3` (metadata + 2), `pages 2`; second fetch on the same client
      → `requests 2` (metadata cached).
   2. `pageCap 1` with two pages → `{ok: false, tooBig: true}`.
   3. HTTP 500 → `Street download failed: page 1 returned HTTP 500`.
   4. Body `{error: {code: 400, message: "Bad", details: ["x"]}}` →
      `Street download failed: page 1: server error 400 Bad (x)`.
   5. Non-JSON → `…page 1: response is not JSON`.
   6. Fetch rejects → message contains `could not reach 127.0.0.1:8086`.
   7. Timeout → `…page 1 timed out after 30 s` with `timeoutMs 30000`.
   8. Caller abort → `{ok: false, error: 'aborted'}`.
   9. Repeated object id within a square → `…object id 5 was sent twice`.
   10. `exceededTransferLimit` with zero features → `…server reported more
       features but sent none`.
   11. Metadata missing `highway` → `Street download failed: service lacks field "highway"`.
6. **Done when:** `pnpm test`, `pnpm typecheck`, `pnpm lint` pass.

**T4.2 Square store and background queue (Sonnet)**

1. **Goal:** port R15 for one source.
2. **Read first:** reference-code.md R15; T3.2 `prefetch-grid.ts`; T4.1
   contract (types only; inject the function).
3. **Files:** `src/application/walkshed/square-store.ts`, `square-store.test.ts`.
4. **Contract:**
   ```ts
   export const SQUARE_DEG = 0.01;
   export interface StoreLimits { perMinute: number; maxSquaresPerPoint: number; maxSquares: number; maxStoredFeatures: number;
     debounceMs: number; pauseAfterErrorMs: number; pageCapPerSquare: number; timeoutMs: number }
   export const DEFAULT_LIMITS: StoreLimits;   // R15 values
   export interface PlannedSquare { key: string; col: number; row: number; rect: [number, number, number, number] }
   export interface StoreStats { ready: number; queued: number; inFlight: number; bgRequests: number; bgErrors: number;
     pausedUntil: number; lastError: string; hits: number; misses: number; storedSquares: number; storedFeatures: number }
   export class SquareStore {
     constructor(deps: {
       fetchSquare: (url: string, rect: readonly number[], signal: AbortSignal, opts: { pageCap: number; timeoutMs: number }) => Promise<SquareResult>;
       now?: () => number; limits?: Partial<StoreLimits>; onChange?: () => void;
     });
     setSource(url: string | null): void;
     setHidden(hidden: boolean): void;
     setPoints(points: readonly { lng: number; lat: number }[], reachKm: number): void;   // debounced plan
     squaresFor(boxes: readonly (readonly number[])[]): { ready: (PlannedSquare & { payload: SquarePayload })[]; missing: PlannedSquare[] };
     store(sq: { key: string; col: number; row: number }, payload: SquarePayload): void;
     stats(): StoreStats;
     statusLine(): string;
     dispose(): void;   // clears timers, aborts the request in flight
   }
   ```
   - "Wanted" = a source is set. `setSource` with a different value resets
     the queue, aborts the request in flight, clears `bad`, the error pause and
     `lastError`, then re-plans from the last points. Setting the same value
     does nothing.
   - The store key is the source url; squares stored under an old url stay
     until evicted and are never returned for a new url.
   - Status line wording exactly as R15.
5. **Edge cases (tests with `vi.useFakeTimers()` and a fake `fetchSquare`):**
   1. `setPoints` then 1,999 ms → no fetch; 2,000 ms → first fetch starts, for
      the square nearest the point.
   2. One request at a time.
   3. Rate limit: with `perMinute: 2`, the third start waits until 60 s after
      the first.
   4. A failed fetch pauses 5 min and puts the square back at the front;
      `statusLine()` contains `Paused after an error`.
   5. `tooBig` marks the square bad; it is not queued again; a later `store()`
      of that square clears the mark.
   6. `setHidden(true)` stops new starts; `setHidden(false)` resumes.
   7. `setSource` to another url during a fetch → the late result is
      discarded (not stored).
   8. LRU: with `maxSquares 2`, storing a third evicts the least recently
      read; `squaresFor` counts as a read.
   9. `maxSquaresPerPoint 3` limits the queue to 3 squares per point.
   10. `squaresFor` reports ready vs missing and increments hits/misses.
   11. No source → `setPoints` queues nothing; `statusLine()` →
       `Background downloads wait until a street source is set.`
6. **Done when:** `pnpm test`, `pnpm typecheck`, `pnpm lint` pass.

**T4.3 Engine, worker and UI-thread client (Opus)**

Owner: Opus (async flow with cancellation, worker boundary, stale-result
protection). Files: `src/application/walkshed/protocol.ts`, `engine.ts`,
`engine.test.ts`, `client.ts`, `src/workers/walkshed.ts`.

Required behavior:

1. **Engine state:** `FeatureServerClient`, `SquareStore`, `sourceUrl`,
   loaded `{ graph, loadedRects, url }`, `lastRun { runId, entries (with band
   polygons and reachable streets per location), visibleMinutes,
   flattenOverlaps }`, `current` build `{ runId, abort: AbortController }`.
2. **Build flow** (R16 plus D3–D18):
   - If a build is running, cancel it and await its settlement first.
   - Validate there is a source and at least one location; otherwise reply
     `ok: false` with `No street source is set.` / `Add at least one location.`
   - `budgets = activeBudgets(visible, hidden)`;
     `reach = reachKm(max(budgets), speed)`; boxes = `reachBox` per location.
   - Streets: reuse when loaded url equals source and `boxesContain`; else load
     squares as R16 (progress `Downloading streets… square i of n`; abort
     signal from `current`), merge, convert, sort, `buildGraph`, and set
     `loadedRects = boxes.map(coverRect)`. A failed load keeps the previous
     graph.
   - Per location, in list order: `computeWalkshed` with
     `budgetsKm = budgets.map(m => budgetKm(m, speed))`, `streetsBudgetKm =
     budgetKm(min(visible, 60), speed)`, `shapeKm(shape)`,
     `crossingPenaltyKm(crossing, speed * KM_PER_MILE)`, `SNAP_MAX_KM`,
     `now = performance.now`. Progress `Calculating walksheds… i of n done`
     after each location when n > 1. Yield to the event loop between
     locations (`await new Promise(r => setTimeout(r, 0))`) and stop with
     `cancelled: true, error: 'Build cancelled.'` if aborted.
   - Display: `fillFeatures` over entries whose bands are filtered to the
     displayed minutes (one band), `flatten` from the request.
   - Reply `built` with `EntryReport`s (snap distance converted to feet),
     timings (`streetsMs` = 0 and `reused: true` when reused) and the
     streets report (feature/request/page/square counts, node check,
     `missingOptional` from the client's cached metadata).
   - Any thrown error replies `ok: false, error: 'Walkshed build failed: <message>'`.
3. **display / streets requests** answer from `lastRun` for the given ids and
   run id; a run id other than `lastRun.runId` answers an empty list.
4. **Background:** `configure` → `store.setSource`; `setPoints` →
   `store.setPoints`; `setHidden` → `store.setHidden`; store `onChange` posts
   `squares { statusLine, stats }` at most every 500 ms.
5. **Worker entry** only parses messages and calls the engine; it posts what
   the engine returns. `self.onmessage` errors are caught and replied as
   `ok: false` for request messages.
6. **Client:** `createWalkshedClient()` lazily creates the worker
   (`new Worker(new URL('../../workers/walkshed.ts', import.meta.url), { type: 'module' })`),
   matches replies by `runId`/`requestId`, exposes promise methods and an
   `onEvent` listener for `progress` and `squares`, re-sends `configure`,
   `setPoints` and `setHidden` state after a worker crash, and rejects
   pending promises with `Walkshed worker stopped: <message>` on `onerror`.
7. **Tests (`engine.test.ts`, Node, no worker):** with a fake
   `FeatureServerClient` that serves the R18 synthetic network as squares:
   build case A → one ok entry with node count 246; a second build reuses
   streets (`reused: true`, no fetch); a location at case G → rejected with
   the reason text; cancel during download → `cancelled: true` and the
   previous graph intact; a new build while one runs cancels the first;
   display with the id removed → empty fill.
8. **Bundle check:** `pnpm build`; confirm the main entry chunk does not
   contain Turf (search the built main chunk for `isobands`); record main and
   worker chunk sizes before (Phase 0 build) and after in the progress log and
   in decision 0017.

**Review gate 4**, then commit.

---

### Phase 5 — User interface

**T5.1 Remembered street source (Haiku)**

1. **Goal:** store the layer address per browser.
2. **Read first:** `src/adapters/storage/locations-store.ts`,
   `locations-store.test.ts`; T3.3 `parseLayerUrl`.
3. **Files:** `src/adapters/storage/walkshed-source-store.ts`,
   `walkshed-source-store.test.ts`.
4. **Contract:**
   ```ts
   export const WALKSHED_SOURCE_STORAGE_KEY = 'flm-walkshed-index:walkshed-source';
   export const WALKSHED_SOURCE_FORMAT_VERSION = 1;
   export function parseStoredSource(text: string | null): string | null;   // {version: 1, url} with a valid url → parseLayerUrl base; anything else → null
   export function loadWalkshedSource(storage?: Storage): string | null;    // never throws
   export function saveWalkshedSource(url: string | null, storage?: Storage): boolean; // null removes the key; false when storage throws or is absent
   ```
5. **Edge cases:** null text; invalid JSON; version 2; url invalid; url with
   trailing slash → base without it; storage `getItem` throws → `null`;
   `setItem` throws → `false`; `save(null)` removes the item.
6. **Done when:** `pnpm test`, `pnpm typecheck`, `pnpm lint` pass.

**T5.2 Map plumbing (Opus)**

Files: `src/ui/map/compose-style.ts`, `compose-style.test.ts`,
`src/ui/map/MapView.tsx`, `src/ui/walkshed/overlay.ts`,
`src/ui/walkshed/overlay.test.ts`.

1. `mergeOverlays(...overlays: OverlayStyle[]): OverlayStyle`: sources merged
   (duplicate source id throws `Duplicate overlay source ID: <id>`),
   `belowLabels` and `onTop` concatenated in argument order, `glyphs` = first
   defined. Tests for order, duplicates and glyphs.
2. `walkshedOverlay(fill: readonly FillFeature[], streets: readonly LineFeature[] | null): OverlayStyle`:
   source `app-walkshed-fill` (always present, possibly empty) with layer
   `app/walkshed-fill` (type fill, paint from D12 using `BAND_COLORS` as a
   `match` expression on `bandIdx` and `FILL_OPACITY`); when `streets` is
   not null, source `app-walkshed-streets` with layer `app/walkshed-streets`
   (line, D14 paint and layout). Both layers in `belowLabels`, fill first.
   Import `FillFeature`/`LineFeature` as types only (`import type`), so no
   Turf code reaches the UI bundle.
3. `MapController.whenIdle(): Promise<void>` resolves on the next `idle`
   event after the call (`map.once('idle', …)` plus `triggerRepaint()`), or
   at once when there is no map. Document that callers invoke it from an
   effect that runs after MapView's overlay effect in the same commit (child
   effects run first).
4. Check the style-diff cost: with 50 fills and streets off, selecting a
   location must not visibly lag; measure the overlay effect with
   `performance.now()` during manual testing and record it. If streets on
   with a large set makes selection lag above ~50 ms, note it in the progress
   log (streets are debug-only and off by default).

**T5.3 Walkshed panel markup and styles (Sonnet)**

1. **Goal:** a presentational sidebar section matching the existing panel.
2. **Read first:** `src/ui/locations/LocationsPanel.tsx` (structure, form
   pattern, `button-row`, `field-error`, `hint`), `src/ui/styles.css`
   (`.locations`, `.panel-content`, `.button-row`, `.check`, `.hint`,
   `.field-error`, tokens in `:root`), `src/ui/shell/AppShell.tsx` (panel
   order).
3. **Files:** `src/ui/walkshed/WalkshedPanel.tsx`, `src/ui/styles.css`.
4. **Contract:**
   ```ts
   export interface DebugLocationRow { name: string; status: string; detail: string }
   export interface WalkshedPanelProps {
     sourceUrl: string | null;
     sourceCheck: { state: 'idle' | 'checking' | 'ok' | 'error'; text: string };
     onSaveSource: (url: string) => string | null;   // returns an error text, or null when saved
     minutesText: string; onMinutesText: (v: string) => void; minutesError: string | null;
     speedText: string; onSpeedText: (v: string) => void; speedError: string | null;
     canBuild: boolean; running: boolean; hasResults: boolean; stale: boolean;
     onBuild: () => void; onCancel: () => void; onClear: () => void;
     status: { kind: 'idle' | 'running' | 'done' | 'error'; text: string };
     debug: {
       showStreets: boolean; onShowStreets: (on: boolean) => void;
       timing: string | null; sourceLines: readonly string[]; squaresLine: string;
       locations: readonly DebugLocationRow[];
       canDownload: boolean; onDownload: () => void;
     };
   }
   export function WalkshedPanel(props: WalkshedPanelProps): JSX.Element;
   ```
   Markup, in order, inside `<section className="walkshed panel-content" aria-labelledby="walkshed-heading">`:
   1. `<h2 id="walkshed-heading">Walksheds</h2>`.
   2. `<p className="walkshed-source">Street source: {sourceUrl ?? 'not set'}</p>`
      (long addresses wrap: `overflow-wrap: anywhere`), then, when
      `sourceCheck.state !== 'idle'`, `<p className="hint">{sourceCheck.text}</p>`.
   3. Button `Set street source…` with `aria-expanded`; when open, a
      `<form className="walkshed-source-form">` with label `Street layer
      address`, an `<input type="url">` prefilled with `sourceUrl` or the D1
      example, an error `<p className="field-error" role="alert">` when
      `onSaveSource` returned text, and a `button-row` with Save (submit) and
      Cancel. Save closes the form only when no error. Escape inside the form
      cancels.
   4. Label `Walk time (minutes)` with `<input inputMode="numeric">` bound to
      `minutesText`; `field-error` below when `minutesError`
      (`aria-describedby`).
   5. Label `Walking speed (mph)` with `<input inputMode="decimal">`; same
      error pattern.
   6. `button-row`: when `running`, a `Cancel` button; otherwise `Build
      walksheds` (disabled unless `canBuild`). Then `Clear` (disabled unless
      `hasResults` and not `running`).
   7. `<p role="status" className="walkshed-status" data-kind={status.kind}>{status.text}</p>`.
   8. When `stale`: `<p className="hint walkshed-stale">Out of date — build again.</p>`.
   9. `<details className="walkshed-debug"><summary>Debug</summary>` with: a
      `.check` checkbox `Show reachable streets`; `<p>` with `timing` or
      `No build yet.`; a `<ul>` of `sourceLines`; `<p>{squaresLine}</p>`;
      a `<table>` (caption `Locations`, columns Location / Result / Detail)
      when `locations.length`; a `Download walksheds (GeoJSON)` button
      disabled unless `canDownload`.
   Styles: `.walkshed` mirrors `.locations` spacing; inputs reuse the
   `.location-edit input` look (copy the declarations under
   `.walkshed input[type='url'], .walkshed input[inputmode]`); `.walkshed-status[data-kind='error']`
   uses `--cdot-red`; the debug table uses `font-size: 0.85rem` and the
   border token. No new colour values except via existing tokens.
5. **Edge cases:** 1. `sourceUrl` null → "not set". 2. Form reopened after
   Cancel shows the saved value, not the abandoned edit. 3. All controls
   reachable by Tab in visual order; Escape in the form returns focus to the
   `Set street source…` button.
6. **Done when:** `pnpm typecheck`, `pnpm lint`, `pnpm build` pass. (Rendering
   is checked in T5.4 and T6.1.)

**T5.4 Wiring, state, timing and debug (Opus)**

Files: `src/ui/walkshed/use-walkshed.ts`, `src/ui/shell/AppShell.tsx`,
`src/ui/styles.css` (only if T5.3 styles need a placement tweak).

1. **Placement:** the Walkshed section renders after `<LocationsPanel …/>`
   and the storage hint, before the Map options `<details>`. The panel's
   `aria-label` becomes "Locations, walksheds and map options"; the skip link
   text stays.
2. **Hook state:** source url (loaded with `loadWalkshedSource`), source check
   state, minutes/speed text and parsed values, run state (`running`,
   `runId`, last `RunRecord` with signatures computed at Build time from the
   request inputs), last fill features and the ids they cover, streets
   checkbox, streets features, status, timing text, debug rows, squares line.
3. **Source save:** `parseLayerUrl`; on error return `LAYER_ADDRESS_ERROR`;
   on success save, `client.configure(base)`, then `checkSource` with state
   `checking` → `ok` (`Layer checked: line layer, object id field <f>.` plus
   ` Fields not found: <list>.` when optional fields are missing) or `error`
   (`Could not check the layer: <error>`). A failed check does not unsave.
4. **Points for prefetch:** whenever locations, source, valid minutes or valid
   speed change, `client.setPoints(locations, reachKm(max(activeBudgets), speed))`.
   `visibilitychange` → `client.setHidden(document.visibilityState === 'hidden')`.
5. **Build:** record `t0 = performance.now()`; status running; call
   `client.build`; ignore replies for older run ids. On `ok`: store the run,
   fill and entries; set map overlays; after the commit, `await
   controller.whenIdle()` then compute total and set the timing text:
   `Last build: <T> s — streets <S> s (<ready> of <total> squares already downloaded) · network <N> s · walksheds <W> s · drawing and messages <D> s`
   with one decimal; when `reused`, replace the streets part with
   `streets already loaded`. Status `Built <k> walkshed(s).` plus
   ` <r> location(s) rejected — see Debug.` when any were rejected; a run
   where all are rejected uses kind `error` and `No walksheds built — <r>
   location(s) rejected — see Debug.` Log a `console.table` of per-location
   timings. On failure: status kind `error` with the error text (`Build
   cancelled.` uses kind `idle`).
6. **Shown and stale:** `resultView(run, locations, signatureInput)`. When
   `shownIds` differs from the ids covered by the current fill, request
   `client.display(runId, shownIds)` and replace the fill. When the streets
   checkbox is on and the shown ids change, request `client.streets`. The
   streets checkbox off sets streets to `null` (layer removed).
7. **Clear:** cancel any running build, drop run, fill, streets, timing and
   stale state; status `Walksheds cleared.`
8. **Debug rows:** one per entry: name (from current locations, or "(deleted)"),
   `Built` or `Rejected`, detail = `snap <ft> ft · <nodes> nodes · grid <ft> ft
   · <ms> ms` or the rejection reason. Source lines: feature/request/page
   counts, node check text (`Node check: <s> node ids at more than one
   position, <m> positions shared by different node ids.` or `No node ids in
   this layer, so connectivity was not checked.`), missing optional fields,
   and `Street data © OpenStreetMap contributors.`
9. **Download:** GeoJSON FeatureCollection of the current fill with
   properties `{locationId, name, minutes, walkSpeedMph}` and a top-level
   `properties` object `{generated: ISO time, sourceUrl, visibleMinutes,
   walkSpeedMph, shape, crossing}`; filename `walksheds-YYYY-MM-DD.geojson`.
10. **Test hooks:** `.map-area` gets `data-walkshed-state`
    (`idle|running|done|error`, set to `done` only after `whenIdle`),
    `data-walkshed-count` (fill feature count) and `data-walkshed-streets`
    (street feature count or `0`).
11. **Overlay:** `mergeOverlays(walkshedOverlay(fill, streets), locationsOverlay(...))`
    memoized on its inputs.

**Review gate 5:** section 4 plus manual checks: keyboard-only flow (set
source, enter values, build, toggle streets, clear); desktop and 390/320 px
layouts; status announced by a screen reader (`role="status"`). Commit.

---

### Phase 6 — End-to-end checks and documentation

**T6.1 Browser tests with the real local server (Sonnet)**

1. **Goal:** exercise the real worker, loader and server.
2. **Read first:** `tests/browser/locations.spec.ts`, `tests/browser/stubs.ts`,
   `playwright.config.ts`, `tools/featureserver/server-check.mjs` (how it
   starts the server and builds the fixture), `tools/featureserver/README.md`.
3. **Files:** `tests/browser/featureserver-server.ts`,
   `tests/browser/walkshed.spec.ts`.
4. **Contract:**
   - `startFeatureServer(opts?: { extraArgs?: string[] }): Promise<{ layerUrl: string; stop(): Promise<void> }>`:
     builds the fixture into a fresh temp folder with
     `PYTHON -I tools/featureserver/make_fixture.py <dir>/fixture.gpkg`
     (`PYTHON` env, else `python` on Windows, else `python3`), picks a free
     port, starts `gpkg_featureserver.py <gpkg> --port <p> --quiet
     ...extraArgs`, waits until `GET <layerUrl>?f=json` answers, returns the
     Layer 0 address. `stop` kills the process and removes the folder.
   - Seed locations by writing `localStorage['flm-walkshed-index:locations']`
     = `{"version":1,"locations":[...],"nextNumber":N}` before reload, and the
     source by writing `localStorage['flm-walkshed-index:walkshed-source']`
     = `{"version":1,"url":"<layerUrl>"}`.
   - Fixture streets lie in `[-105.000, -104.998] × [40.000, 40.002]` plus one
     far line near `[-108.5, 39.06]`. Use location A `(-104.9993, 40.0007)`,
     location B far `(-108.4995, 39.0605)`, location R rejected
     `(-104.990, 40.010)`.
5. **Tests:**
   1. Build with A → `data-walkshed-state="done"`, `data-walkshed-count="1"`,
      status `Built 1 walkshed(s).`, timing text matches `/^Last build: \d+\.\d s/`.
   2. A + B + R → count 2; status mentions `1 location(s) rejected`; Debug
      table row for R shows `No walkable street within 500 ft`.
   3. Show reachable streets → `data-walkshed-streets` > 0; off → `0`;
      checkbox stays checked after a second build.
   4. Second build without changes → timing contains `streets already loaded`.
   5. Edit A's latitude by 0.0001 (Locations edit form) → `Out of date —
      build again.` visible; delete A → count `0`; Undo → count `1`.
   6. Clear → count `0`, status `Walksheds cleared.`
   7. Server stopped before Build → status contains `could not reach`.
   8. Server started with `--fail-on-request 1 --fail-mode http500` → status
      contains `returned HTTP 500`.
   9. Server started with `--delay-ms 3000`: Build then Cancel → status
      `Build cancelled.`, count `0`.
   10. Prefetch: with the source set and A seeded, wait until the Debug
       squares line reads `0 queued`, then Build → timing contains
       `squares already downloaded` with ready equal to total.
   11. Invalid inputs: minutes `0` → field error text and Build disabled;
       address `http://x/foo` → `LAYER_ADDRESS_ERROR` shown, nothing saved.
   12. Narrow layout: at 390 px the Walkshed section is fully visible by
       scrolling and no control overflows horizontally (compare `scrollWidth`
       to `clientWidth` of `.panel`). Save desktop and 390 px screenshots to
       `data/staging/prototype/walkshed-desktop.png` and
       `walkshed-narrow.png` (ignored folder) for the orchestrator.
6. **Done when:** `pnpm build && pnpm test:browser` passes all existing and
   new tests.
7. **Stop and report if:** the fixture build fails because SQLite lacks the
   R-tree module on the test machine; a browser test needs a production-code
   change.

**T6.2 Documentation (Sonnet)**

Files: `architecture_overview.md`, `DEVELOPER.md`, `docs/validation.md`,
`src/adapters/README.md`, `README.md` (only if it lists features).

- `architecture_overview.md`: update the status line and "Implemented
  structure" (walkshed worker, FeatureServer adapter, square prefetch, domain
  walkshed modules, Turf 7.5.1 dependency, map overlays); add the new
  directories to the code map; under "Where user data travels" state that
  walkshed builds send location-area rectangles to the configured street
  server; link decision 0017.
- `DEVELOPER.md`: a "Walkshed polygons (experimental)" subsection under
  Commands: start the local server (`tools/featureserver/README.md`), `pnpm
  dev`, set the source, Build; `pnpm test:featureserver`; browser tests need
  Python 3.9+ for the walkshed suite.
- `docs/validation.md`: add the new Vitest suites, the browser walkshed suite,
  the server check, and the limits (synthetic and fixture data only; no
  regional accuracy claim; manual comparison by the developer).
- `src/adapters/README.md`: FeatureServer adapter paragraph.
- Done when `pnpm lint` passes and a D20 wording search over the changed docs
  finds nothing.

**T6.3 Final verification (Opus)**

1. All commands: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`,
   `pnpm test:browser`, `pnpm test:featureserver`.
2. With the developer's real street layer (if available in the session):
   1, 10 and 50 locations in Denver; record hardware, browser, cold/warm
   prefetch, total time and its parts, peak worker memory (Chrome task
   manager or `performance.measureUserAgentSpecificMemory` where available).
   If the real layer is not available, record "not run" and why.
3. Manual review: desktop, 390 px, 320 px, keyboard-only, screen-reader
   status announcements; check the map at several zooms.
4. Finish decision 0017's bundle and performance notes; update the plan
   status line; final progress-log entry; hand the branch back. Open a pull
   request only if the user asks.

## 6. Manual acceptance (developer)

1. Start the local server for the statewide compact network on port 8086
   (`tools/featureserver/README.md`).
2. `pnpm dev`, open `http://127.0.0.1:5173/`.
3. Walksheds → Set street source… → paste the Layer 0 address → Save. Expect
   "Layer checked: line layer…".
4. Add locations on the map. Wait a few seconds (background downloads).
5. Build walksheds. Expect one blue polygon per location, the timing line, and
   Debug details. Locations more than 500 ft from any street appear as
   rejected in Debug.
6. Toggle Show reachable streets; move a location (expect "Out of date");
   delete one (its polygon disappears); Clear.
7. For comparisons, Debug → Download walksheds (GeoJSON) and compare against
   other outputs in a desktop GIS.

## 7. Risks and notes for the orchestrator

- **Hosted preview and a local server:** browsers may block an `https://`
  page from calling `http://127.0.0.1`. The server sends the private-network
  permission header; testing uses `pnpm dev`.
- **Windows SQLite R-tree:** the fixture and server need SQLite's R-tree
  module. CI's Windows Python is expected to include it; if the browser suite
  fails there for this reason, report it rather than skipping tests.
- **Style diff cost:** overlays are applied through a full style diff. Keep
  streets off by default and memoize overlays (T5.2 step 4).
- **Hidden budgets later:** turning on hidden budgets changes the displayed
  band slightly because grid scaling follows the largest budget (R18 A vs B).
- **Prefetch and Build overlap:** a background download of a square and a
  Build download of the same square can run at once; harmless duplication,
  as in the reference.
- **Large builds:** no total-area cap. 100 locations at 60 minutes can mean
  thousands of squares; measure before raising any limit.

## 8. Progress log

Append one entry per phase: date, tasks and the model that did each,
send-backs and why, deviations, check results (pass / fail / not run), and
hand-off notes (exact exported names and signatures later phases depend on).

- 2026-12-04 — Plan prepared. Reference code and recorded outputs in
  `reference-code.md`. Local FeatureServer tool copied to
  `tools/featureserver/` with paths adjusted; `node tools/featureserver/server-check.mjs`
  → `PASS — 20/20 checks passed` (Linux, Python 3, SQLite 3.53.1).
  `server-check.mjs` formatted with Biome 2.6.9; `biome check .` exits 0 with
  7 unused-variable warnings in that file (cleared in T1.1). `pnpm` commands
  not run (the preparing container had Node 22; the project requires 24.19).
- 2026-12-04 — Geometry library changed from Turf 6.5.0 to 7.5.1 (developer
  decision). Reference code rewritten to the Turf 7 call forms (`union`,
  `difference`, `intersect` take one FeatureCollection); R18 re-recorded with
  `@turf/turf` 7.5.1 (two identical runs). Against 6.5.0: identical nodes and
  streets in all cases; areas 0.18–0.28 % smaller, of which about 0.22 % is
  the area formula's Earth radius; case A outline symmetric difference
  0.12 % of area, largest offset 7 m. R2 distances unchanged. Added
  `@types/geojson` 7946.0.16 (dev) to T2.1.
- 2026-12-04 — Phase 0 (Opus). Node 24.19.0 and pnpm 11.25.0 installed in a
  tools directory; `pnpm install --frozen-lockfile` passed. Baseline: `pnpm lint`
  pass (exit 0; 7 warnings in `server-check.mjs` plus 4 pre-existing
  `noDescendingSpecificity` warnings in `src/ui/styles.css`, which the plan had
  not counted); `pnpm typecheck` pass; `pnpm test` pass (15 files, 117 tests);
  `pnpm build` pass; `pnpm test:featureserver` equivalent pass (20/20).
  `pnpm test:browser`: 13 passed, 4 skipped, 7 failed. The pinned Playwright
  expects headless shell build 1255; the container's build 1243 was provided
  through `PLAYWRIGHT_BROWSERS_PATH` with a link. The 7 failures
  (`failure.spec.ts` ×5, `network.spec.ts` ×2) need the git-ignored synthetic
  network package under `data/generated/`, which requires the Python 3.12
  pipeline environment (geopandas) not available here; CI builds it. Not a
  code failure; walkshed browser tests must not depend on that package.
- 2026-12-04 — Phase 1, T1.1 (Haiku, high effort). No send-backs. The 7
  warnings were 6 `useOptionalChain` and 1 unused `catch` binding; fixed in
  the forms Biome suggests (failure-message text only can differ). README adds
  short extra notes (keep server open, `pnpm install` first, `py -3` on
  Windows). Review gate: `pnpm test:featureserver` → `PASS — 20/20 checks
  passed`; `pnpm lint` exit 0, 4 warnings, none in `tools/featureserver/`.
  `pnpm typecheck`/`test`/`build` not rerun (no TypeScript or app change).
- 2026-12-04 — Phase 2. T2.1 (Haiku, high effort): eleven `@turf/*` packages
  at exactly 7.5.1 and `@types/geojson` 7946.0.16 (dev); one version of every
  `@turf/*` package (`pnpm why @turf/helpers` → 7.5.1 only); transitive
  `@turf/jsts` 2.7.2 and `jsts` 2.7.1 under `(EDL-1.0 OR EPL-1.0)`; Dependabot
  ignores `@turf/*` majors. Bundle unchanged (nothing imports Turf yet).
  T2.2 (Opus): decision 0017 with licences; index row; `src/domain/README.md`
  paragraph. The bundle-effect line in 0017 is completed after T4.3. Review
  gate: `pnpm install --frozen-lockfile`, `lint` (4 pre-existing CSS
  warnings), `typecheck`, `test` (117) and `build` pass; `test:browser` not
  rerun (no app code change). No send-backs.
- 2026-12-04 — Phase 3. T3.1–T3.4 (Haiku, high effort, in parallel), T3.5–T3.8
  (Sonnet). Send-backs: none; orchestrator fixes: (1) T3.5 added a full
  segment scan for limits above 0.5 km so the card's tie tests (segments
  27 km away) could pass; removed, and the tie tests moved to ±0.0005°
  (about 55 m) so snapping keeps the reference 3×3 cell search only.
  (2) `compose-style.test.ts` typed its empty source explicitly: the GeoJSON
  types now in the program reject a readonly feature array (types only).
  (3) `shape.ts` imports `Sample` from `samples.ts`. Accepted deviations:
  `layer.ts` skips non-line features in conversion (pages are validated
  first); `client.ts` caches failed metadata checks for the debug report and
  refetches after a failure; `foldUnion` keeps the running union if a union
  returns null; `**` replaces `Math.pow(x, 2)` (identical over 10⁶ samples).
  Parity with R18 (Turf 7.5.1): case A 325 vertices, 2,685,477 m², 246 nodes,
  451 streets; B 2,660,048 / 8,847,495 / 10,274,224 m², grid 0.04009442902027576;
  C 2,059,248 m²; E 2,685,249 m², 369 vertices; D identical to A; G, H rejected;
  T no reachable area. All bboxes equal R18. Review gate: `pnpm lint` (4
  pre-existing CSS warnings), `pnpm typecheck` (4 configurations), `pnpm test`
  (277 tests) pass; `pnpm build`/`test:browser` not run (no UI change).
  Hand-off: `computeWalkshed(graph, req)`, `REASON_TEXT`, `fillFeatures(entries,
  flatten)`, `buildGraph(features)`, `SquareStore`, `FeatureServerClient`.
- 2026-12-04 — Phase 4. T4.1 (Sonnet), T4.2 (Sonnet), T4.3 (Opus, by the
  orchestrator). No send-backs. Deviations: the protocol adds a `failed`
  reply (`requestId`/`runId`, error text) for errors thrown outside the
  engine's own handling; the engine reports `streetsMs` as download time and
  `networkMs` as graph-build time (both 0 when reused); foreground squares use
  500 pages and 60 s per request (R13 foreground constants). T4.2: a changed
  source re-plans at once (no debounce); `ready` counts the current source's
  squares only. Bundle check: `src/workers/walkshed.ts` is not yet imported
  by the page (T5.4 wires it), so `pnpm build` output is unchanged from
  Phase 0 (main `index` 434.87 kB / 134.44 kB gzip; `MapView` 1,065.95 kB /
  294.40 kB gzip) and contains no `isobands`. The worker built alone with
  Vite: 583.92 kB minified, 122.93 kB gzip; T5.4 records the emitted worker
  chunk. Review gate: `pnpm lint` (4 pre-existing CSS warnings),
  `pnpm typecheck`, `pnpm test` (283 tests), `pnpm build` pass;
  `test:browser` not run (no UI change). Hand-off:
  `createWalkshedClient(makeWorker?)` → `configure`, `setPoints`,
  `setHidden`, `checkSource`, `build(runId, request)`, `cancel`,
  `display(runId, ids)`, `streets(runId, ids)`, `onEvent`, `dispose`;
  protocol types in `src/application/walkshed/protocol.ts`.
- 2026-12-04 — Phase 5. T5.1 (Haiku), T5.3 (Sonnet), T5.2 and T5.4 (Opus,
  orchestrator). No send-backs. Changes beyond the cards: (1) the Walksheds
  section is a collapsible `<details>` styled like Map options, open on
  desktop and closed on narrow screens (`defaultOpen`), because the expanded
  panel pushed the map to 725 px on a 390 px screen and the existing
  narrow-layout test requires under 500 px; `.panel-options` rules now apply
  to direct children only so the nested Debug summary keeps its own style.
  (2) Existing browser tests scoped two locators that became ambiguous: the
  page-wide `status` role (now also the walkshed status) to `.map-area`, the
  Locations `Clear` button to `.locations`, and the commit line to its own
  text; no expectations changed. (3) The Result column of the debug table
  does not break words. T5.1 also refuses to save an invalid address.
  Bundle: main `index` 452.09 kB / 139.74 kB gzip (+17.2 kB / +5.3 kB for the
  panel, hook, client and layer parsing; no Turf code); worker chunk
  `walkshed-*.js` 414.93 kB / 106.86 kB gzip. Manual checks (headless
  Chromium, fixture server): build with one located and one rejected
  location → 1 fill, rejected reason in Debug, timing line; streets toggle
  draws 3 lines; no horizontal overflow at 390 and 320 px; Tab order source
  button → minutes → speed → Build → Clear → Debug; fill colour and opacity
  as D12 beneath the marker. Style-diff cost with 50 fills: selection to
  second frame 26–79 ms with streets off, 28–77 ms with 766 street lines on.
  Screen-reader announcement not tested (no screen reader here; the status is
  `role="status"`). Review gate: `pnpm lint` (4 pre-existing CSS warnings),
  `typecheck`, `test` (298 tests), `build` pass; `test:browser` 12 shell and
  locations tests pass; the 7 package-dependent failures from Phase 0 remain.
- 2026-12-04 — Phase 6. T6.1 (Sonnet): `tests/browser/featureserver-server.ts`
  and `walkshed.spec.ts`, 12 tests against the real local server on a fresh
  fixture per test; service name `fixture` (from the file name). T6.2
  (Sonnet): overview, developer guide, validation, adapter README and README.
  No send-backs. T6.3 (Opus): `pnpm lint` (4 pre-existing CSS warnings),
  `typecheck`, `test` (298), `build`, `test:featureserver` (20/20) pass;
  `test:browser` 25 passed, 4 skipped, 7 failed — the same 7 that need the
  git-ignored synthetic network package (Phase 0), not walkshed tests.
  Desktop and 390 px screenshots inspected; 320 px checked for overflow in
  the Phase 5 smoke test. Performance with the developer's street layer
  (1/10/50 Denver locations, memory): not run — the statewide layer is not
  available in this environment. Fixture-only figures: one location 1.3–4 s
  cold (worker start, 16–23 squares from the local server), 50 locations
  2.9 s cold. Screen-reader announcement not tested. Next: the developer's
  manual acceptance (section 6) and real-layer timing.
- **Addition — street inspection (debug).** A "Show downloaded streets" layer
  (every loaded street, beneath the reachable streets) and a
  click-to-inspect details card for streets in either layer, plus an object-id
  field in Debug as the keyboard route. The worker answers `downloaded` and
  `inspect` requests for the last run only; `describeStreet` in
  `src/domain/walkshed/inspect.ts` reports attributes, length, end nodes
  (segment count, unjoined nodes within 1 m), download squares, and per
  location the end minutes and reached / partly / beyond the walk time / not
  connected. The card stays in place for text selection and copies as JSON.
  Results are unchanged; reachable-street lines now carry `fsId`.
- **Change — street layer drawing.** Reachable and downloaded streets moved
  from beneath the first basemap label to above the whole basemap, each with a
  white casing (reachable 2 px green, downloaded 1.5 px violet `#7c3aed`).
  Basemap road lines placed after early label layers were painting over them.
  Supersedes the D12/D14 placement and width for street lines.
