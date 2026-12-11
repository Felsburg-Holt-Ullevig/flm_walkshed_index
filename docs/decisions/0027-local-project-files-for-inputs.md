# 0027. Local project files for inputs

Status: Accepted for the prototype
Date: 2026-12-11

## Context

Users need to save a named set of points and walking settings for later use. Browser storage recovers points on the same browser. A local file supports moving the inputs between sessions and browsers.

## Decision

- Save an `.flm.json` file with format `flm-walkshed-project`, version 1, a save timestamp and the application commit label. Store the project name, point IDs and display numbers, WGS 84 decimal-degree coordinates, the next point number, walk time in minutes and walking speed in mph.
- Validate the complete set of inputs before applying it. Ignore unknown fields in a supported version. Reject files over 1 MB, malformed files and unsupported versions.
- Open restores the inputs, starts fresh undo history, clears walksheds and sample index values, and fits the map to the restored points. New starts an untitled project and retains the walking settings.
- Request confirmation before replacing a project with unsaved changes and points. An explicit save provides the baseline for subsequent edits. A restored browser point list counts as unsaved until a project is saved or replaced.
- Limit the file to inputs. Exclude the street source address and token, generated walksheds, sample values, map view, and developer settings.

## Alternatives considered

- Save the team preview's full workspace state, including geometry, index values and view state. Derived geometry becomes stale when inputs or data sources change.
- Save the street source address. The address is a Developer Settings choice and its optional token is session-only under [decision 0023](0023-session-only-arcgis-street-source-tokens.md).

## Revisit when

Walkshed generation takes long enough to warrant saving generated results, or the approved methodology defines saved index outputs.
