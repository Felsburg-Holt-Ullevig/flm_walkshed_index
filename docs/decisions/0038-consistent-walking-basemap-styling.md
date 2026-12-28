# 0038. Consistent Walking basemap styling

Status: Accepted for the prototype
Date: 2026-12-28

## Context

Generating walksheds or toggling the pedestrian network changed the apparent weight of roads and trails. The basemap should look consistent through those actions.

## Decision

In Walking focus, render roads at 35% opacity and use muted green trails (`#81957b`) at 1.1 px and 66% opacity, independent of pedestrian network visibility. Use the same green in the Trails legend. This supersedes the trail treatment in [0036](0036-walking-basemap-overview-emphasis.md). The shield, rail and background treatments in that decision still apply.

## Consequences

The pedestrian network remains a separate visual layer. The styling has no effect on walkshed calculations.
