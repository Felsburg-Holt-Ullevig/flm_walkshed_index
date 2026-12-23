# Local GeoPackage FeatureServer

Purpose: Explains the local GeoPackage FeatureServer helper program.
Status: Current
Read when: Running or changing the local FeatureServer helper.
Skip when: Working on code that does not use a local GeoPackage.

A small program that lets the app read street lines from a GeoPackage file
(`.gpkg`) on your own computer. It answers the same kind of web requests as an
ArcGIS "FeatureServer", so the app can treat your file like an online street
service. It can also serve point and polygon layers, such as the
[Census layers](../../pipeline/census-layers.md).

- **Read-only.** It never changes your file and never creates files in its
  folder.
- **Local-only.** It listens on `127.0.0.1` (your own computer) and cannot be
  reached from other computers. There is no option to change this.
- **Nothing to install.** It needs Python 3.9 or newer and nothing else.

## Start it (Windows)

Open a Command Prompt or PowerShell window in the project folder and run:

```
py -3 tools\featureserver\gpkg_featureserver.py "C:\path with spaces\file.gpkg" --port 8086 --service-name CO_pedestrian_network_compact
```

Keep the quotes around the file path. When it starts it prints the service
address and one address per layer, for example:

```
Service: http://127.0.0.1:8086/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer
Layer 0 (pedestrian_edges): http://127.0.0.1:8086/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0
```

Stop it with Ctrl+C. If it prints an `Error:` line and stops straight away
(exit code 2), the message says what is wrong: file not found, not a
GeoPackage, no feature layers, a layer that is not in WGS 84 (EPSG:4326), or a
missing spatial index.

## What to paste into the app

Paste the **Layer 0** address (the one ending in `/FeatureServer/0`), for
example:

```
http://127.0.0.1:8086/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0
```

The service name in the address is the `--service-name` value. Without that
option it is the file name without `.gpkg`, with anything other than letters,
digits and `_` replaced by `_`. Layer 0 is the first line layer.

## Using it with this application

1. In the project folder, run `pnpm dev` (run `pnpm install` once first).
2. Open `http://127.0.0.1:5173/` in your browser.
3. Open **Developer Settings → Set Street Source…**.
4. Paste the Layer 0 address and choose **Save**.

Keep the server window open while you use the app.

Alternatively, name the GeoPackage in `.env.local` as `FLM_LOCAL_NETWORK_GPKG` and `pnpm dev` starts this server on port 8086 and uses it as the street source; see the walkshed section of [`DEVELOPER.md`](../../DEVELOPER.md).

## Options

All options are optional. Put them after the file path.

| Option | Default | What it does |
|---|---|---|
| `--port N` | 8085 | Port to listen on |
| `--service-name NAME` | from the file name | Name used in the address |
| `--max-record-count N` | 2000 | Largest page the server will send |
| `--short-pages N` | off | Send at most N features per page, even though the service still says it allows the maximum (for testing) |
| `--mercator-roundtrip` | off | Pass every coordinate through Web Mercator and back, as a hosted ArcGIS service does |
| `--mercator-resolution M` | 0.0001 | Grid size in metres used by the round trip |
| `--fail-on-request K` | off | Make the K-th data request fail (1 is the first). Address and layer-information requests are not counted |
| `--fail-mode MODE` | error | How that request fails: `error` (an error message), `http500` (a server error), `malformed` (broken data) or `timeout` (no answer) |
| `--timeout-sleep S` | 90 | Seconds to wait before hanging up in `timeout` mode |
| `--delay-ms N` | 0 | Wait N milliseconds before each data answer |
| `--quiet` | off | Turn off the request log |

The last six are for testing how the app copes with problems; leave them off
for normal use.

## The request log

Unless you use `--quiet`, the window prints one line per request: the time,
the address path, the starting row (`offset`), how many features were sent,
whether more follow (`exceeded=True`), and how many milliseconds it took.
Layer-information requests show `-` in those three places.

## If the browser blocks the requests

Recent Chrome versions apply "Private Network Access" rules when a web page
from the internet (an `https://` copy of the app) talks to a program on your
own computer. The server sends the permission headers Chrome asks for, but if
Chrome still blocks the requests, open the app from a local copy on your
computer instead of the online one, or try another browser. The development
preview on GitHub Pages may be blocked the same way, so use `pnpm dev` (see
"Using it with this application" above) instead.

## Test fixture and checks

To build a small test GeoPackage with 18 line edges, their end points and two
polygons:

```
python3 -I tools/featureserver/make_fixture.py <out.gpkg>
```

To run the 24 server checks, which build their own fixture in a temporary folder
and end with `PASS — 24/24 checks passed` when all pass:

```
pnpm test:featureserver
```

`pnpm test:featureserver` uses `python3` on Linux and `python` on Windows. Set
the `PYTHON` environment variable to use a different interpreter. On Windows,
use `py -3` in place of `python3` in the fixture command.

## Credit

If your GeoPackage was built from OpenStreetMap data, anything you publish
using it needs the credit "© OpenStreetMap contributors".
