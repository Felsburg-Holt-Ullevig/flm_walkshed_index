# Decision records

Short records of material accepted decisions: what was decided, the alternatives considered, the consequences, and the condition that would reopen the decision. Add a record when a decision changes architecture, process, or policy. Do not edit an accepted record to change its meaning; add a new record and mark the old one `Superseded by NNNN`. Task status belongs in issues and pull requests, not here.

## Template

```markdown
# NNNN. Title

Status: Accepted | Superseded by NNNN
Date: YYYY-MM-DD

## Context
What required a decision, in two to four sentences.

## Decision
What was decided.

## Alternatives considered
Each alternative and why it was not chosen, one line each.

## Consequences
What this enables, what it costs, and what follows from it.

## Revisit when
The concrete condition that would reopen the decision.
```

## Index

| No. | Title | Status | Date |
|---|---|---|---|
| 0001 | [Single repository for application, preparation pipeline, and contracts](0001-single-repository-for-application-preparation-pipeline-and-contracts.md) | Accepted | 2026-10-29 |
| 0002 | [Public source repository and public development preview](0002-public-source-repository-and-public-development-preview.md) | Accepted | 2026-10-29 |
| 0003 | [Frontend toolchain](0003-frontend-toolchain.md) | Accepted | 2026-10-29 |
| 0004 | [TypeScript 7 compiler](0004-typescript-7-compiler.md) | Accepted | 2026-10-29 |
| 0005 | [Biome for linting and formatting](0005-biome-for-linting-and-formatting.md) | Accepted | 2026-10-29 |
| 0006 | [Test tooling introduced with the first testable behavior](0006-test-tooling-introduced-with-the-first-testable-behavior.md) | Accepted | 2026-10-29 |
| 0007 | [Preview hosting, relative base path, and deploy gating](0007-preview-hosting-relative-base-path-and-deploy-gating.md) | Accepted | 2026-10-29 |
| 0008 | [Review, merge, and attribution policy](0008-review-merge-and-attribution-policy.md) | Accepted | 2026-10-29 |
| 0009 | [Methodology without a reference model](0009-methodology-without-a-reference-model.md) | Accepted | 2026-10-29 |
| 0010 | [General pedestrian walkshed and kerb policy](0010-general-pedestrian-walkshed-and-kerb-policy.md) | Accepted for experimental scope | 2026-11-03 |
| 0011 | [User-defined origins and initial snapping rules](0011-user-defined-origins-and-snapping.md) | Accepted initial product rules; implementation pending | 2026-11-09 |
| 0012 | [Plan A offline reference tests](0012-plan-a-reference-tests.md) | Accepted for experimental testing | 2026-11-11 |
| 0013 | [Census indicator definitions and deferred methods](0013-census-indicator-definitions-and-deferred-methods.md) | Accepted definitions; implementation pending | 2026-11-12 |
| 0014 | [Map renderer and provisional basemap](0014-map-renderer-and-provisional-basemap.md) | Accepted for the prototype; production basemap use pending | 2026-11-25 |
| 0015 | [Basemap styles, labels and caching](0015-basemap-styles-labels-and-caching.md) | Accepted for the prototype; typography and data-source approval pending; traffic counting added by 0028 | 2026-11-25 |
| 0016 | [Remove the "Add at center" button](0016-remove-add-at-center-button.md) | Accepted for the prototype; keyboard alternative added by 0020 | 2026-11-30 |
| 0017 | [Experimental browser walkshed polygons from a FeatureServer street layer](0017-experimental-browser-walkshed-polygons.md) | Accepted for experimental development; fill display superseded by 0021; background download limits superseded by 0028 | 2026-12-04 |
| 0018 | [Workspace layout and interface design guidelines](0018-workspace-layout-and-interface-design.md) | Accepted for the prototype; header colour, logo, environment label and control colour superseded by 0024 | 2026-12-07 |
| 0019 | ["Point" as the interface term for user-defined origins](0019-point-as-the-interface-term.md) | Accepted for the interface; data and export terms pending the data model revision | 2026-12-07 |
| 0020 | [Add points by typed coordinates](0020-add-points-by-coordinates.md) | Accepted for the prototype | 2026-12-07 |
| 0021 | [Neutral walkshed fill with an outline](0021-neutral-walkshed-fill-with-outline.md) | Accepted for experimental development | 2026-12-07 |
| 0022 | [Stable point numbers as display labels](0022-stable-point-numbers.md) | Accepted for the prototype | 2026-12-10 |
| 0023 | [Session-only ArcGIS street-source tokens](0023-session-only-arcgis-street-source-tokens.md) | Accepted for experimental development | 2026-12-10 |
| 0024 | [Grey header, CDOT logo and muted blue accent](0024-grey-header-cdot-logo-and-muted-blue-accent.md) | Accepted for the prototype | 2026-12-11 |
| 0025 | [Point file upload](0025-point-file-upload.md) | Accepted for the prototype | 2026-12-11 |
| 0026 | [Sample index values for interface testing](0026-sample-index-values-for-interface-testing.md) | Accepted for development only | 2026-12-11 |
| 0027 | [Local project files for inputs](0027-local-project-files-for-inputs.md) | Accepted for the prototype | 2026-12-11 |
| 0028 | [Parallel street downloads](0028-parallel-street-downloads.md) | Accepted for experimental development; quota confirmation pending | 2026-12-11 |
