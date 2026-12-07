<!-- Draft for brief 0001. On placement set "Status: Accepted for the interface; data and export terms pending the data model revision" and delete this comment. Links are written for docs/decisions/. -->
# 0019. "Point" as the interface term for user-defined origins

Status: Proposed
Date: 2026-12-07

## Context
User-defined origins have been called "locations" in the prototype interface and "stations" in requirement R-04 ("Station input"). Users may analyse stations, stops, mobility hubs or arbitrary places, so "station" is too narrow. "Location" is easily confused with place-search results and the user's own position. Interface, documentation and exports need one term.

## Decision
- **Interface text.** "Point" names a user-defined origin in all interface text: "Add Point", "Add by Coordinates", "Filter Points", "Zoom to All Points", "Point N" as the default name, and every message.
- **Code and storage.** Identifiers and keys keep "location" (`Location`, `locationsReducer`, `flm-walkshed-index:locations`, the `locations` overlay files) until the next data-model revision. Renaming them now would change the stored format and many modules without changing behaviour.
- **Existing names.** Names users already saved are not changed. Only new default names use "Point N".
- **Requirements.** Requirement text keeps "station" where it describes the transit use case. New documentation describing the interface uses "point".

## Alternatives considered
- **"Station":** too narrow for stops, hubs and other origins, and confusing for non-transit points.
- **"Location":** overlaps with place-search results and device location.
- **"Origin":** accurate for routing, but technical for most users.
- **Rename code identifiers now:** a storage migration and a large diff with no user benefit yet.

## Consequences
- Interface text and code use different words for the same thing until the data-model revision. Comments at the domain type note the mapping.
- Browser tests and documentation that quote interface text change with the implementing pull request.
- Export column names are decided with the export format. They should use "point" unless a data-contract reason says otherwise.

## Revisit when
The data model for points is revised (for example, to add ridership or forecast fields under R-04); export formats are defined; or user feedback shows another term is clearer.
