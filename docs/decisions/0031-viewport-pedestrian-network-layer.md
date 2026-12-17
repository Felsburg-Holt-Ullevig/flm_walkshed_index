# 0031. Viewport pedestrian-network display

Status: Accepted for the local prototype
Date: 2026-12-07

Current extent: generated walksheds plus a 1,000-foot display margin. See the
display extent amendment below; the original full-viewport decision is historical.

## Context

Users need to see the configured pedestrian street layer before generating
walksheds. The existing reachable/downloaded-street diagnostics describe analysis
requests and cannot establish the complete network in the current map view.

## Decision

- Add **Pedestrian network** to Layers, enabled by default when a street source
  is connected, with a teal line and legend entry. Display the source lines without
  changing pedestrian eligibility, geometry, walking costs or scoring.
- Query the configured FeatureServer for the viewport in EPSG:4326 at zoom 13
  and above. This threshold is provisional display behavior, not analytical
  coverage or a production performance benchmark. Below it, show an instruction
  to zoom in and make no display-data queries.
- Keep display requests and their cache independent of the analysis worker.
  The map viewport never bounds walkshed retrieval or calculations. Turning this
  layer off changes neither station inputs nor existing walkshed results.
- Request a 15% padded extent, debounce view changes by 400 ms, and reuse a
  complete cached extent when it contains the requested view. Retain at most
  six views and 50,000 features in the display cache. Cache identities include
  the source address; failures and canceled replies are not cached.
- Apply provisional display-only safeguards: 2,000 features per page, 16 pages,
  30,000 features per view and a 15-second timeout per request. Do not display a
  partial success if these limits are exceeded; ask the user to zoom in.
  Existing analysis request defaults are unchanged.
- Reuse the runtime metadata/page validators and street conversion adapter.
  Reject malformed or empty line geometry. Cancel superseded requests and reject
  obsolete replies after viewport/source changes or layer disablement.
- Report loading, empty views and failures separately from analysis. Provide a
  manual display retry. A display failure does not prevent walkshed generation;
  an analysis retrieval failure remains an analysis failure.

## Verification and limitations

Unit checks cover source identity, containing-view caching and eviction,
malformed responses, cancellation and display-only request limits. Browser tests
use the real synthetic FeatureServer to exercise display before generation,
keyboard toggling, viewport changes, failure isolation/retry and a late response
after disablement. Real local street data is inspected separately at desktop and
narrow widths. Source completeness, pedestrian suitability and statewide
performance remain unestablished. No new runtime dependency is introduced.

This implements the viewport-network display deferred in decision 0030. Data files
and local source addresses remain outside public commits; production endpoints,
licensing and data delivery approval remain separate decisions.

## Display extent amendment (December 7, 2026)

The product owner requested network display only within generated walksheds and
slightly beyond their boundaries. This supersedes the earlier before-generation
and full-viewport display requirement. Use a provisional 300-international-foot
(91.44 m) outward margin around each actual polygon, not its bounding rectangle.
Clip source lines to those buffered polygons, preserving separate station areas
and holes. Query only overlapping view/scope bounds; the existing padded cache
may contain extra source lines, which are never rendered outside the scope.
Before generation and after clearing results, show no network. Stale results
retain their corresponding display extent until regenerated or cleared, with
the existing out-of-date warning. Zoom gating, independent retrieval, cancellation,
layer toggling and display failure handling remain in effect. The margin is map
context only and changes neither analysis, export geometry nor walking budgets.
The existing buffer dependency is now also used in the page bundle; no runtime
dependency is added. Large/multiple polygon performance remains provisional.

The approved display margin is 1,000 international
feet (304.8 m) to show more rural context. The query and analysis rules are
unchanged.

## Navigation continuity (December 8, 2026)

Retain the last successful display for the same source and walkshed scope while
an eligible viewport refreshes. Replace its GeoJSON data in place once the new
request succeeds. Cached requests reuse their clipped geometry. A failed refresh
keeps the prior streets visible and offers retry. Turning off the layer, leaving
the display scope, zooming below the display threshold, clearing walksheds or
changing their source or boundary still prevents drawing data for the old view.


