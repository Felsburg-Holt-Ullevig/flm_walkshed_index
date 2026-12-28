# Shared validation policy

Purpose: Sets the verification policy and the evidence each kind of change needs.
Status: Current
Read when: Choosing checks for a change, writing a verification report, or reviewing benchmark or acceptance evidence.

## Checks available now

| Command | What it checks |
|---|---|
| `pnpm docs:check` | Markdown headers, relative links and anchors, the [documentation index](README.md), decision records and their index, and the design briefs index. With `DOCS_CHECK_BASE` set to a Git ref, it also fails if an accepted decision record changed beyond its Status and Date lines, or if requirement IDs were removed or reordered. |
| `pnpm lint` | Biome formatting and lint, including the recommended accessibility rules and the `src/domain/` import restriction |
| `pnpm typecheck` | TypeScript under four configurations (browser app, build tooling, domain modules and tests), without emitting files |
| `pnpm build` | The same typecheck, then the static build |
| `pnpm build:browser-test` | The same typecheck, then a static build without the default public pedestrian-network layer, for the browser tests |
| `pnpm schema:check` | The generated package contract types match the schema |
| `pnpm test` | The Vitest suite |
| `pnpm test:browser` | The Playwright Chromium suite against the built application. Run `pnpm build:browser-test` first: a `pnpm build` points at the live ArcGIS Online pedestrian layer, which the tests block. If Chromium is missing, run `pnpm exec playwright install chromium`. |
| `pnpm test:dev-search` | Chromium against the Vite dev server with stubbed basemap and geocoding services. Covers remote suggestions and local search fallback. |
| `python -m pytest pipeline/tests pipeline/tools/tests -q` | The offline pipeline suites. Use the locked Windows environment's Python; see [the environment guide](../pipeline/environment-win-py312.md). |

CI runs these on pull requests; see "Automated checks and deployment" in [`DEVELOPER.md`](../DEVELOPER.md).

## Before pushing

Run the checks that apply to the whole change being pushed, in this order. They match the **Verify foundation**, **Verify web in Chromium**, and conditional **Verify offline pipeline** jobs.

| Change | Commands |
|---|---|
| Any change | `pnpm lint`; `pnpm docs:check`. When the pull request base is known, set `DOCS_CHECK_BASE` to the up-to-date base ref (for example `DOCS_CHECK_BASE=origin/main pnpm docs:check`), as pull request CI does. |
| Application, map, configuration or dependencies | `pnpm schema:check`; `pnpm test`; `pnpm build` (includes the typecheck); then `pnpm build:browser-test` and `pnpm test:browser`. The browser-test build replaces `dist/`, so run it after `pnpm build`. If Chromium is missing, run `pnpm exec playwright install chromium` first. |
| Synthetic network fixture | The browser suite reads it. Generate it if missing with `python pipeline/tools/package_network.py build-synthetic --release-id synthetic-f01-task52-20261104-e`, and rebuild it before the browser suite for pipeline, network-package or schema changes. |
| Pipeline, network package or schema | Also `python -m pytest pipeline/tests pipeline/tools/tests -q` in the locked Windows Python environment. |
| Interface | Also inspect the running app at desktop width and at 390 and 320 CSS pixels, and check keyboard access to the changed controls. Report the widths and what was checked. |
| Documentation only | `pnpm docs:check`, with `DOCS_CHECK_BASE` as above. |

## Verification by change

| Change | Required evidence |
|---|---|
| Documentation | `pnpm docs:check`; proofreading; accuracy against sources; consistency with policy and architecture |
| TypeScript/configuration | Lint; typecheck; production build for app, configuration or dependency changes |
| UI/map | Typecheck and build; inspection of the running app at desktop and narrow widths (report the widths and what was checked); keyboard behavior; browser tests for the changed behavior |
| Calculations | Focused unit fixtures; reviewed numerical differences; method version; approved baseline |
| Data/pipeline/schema | Source inventory; package validation; pipeline tests; compatibility with the real app loader; benchmark comparison |
| Offline KML/KMZ inspection | Synthetic pipeline tests; independent XML, evidence, hash and count checks; loading, folder toggles and selection in Google Earth, recorded separately as manual evidence |
| Storage/session/worker | Contract tests; real browser round-trip, reload, failure or job-ordering tests |
| Deployment | The exact built artifact; base and subdirectory paths; host and data access; output checks; release identity and rollback |

## Test tooling

- Vitest runs unit and integration tests. Playwright runs browser tests ([decision 0006](decisions/0006-test-tooling-introduced-with-the-first-testable-behavior.md)). Pytest runs the offline pipeline tests.
- Pure analytical tests and pinned deterministic fixtures run in ordinary CI.
- CI uses synthetic fixtures only. Statewide files stay out of CI.
- Live external-service checks run outside the required CI checks. Their failures report service availability, not application regressions.

