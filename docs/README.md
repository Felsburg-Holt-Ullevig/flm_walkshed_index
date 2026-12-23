# Documentation index

Purpose: Lists every guidance document and gives the reading route for each kind of task.
Status: Current
Read when: Starting any task, after the always-read documents, to find what else governs it.

`pnpm docs:check` keeps this index, the document headers and the decision index in step. A document missing from this page, or listed with a different status from its own header, fails the check.

## Always read

| Document | Why |
|---|---|
| [`AGENTS.md`](../AGENTS.md) | Shared rules for agents: scope, public writing, analytical integrity, verification, Git and publication |
| [`architecture_overview.md`](../architecture_overview.md) | What is built, how data flows, and the boundaries between modules |
| [`DEVELOPER.md`](../DEVELOPER.md) | Setup, commands, roles and review, commit identity, CI and deployment |
| [`docs/requirements.md`](requirements.md) | Stable requirement IDs and the scope of the finished application |

## Reading routes by task type

Read the route for the task, plus any documents the issue lists under "Governing documents". Open a decision record only when the task touches its subject; the [decision index](decisions/README.md) states each record's rule in one sentence.

| Task type | Read | Also check |
|---|---|---|
| Interface change | [Design guidelines](design/guidelines.md); [validation](validation.md) "Verification by change" and "Browsers and accessibility" | Decisions 0018–0024 and 0028–0036; the active brief if the issue names one |
| Walkshed engine or street loading | [Architecture overview](../architecture_overview.md) "Runtime analysis options"; decisions [0017](decisions/0017-experimental-browser-walkshed-polygons.md) and [0028](decisions/0028-parallel-street-downloads.md) | Decisions 0011, 0021, 0023 |
| Domain calculation or scoring | [Methodology](methodology.md); [validation](validation.md) "Analytical benchmark governance" | Decisions 0009–0013; [`src/domain/README.md`](../src/domain/README.md) |
| Offline pipeline or network package | [Pipeline README](../pipeline/README.md); [data contract](data-contract.md); [network package contract](../contracts/network-package/v1/README.md) | [Pedestrian policy](../pipeline/pedestrian-policy.md); [routing graph contract](../pipeline/routing-graph-contract.md) |
| Census or spatial allocation | [Census layers](../pipeline/census-layers.md); [Census variable specification](../pipeline/census-variable-spec.md); [spatial allocation specification](../pipeline/spatial-allocation-spec.md) | Decision 0013; [allocation contract](../contracts/allocation-experiment/v1/README.md) |
| Data source or basemap | [Data contract](data-contract.md); decisions [0014](decisions/0014-map-renderer-and-provisional-basemap.md) and [0015](decisions/0015-basemap-styles-labels-and-caching.md) | [`public/data/README.md`](../public/data/README.md); [`public/fonts/README.md`](../public/fonts/README.md) |
| Dependencies, toolchain or CI | [`DEVELOPER.md`](../DEVELOPER.md) "Setup" and "Automated checks and deployment"; decisions 0003–0007 | [Validation](validation.md) "Checks available now" |
| Documentation only | This page; [validation](validation.md) "Verification by change" | [Decision index](decisions/README.md) |
| Independent review | [Independent review guide](independent-review.md) | Its own "Read first" list |

Directories with scoped rules have their own `AGENTS.md`: [`src/domain/`](../src/domain/AGENTS.md), [`src/ui/`](../src/ui/AGENTS.md), [`pipeline/`](../pipeline/AGENTS.md) and [`docs/design/`](design/AGENTS.md). Read the one for the directory you are changing.

## Document headers

Every guidance document starts with these lines under its title:

```markdown
Purpose: One sentence saying what the document is for.
Status: Current | Implemented | Superseded by <link> | Proposed | Historical record
Read when: The task types or situations that need this document.
Skip when: Optional. Situations where an agent should not read it.
```

| Status | Meaning |
|---|---|
| Current | Governs present work |
| Implemented | A brief or plan whose work is done; it records what was specified, and new work follows the guidelines or a newer brief |
| Superseded by | Replaced by the linked document |
| Proposed | Not yet approved; does not govern |
| Historical record | Evidence, a task record or a dated review kept for traceability |

