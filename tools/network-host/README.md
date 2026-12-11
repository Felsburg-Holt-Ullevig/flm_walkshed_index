# Sites pedestrian-network service

This adapter serves the supplied pedestrian GeoPackage through a separate Sites
Worker with an R2 binding named `NETWORK`. The browser keeps its existing
FeatureServer client and experimental calculation worker. No runtime dependency
is added. The source file, prepared releases, hosting checkout and archives remain
under ignored local directories.

The public layer URL for the December 10 release is:

```text
https://flm-pedestrian-network-20261210.fhu-ai-team-8037.chatgpt.site/arcgis/rest/services/colorado-compact-20261210-v1/FeatureServer/0
```

The release preserves source line geometry, numeric `fid`, and `highway`, `name`,
`sidewalk`, `footway`, `way_id`, `from_node_id`, `to_node_id`. Other source fields
and the separate point layer are not required by the current browser adapter and
are not included. It does not add eligibility filters, round coordinates, simplify
geometry or change walking costs. The 0.025-degree grid is a delivery index only.

## Prepare and verify

Use Python 3.11+ with SQLite R-tree support, and the repository's pinned Node/pnpm.
Example paths below identify ignored inputs/outputs, not tracked datasets.

```powershell
python tools/network-host/prepare.py --source data/raw/network.gpkg --destination output/network-release --release release-id
python tools/network-host/prepare_test.py
python tools/network-host/validate.py --directory output/network-release --source data/raw/network.gpkg
python tools/network-host/pack.py output/network-release
pnpm test:network-host
```

The preparer refuses an existing destination. Each partition contains whole
features sorted by source object ID; lines crossing cell boundaries are repeated
and deduplicated during queries. `manifest.json` records source SHA-256, fields,
CRS, coverage, feature count, attribution and each partition's checksum and size.
The pack step groups unchanged partition bytes into JSONL objects with explicit
byte ranges. The statewide release has 43,267 partitions in 253 objects; every
packed range is reopened and checksummed before promoting the manifest.
Reopen and hash the complete release and reconcile its unique IDs with the source
before uploading. The source is opened read-only with immutable SQLite access.

Start the existing loopback FeatureServer on the source file, then compare live
service responses (object identity, coordinates, attributes and pagination):

```powershell
python tools/network-host/verify.py --local http://127.0.0.1:8090/arcgis/rest/services/source_check/FeatureServer/0 --remote https://host/arcgis/rest/services/release-id/FeatureServer/0
```

The recorded Denver pilot covered 72,742 source lines. Four query cases matched
912, 911, 903 and 31 features across 10, 10, 10 and 1 pages respectively. A browser
run using the source service and the hosted pilot produced identical polygon,
snapping and graph-node signatures: `9f0f44562635dba5a27cbef96ca97d3b1fb2f6171d6e243dbe9c1feb91a659d3`.
Observed worker time was 0.57 s locally and 4.92 s hosted for that single run;
these are not statewide capacity or performance acceptance results.

## Publish and upload

Publish `worker.mjs` as `dist/server/index.js` through the Sites publishing
workflow, using the same source and artifact. The source hosting manifest uses
the selected Site's project ID and `"r2": "NETWORK"`, with no `static` entry.
The application and data service are separate Sites. Preserve their identities.

Set a random `INGEST_KEY` as a **secret** production environment variable through
Sites. Never put it in source, command arguments, a public URL or the browser.
Run `node tools/network-host/upload.mjs`, then supply one JSON line on its hidden
stdin containing `url`, `key`, and the absolute release `directory`. The uploader
uses four bounded concurrent batches, validates local hashes and waits for every
batch before activation. Repeating identical uploads is safe; changing an existing
release object is rejected. Activate only the matching complete inventory.

The protected activation endpoint verifies every expected object size and hash
metadata before changing `active.json`. A missing partition or bad checksum is an
error, never an empty successful result. Public writes are rejected. Remove
`INGEST_KEY` through Sites and redeploy after publication to disable ingestion;
renew it only for an authorized future data release.

Build the app with `FLM_PUBLIC_NETWORK_URL` set to the immutable layer URL and
`GITHUB_SHA` set to its source commit. No secret belongs in that public variable.
An explicit browser source setting overrides the deployment default; developer-
local source configuration retains precedence in local development. To recover
from an old setting, use Help > Developer Settings > Set street source.

## Limits and rollback

This is a read-only subset of the FeatureServer protocol: WGS84 line queries,
rectangular intersection, numeric object-ID order, and pages up to 2,000 rows.
Arbitrary SQL, edits, reprojection and broad unbounded downloads are rejected.
Queries exceeding 0.3 degrees per axis or 24 MB of candidate partition data fail
explicitly. Each prepared partition is capped at 8 MB. The service returns whole
source geometries, not clipped pieces, and retains immutable releases. Rebuild
with a prior versioned URL or republish the prior saved application to roll back.

Attribution: © OpenStreetMap contributors, Open Database License 1.0;
https://www.openstreetmap.org/copyright. The supplied derivative's source hash is
`611854d80e3692b632fbd6e6d168029b0f0a6ed89a233660acbc057b785400a1`.
Its source vintage and coverage completeness are unestablished. This hosting
does not approve statewide topology, pedestrian eligibility, index scoring,
accessibility conformance or production readiness. Index scores remain illustrative.
