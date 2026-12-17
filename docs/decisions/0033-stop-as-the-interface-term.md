# 0033. "Stop" as the interface term for user-defined origins

Status: Accepted
Date: 2026-12-17

## Context
Decision 0019 chose "point" for user-defined origins. The design integration workspace (decision 0030) used "stop" throughout its interface, and the two workspaces are being reconciled into one. The project lead chose a single term for the reconciled interface. The tool's users mostly analyse transit stops, mobility hubs and similar places that riders walk to.

## Decision
- **Interface text.** "Stop" names a user-defined origin in all interface text, messages, help text and default names ("Stop N").
- **Exports.** Export column headers, sheet names and layer names use "stop" (for example, "Stop ID", "Stop results" and the `stops` shapefile layer).
- **Code and storage.** Identifiers and storage keys keep "location" and "station" until the next data-model revision, as decision 0019 set out. Renaming them would change stored formats without changing behaviour.
- **Existing names.** Names users already saved are not changed.
- **Requirements.** Requirement text keeps "station" where it describes the transit use case.

This supersedes decision 0019.

## Alternatives considered
- **"Point" (decision 0019):** neutral, but reads as a geometry term rather than a place riders walk to.
- **"Station":** too narrow for bus stops and hubs.
- **"Location":** overlaps with place-search results and device location.

## Consequences
- Browser tests and documentation that quote interface text use "stop".
- Interface text and code identifiers use different words until the data-model revision.
- Export consumers see "stop" column and layer names.

## Revisit when
The data model for stops is revised, or user feedback shows another term is clearer.