Text after the status value (for example `Current. Accepted for experimental use…`) keeps the document's own status detail. A new guidance document needs a header and a row on this page.

Exempt from headers: decision records (they have `Status:` and `Date:` lines), `AGENTS.md` and `CLAUDE.md` files, the root `README.md` and `SECURITY.md`, `.github/` templates, `docs/design/README.md`, and `pipeline/routing-reference-spec.md`, whose bytes are pinned by its acceptance manifest.

To exempt one file from one check, add `<!-- docs-check: ignore <check> <reason> -->`. The reason is required. Checks: `headers`, `links`, `decision-unchanged`.

## All documents

### Root and process

| Document | Status | Purpose |
|---|---|---|
| [`DEVELOPER.md`](../DEVELOPER.md) | Current | Setup, commands, roles, review, commit identity and automated checks |
| [`architecture_overview.md`](../architecture_overview.md) | Current | Implemented structure, data flow, dependencies and deployment behaviour |
| [Documentation organization brief](process/documentation-organization-brief.md) | Implemented | Specification for document headers, this index, scoped instructions and `docs:check` |
| [GitHub settings guide](process/github-settings-guide.md) | Current | GitHub settings the project lead changes by hand |

### Requirements, method, contracts and validation

| Document | Status | Purpose |
|---|---|---|
| [Requirements](requirements.md) | Current | Stable requirement IDs and scope |
| [Methodology](methodology.md) | Current | The written method and rules on which definitions may be implemented |
| [Data contract](data-contract.md) | Current | Status and boundaries of data products and contracts |
| [Validation](validation.md) | Current | Verification policy and evidence by kind of change |
| [Independent review guide](independent-review.md) | Current | How an independent reviewer checks correctness and reproducibility |
| [Prototype overview](prototype-overview.md) | Current | Plain-language summary of what the prototype does |
| [Network package contract v1](../contracts/network-package/v1/README.md) | Current | `flm-package-1` network package contract and schemas |
| [Allocation experiment contract v1](../contracts/allocation-experiment/v1/README.md) | Current | Local allocation measurement boundary and weights schema |
| [Walk tiles v0](../contracts/walk-tiles/v0/README.md) | Current | Reader guide for the walk-tile file format |

Records:

| Document | Status | Purpose |
|---|---|---|
| [Validation records](validation-records.md) | Historical record | Checks and evidence for specific past tasks, features and dated reviews |

### Decisions and design

| Document | Status | Purpose |
|---|---|---|
| [Decision index](decisions/README.md) | Current | How decision records are written; one-line rule per record |
| [Design guidelines](design/guidelines.md) | Current | How the interface looks, reads and behaves |
| [Design briefs index](design/briefs/README.md) | Current | How briefs are written and implemented; status of each |

Records:

| Document | Status | Purpose |
|---|---|---|
| [Brief 0001: workspace layout](design/briefs/0001-workspace-layout/README.md) | Implemented | Original workspace layout, point inputs and interface foundations |
| [Brief 0002: workspace refresh](design/briefs/0002-workspace-refresh/README.md) | Implemented | Header, point upload, results drawer, sample index and project files |

### Walkshed

Records:

| Document | Status | Purpose |
|---|---|---|
| [Walkshed implementation plan](walkshed/implementation-plan.md) | Implemented | Plan and task cards for walkshed polygons from a FeatureServer street layer |
| [Faster street downloads brief](walkshed/faster-street-downloads.md) | Implemented | Parallel Run downloads and faster background downloads |
| [Walkshed reference code](walkshed/reference-code.md) | Historical record | JavaScript reference implementation and recorded outputs used as test expectations |

### Pipeline