Limits of the browser tests:

- They block the basemap service worker so the local stand-ins are used. The exception, `tests/browser/basemap-usage.spec.ts`, checks the traffic counts in Developer Settings. Caching itself has no automated test.
- `tests/browser/live-basemap.spec.ts` contacts the real services only when `FLM_LIVE_SERVICES=1`.
- They do not establish WCAG conformance, behavior in other browser engines, or performance on the CDOT host.

[Validation records](validation-records.md#reconciled-workspace-test-coverage-december-17-2026) list what each suite covers.

## Analytical benchmark governance

- Expected ("golden") values preserve an accepted output. They do not show that the method is correct.
- An authoritative benchmark records its inputs and settings, method and source versions, tool and version, reference outputs, tolerances, reviewer and approval date. Someone independent of the implementation reviews the reference outputs.
- When a benchmark fails, say which cause applies: a regression, an approved method or data change, environment variation, or a wrong reference.
- Agents may propose a new baseline but may not approve it. Keep the previous expected values until the methodology or data owner approves the replacement.

### Reference benchmarks without a reference model

No reference model exists (see [methodology](methodology.md)). References come from:

- hand-calculated tiny networks;
- an independent reproduction of sample walksheds in desktop GIS or a separate Python workflow, built apart from the application code, covering urban, suburban-with-barriers, rural and near-data-boundary origins;
- expert review of the resulting maps.

### Property checks

Add these once routing exists:

- A larger time budget never reduces reachability for a fixed network and cost model.
- Station order does not change ID-associated results.
- A duplicate station does not increase unique-coverage totals.
- A partitioned network and the unpartitioned network give the same reachable set within tolerance.
- A cancelled or outdated job never replaces a newer result or appears as a zero score.

### Geometry comparison

- Compare reachable edges and costs separately from polygons and downstream metrics.
- Compare polygons by validity, area, symmetric difference and coverage of critical points.
- Never use screenshots, total area alone or vertex order as the primary test.
- Candidate cases: disconnected networks, bridges versus at-grade crossings, out-of-coverage origins, partition boundaries, partial edges, holes and barriers, overlap, suppressed or missing values, ties, and zero denominators.

### Test real implementations

Exercise the real data loader and the real worker, not only in-memory stand-ins. Check that the worker and direct calculations agree for identical inputs.

## Browsers and accessibility

- Test on the agreed browser list, with real Microsoft Edge where relevant.
- The conformance target is in requirement R-09 (WCAG 2.1 AA minimum, 2.2 AA target; see [requirements](requirements.md)).
- Check keyboard-only operation, focus visibility, status announcements, contrast and cues that do not rely on colour.
- Review PDF output for tags, reading order and table structure.
- Keep accessible result tables and keyboard alternatives in scope for map interaction.
- Automated checks alone do not establish conformance.

## Input robustness

- Bound file size and decompressed archive size.
- Reject or report duplicate IDs and unsupported geometry.
- Handle coordinate-system declarations explicitly.
- Neutralize spreadsheet-formula-like values in CSV exports.
- A failed import leaves current work unchanged.

## Performance evidence

- Measure 1 and 10 stations, with 50 as a stress case.
- Record hardware, browser, cold or warm cache, downloaded bytes, peak memory and time to results.
- A CI timing on one runner is not a capacity claim.

## Human acceptance and closeout

Before client acceptance, agree the supported browsers, dataset and input limits, performance thresholds, accessibility version and level, and the PDF review process.

Release requirements are in "Deployment, recovery, and handoff" in [`DEVELOPER.md`](../DEVELOPER.md). CI publishes only the development preview, not a release.

## Records

[Validation records](validation-records.md) hold the checks run for past tasks, features and dated reviews. They are evidence, not policy, except for these standing rules:

- Accepted experimental routing references: [the acceptance manifest](../pipeline/fixtures/routing-reference-acceptance-v1.json) fixes the hand-calculated metric cases, tolerances, 10-minute diagnostic budget, source-node test origin and 100-foot edge-origin experiment. The test loader rejects changed bytes. See [Accepted experimental routing references](validation-records.md#accepted-experimental-routing-references).
- Frozen graph policy review: preserve the original pedestrian policy 0.2 artifacts and their identities. The revised 0.3 counts are an accepted experimental outcome, not a replacement benchmark. See [Frozen graph policy review](validation-records.md#frozen-graph-policy-review).
- Experimental browser walkshed checks: expected values for the pure walkshed modules are recorded outputs of the geometry package at its pinned version. A version change requires re-recording with approval. See [Experimental browser walkshed checks](validation-records.md#experimental-browser-walkshed-checks).
- The [Larimer build guide](../pipeline/larimer-compact.md) describes the local GeoPackage checks and the status of walkshed and hosting validation.
