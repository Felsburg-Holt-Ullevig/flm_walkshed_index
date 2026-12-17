# 0015. Basemap styles, labels and caching

Status: Accepted for the prototype; typography and data-source approval pending; traffic counting added by [0028](0028-parallel-street-downloads.md)
Date: 2026-11-25

## Context
The OIT vector basemap adopted in [decision 0014](0014-map-renderer-and-provisional-basemap.md) loaded slowly and competed visually with walkshed overlays. Its label data limits label control, and its place names lack hierarchy.

**Load time.** Measured in headless Chrome at 1366×800, at the default Denver view, three runs each. A first visit took 6.8–10.2 s to a fully drawn map; a return visit took 2.4–3.0 s.
- The three label font files took 2–7.7 s. Each is about 75 kB, is served uncompressed, and waits 2.2–2.5 s for its first byte.
- Every service response is marked `Cache-Control: max-age=0, must-revalidate`, so return visits revalidate every file.
- The style request waited for the lazily loaded map engine.

**Label data.** Decoding the service's tiles at zoom 6–16 showed that label features carry only `_name`, `_label_class` and `_len`.
- Road labels come in four fixed classes; there is no road type or functional class.
- Local road and trail names exist from zoom 14, but the published style shows them from 15.9.
- Place names are one point layer that mixes municipalities with unincorporated localities. It has no type or population and is absent above zoom 10.
- Municipal boundary polygons have no attributes. The tiles have no neighbourhoods, sidewalks or transit stops.

## Decision
**Loading**
- Start the style request on first render, in parallel with the map engine download.
- Serve label glyphs with the application: Noto Sans Regular, Italic and Bold (SIL Open Font License), ranges 0–255, 256–511 and 8192–8447. Each published font maps to the nearest Noto Sans style. The published fonts (Avenir Next LT Pro, Tahoma) are commercial and are not redistributed.
- In production builds, a service worker caches responses from the vector basemap host. It serves the cached copy and refreshes it in the background. Entries are limited to 3,000 and are not served after seven days, except when the network fails.

**Styles**
Every style is a rewrite of the published style as it loads, keyed to tile data layers (`source-layer`) rather than layer IDs:
- muted;
- dark;
- high contrast;
- minimal;
- walking focus (default), with colour reserved for trails, parks and water because the tiles have no pedestrian infrastructure. Background `#F5F5F5`, park fill `#C3ECB2` and water fills and lines `#AADAFF`. Pattern fills such as wetland and ice keep their sprite images. Dams, weirs, locks and spillways stay pale grey. The city-limit fill is transparent. Trails are soft green, wider at overview zooms and narrower and lighter between zoom 15 and 17, with dark green names;
- tinted.

The published style, the dynamic map service and a plain background remain available. `?basemap=` selects a style. The application offers no style switcher; a style is chosen only by editing the address, and an unrecognised name opens the default.

**Walking detail by zoom**

- Show major street lines from zoom 11.2 and local street lines from zoom 13.5 in the current source style, subject to tile availability. With the default walkshed label preset, local street names start at zoom 14.
- Omit city dots across zoom levels and retain place names. Mute Interstate shield colours while preserving shield shape and route-number text. Below zoom 11, increase highway shield spacing to at least 850 px. At zoom 11 and above, keep the selected label preset's spacing.
- Omit rail ties at all zooms. Draw pale grey rail lines at 35% of source opacity through zoom 14.1, rising linearly to 85% at zoom 16. Increased contrast at close zooms helps reveal rail crossings when examining walkshed gaps. The tile layer has no attributes that distinguish light rail, commuter rail and freight.

**Labels**
A walkshed label preset (default; `?labels=original` disables it):
- local road and trail names from zoom 14;
- bold and larger major road names;
- wider label spacing and padding;
- placeholder names ("Private Rd") hidden;
- no halo on road names, which are drawn beside their road; a thin halo (1.5 px) remains on trail names, which sit on the trail line, and on park, water and place names;
- regional names hidden above zoom 12;
- collision priority, from highest: shields, major roads, place names, trails and parks, neighbourhoods, local roads, water and regional names.

