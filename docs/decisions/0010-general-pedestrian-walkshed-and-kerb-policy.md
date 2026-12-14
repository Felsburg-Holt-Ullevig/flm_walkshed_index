# 0010. General pedestrian walkshed and kerb policy

Status: Accepted for experimental scope
Date: 2026-11-03

<!-- docs-check: ignore decision-unchanged editorial rewording for length; meaning unchanged -->

## Context

The first, conservative policy treated unlisted barriers as unknown. Kerb-tagged nodes therefore cut many sidewalk and crossing segments, including lowered and flush curbs. The main analytical product is a simple pedestrian walkshed.

## Decision

Pedestrian policy 0.3 lets the general pedestrian scenario cross exact `barrier=kerb` nodes. Kerb subtype and wheelchair tags alone neither block the crossing nor add a cost. Explicit access restrictions, locked nodes, conditional restrictions and other applicable rules still take precedence.

Wheelchair routing, ratings and accessibility documentation are outside the main analytical scope:

- Keep the raw accessibility attributes already available. Collect no more and calculate nothing from them.
- Existing attributes may be inspected as optional evidence.
- A wheelchair routing or rating method needs its own scope and method decision.
- Accessibility requirements for the application, its interface and exported documents still apply.

## Alternatives considered

- Treat all kerbs as unknown: keeps unnecessary fragmentation for general pedestrian travel.
- Add a wheelchair routing profile now: outside the main scope, and depends on further completeness and method decisions.
- Ignore every barrier: removes real physical and access restrictions.

## Consequences

- Archive policy and configuration 0.2 and keep its generated evidence.
- Use distinct 0.3 rule and scenario IDs, targeted tests, and regenerated classification, graph and review artifacts. Compare the results without replacing prior expectations.
- Permission for general pedestrians does not establish safety, legal access or wheelchair accessibility.
- Other policy and coverage blockers remain. Gate 3 acceptance is a separate decision.

## Revisit when

- The scope adds a different travel profile.
- Source evidence shows a kerb-related pedestrian restriction that needs a new rule.
- Accepted benchmark review finds an error in the general pedestrian interpretation.
