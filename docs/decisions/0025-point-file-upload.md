# 0025. Point file upload

Status: Accepted for the prototype
Date: 2026-12-11

## Context

The Points step supports map clicks and coordinate entry. Users with an existing point file need a way to review and add its records in one operation.

## Decision

Read CSV, GeoJSON FeatureCollection and KML files in the browser. The reader accepts WGS 84 decimal degrees, with a 5 MB file limit and a 2,000 record limit. A project can hold up to 100 points.

The preview lists every record. Records with invalid geometry, invalid coordinates or oversized names require correction in the source file. Coordinates rounded to five decimal places identify possible duplicates. Compare records with earlier importable records in the same file and, when adding, with current points. CSV preview record numbers identify the starting line in the file. Possible duplicates start unselected and can be included explicitly. Source identifiers can supply a display name when the name field is empty. They are not stored as identifiers.

Add or replace the chosen points in one undoable action. Append continues the current numbering sequence. Replace starts at 1 and Undo restores the previous points and sequence. File errors leave the current workspace intact.

## Alternatives considered

- Editable preview cells require additional validation and editing behavior. Correct records in the source file.
- Shapefile support requires a new decoding dependency. Defer it pending approval.

## Consequences

The file is read locally. Selected point coordinates enter the existing workspace and follow its configured analysis and storage behavior. Point files introduce no runtime dependency.

## Revisit when

The data model adds source identifiers or users need shapefile support.