| Document | Status | Purpose |
|---|---|---|
| [Pipeline README](../pipeline/README.md) | Current | Entry point and command guide for the offline pipeline |
| [Pedestrian policy (0.3)](../pipeline/pedestrian-policy.md) | Current | Accepted experimental pedestrian policy rules |
| [Source network contract](../pipeline/source-network-contract.md) | Current | `source-network-1` extraction and GeoPackage export contract |
| [Routing graph contract](../pipeline/routing-graph-contract.md) | Current | Internal routing graph builder, outputs and failure behaviour |
| [Routing reference specification](../pipeline/routing-reference-spec.md) | Current | Accepted experimental routing references and tolerances |
| [Experimental routing](../pipeline/experimental-routing.md) | Current | Reachability traversal API and its semantics |
| [Census layers](../pipeline/census-layers.md) | Current | Script that downloads and combines the Census data for the walkshed index |
| [Census variable specification](../pipeline/census-variable-spec.md) | Current | Census sample dataset, variables, geography and handling rules |
| [Spatial allocation specification](../pipeline/spatial-allocation-spec.md) | Current | Corridor polygon and Census allocation experiments |
| [Spatial experiment guide](../pipeline/spatial-experiment-guide.md) | Current | How to run the local polygon and allocation experiment |
| [Regional case delivery specification](../pipeline/regional-case-delivery-spec.md) | Current | Case-only regional inspection delivery adapter |
| [Walk tiles](../pipeline/walk-tiles.md) | Current | Offline walk-tile build and outputs |
| [Walk reference tests](../pipeline/walk-reference.md) | Current | Reference tests comparing walk tiles with the source graph |
| [Larimer compact network](../pipeline/larimer-compact.md) | Current | Larimer compact walking-network export and compaction rules |
| [Larimer inclusive-road pilot](../pipeline/larimer-inclusive-road-pilot.md) | Current | Local Larimer inclusive-road pilot policy profile |
| [Browser network review](../pipeline/browser-network-review.md) | Current | Reviewing a network package in the local browser harness |
| [GIS review procedure](../pipeline/gis-review.md) | Current | Reviewing `source-network-1` exports in a GIS viewer |
| [Google Earth inspection specification](../pipeline/google-earth-inspection-spec.md) | Current | Local Google Earth KML/KMZ inspection export |
| [Google Earth user guide](../pipeline/google-earth-user-guide.md) | Current | Reviewing the exported source network in Google Earth |
| [Readiness review](../pipeline/readiness-review.md) | Current | Task 1.4 readiness findings and Gate 1 and Gate 2 dispositions |
| [Windows Python environment](../pipeline/environment-win-py312.md) | Current | Locked Windows CPython 3.12 environment and commands |
| [Python licences](../pipeline/licenses-win-py312.md) | Current | Licence metadata of the locked Python wheels |
| [Network package fixture](../pipeline/fixtures/network-package-v1/README.md) | Current | Authored network package example and its expected result |
| [Graph policy review](../pipeline/graph-policy-review.md) | Current | Graph review tool procedure; Task 3.4 findings for policy 0.2 |
| [Pedestrian policy 0.4 proposal](../pipeline/pedestrian-policy-0.4-proposal.md) | Proposed | Revision 0.4 to resolve unknown categories |

Records:

| Document | Status | Purpose |
|---|---|---|
| [Prototype design](../pipeline/prototype-design.md) | Historical record | Original preparation environment, experiment settings and task contracts |
| [Pedestrian policy 0.2](../pipeline/pedestrian-policy-0.2.md) | Superseded by | Earlier policy rules, kept as historical evidence |
| [Extractor implementation brief](../pipeline/extractor-implementation-brief.md) | Implemented | Regional OSM extractor (Task 2.2) |
| [Package implementation brief](../pipeline/package-implementation-brief.md) | Implemented | Network package contract, packaging and browser loading (Tasks 5.1–5.3) |
| [Census ingestion brief](../pipeline/census-ingestion-brief.md) | Implemented | Task 5.5 Census sample ingestion and outcome |
| [Source network cases](../pipeline/fixtures/source-network-cases.md) | Implemented | Synthetic source-network cases and required results |

### Application folders and tools

| Document | Status | Purpose |
|---|---|---|
| [`src/domain/README.md`](../src/domain/README.md) | Current | Pure domain-logic boundary and implemented modules |
| [`src/adapters/README.md`](../src/adapters/README.md) | Current | Data and service adapter boundary and implemented adapters |
| [`data/README.md`](../data/README.md) | Current | Data storage policy |
| [`public/data/README.md`](../public/data/README.md) | Current | Place-label data file, generation and sources |
| [`public/fonts/README.md`](../public/fonts/README.md) | Current | Bundled label glyphs and their licence |
| [`tools/featureserver/README.md`](../tools/featureserver/README.md) | Current | Local GeoPackage FeatureServer helper |