**Place names**
`public/data/place-labels.geojson` (560 points, about 93 kB), built by `scripts/build-place-labels.mjs`, replaces the tile place names:
- municipalities and census-designated places from the U.S. Census Bureau (TIGERweb 2020), ranked into three tiers by 2020 population;
- label positions from USGS GNIS populated-place points (454 of 482 matched by name within 40 km). The Census internal point is only guaranteed to lie inside a place, and was about 9 km from downtown Denver;
- Denver neighbourhood names from OpenStreetMap (ODbL), clipped to Denver's Census boundary: 42 district-scale names (`place=suburb`) from zoom 12 and 49 smaller areas from zoom 14. Denver's own statistical-neighbourhood service was not used, because its terms require users to indemnify the City and County of Denver.

Municipalities are drawn in bold spaced capitals, unincorporated communities in regular type, and neighbourhoods in italic spaced capitals. They are visible to zoom 15–17.

## Evidence
Same method as the baseline above, after the changes:

| | Before | After |
|---|---|---|
| First visit | 6.8–10.2 s | 1.6–4.2 s (median about 2.3 s, with or without the service worker) |
| Return visit | 2.4–3.0 s | 0.50–0.52 s (one run 1.2 s) |

The service's response time varied widely between runs. Visual checks covered each style at desktop width and at 390 px, and place labels at zoom 10–15. Other browsers, devices and network locations were not measured.

## Alternatives considered
- Leave fonts on the service: about 5 s of each first visit.
- Redistribute the published fonts: licence not available.
- Write a complete custom style: more control and no style request, but a separate design effort. Retained as an option.
- Use another provider's basemap (OpenFreeMap, Protomaps, MapTiler, Esri): different data and terms. Not pursued while the state basemap is preferred.
- Restyle only CDOT's place points with a fixed municipality list: improves hierarchy only to zoom 10.

## Consequences
- **Labels look different from the published map.** Label typography changes from Avenir/Tahoma to Noto Sans. Characters outside the bundled ranges are not drawn.
- **Return visits can be stale.** They show the basemap as last cached, and an OIT update appears one visit later. Cached responses occupy browser storage, about 10–30 MB at the limit.
- **Style rewrites can silently stop applying.** They depend on the tile data layer names; if OIT renames them, a variant stops restyling those layers without an error.
- **New data sources need approval.** Census and USGS data are public domain. OpenStreetMap data requires attribution and keeps the place-label file under the ODbL. The data owner should approve these sources, and the typography change, before use beyond the prototype.
- **Neighbourhood coverage is Denver only, and partial.** OpenStreetMap names about 45 of Denver's 78 statistical neighbourhoods; areas such as Washington Park, Congress Park and Cherry Creek are unlabelled. Place populations are from 2020 until the file is rebuilt.
- **The source data has quirks.** Its capitalisation ("18Th St") and inconsistent road-name variants cannot be corrected in the style.

## Revisit when
- The data owner declines a source or the typography change, or official neighbourhood names are needed for reporting.
- OIT changes the service's tile data layers, cache headers or fonts.
- Measured load times on the CDOT host differ materially from these.
- A custom or self-hosted basemap is adopted.


## Walking basemap visibility and trail key (December 14, 2026)

In Walking focus, local-road lines begin no later than the earliest COTREX trail
line in the loaded style. Earlier roadway visibility is retained. The published
style currently starts trails at zoom 13.5894 and local roads at 13.8524; the
walking variant aligns those lines at 13.5894. This does not change trail start
zoom, label thresholds or the other basemap variants. Road and trail geometry
was confirmed in the Steamboat source tiles at zooms 13 and 14.

Trail lines use the existing close-up light green (#8FC79B) at every zoom.
The width multiplier and zoom easing were removed so trails retain the published
1.33333 px width, matching local roadways at every zoom. Trail-name text retains its readable
dark green. The map legend includes a Trails line sample using the same exported
color as the style, shown when the Walking focus basemap is enabled. These are
presentation changes and do not change pedestrian-network analysis or data.