## Loaded-area reuse (December 10, 2026)

Keep a deduplicated collection of source streets across successful display loads,
rather than replacing it with only the latest viewport response. Preserve its
object identity on cache hits so panning between loaded areas does not reparse
the map's GeoJSON source. Clip that collection to the existing walkshed/context
boundary; it never expands analytical geometry or changes walking costs.

Use the union of complete cached query rectangles to establish coverage. Fetch
only uncovered rectangles, preserving real gaps between separate areas. Round
query bounds outward to the service's six-decimal request precision. Retain the
15% display padding and 400 ms view debounce. Increase the provisional history
limit to 24 successful regions while retaining the 50,000-record memory limit.
New loads share the existing 16-page/30,000-feature budget across fragments.
Commit additions only after every requested part passes validation; failures or
cancellation leave the prior complete snapshot available. Eviction must not
turn an incomplete current view into a successful display.

First visits to uncovered areas still load data. Revisits to retained areas use
the existing geometry without network requests. Source changes, clearing results,
layer visibility and zoom gating retain their established behavior. This is a
display-cache change, with no data release or analytical baseline change.

## Fitted-extent visibility and loading feedback (December 14, 2026)

Remove the zoom-13 display gate so generated network context is visible at the
automatic station-fit extent and at wider scales. The walkshed-plus-1,000-foot
scope remains unchanged. Group overlapping visible polygon envelopes locally and
query separated groups independently, sharing
the existing 16-page/30,000-record budget across the complete display load, so
distant station areas do not cause an intervening regional download. Deduplicate
overlapping envelopes against complete cached and planned rectangles. Commit the
batch only after every part succeeds; cancellation, failure and cache limits
retain the prior complete snapshot. Rendering remains clipped to actual polygons.

Show unified generation/display status directly below Generate Walksheds, starting
as soon as generation runs. Use an accessible indeterminate progress bar with
Developing pedestrian network for worker processing, retrieval and map preparation,
followed by Walkshed pedestrian network ready. Without a configured source, use
Developing walksheds rather than implying a pedestrian network is connected.
Omit numeric worker progress from the ordinary panel; developer diagnostics and
error messages retain their existing information. Its custom indicator is solid,
has rounded ends and moves linearly from fully outside the left
edge to fully outside the right edge. The reset happens offscreen, so the next
pass smoothly enters from the left without reversing or visibly jumping.
The bar disappears when ready, leaving the ready message. Reduced motion disables
the animation while developing.
Do not include record/page counts or
extra details in the bar. Empty views, errors and off-scope views retain separate
map notices. After the first successful load for a source and generated scope,
viewport refreshes retain the ready message and never restart the bar. New source
or generated scope identities reset initial-load feedback; layer toggles do not.
Obsolete work cannot change a newer load.
Manual zoom controls, map gestures, keyboard navigation and Fit map also dismiss
an initial indicator that has not finished yet. Keep dismissal keyed to the source
and a generation token established when processing starts, separate from request
cancellation and readiness. This keeps dismissal valid as new geometry arrives. Retrieval
continues and the ready message appears only after successful data preparation.
New generations or source identities reset dismissal; geometry arriving later
within the same generation and additional navigation do not.
The analysis worker, walking rules, data release and request defaults are unchanged;
its FeatureServer client has an optional page-observation callback only.

## Overview map hierarchy (December 14, 2026)

At zoom 13 and wider, pedestrian-network lines use 0.95 px width and 60% opacity; their white casing uses 1.5 px and 25% opacity. Both interpolate linearly to the existing close-up widths (1.35/2.9 px) and opacities (100%/90%) at zoom 14. All walkshed outlines use 2.5 px and draw above network lines, below station markers. Standard outlines use blue (#416984). Selected outlines use orange (#e57200). Station markers retain their navy fill and white ring during selection. Fills, geometry, analytical settings and data are unchanged.
