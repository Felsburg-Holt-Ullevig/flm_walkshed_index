# Shared validation policy

Purpose: Sets the verification policy and the evidence each kind of change needs.
Status: Current
Read when: Choosing checks for a change, writing a verification report, or reviewing benchmark or acceptance evidence.

The [Larimer build guide](../pipeline/larimer-compact.md) describes local
GeoPackage checks and the status of walkshed and hosting validation.

This is the verification policy for all agents. Tool-specific instruction files must not weaken or duplicate it.

## Checks available now

- `pnpm docs:check` checks Markdown conventions: document headers, relative links and anchors, the [documentation index](README.md), decision records and their index, and the design briefs index. With `DOCS_CHECK_BASE` set to a Git ref, it also checks that accepted decision records changed only their Status and Date lines and that requirement IDs were not removed or reordered. CI runs it in **Verify foundation** against the pull request's base branch.
- `pnpm lint` runs Biome formatting and lint checks, including recommended accessibility rules and a rule preventing `src/domain/` from importing React, UI, adapters, application, or worker modules.
- `pnpm typecheck` runs TypeScript under four configurations (browser app, build tooling, domain modules, and tests) without emitting files.
- `pnpm build` performs the same typecheck and creates the static build.
- pnpm schema:check verifies that the generated package contract types match the schema.
- pnpm test runs the Vitest suite.
- pnpm test:browser runs the Playwright Chromium suite against the built application. Run pnpm build first and install Chromium with pnpm exec playwright install chromium if needed.
- GitHub Actions runs lint, schema checks, unit tests, and the build in **Verify foundation**. **Verify offline pipeline** runs the locked Python suites and tests the built application in Chromium with synthetic fixtures.

For UI changes, inspect the running application at desktop and narrow widths and exercise keyboard interactions alongside the automated checks.

## Test tooling

The isolated offline Python package uses pytest for configuration, source validation, GIS I/O, source-network GeoPackage round-trips, and worker/report failure tests. Run `.venv/Scripts/python.exe -m pytest pipeline/tests` locally on the supported Windows environment. Keep statewide files out of CI; use synthetic fixtures. This scoped addition does not replace the frontend policy below. The current GitHub workflow runs the locked Python suites and synthetic package checks.

The project uses Vitest for unit and integration tests and Playwright for browser tests (see [decision 0006](decisions/0006-test-tooling-introduced-with-the-first-testable-behavior.md)). Pure analytical tests and pinned deterministic integration fixtures run in ordinary CI. Live external-service checks run separately from the required CI checks and report service availability separately from application regressions.

Map shell checks: Vitest covers the OIT vector style adapter (URL resolution, ID prefixing, label offsets, local font substitution, early style requests, rejected inputs, fetch failures and cancellation), style composition (overlay order and persistence across basemaps), the style variants and colour conversion, the walkshed label preset, and the place-label file (points inside Colorado, a style for every place type, city labels near their centres, OpenStreetMap-sourced neighbourhoods without historic districts or repeats). `tests/browser/shell.spec.ts` replaces the state services with local stand-ins and checks basemap loading, switching styles and labels and restoring them from the address, unavailable and partly failed basemaps, switching to the alternates, loading from a subdirectory, keyboard use of the analysis steps, Help and Map Layers, reflow at 390 and 320 CSS pixels, the desktop breakpoint at 768 CSS pixels, saved-point framing, map zoom, layer visibility, and forced-colors control boundaries. The workspace browser suites cover coordinate entry and editing, in-row renaming, the six-row Points list, point file uploads and the CSV template, project save and open, sidebar and Results drawer resizing, walkshed freshness, and Clear All with undo. The coordinate, point bounds and map message unit suites cover their pure validation and selection rules. Browser tests block the basemap service worker so the stand-ins are not bypassed, except `tests/browser/basemap-usage.spec.ts`, which allows it against the production preview and checks that Developer Settings reports basemap requests and bytes counted by it. Its caching behaviour has no automated test. `tests/browser/live-basemap.spec.ts` contacts the real services only when `FLM_LIVE_SERVICES=1`. These checks do not establish WCAG conformance, other browser engines or performance on the CDOT host.

## Verification by change

| Change | Required evidence |
|---|---|
| Documentation | `pnpm docs:check`; proofreading, source accuracy, policy/architecture consistency |
| TypeScript/configuration | Lint; typecheck; production build for app/config/dependency changes |
| UI/map | Typecheck/build, actual desktop/narrow visual inspection, keyboard behavior, relevant browser regressions as introduced |
| Calculations | Focused independent/unit fixtures, reviewed numerical differences, method version and approved baseline |
| Data/pipeline/schema | Source inventory, package validation, pipeline tests, real app-loader compatibility, benchmark comparison |
| Offline KML/KMZ inspection | Synthetic pipeline tests; independent XML/evidence/hash/count checks; actual Google Earth UI loading, folder toggles and selection recorded separately as manual evidence |
| Storage/session/worker | Contract tests and real browser round-trip/reload/failure or job-ordering tests |
| Deployment | Exact built artifact, base/subdirectory paths, host/data access, output checks, release identity and rollback |

