# 0026. Sample index values for interface testing

Status: Accepted for development only
Date: 2026-12-11

## Context

The Results table needs realistic values to exercise the index workflow while the scoring methodology is pending.

## Decision

- Deterministic placeholder values exercise the index workflow and table with generated walksheds.
- Sample values are available only through Developer Settings. The setting starts off and lasts until reload.
- Score columns carry the `(Sample)` label. The step, caption and drawer summary identify sample results.
- Sample values never colour the map, are never saved in project files and are never exported.
- The sample workflow does not satisfy R-02 or R-05.

## Alternatives considered

- Show labeled placeholders to all users. Users could read them as analytical results.
- Use the team preview's named sub-indices and metrics. Those names imply an unapproved methodology.

## Revisit when

The methodology owner approves an index definition.
