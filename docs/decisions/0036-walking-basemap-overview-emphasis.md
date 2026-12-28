# 0036. Walking basemap overview emphasis

Status: Accepted for the prototype; trail treatment superseded by [0038](0038-consistent-walking-basemap-styling.md)
Date: 2026-12-17

## Context

Decision [0015](0015-basemap-styles-labels-and-caching.md) muted Interstate shields, omitted rail ties, faded rail lines at overview zooms and drew trails wider and darker at overview zooms in the Walking focus basemap. The design-integration workspace dropped the shield and rail treatments. Decision [0035](0035-walking-basemap-roads-and-trails.md) drew trails at their published width in the close-up green at every zoom. At overview zooms, trails were then hard to see and shields and rail drew attention away from walksheds.

## Decision

In Walking focus:

- **Interstate shields** use a quieter copy of the source sprite (slate and dusty red, same shape and route numbers). Below zoom 11, shields are at least 850 px apart. From zoom 11, the label preset's spacing applies.
- **Rail** has no ties. Rail lines are pale grey at 35% of the source opacity through zoom 14.1, rising to 85% at zoom 16, where crossings matter for reading walkshed gaps. Rail lines still appear no earlier than the roads around them.
- **Trails** are green `#5FAF70` at 1.8 times the published width through zoom 15, easing to `#8FC79B` at 1.2 times by zoom 17. A width already given as zoom stops is scaled by 1.8 without easing. This supersedes 0035's single colour and published width. The legend's Trails sample uses the overview green.
- **Background** returns to 0015's `#F5F5F5` from the workspace's `#F0F0F0`.
- Unchanged from 0035: local roads start no later than trails, and trail names stay dark green.

## Alternatives considered

- Keep 0035's published width and close-up green at every zoom: rejected because trails are hard to see at the zooms used to compare stops.
- Ease trails to the published width rather than 1.2 times: not chosen, to keep 0015's tested values.

## Consequences

- Trails read as more prominent than local roads at overview zooms and settle close to road weight when zoomed in.
- When the pedestrian network display is on, the existing quiet trail style still replaces these trail values.
- One other Walking focus difference from 0015 remains unrecorded and needs review: building footprints start at zoom 14.

## Revisit when

- OIT changes the shield sprite, rail or trail layers.
- Reviewers find trails too heavy at overview zooms or rail too faint close in.
