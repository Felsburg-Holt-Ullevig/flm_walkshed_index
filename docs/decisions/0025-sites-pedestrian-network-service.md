# 0025. Sites pedestrian-network service

Date: 2026-12-10. Status: user selected Sites object storage and a data API for the public team prototype; statewide validation pending.

The public preview needs network access independent of a developer's computer.
The source GeoPackage contains 2,302,735 lines and 1,685,647 points, in EPSG:4326,
with spatial indexes. It is 1,295,486,976 bytes. A separate Sites Worker and R2
binding serve immutable spatial partitions prepared from its line layer.

The service implements the bounded subset of the existing FeatureServer protocol
used by this application. It keeps object IDs, whole polylines and the eight
fields consumed by the existing adapter. No coordinates are rounded or simplified.
Partitions use a 0.025-degree indexing grid; that grid neither clips lines nor
defines walking reachability. Crossing features belong to every intersecting
bounding-box cell, and replies deduplicate by source object ID before pagination.
Exact line/rectangle filtering uses the same intersection meaning as the local
service. Calculations remain in the existing browser worker/domain modules.

The manifest identifies source SHA-256, CRS, coverage bounds, fields and every
partition hash/byte count. Objects are immutable. Activation checks the complete
object inventory; missing or corrupt objects fail explicitly. Partial pilot
coverage rejects outside requests instead of reporting absent streets. The
upload endpoint requires a deployment secret and can be disabled by removing it.
No raw data or upload credential belongs in Git.

Attribution is OpenStreetMap contributors under ODbL 1.0, with the copyright URL
in service metadata and the manifest. The source file is a supplied derivative;
the manifest's source hash identifies the exact input without asserting a new
source vintage, complete coverage or analytical approval. The existing map's
OpenStreetMap attribution remains visible. This prototype publication does not
approve authoritative pedestrian eligibility, topology or index scores.

`FLM_PUBLIC_NETWORK_URL` supplies an optional public HTTPS default at build time.
Developer-local configuration takes precedence locally; an explicit browser
source preference takes precedence over the deployment default. Private paths,
credentials and query strings are forbidden in that public setting. Project
files continue to treat saved URLs as identity metadata only.

Validate the service with `pnpm test:network-host`, source-versus-hosted feature
comparisons, and identical browser walkshed outputs against the local and hosted
services. Verify storage provisioning, upload and bounded-query performance with
a Denver pilot before promoting the full statewide release. A successful deploy
alone is not network or methodology acceptance. Rollback retains immutable
releases and switches the active release only after verification.
