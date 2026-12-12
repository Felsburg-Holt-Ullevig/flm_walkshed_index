# 0028. Parallel street downloads

Status: Accepted for experimental development; ArcGIS Online quota confirmation pending
Date: 2026-12-11

## Context

A measured walkshed run against the ArcGIS Online test layer took 12.6 s, of which 11.7 s (93 %) was street loading. 29 of 88 squares were already downloaded; the other 59 took one single-page request each, about 0.2 s per square. The time was spent on round trips, not data volume. The calculation itself (network and walksheds) took about 0.5 s.

The causes, under [decision 0017](0017-experimental-browser-walkshed-polygons.md):

- A build downloaded one square at a time.
- Background downloads allowed one request in flight and 120 starts a minute, and paused 5 minutes after any single error.
- A square the background was downloading when a build started was downloaded a second time.
- Concurrent square downloads with no cached layer metadata would each request the metadata separately.

The implementation brief is [`docs/walkshed/faster-street-downloads.md`](../walkshed/faster-street-downloads.md).

## Decision

- A build downloads up to 4 squares at once (`BUILD_CONCURRENCY`, a module constant, not a user setting).
- Background downloads allow 2 requests at once and 300 starts a minute (`StoreLimits.maxInFlight`, `StoreLimits.perMinute`).
- Background retries after consecutive errors wait 30 s, 60 s, 120 s, then 300 s. A successful download resets the sequence. A request still running when another fails is allowed to finish.
- The background starts no requests while a build downloads, so at most 4 requests reach the street server from one tab at any time. The Developer Settings status line says "Waiting while Run downloads streets." during that time.
- A build waits for a square the background is already fetching instead of requesting it again, and uses a square the background finished after the build was planned. If the background attempt fails, the build downloads the square itself.
- Concurrent square downloads share one metadata request. One caller cancelling does not fail the others; the request's timeout still applies.
- Developer Settings reports street-server traffic for the last run (in Run Information) and for the current source this session (under the background status line): requests, response-body bytes received (uncompressed), and compressed bytes transferred. The compressed figure comes from the browser's resource timing and is shown only when the server permits it (`Timing-Allow-Origin`); otherwise the text says the size was not reported. The session figure resets when the street source changes and on reload. Neither figure measures ArcGIS credits or cost.
- Developer Settings also reports basemap traffic for the page session: requests, how many were answered from the service-worker cache, bytes received (uncompressed) including background refreshes of cached tiles, and compressed bytes when the server permits it. The basemap service worker (decision 0015) counts these and posts increments to the app's open windows. It also passes requests to the alternate raster basemap host through to the network so they are counted; they are not cached. Map tiles are requested from map worker threads, which a service worker cannot tie to one tab, so with the app open in several tabs each tab's figure includes all of them. Development builds do not register the service worker and say so instead of showing a figure.
- Results are unchanged. Downloaded payloads are merged in the build's plan order, not finishing order, and the graph sorts features by object id. Tests compare concurrency 1 against concurrency 4 with responses released in reverse order.
- A failed square fails the build as before, with no automatic retry; the other running requests are aborted. Squares downloaded before the failure are kept, so the next build continues from there.

## Alternatives considered

- Calculating walksheds before Run: calculation is about 4 % of run time.
- Unlimited parallel requests: risks throttling and errors from the street server.
- Parallel pages within a square: squares are one page each in practice.
- A persistent cache (IndexedDB or the service worker): needs a data-version rule for the street layer; deferred.

## Consequences

- Up to 4 simultaneous requests from one tab to the street server, and up to 300 background request starts a minute.
- The server sees the same areas as before, sooner.
- Error behaviour during a build is unchanged.
- The build's progress text counts finished squares ("Downloading streets… d of n squares") instead of naming the square being started.

Measurements (same points and settings in every row):

| Setup | Case | Squares downloaded during Run | Street loading | Seconds per downloaded square |
|---|---|---|---|---|
| Local server, `--delay-ms 200` | before | not run | not run | not run |
| Local server, `--delay-ms 200` | after | not run | not run | not run |
| ArcGIS Online test layer | before | 59 | 11.7 s | 0.20 |
| ArcGIS Online test layer | after | not run | not run | not run |

The "before" ArcGIS Online row is the measurement in Context. The remaining rows need an interactive session and, for ArcGIS Online, the test layer's address and token.

## Revisit when

- the street server throttles or errors under these limits;
- a production street server is chosen;
- calculation time becomes a large share of run time;
- prepared network packages replace the FeatureServer source.
