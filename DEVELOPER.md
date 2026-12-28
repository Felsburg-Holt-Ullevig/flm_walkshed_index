# Developer and reviewer guide

Purpose: Describes repository setup, commands, roles, review, commit identity and automated checks for developers and reviewers.
Status: Current
Read when: Setting up the toolchain, preparing or reviewing a branch or pull request, or checking where files belong.

## What exists today

The repository holds a React/TypeScript/Vite prototype, an offline Python preparation pipeline and the contracts between them. CI checks every pull request and deploys a development preview from `main`. The [architecture overview](architecture_overview.md) says what is built and what is planned. [Requirements](docs/requirements.md) say what the finished application must do.

The source repository is [Felsburg-Holt-Ullevig/flm_walkshed_index](https://github.com/Felsburg-Holt-Ullevig/flm_walkshed_index). `main` is the integration branch. Changes are reviewed on feature branches before merging. A GitHub source page or a green check is not a deployed website.

## Setup

Use Node 24.19.0 and pnpm 11.25.0.

- `.node-version` pins Node. `package.json` allows Node >=24.19.0 <25 and pnpm >=11.25.0 <12. `engineStrict` in `pnpm-workspace.yaml` rejects anything else.
- `packageManager` in `package.json` pins pnpm.
- Dependencies are saved at exact versions and `pnpm-lock.yaml` is committed. Do not add a second lockfile.
- Installing needs no credentials.

**Windows**

1. Clone the repository **outside OneDrive** (for example `C:\dev\flm_walkshed_index`). Synchronized folders can lock or corrupt `node_modules`.
2. Install Node 24.19.0 with the Windows installer from `https://nodejs.org/dist/v24.19.0/` (file `node-v24.19.0-x64.msi`).
3. In a new terminal, run `npm install -g pnpm@11.25.0`.
4. Check that `node --version` prints `v24.19.0` and `pnpm --version` prints `11.25.0`.

**macOS/Linux**

Install Node 24.19.0 with a version manager (for example `fnm install 24.19.0`, which reads `.node-version`). Then run `npm install -g pnpm@11.25.0`.

**Cloud agent containers**

Containers may ship another Node version. Install fails with an engine error until Node 24 is on `PATH`.

Keep machine-specific paths in local notes, not in shared commands.

## Commands

Run these from the repository root.

| Command | Expected result |
|---|---|
| `pnpm install --frozen-lockfile` | Installs the exact dependency graph from the lockfile |
| `pnpm dev` | Serves the development page at `http://127.0.0.1:5173/` until stopped |
| `pnpm lint` | Reports formatting and lint problems, if any |
| `pnpm docs:check` | Reports Markdown convention problems (headers, links, indexes, decision records), if any; see [`docs/README.md`](docs/README.md) |
| `pnpm format` | Applies automatic formatting and safe lint fixes |
| `pnpm typecheck` | Reports TypeScript errors, if any, without emitting files |
| `pnpm build` | Runs typechecking and creates `dist/` static assets |
| `pnpm build:browser-test` | Same as `pnpm build`, without the default public pedestrian-network layer; use it before `pnpm test:browser` |
| `pnpm preview` | Serves the built page at `http://127.0.0.1:4173/` until stopped |

Both servers bind to the local computer on fixed ports. If a port is taken, find the process; do not stop an unrelated service. Do not open `index.html` from disk; Vite serves the TypeScript entry point.

### Address options

- `?view=network-review` opens the experimental [network-review harness](pipeline/browser-network-review.md).
- `?basemap=` selects a basemap style: `walking` (default), `standard`, `muted`, `dark`, `contrast`, `minimal`, `tinted`, `images` or `none`. The page has no style control.
- `?labels=original` turns off the walkshed label preset. Simplified Basemap Labels in the Layers list keeps this in the address.

[Decision 0015](docs/decisions/0015-basemap-styles-labels-and-caching.md) describes each style.

### Basemap services

- The default basemap loads from the State of Colorado OIT service at `ti-cooit.img.arcgis.com`. The image basemap loads from `gis.colorado.gov`.
- `VITE_OIT_VECTOR_BASEMAP_URL` and `VITE_OIT_RASTER_BASEMAP_URL` replace those addresses at build time. They hold public addresses, never credentials.
- Development map search sends qualifying numbered address text to Colorado OIT and qualifying ZIP code, street and city text to Esri World Geocoding as you type, including text that also matches a saved stop name. Use public examples during testing. Production builds search the local place list and stops. Run `pnpm test:dev-search` for Chromium coverage against stubbed geocoders on the development server.
- Before enabling remote search in a published build, confirm permitted public app use, attribution and storage of stop coordinates with [Colorado OIT](https://geodata.colorado.gov/pages/about-us) for the [state locator](https://gis.colorado.gov/gp/rest/services/Geocoders/PA_Composite_Pro/GeocodeServer). The public address dataset and the hosted locator have separate terms to verify. For Esri, review the [service terms](https://developers.arcgis.com/maplibre-gl-js/terms-of-use/) and include [Esri and data attribution](https://developers.arcgis.com/terms/attribution/). The prototype uses Esri results for temporary map navigation.
- Production builds register a service worker (`public/sw.js`) that caches basemap responses. `pnpm dev` does not. To clear the cache, clear the site's data in the browser or change `CACHE_NAME` in `sw.js`.
- `node scripts/build-place-labels.mjs` rebuilds `public/data/place-labels.geojson` from public Census, USGS and OpenStreetMap services; see `public/data/README.md`. Set `OVERPASS_URL` to use another Overpass API instance.

See [decision 0014](docs/decisions/0014-map-renderer-and-provisional-basemap.md) and [decision 0015](docs/decisions/0015-basemap-styles-labels-and-caching.md).

### Browser tests

- `pnpm test:browser` serves `dist/`, so run `pnpm build:browser-test` first. A production `pnpm build` defaults to the live ArcGIS Online pedestrian layer, which the browser tests block.
- The map shell tests replace the state services with local stand-ins.
- To check the real services, run `pnpm build`, set `FLM_LIVE_SERVICES=1`, then run `pnpm test:browser tests/browser/live-basemap.spec.ts`. It reports whether each basemap loaded, the time taken and the hosts contacted. A failure there means a service problem, not an application regression.
- `tests/browser/walkshed.spec.ts` starts the real Python local server on a synthetic fixture. It needs Python 3.9 or newer, with SQLite built with the R-tree module.
- `pnpm test:featureserver` tests the local server itself (Node and Python 3.9 or newer).

### Walkshed polygons (experimental)

**Create Walksheds** in the sidebar builds experimental polygons from a street layer served as an ArcGIS FeatureServer ([decision 0017](docs/decisions/0017-experimental-browser-walkshed-polygons.md)). Results are not authoritative.

Street sources, in order of precedence:

1. A local GeoPackage named in `.env.local` (development server only; see below).
2. A layer address set in **Developer Settings**, saved per browser.
3. The build's default: `pnpm build` uses the pedestrian network layer on ArcGIS Online, or the public HTTPS layer named by `FLM_PUBLIC_NETWORK_URL` at build time. `pnpm dev` and `pnpm build:browser-test` have no default unless `FLM_PUBLIC_NETWORK_URL` is set.

To have `pnpm dev` start the local server for you, put `FLM_LOCAL_NETWORK_GPKG=<path to the street GeoPackage>` in an ignored `.env.local` file (and `FLM_LOCAL_NETWORK_PYTHON` if Python is not `python3`, or `python` on Windows). The server runs on port 8086 and becomes the street source. Place search then also matches street intersections from `data/generated/prototype/intersections/`, which `python tools/featureserver/build_intersections.py <file.gpkg>` builds from the same GeoPackage.

To try it with a local file by hand:

1. Start the local server for a street GeoPackage by following [`tools/featureserver/README.md`](tools/featureserver/README.md). Keep it running.
2. Run `pnpm dev` and open `http://127.0.0.1:5173/`.
3. Add stops. Open **Developer Settings** at the foot of the side panel, choose **Set Street Source…**, paste the layer address ending in `/FeatureServer/0` and save.
4. In **Walksheds**, set the walk time or distance (speed and crossing delay are under **Optional Settings**) and select **Create Walksheds**. With automatic updates on, later changes regenerate the walksheds.

For a secured ArcGIS Online test layer, enter the HTTPS layer address without query parameters. Paste a current token into **ArcGIS Access Token (optional)**. The app keeps the token in memory until reload, replacement or clearing; saving an empty field clears it. Remove authorization headers from any network capture before sharing it. [Decision 0023](docs/decisions/0023-session-only-arcgis-street-source-tokens.md) sets the credential policy.

**Show Reachable Streets** in Developer Settings draws the streets each walkshed reached. **Show Snap Connections** draws dashed blue lines from stops to their routing starts, for successful runs with a nonzero snap distance; the line is a diagnostic and adds no walk time.

## Roles and review

- The project lead (`caseywalrath`) reviews all changes.
- Other developers' contributions need the lead's approval.
- The lead's own pull requests, including those agents open under the lead's account, merge after CI passes.
- Agents never merge.

Two rulesets on `main` enforce this:

- **main – safety and CI** (no bypass): changes reach `main` only through a pull request. `Verify foundation` must pass on an up-to-date branch. Conversations must be resolved. Force pushes and branch deletion are blocked.
- **main – review**: one approval and code-owner review are required. Repository admins may bypass it on pull requests only, so the lead can merge their own pull requests after CI passes.

`.github/CODEOWNERS` requests the lead's review on every change. Methodology acceptance needs the designated reviewers' approval (see [methodology](docs/methodology.md)). Get independent technical or GIS review for major analytical boundaries and release readiness.

## Commit identity

Use your GitHub noreply address. Project lead: `Casey Walrath <256605663+caseywalrath@users.noreply.github.com>`. Other contributors: find yours under GitHub **Settings → Emails**.

## Requesting and reviewing changes

Tasks are GitHub issues created with the [task template](.github/ISSUE_TEMPLATE/task.yml). An issue gives the user outcome, scope, a representative input and expected result, requirement IDs, and who accepts it. State numerical methodology questions explicitly.

Use a descriptive branch, implement the bounded task, run the relevant checks, and open a PR that says `Closes #N`. The PR gives:

- a plain-language explanation of the change;
- a local or approved hosted preview, or screenshots, for visible changes;
- numerical before/after examples when calculations change;
- check results, limitations, and data or method version changes;
- recovery or rollback steps when saved data or deployment changes.

Reviewers check that they can complete the intended workflow and that the examples match expectations. Public writing rules are in [`AGENTS.md`](AGENTS.md).

## Automated checks and deployment

The `CI` workflow runs on pull requests, pushes to `main` and manual dispatch.

- **Verify foundation**: documentation conventions, schemas, unit tests, lint, typecheck and build.
- **Verify web in Chromium** runs on every PR and main build. It generates and validates the synthetic network fixture, then runs both built-app and development search browser tests.
- **Verify offline pipeline** runs the full Windows Python suites and checks that two synthetic builds agree. It runs for changes to pipeline code or locks, shared contracts and allocation code, or build dependencies. Manual dispatch runs the full suite.
- **Deploy GitHub Pages** (on `main` only) requires passing foundation and browser jobs. It also requires the offline job to pass when that job applies.

Passing CI does not establish GIS accuracy, accessibility conformance or test coverage. See [validation](docs/validation.md).

GitHub Pages must have **Settings → Pages → Build and deployment → Source** set to **GitHub Actions**. Each deployment reports the site URL in the Actions run and the `github-pages` environment. The build uses relative asset paths, so it works at the Pages project URL or in a subdirectory. **Help & Resources → About This Tool** shows the deployed build's short commit identifier. The Pages site is a public development preview, not a CDOT environment.

Dependabot proposes monthly, grouped updates for application and Actions dependencies. It ignores `@types/node` major versions, which follow `.node-version`. Review and test each update; nothing merges or deploys automatically.

## Where files belong

- `src/ui/`: presentation and interaction.
- `src/domain/`: authoritative, independently testable calculations.
- `src/adapters/`: validated boundaries to external data, services and storage.
- `pipeline/`: offline preparation, run separately from the app.
- `data/`: small reviewed fixtures and catalog metadata. Raw, staging and generated packages are ignored.
- `docs/`: public-safe engineering guidance. `docs/design/` holds the interface guidelines and briefs. The local planning packet is ignored pending publication review.
- `public/`: static files published with the website. Never put contracts, credentials or internal notes here.

The foundation has no production credentials, remote data releases or hosted sessions. Never put secrets in frontend environment variables: an ignored local file still leaks if the app bundles its value.

## Deployment, recovery, and handoff

There is no release yet. A release needs:

- the source commit, locked dependency graph, built artifact and configuration;
- data release IDs and method version;
- check results and known limitations;
- an approved staging, production and rollback process, with the previous compatible app and data kept and the rollback tested;
- confirmed asset paths and behavior on the production host;
- recorded URLs and CDOT maintenance owners, once approved.

To undo an application change, restore the prior approved source or release through normal review. Do not rewrite history. Raw inputs need an approved backup location outside Git; ignore rules are not backups. Session migration and data-package recovery will be specified when those features exist.

## Open decisions

Open decisions are tracked as GitHub issues labeled `decision`.
