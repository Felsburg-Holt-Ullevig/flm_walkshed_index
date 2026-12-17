# 0011. User-defined origins and initial snapping rules

Status: Accepted initial product rules; implementation pending
Date: 2026-11-09

<!-- docs-check: ignore decision-unchanged editorial rewording for length; meaning unchanged -->

## Decision

Users add origins by clicking the map or typing latitude and longitude. A point may be a station, a stop or any other location. Analysis does not need a verified station entrance.

Snapping:

- Connect each point to the nearest walkable network location within **500 international feet**, inclusive.
- Candidates are eligible pedestrian segments and their nodes. The nearest position may be partway along a segment or at a node.
- An excluded or unresolved segment is never eligible, however near it is.
- Measure straight-line distance from the point to each candidate. The smallest distance wins.
- Traversal starts at the snapped location with the full walking budget. The connection costs no distance or time.
- Traversal keeps the source's connectivity and permitted walking directions.

When no eligible location is within 500 feet:

- Reject walkshed analysis for that point and give a clear reason.
- Do not show an empty walkshed or a zero result.
- Analyze the other valid points as usual.

A successful snap needs no user-facing flag or warning.

## Boundaries and remaining detail

- The connection is geometric. It does not test whether the short connector crosses a fence, river or railway. No barrier-aware connector or user confirmation step is required.
- Keep the internal origin, selected segment or node, offset and distance for reproducibility. They need not be shown to the user.
- At exactly equal distance, choose the candidate whose snap point has the greater latitude (the northernmost). This arbitrary preference is accepted for the initial product.
- If distance and snap-point latitude are both equal, use stable source candidate ID order, so input order cannot change the result.
- The numerical distance tolerance and the geographic distance computation still need to be specified and tested. Neither may change the 500-foot limit.
- The earlier 100-foot, charged-access and ambiguous-origin references remain historical test evidence. This decision does not change their accepted bytes or regenerate any source data, run output or expected result. It does not claim that the browser harness already supports coordinate origins.
