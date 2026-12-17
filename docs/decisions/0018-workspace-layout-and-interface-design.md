# 0018. Workspace layout and interface design guidelines

Status: Accepted for the prototype; header colour, logo, environment label and control colour superseded by 0024; sidebar headings replaced by the tabbed steps of [0030](0030-stage-one-analysis-workspace.md)
Date: 2026-12-07

## Context
The first map shell was a working prototype for the basemap and the experimental walkshed engine. Its side panel mixed user inputs, development settings and map options. It had no place for later results, analysis steps or settings. Upcoming work (points, walkshed results, index analysis, export) needs a stable workspace, a shared visual language and rules that later changes can follow without redesigning the screen.

## Decision
- **Layout.**
  - A navy header holds the title, place search, an environment label, Help (an in-app dialog), and Methodology and User Guide (text links opening in new tabs).
  - A left sidebar has unnumbered workflow headings. Points and Walkshed Settings are collapsible. Index Analysis appears as an inactive heading until its method is approved.
  - The map fills the remaining width. It has fixed overlay slots: messages top-center, controls top-right, legend bottom-left, contextual cards top-left, scale and attribution bottom-right.
  - A results drawer sits below the map.
  - Below 48rem the regions stack: header, map, steps, results.
- **Colour option A.**
  - CDOT navy `#001970` for actions, selection and markers.
  - CDOT orange `#e57200` only as decoration: the header rule and selection rings and bars.
  - Neutral slate for text, borders and unscored geometry.
  - Amber for out-of-date warnings.
  - Text inputs use a `#64748b` border to meet WCAG 1.4.11.
- **Typography.** The CDOT Trebuchet MS stack is kept, at weights 400 and 700 only.
- **Developer Settings.** The street source and all debug tools move to a collapsed section at the foot of the sidebar, separate from the user workflow.
- **Undo over confirmation.** Deleting a point and clearing all points act at once and offer Undo; there is no confirmation dialog. Confirmation is reserved for actions that cannot be undone.
- **Copy.** Title Case for headings, controls and labels; sentence case for messages.
- **Features not yet working are not shown.** This covers Import File and the Project menu. The Results drawer and the inactive Index Analysis step are shown so the layout does not shift later.
- **Map controls** are application components, replacing MapLibre's navigation control, so that they share the interface's styles and keyboard behaviour.
- **Design guidelines.** [`docs/design/guidelines.md`](../design/guidelines.md) records these rules and the component patterns. Implementation briefs live in `docs/design/briefs/`. Changes to layout regions, colour roles, terminology or the undo rule need a new decision record. Wording changes to the guidelines do not.

The first implementation is specified in [brief 0001](../design/briefs/0001-workspace-layout/README.md).

## Alternatives considered
- **Keep the prototype panel and add sections to it:** no place for results or settings, and development tools stay in the user path.
- **Colour option B (orange primary actions):** white text on orange fails contrast, and orange sits too close to the amber warnings.
- **Colour option C (charcoal primary actions):** legible, but loses the CDOT identity in the controls.
- **Inter or another web font:** adds a font download and departs from the CDOT brand guide.
- **Confirmation dialogs for destructive actions:** slower for routine edits. The undo history already exists for every point change.
- **Floating panels over the map for the workflow:** they cover the analysis area and reflow poorly at narrow widths.

## Consequences
- New features attach to defined places: drawer content, new steps, overlay slots, message rules, dialogs.
- The style sheet is split into token, base, control, layout, overlay and feature files. Raw colour values are confined to the token file and map paint objects.
- Browser tests and documentation that name the old controls change in the implementing pull request.
- CDOT branding use remains provisional until CDOT confirms it for this application. No logo is shown until then.
- The guidelines are a working draft. Their accessibility rules support R-09 but do not establish conformance.

## Revisit when
CDOT confirms or changes branding requirements; usability review with intended users shows the stepped sidebar does not fit their workflow; the index method adds outputs that do not fit the drawer; or an accessibility review finds a pattern here non-conformant.