Add meaningful tests with the first nontrivial behavior, using repository scripts verified for the chosen tools.

## Analytical benchmark governance

Golden expectations preserve an accepted output; they do not independently establish that the method is correct. An authoritative fixture needs approved method/source versions, inputs/settings, independently reviewed reference outputs, tolerances, reviewer, and approval date.

On failure, explain whether the cause is a regression, approved method/data change, environment variability, or invalid reference. Agents may propose a baseline change but may not approve it themselves. Preserve prior expectations and obtain the designated methodology/data owner's approval before replacing them.

### Reference benchmarks without a reference model

No reference model exists (see [methodology](methodology.md)), so references come from:

- Hand-calculated tiny networks.
- An independent reproduction of sample walksheds with a desktop GIS or a separate Python workflow. It is built separately from the application code and covers urban, suburban-with-barriers, rural, and near-data-boundary origins.
- Expert review of the resulting maps.

For each benchmark, record inputs, tool and version, settings, outputs, tolerances, reviewer, and approval date.

### Property checks

Include these once routing exists:

- A larger time budget never reduces reachability under a fixed network and cost model.
- Station order does not change ID-associated results.
- A duplicate station does not increase unique-coverage totals.
- A partitioned network and the unpartitioned network give the same reachable set within tolerance.
- A cancelled or outdated job never replaces a newer result or appears as a zero score.

### Geometry comparison

- Compare reachable edges and costs separately from polygons and downstream metrics.
- Compare polygons by validity, area, symmetric difference, and coverage of critical points.
- Never use screenshots, total area alone, or vertex order as the primary test.

Candidate GIS cases include disconnected networks, bridges versus at-grade crossings, out-of-coverage origins, partition boundaries, partial edges, holes/barriers, overlap, suppressed/missing values, ties, and zero denominators.

### Test real implementations

Exercise the real data loader and the real worker, not only in-memory stand-ins. Check that worker and direct calculations agree for identical inputs.

## Browsers and accessibility

- Test on the agreed browser list, with real Microsoft Edge where relevant.
- The conformance target is in requirement R-09 (WCAG 2.1 AA minimum, 2.2 AA target; see [requirements](requirements.md)).
- Check keyboard-only operation, focus visibility, status announcements, contrast, and noncolor cues.
- Review PDF output for tags, reading order, and table structure.
- Keep accessible result tables and keyboard alternatives in scope when map interaction is implemented.
- Automated checks alone do not establish conformance.

## Input robustness

- Bound file size and decompressed archive size.
- Reject or report duplicate IDs and unsupported geometry.
- Handle coordinate-system declarations explicitly.
- Neutralize spreadsheet-formula-like values in CSV exports.
- A failed import leaves current work unchanged.

## Performance evidence

- Measure 1 and 10 stations, with 50 as a stress case.
- Record hardware, browser, cold or warm cache, downloaded bytes, peak memory, and time to results.
- A CI timing on one runner is not a capacity claim.

## Data source acceptance

Before a data source is adopted beyond a prototype, record its license, attribution requirements, and any share-alike obligations that affect published data releases (for example, the ODbL for OpenStreetMap-derived data).

## Human acceptance and closeout

Report exact commands and outcomes as pass, fail, or not run. For visual changes, report viewport widths and what was inspected. Preserve relevant failures and limitations rather than treating an unavailable check as success.

Before client acceptance, agree supported browsers, dataset/input limits, performance thresholds, accessibility version/level, and the PDF review process.

A release needs the source commit, artifact and data identities, check results, known limitations, and an approved staging/production/rollback process. The foundation workflow publishes only the development preview, not a release.

## Records

Checks recorded for individual tasks, features and dated reviews are in [validation records](validation-records.md). They are evidence, not policy, except for the standing rules summarized here.

- Accepted experimental routing references: the hand-calculated metric cases, tolerances, 10-minute diagnostic budget, source-node test origin and 100-foot edge-origin experiment are fixed by [the acceptance manifest](../pipeline/fixtures/routing-reference-acceptance-v1.json), and the test loader rejects changed bytes. See [Accepted experimental routing references](validation-records.md#accepted-experimental-routing-references).
- Frozen graph policy review: preserve the original pedestrian policy 0.2 artifacts and their identities; revised 0.3 counts are an accepted experimental outcome, not a replacement benchmark. See [Frozen graph policy review](validation-records.md#frozen-graph-policy-review).
- Experimental browser walkshed checks: expected values for the pure walkshed modules are recorded outputs of the geometry package at its pinned version, and a version change requires re-recording with approval. See [Experimental browser walkshed checks](validation-records.md#experimental-browser-walkshed-checks).

See [validation records](validation-records.md) for task and review evidence.
