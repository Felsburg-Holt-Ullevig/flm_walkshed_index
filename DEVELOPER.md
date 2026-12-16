# Developer and reviewer guide

## What exists today

The repository has a React/TypeScript/Vite prototype, shared contribution guidance, lint, typecheck, and build checks, and a CI workflow that deploys a development preview. It now includes an experimental validated network-package loader and source-node reachability harness. See [local browser review](pipeline/browser-network-review.md) for setup, literal results and limitations. The [architecture overview](architecture_overview.md) describes the boundary between implemented structure and planned capabilities, and [requirements](docs/requirements.md) lists what the finished application must do.

The source repository is [Felsburg-Holt-Ullevig/flm_walkshed_index](https://github.com/Felsburg-Holt-Ullevig/flm_walkshed_index). `main` is the integration branch. Changes are reviewed on feature branches before merging. A GitHub source page or a green check is not a deployed website.

## Setup

Use Node 24.19.0 from `.node-version` for CI parity and pnpm 11.25.0. `package.json` permits Node >=24.19.0 <25 and pnpm >=11.25.0 <12; `engineStrict` rejects versions outside those ranges.

**Windows**

1. Clone the repository **outside OneDrive** (for example `C:\dev\flm_walkshed_index`); synchronized folders can lock or corrupt `node_modules`.
2. Install Node 24.19.0 with the Windows installer from `https://nodejs.org/dist/v24.19.0/` (file `node-v24.19.0-x64.msi`).
3. In a new terminal, run `npm install -g pnpm@11.25.0`.
4. Check that `node --version` prints `v24.19.0` and `pnpm --version` prints `11.25.0`.

**macOS/Linux**

Use a Node version manager to install 24.19.0 (for example `fnm install 24.19.0`, which reads `.node-version`), then run `npm install -g pnpm@11.25.0`.

**Cloud agent containers**

Containers may ship another Node version. The install fails with an engine error until a supported Node 24 version is on `PATH`.

Node is pinned in `.node-version` and enforced by `engineStrict` in `pnpm-workspace.yaml`; pnpm is pinned by `packageManager` in `package.json`. Dependency versions are saved exactly (`saveExact`) and `pnpm-lock.yaml` is committed. Do not introduce a second lockfile. A normal clone needs no credentials for installation of the public packages selected here.

Keep machine-specific paths in local notes rather than shared commands. Avoid concurrent edits to one checkout.

## Commands

Run these from the repository root.

| Command | Expected result |
|---|---|
| `pnpm install --frozen-lockfile` | Installs the exact dependency graph from the lockfile |
| `pnpm dev` | Serves the development page at `http://127.0.0.1:5173/` until stopped |
| `pnpm lint` | Reports formatting and lint problems, if any |
| `pnpm format` | Applies automatic formatting and safe lint fixes |
| `pnpm typecheck` | Reports TypeScript errors, if any, without emitting files |
| `pnpm build` | Runs typechecking and creates `dist/` static assets |
| `pnpm preview` | Serves the built page at `http://127.0.0.1:4173/` until stopped |

The page opens the map application shell. Add `?view=network-review` to the address for the experimental network-review harness. `?basemap=` selects a basemap style (`walking` (default), `muted`, `standard`, `dark`, `contrast`, `minimal`, `walking`, `tinted`, `images` or `none`) and `?labels=original` turns off the walkshed label preset. The page has no basemap-style control, so a style is chosen only by editing the address; the label option in the panel keeps `labels=` in the address.

The default basemap loads from the State of Colorado OIT service at `ti-cooit.img.arcgis.com`; the alternate image basemap loads from `gis.colorado.gov`. `VITE_OIT_VECTOR_BASEMAP_URL` and `VITE_OIT_RASTER_BASEMAP_URL` replace those service addresses at build time. They hold public addresses only, never credentials. See [decision 0014](docs/decisions/0014-map-renderer-and-provisional-basemap.md) and [decision 0015](docs/decisions/0015-basemap-styles-labels-and-caching.md).

Production builds register a service worker (`public/sw.js`) that caches basemap responses; development (`pnpm dev`) does not. To clear it, use the browser's site-data controls, or change `CACHE_NAME` in `sw.js`. `node scripts/build-place-labels.mjs` rebuilds `public/data/place-labels.geojson` from public Census and USGS services and OpenStreetMap (set `OVERPASS_URL` to use another Overpass API instance); see `public/data/README.md`.

`pnpm test:browser` serves the built `dist/` folder, so run `pnpm build` first. Its map shell checks replace the state services with local stand-ins. To check the real services, run `pnpm build`, then set `FLM_LIVE_SERVICES=1` and run `pnpm test:browser tests/browser/live-basemap.spec.ts`. The live check reports whether each basemap loaded, the time taken and the hosts contacted; a failure there describes service availability, not an application regression.

Both servers bind to the local computer and use fixed ports. If a port is occupied, identify the process instead of stopping an unrelated service. Opening `index.html` directly from disk is not the application workflow; Vite serves the TypeScript entry point.

### Test station examples

In the local app or public preview, open **Add Stations**, choose the Denver, Steamboat
Springs, or Granby example below the station entry buttons, and select
**Add Test Stations**.
Loading an example replaces previously loaded example stations as one undoable edit,
while preserving custom stations. Loading Colorado Boulevard sets the walk time to five minutes.
Loading Steamboat Springs or Granby sets it to ten minutes. The examples contain placeholder locations,
not saved projects or approved analytical results. The Denver example
uses half-mile samples from East 6th Avenue along the [Denver street centerline](https://services-nocdn.arcgis.com/V6ZHFr6zdgNZuVG0/ArcGIS/rest/services/Denver_Streets_Centerline/FeatureServer/0).
The Steamboat example uses points near [8th Street and Lincoln Avenue](https://www.steamboatsprings.net/DocumentCenter/View/19425/Downtown-Plan-adopted-422019#page=19)
and [Safeway on US-40](https://local.safeway.com/safeway/co/steamboat-springs/37500-us-40.html).
The Granby example uses four coordinates supplied for testing.

### Walkshed polygons (experimental)

To load a local network automatically with `pnpm dev`, set `FLM_LOCAL_NETWORK_GPKG`
in the ignored `.env.development.local` file to the path of a compatible street
GeoPackage. If needed, set `FLM_LOCAL_NETWORK_PYTHON` to the Python executable.
The app starts a read-only service on loopback port 8086 and selects its first
line layer on startup, including in browsers with an older saved source.
Developer Settings in the sidebar can select another source for the current tab. Restart
`pnpm dev` after changing these settings.
The GeoPackage path and default apply to local development only.

The **Create Walksheds** tab opens **Configure Walksheds**, which builds experimental polygons around the locations from a street layer served as an ArcGIS FeatureServer ([decision 0017](docs/decisions/0017-experimental-browser-walkshed-polygons.md)). The **Add Stations** and **Run Index Analysis** tabs switch to Station Inputs and Index Analysis. The default walk time is 10 minutes for a new project or when resetting defaults. Left and Right Arrow keys move between tabs, and Home and End select the first and last tabs. To try it with a local file:

1. Start the local server for a street GeoPackage by following [`tools/featureserver/README.md`](tools/featureserver/README.md). Keep it running.
2. Run `pnpm dev` and open `http://127.0.0.1:5173/`.
3. Add stations, then expand **Developer Settings** at the bottom of the sidebar, choose **Set Street Source…**, paste the layer address ending in `/FeatureServer/0` and save.
4. Open **Configure Walksheds**, choose the walk time and speed (under Advanced settings), then select **Create Walksheds**. Changed inputs mark results out of date until the next Build.

`pnpm test:featureserver` runs the 20 checks of the local server (Node and Python 3.9 or newer). The browser walkshed suite, `tests/browser/walkshed.spec.ts`, starts the real Python local server on a synthetic fixture, so `pnpm test:browser` needs Python 3.9 or newer with SQLite built with the R-tree module; run `pnpm build` first as for the other browser tests. Results are experimental and not authoritative.

## Roles and review

- The project lead (`caseywalrath`) reviews all changes.
- Contributions from other developers require the lead's approval.
- The lead's own pull requests, including those opened by agents under the lead's account, merge after CI passes.
- Agents never merge.

Two repository rulesets on `main` implement this:

- **main â€“ safety and CI** (no bypass): changes reach `main` only through a pull request; the `Verify foundation` check must pass with an up-to-date branch; conversations must be resolved; force pushes and branch deletion are blocked.
- **main â€“ review**: one approval and code-owner review are required. Repository admins may bypass this ruleset on pull requests only, which lets the lead merge their own PRs after CI passes.

`.github/CODEOWNERS` requests the lead's review on every change. Methodology acceptance requires the designated reviewers' approval (see [methodology](docs/methodology.md)). Independent technical/GIS review is appropriate for major analytical boundaries and release readiness.

## Commit identity

Use your GitHub noreply address. Project lead: `Casey Walrath <256605663+caseywalrath@users.noreply.github.com>`. Other contributors: find yours under GitHub **Settings â†’ Emails**.

## Requesting and reviewing changes

Tasks are GitHub issues created with the [task template](.github/ISSUE_TEMPLATE/task.yml): the user outcome, scope, representative input and expected result, requirement IDs, and who accepts it. Keep numerical methodology questions explicit.

Use a descriptive branch, implement the bounded task, run relevant checks, and open a PR that says `Closes #N`. The PR should provide:

- a plain-language explanation of the change;
- a local or approved hosted preview, or screenshots for visible changes;
- numerical before/after examples when calculations change;
- check results, limitations, and data/method version changes;
- recovery or rollback information when saved data or deployment changes.

Review whether you can complete the intended workflow and whether the reported examples match expectations.

Write public change descriptions and comments in neutral technical language: explain the change, rationale, verification, and limitations. Keep conversational history and unnecessary personnel/process details out of the record.

## Automated checks and deployment

The single `CI` workflow runs for PRs, pushes to `main`, and manual dispatch. On PRs it verifies schemas, unit tests, lint, typechecking and build (`Verify foundation`), plus the locked Windows pipeline suites, synthetic package builds and Chromium checks (`Verify offline pipeline`). On `main`, it then deploys the verified build to GitHub Pages (`Deploy GitHub Pages`); a failed verification prevents deployment. Neither job claims GIS accuracy, accessibility conformance, or test coverage. See [validation](docs/validation.md).

Pages must have **Settings â†’ Pages â†’ Build and deployment â†’ Source** set to **GitHub Actions**. After a deployment, GitHub reports the site URL in the Actions run and the `github-pages` environment. The build uses relative asset paths, so the same output works at the Pages project URL and in a subdirectory. The page footer shows the short commit identifier of the deployed build. Pages hosts the current scaffold as a public development preview; it is not a CDOT environment.

Dependabot proposes monthly, grouped updates for application and Actions dependencies. `@types/node` major versions are ignored because they follow `.node-version`. Review and test updates; there is no automatic merge or deployment.

## Where files belong

- `src/ui/`: presentation and interaction.
- `src/domain/`: authoritative, independently testable calculations when introduced.
- `src/adapters/`: validated external data/service/storage boundaries when introduced.
- `pipeline/`: offline preparation, separately executable from the public app.
- `data/`: small reviewed fixtures/catalog metadata; full raw, staging, and generated packages are ignored.
- `docs/`: public-safe engineering guidance. The local planning packet is ignored pending separate publication review.
- `public/`: intentionally public static assets copied into the website build. Do not place contracts, credentials, or internal notes there.

There are no production credentials, remote data releases, or hosted sessions in the foundation. Do not use frontend environment variables for publishing secrets. An ignored local file can still leak a value if application code bundles it.

## Deployment, recovery, and handoff

For a future release, identify the source commit, locked dependency graph, app artifact, configuration, data release IDs, method version, and validation evidence. Promote a tested artifact through the approved staging process. Retain the previous compatible app/data combination and verify a rollback procedure before public release. Confirm the production host's asset paths and behavior before release. Record actual URLs and CDOT maintenance owners once approved.

To recover from an application change, use the prior approved source/release through the normal review process. Preserve unrelated local work and avoid history rewrites. Raw inputs require an approved external source/backup location; Git ignore rules are not backups. Session migration and data-package recovery procedures will be specified when those features exist.

## Open decisions

Open decisions are tracked as GitHub issues labeled `decision`.

## Stage-one workspace preview

The default map starts statewide. Add stations using **Add on Map**,
**Upload File**, or a search result's **Add Station Here** action. Station
coordinates are WGS 84 decimal degrees. Choose **Move**, move the marker or click
the map, then **Save move**; **Cancel move** or Escape discards the draft. Coordinate
editing is the keyboard alternative. **Clear All Stops** clears stops and analysis results immediately. Use **Undo** below it to restore them.

The sidebar and Walkshed summary have focusable separators. Arrow keys resize;
Home/End select their limits. Panels also support pointer resizing and collapse.
**Layers** controls the basemap, stations, walksheds, pedestrian network and label preset.

Save projects through **Project > Save** and restore them with **Project > Open**.
The first walkshed and sample index runs require explicit actions. Subsequent changes
refresh previously run stages automatically, including for older projects saved with
automatic updates disabled. The
street-source URL remains a separate browser-local preference. Geometry is
experimental; GeoJSON download is disabled while processing, stale or moving a
station. Source metadata, debug street layers and inspection remain available
under **Sidebar > Developer Settings**. Production service approval is unchanged.

### Local search

With the local pedestrian network configured, run
`python tools/featureserver/build_intersections.py <path-to-gpkg>` from the
repository root whenever the network changes. The script reads the compact
EPSG:4326 pedestrian layer and groups pairs of named streets at shared nodes.
It writes ignored JSON files under data/generated/prototype/intersections.
Search with two street names separated by an ampersand. Coverage depends on
named network edges and shared nodes. Grade-separated crossings without a
shared node are excluded. Nearby nodes with the same street pair may be grouped.
The network attribution and redistribution limits apply to this derived index.

For an authorized local address list, data/generated/prototype/addresses.json
accepts an array of [full address, longitude, latitude] rows in WGS 84 decimal
degrees. Use the development server on loopback only. No external geocoding
service is enabled. Search results require **Add Station Here** to create a station.

### Pedestrian network layer

With a street source connected, **Layers > Pedestrian network** is checked by
default. After generation, street lines are visible at the fitted station extent
and other zoom levels, clipped to walkshed boundaries plus a 1,000-foot context
margin. No network is drawn before generation or after clearing walksheds.
Separate station areas are queried independently so wider views do not download
the gaps between them. Below Create Walksheds, the solid status bar starts
immediately with generation and shows only
Developing pedestrian network, then Walkshed pedestrian network ready. The
developing stage includes worker processing, retrieval and clipped map geometry preparation;
its indicator flows fully out on the right and re-enters from the left.
Once ready, the bar is removed and only the ready message remains.
Manual pan/zoom/fit navigation also dismisses an unfinished initial bar without
stopping retrieval or showing the ready message before data actually arrives.
Panning and zooming load additional streets silently after that first success;
only a new generation or source can start the initial indicator again.
The bar has no counts or extra details; numeric worker progress is limited to
developer diagnostics. Errors and empty views remain distinct
map notices. Panning/zooming loads and caches the visible portion of that bounded source network independently
of walkshed calculations. Turning the layer off leaves analysis and existing
polygons intact. If display retrieval fails, use **Retry network layer**; a display
failure does not block analysis. A dense view may require zooming in further.
The reachable/downloaded debug layers remain separate under Sidebar > Developer Settings.
See decision 0023 for provisional display safeguards and limitations.

## Separate team-review snapshots

A team-review snapshot may be published separately with Sites while its source
remains on a GitHub feature branch. This leaves the main-only GitHub Pages
workflow and environment protections unchanged. Build with the full source
commit in `GITHUB_SHA` so Help identifies the reviewed version. The static build
excludes developer-local GeoPackage paths and the loopback street service.
Without a configured public street source, geometry and index review use the
explicitly labeled illustrative concept behavior.

Hosting preparation and deployable archives belong under ignored `output/`.
Keep the source commit, hosted URL and verification results in the review record.
A later source push does not update this separate snapshot automatically;
rebuild and publish a new version to update it. Roll back by republishing the
previous saved version. Main integration still requires human review and merge.

The December 10, 2026 team-review snapshot is available at
[the public concept preview](https://flm-walkshed-team-preview-20261210.fhu-ai-team-8037.chatgpt.site).
Help displays the exact deployed source commit. Its source branch is
`codex/team-preview-2026-12-10`.


### Shared pedestrian network

Production builds of this prototype default to the [Colorado compact pedestrian
network on ArcGIS Online](https://services1.arcgis.com/bH0ZyWM4JffCJ4P5/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0).
Set `FLM_PUBLIC_NETWORK_URL` at build time to use another HTTPS FeatureServer
layer, such as the [Sites-hosted network](tools/network-host/README.md).
Saved explicit browser source preferences still take precedence; use Help >
Developer Settings > Set Street Source to replace an old local address.
Network geometry remains experimental and index values remain illustrative.
