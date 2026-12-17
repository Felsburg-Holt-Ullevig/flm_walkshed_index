# 0024. Grey header, CDOT logo and muted blue accent

Status: Accepted for the prototype; title, link and focus colours replaced by the provisional workspace palette of [0034](0034-reconciled-analysis-workspace.md)
Date: 2026-12-11

## Context

[Decision 0018](0018-workspace-layout-and-interface-design.md) established a navy header and navy controls, with the logo deferred pending CDOT branding confirmation. The project lead directed a lighter header with the CDOT logo and a softer control colour.

## Decision

- Use a grey header (`#e4ebf0`) with a 1px border (`#aabcc9`). Place the CDOT logo before the title. Use CDOT navy (`#001970`) for the title, links, narrow menu icon and focus ring.
- Use muted blue (`#3b5a8f`) for controls, markers, badges and interface accents, with `#2f4b7c` for primary hover. Use `#eef2f8`, `#7f93b8` and `#f6f8fb` for the tint, tint border and subtle tint. Exclude teal and green-blue interface accents.
- Remove preview wording from the interface.
- Show point selection with the tinted list row, orange left bar and selected state. Keep the orange (`#e57200`) ring on the larger selected map marker.

## Alternatives considered

- Retain the navy header. The project lead chose a lighter header.
- Use steel blue (`#416984`). It reads as teal.
- Use a darker accent (`#2f4b7c` or `#34508a`). These colours are less distinct from the navy header text.

## Consequences

CDOT branding remains provisional pending CDOT confirmation. The logo is a static asset at `public/cdot-logo.png`. Orange marks selection.

## Revisit when

CDOT issues branding guidance for this application.
