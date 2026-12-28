# 0037. Network display reuse

Status: Accepted for the local prototype
Date: 2026-12-22

## Context

Independent display requests could reach their page or feature limits even after a successful walk analysis. Overview styling also hid streets at low zooms.

## Decision

Amend [0031](0031-viewport-pedestrian-network-layer.md) for the prototype. Read a clipped copy of the current run's source streets and complete download rectangles from the worker. Keep the 1,000-foot display margin. Query gaps separately, using the configured source for reopened projects. Merge by source feature ID. Use continuous paths and MapLibre worker tile simplification, with visible strokes at overview scales.

Keep display limits. On a limit, show available validated lines with a partial coverage label. Cache validated rectangles that finished before the limit. Incomplete rectangles do not count as covered areas. If no lines are available, mark the layer hidden for that view. Reevaluate coverage as the view changes.

## Consequences

Map requests, clipped paths and simplified tiles never feed the graph or calculations. Available streets describe source linework and do not establish reachability. Project files continue to exclude street data.
