# Interface design guidelines

Purpose: Defines how the interface looks, reads and behaves, so new features fit the same workspace.
Status: Current. Working draft; the project lead approves changes
Read when: Making any interface change, adding a component, or choosing tokens and copy.

Updated: 2026-12-17
First applied by: [brief 0001](briefs/0001-workspace-layout/README.md)

These guidelines describe how the application's interface looks, reads and behaves. They exist so that each new feature fits the same workspace without a new layout. They are rules of thumb that hold until a reviewed change replaces them.

**Where the values live:**

- `src/ui/shell/workspace.css` holds the workspace's custom properties (`--workspace-*`) and component styles. `src/ui/styles.css` holds the shared base styles and the font stack.
- This document gives each value its role and the rules for using it.
- Where this document and the CSS disagree, fix the disagreement in the same pull request.

---

## 1. Principles

1. **The map and the workflow share the screen.** The map is the largest region. The analysis steps sit beside it, not over it. Results open below the map, not over the steps.
2. **One workflow, in order.** A workflow bar presents the steps in the order a user works: Stops, Walksheds, Index Analysis. Each step's controls appear in the sidebar beside the shared map.
3. **Start explicitly, then keep results current.** The first walkshed generation and the first index run are explicit actions. After that, automatic updates (on by default) regenerate the stages already run when stops or settings change ([decision 0034](../decisions/0034-reconciled-analysis-workspace.md)). With automatic updates off, the map shows an update notice and the Results table marks outdated rows.
4. **Undo instead of confirmation.** Destructive actions on the user's own inputs act at once and offer Undo. Open and Start Over ask for confirmation when they would replace unsaved changes.
5. **Every map action has a non-map route.** Anything done by clicking or dragging on the map should also be possible from the sidebar with a keyboard (R-09). Upload File is the keyboard route for adding stops. Moving a stop still needs the map; this is a known gap.
6. **Development tools stay out of the user path.** Street sources, debug layers and inspectors belong in Developer Settings, collapsed at the foot of the sidebar.
7. **Neutral until scored.** Interface colour comes from the muted blue accent, the dark slate ink and neutral greys. Unscored walksheds are slate. Scores take the score palette, which never doubles as an interface colour.
8. **Show only what works.** Features are shown once their actions work. No placeholder text stands in for content that does not exist yet ("coming soon"). Illustrative shapes and sample index values are always labelled as illustrative. PDF export stays visibly unavailable, with the reason beside it, until it works.

---

## 2. Layout

### 2.1 Regions

| Region | Position (≥ 48rem) | Contents | Rules |
|---|---|---|---|
| Header | top, full width, 64px minimum height plus a 1px border | CDOT logo, title, editable project name and file status, Project menu, Save, Help & Resources | Grey background (`--workspace-heading`) with ink text. No preview or beta label. The browser tab shows the project name before the application title. |
| Workflow bar | below the header, full width | Stops, Walksheds, Index Analysis tabs | APG tabs; arrow keys, Home and End move between them. |
| Sidebar | left, 304px by default | The active step's controls, then Developer Settings | Scrolls independently and can be collapsed. Drag the divider on its right edge or focus it and use Left/Right. |
| Map region | right of the sidebar | Map, overlay slots | Overlays use the slots in 2.2 only. |
| Results drawer | below the map, right of the sidebar | Comparison table, Stop Detail, export | Appears once index results exist. Drag its top edge or focus it and use Up/Down; dragging up or pressing Enter reopens it when closed. Home/End set the limits. Double-click resets the default height. The table scrolls within its own region. |
| Dialogs | browser top layer | Help, Upload File, export, project save, replacement and file errors | Modal, native `<dialog>`. Keyboard Shortcuts lists the available keys in a table. |

The skip link jumps to the sidebar.

### 2.2 Map overlay slots

| Slot | Holds | Z layer |
|---|---|---|
| top-left | Pan and box-selection tools and the street inspector | overlay |
| top center | Map messages below search, shifted left when necessary to clear the legend. At phone widths they sit below Legend and Layers. | overlay |
| top, beside the tools | Place search across all workflow steps | overlay |
| top-right | Legend, then the Layers button; the Layers list opens in the browser top layer, anchored to its button and kept in the window | overlay; list in top layer |
| bottom-right | Fit, zoom in and zoom out above the scale; attribution | MapLibre |

Do not place floating elements elsewhere on the map. A new overlay either fits a slot or needs a brief that changes this table.

### 2.3 Breakpoints

| Width | Layout |
|---|---|
| ≥ 48rem | Full desktop layout |
| < 48rem | Stacked: header (project controls and links behind a Menu button), workflow bar, larger-screen notice, map, sidebar, results. The legend starts collapsed. Controls are at least 44px. No horizontal scrolling at 320 CSS px. |

The breakpoint is `NARROW_MAX_REM` in `src/ui/breakpoints.ts`, which the script's `isNarrow` uses. Media queries cannot read custom properties, so the stylesheets write it as `(max-width: 48rem)` and `(min-width: 48.01rem)`; a unit test checks that they match. Other breakpoints are written in rem.

---

## 3. Colour

Interface palette following [decision 0024](../decisions/0024-grey-header-cdot-logo-and-muted-blue-accent.md)'s roles, with the workspace values from [decision 0032](../decisions/0032-required-concept-workflows.md). No teal or green-blue hues in the interface.

**The palette is provisional.** The workspace values were carried over without a documented selection process, and choosing the final palette is an open question ([decision 0034](../decisions/0034-reconciled-analysis-workspace.md)). Until then, the structure below lets it be revised in one place.

**Structure:**

- `src/ui/styles.css` defines the brand values (`--cdot-dark-blue`, `--cdot-orange`, `--cdot-red`) and the base roles that rules use (`--accent`, `--accent-decoration`, `--on-accent`, `--text`, `--text-muted` and others). Brand properties are never redefined.
- `src/ui/shell/workspace.css` opens with every workspace colour as a named property, grouped by role: core roles, boundaries, text, fills, warning, the Export button, elevation, and legend swatches. It also sets the base roles to workspace values.
- Component rules use these properties only, never raw values. Each property records its contrast ratio where one applies.
- Map colours are set once, in `MAP_COLORS` in `src/ui/map/palette.ts`. The map layers read them directly; the legend, stop list and street inspector read them through `--map-*` properties that the palette sets on the workspace root. A unit test checks that no stylesheet defines those properties itself. Only interface-only swatch edges and the drag-selection box are defined in `workspace.css`.

| Role | Property | Value | Use | Never |
|---|---|---|---|---|
| Ink | `--workspace-ink` | `#263b49` | Body and header text, map labels | — |
| Muted text | `--workspace-muted` | `#526575` | Secondary lines, hints, dismiss buttons | Text on tinted backgrounds without checking contrast |
| Muted blue accent | `--workspace-blue` / `--workspace-blue-hover` | `#416984` / `#34566d` | Primary buttons, pressed toggles, selected tabs | Analysis geometry |
| Focus | `--focus` | `#2b5875` | Focus ring | — |
| Header | `--workspace-heading` | `#e4ebf0` | Header and step headings | — |
| Lines and soft fills | `--workspace-line` / `--workspace-soft` | `#c8d3dc` / `#f4f7f9` | Borders, dividers, inputs on tinted areas | Input borders that must meet 3:1 |
| Stop marker | `MAP_COLORS.stop` | `#001970` | Stop markers and the legend swatch | Interface controls |
| CDOT orange | `MAP_COLORS.highlight` | `#e57200` | Selected stop rings and selected walkshed outlines | Text, or as the only sign of a state |
| Danger | `--workspace-danger` | `#a80029` | Destructive labels | Decoration |
| Warning | `--workspace-warning-*` | `#a97822` line, `#fff6df` fill, `#63400d` and `#8a4b00` text | Out-of-date and move banners, outdated rows, network-layer errors | Interface controls |
| Export | `--workspace-export` | `#287a50` | Export Results fill and Continue outlines | Analysis actions |
| Pedestrian network | `MAP_COLORS.network` | `#8f99a3` | Network display | Interface controls |
| Walkshed geometry | `MAP_COLORS.walkshedBands`, `.walkshedLine` | `#475569` fill at 18%; `#416984` outline, 2.5px | Unscored walksheds | Interface controls |
| Score palette | `SCORE_COLORS` in `src/ui/map/palette.ts` | five blues | Scored walksheds and the score legend | Interface controls |

**Rules:**

- Every text pairing meets 4.5:1. Every non-text boundary that identifies a control or state meets 3:1.
- Record the ratio beside any new pairing in the CSS.
- A state is never shown by colour alone. Pair it with shape, size, text, an icon or an ARIA state.
- New interface colours go into named properties in the block at the top of `workspace.css`, never as raw values in component rules. New map colours go into `MAP_COLORS`.
- **Known gaps, left for the palette decision:**
  - The button border (`--workspace-border-control`, 2.8:1) is below the 3:1 rule.
  - The walkshed outline uses the accent blue, which the accent's "Never" column rules out. [Decision 0021](../decisions/0021-neutral-walkshed-fill-with-outline.md) specifies a 1.5px outline in the slate band colour.
  - The interface has over twenty greys and grey-blues for borders, fills and disabled states, several nearly identical.
  - Green identifies Export and the success checkmark on map notices.
- Yellow is never used on light backgrounds (CDOT brand guide).

---

## 4. Typography

- **Font.** The CDOT brand stack (`--font-body`: Trebuchet MS first). It has two weights, used as `--weight-regular` (400) and `--weight-bold` (700); rules use these properties, never raw values. Mockups may be drawn in another face; the application does not change font to match a mockup.
- **Scale.** Four sizes, defined in `src/ui/styles.css`. Rules use these properties, never raw `font-size` values; `inherit` is the only other value.

  | Property | Size | Use |
  |---|---|---|
  | `--type-small` | 12px (0.75rem) | Labels, counts, hints, pills, the legend and the results table |
  | `--type-body` | 13px (0.8125rem) | Body, list names, inputs, buttons, messages, section headings |
  | `--type-large` | 16px (1rem) | Application and dialog titles; small glyphs such as × and arrows |
  | `--type-icon` | 20px (1.25rem) | Icon glyphs: zoom, sidebar collapse, the stop menu, the phone notice's dismiss |

  Nothing is smaller than 12px. A new size needs a guideline change, not a one-off value.
- **Numbers that align** (counts, minutes, scores) use tabular figures. Coordinates show five decimals, latitude first, with an ASCII hyphen-minus so they paste cleanly.
- **Headings follow the page outline:**
  - h1 is the application title.
  - h2 is a step, the drawer title, or a dialog title. Developer Settings uses a native disclosure summary.
  - h3 is a subsection within those.

---

## 5. Space, size and shape

Sizes, radii, focus and stacking are named properties in `src/ui/styles.css`. A unit test checks that rules use the named radii, layers and focus values.

- **Spacing:** multiples of about 4px. Spacing is not yet a named scale; it is left until the palette is settled.
- **Control sizes:**

  | Property | Size | Use |
  |---|---|---|
  | `--size-target-min` | 24px | Smallest pointer target everywhere (WCAG 2.2, 2.5.8) |
  | `--size-compact` | 28px | Table header buttons, layer rows, inline rename |
  | `--size-control` | 32px | Buttons and inputs on desktop |
  | `--size-control-large` | 36px | Place search and walkshed actions |
  | `--size-map-button` | 40px | Map tools and zoom |
  | `--size-row` | 42px | Workflow tabs and disclosure summaries |
  | `--size-touch` | 44px | Controls in the stacked layout |

- **Radii:** `--radius` (4px) for controls, lists, menus and map cards; `--radius-small` (2px) for swatches, grips and items inside a menu; `--radius-large` (8px) for dialogs, stop entry buttons, the inset Time/Distance switch and workflow footer buttons; `--radius-pill` and `--radius-round` for pills and dots.
- **Focus ring:** `--focus-width` (3px) in `--focus`, offset by `--focus-offset` (2px), or inset by `--focus-offset-inset` where controls sit edge to edge.
- **Stacking:** the `--layer-*` properties list every z-index in order, lowest first: map messages, place search, map controls, map panels (inspector, drag box), map tools, the phone workflow bar, the sidebar toggle, the skip link and the header. Results-table layers apply only inside the table. A new overlay takes a named layer.
- **Elevation:** map cards and popovers use a soft shadow; sidebar content is flat and uses dividers.

---

## 6. Components

Use these before creating anything new.

| Component | Where | Use for | Notes |
|---|---|---|---|
| Workflow tabs | `src/ui/shell/AppShell.tsx` | Stops, Walksheds, Index Analysis | APG tabs with arrow keys, Home and End. |
| Disclosures | Button with `aria-expanded` or native `details` | Optional settings, Developer Settings, Legend, Edit Stops, phone header menu | Opening does not move focus. Escape and an outside click close the phone header menu, and focus returns to Menu. |
| Layers list | `popover="manual"` fieldset | Map layers and Simplified Basemap Labels | Positioned against its button and kept in the window. Escape and outside click close it; focus returns to the button. |
| Action menus | Button + group of actions | Stop actions (Zoom To, Rename, Move, Delete) and the Project and Help & Resources menus | Arrow keys, Home/End, Escape, Tab. Destructive items in red, last. Menus stay inside the viewport. |
| `Modal` | `src/ui/workspace/Modal.tsx`, native `<dialog>` | Help, Upload File, export, project save, replacement and file errors | Focus returns to the opener. |
| `StationUpload` | `src/ui/locations/` | CSV, GeoJSON, KML and zipped-shapefile stop files | Format hints, expandable examples and a CSV template; a focusable preview with record numbers, status and Include checkboxes. File errors keep current stops. Add or Replace is one undo step. |
| `ResizeHandle` | `src/ui/workspace/` | Sidebar and results drawer | Separator role with a value; arrow keys and Home/End resize; Enter or double-click resets. |
| `ResultsPanel` | `src/ui/results/` | Comparison table and Stop Detail | Frozen No. and Stop columns, sortable headers, selection shared with the map, out-of-date rows. |
| Map messages | `.map-feedback` in `AppShell.tsx` | Status, basemap and network-layer messages | Polite status messages use icons and text. Instructions use light blue, confirmations use a green check on white, warnings use amber and errors use red. Actions wrap when space is limited. |
| Larger-screen notice | `.narrow-guidance` | Advice below 48rem | Dismissal lasts for the browser session. |
| Fields | Label above input | All text entry | Errors sit under their own field, linked by `aria-describedby`, with `aria-invalid`. |
| Icons | Inline 24-unit stroke SVG, `currentColor` | Controls and status | Decorative only (`aria-hidden`). The control has visible text or an `aria-label`. Do not import an icon library without a dependency decision. |

- **Stop actions** are separate outlined rectangles with 8px corners for Add on Map and Upload File. Their height matches the Time and Distance switch. Use 16px sidebar insets, 20px above controls and between sections, and 12px between related controls. A collapsed Example Stops section below the list identifies beta scenarios.
- **Step actions** follow the settings. On desktop, reserve 22.5rem above the action when space allows. Longer content can scroll while the action stays visible. Continue buttons use a green outline, pale green fill and right arrow for navigation. Filled primary buttons run calculations. The user advances manually after reviewing walksheds.
- **Stop rows** show the stop's number badge and its name, with no dividers between rows. Default names use the number. Rename replaces the name with an input in the same row; Enter or leaving the field saves, Escape cancels, and a blank name shows an error. A renamed stop's badge is described as "Stop number N". Undo, Redo and Clear All Stops sit together below the list. [Decision 0022](../decisions/0022-stable-point-numbers.md) defines how numbers are assigned and retained.
- **Walk settings** offer Time or Distance, with a 10-minute default, and optional crossing delay and automatic updates.

---

## 7. Interaction rules

- **Modes.** A toggled mode (Add on Map, Move) shows an instruction on the map and ends with Escape, a second press, or Save or Cancel in the stop list. Only one mode is active at a time.
- **Map navigation.** Middle-button drag pans the map in every mode. The scroll wheel zooms while Select is active. Both gestures preserve the active mode.
- **Selection.** The map, stop list and Results table share selection. The selected stop marker gains an orange ring, and the selected Results row scrolls into view.
- **Filtering** affects lists only. It never changes analysis inputs, numbering or the map. The stop search stays in place while filtering, with an 8px gap above the list. Adding or importing a stop that the filter would hide clears the filter.
- **Undo.** Every stop change, including Clear All Stops and imports, goes through the undoable reducer. Undo and Redo name the change they reverse. Opening or starting a project resets undo history. Ctrl/⌘+Z and Ctrl/⌘+Shift+Z (or Ctrl+Y) work outside text fields.
- **Escape** closes the innermost open thing: menu, popover, inline form, dialog, then add mode. Each component stops propagation once it has handled Escape.
- **Focus.**
  - Opening a form or menu moves focus into it. Opening a popover or disclosure does not.
  - Closing anything returns focus to its trigger.
  - Deleting an item moves focus to the next item, then the previous, then the add action.
- **Messages.** Restoring browser-stored stops on startup fits the map to them without a notice.
  - Text is sentence case and short.
  - Explain what happened and what the user can still do. For a correctable input, name the field, file or row and give the exact correction.
  - Use product terms and control labels. Keep service responses, internal limits and developer setup instructions out of workspace messages.
  - An action appears when one fixes the situation (Undo, Update Walksheds).
  - Adding, deleting, importing or clearing stops shows a message with Undo. Opening a project reports its stop count. These messages clear at the next stop change, so Undo always reverses the change the message names.
  - Choosing a search result that is not a stop shows "Showing ‹place›." with Add Stop Here.
  - A control that is unavailable for a reason other than a field error says why beside it, linked by `aria-describedby` (Create Walksheds without stops or during a move; Run Walkshed Index without current walksheds; PDF export). The reason disappears once the control is available.
  - A dismissal applies to the current map or street display event. A later failure can show the same message again. Retry Map and Retry Search preserve the workspace. Dense views keep available streets visible and mark partial coverage in the legend and Layers.
  - Status, basemap and network-layer messages on the map have a dismiss button. The add-on-map instruction stays while the mode is active. It shows the Esc shortcut when the desktop sidebar is open and offers Done Adding when collapsed or at phone width.
  - Project open confirmations expire after 5 seconds, individual stop changes after 8 seconds, and imports and clears after 10 seconds. The timer pauses on hover, while focus is inside the message, or while the browser tab is hidden. It starts after add mode ends. Expiration preserves undo history. Other notices have no timer.
- **Pointer.** The map shows an arrow, not an open hand, until a drag starts, then MapLibre's grabbing hand. Add on Map shows a crosshair; a stop or walkshed under the pointer shows a pointing hand; a stop being moved shows an open hand.
- **Motion.** The desktop sidebar slides open and closed over `SIDEBAR_SLIDE_MS`. Drag resizing and chevron changes are immediate. Reduced motion disables the sidebar slide, network progress animation and map transitions. Interface delays and animation lengths are named in `src/ui/timing.ts`.

---

## 8. Copy

- **Terminology.**
  - "Stop" in the interface, for any user-defined origin ([decision 0033](../decisions/0033-stop-as-the-interface-term.md)).
  - "Add on Map", "Upload File", "Rename", "Clear All Stops".
  - "Walkshed", "Walk Time", "Walking Speed (mph)".
  - "Generate" for running analysis; "Update" when re-running stale results.
  - "Developer Settings" for development tools.
- **Title Case** for headings (including table column and row headings), buttons, menu items, navigation and skip links, field, checkbox and radio labels, fieldset legends, disclosure summaries, map legend entries, dialog titles and icon-button names.
  - Articles, coordinating conjunctions and prepositions of four or fewer letters stay lower case.
  - The exception is the first or last word, which is always capitalised.
- **Sentence case** for messages, hints, errors, placeholders and body text.
- Say "Select" in instructions, except for pointer actions on the map ("Click the map…").
- Units are always visible beside a value (min, mph, ft). Field labels name the unit when the field has no adjacent unit, as a lower-case abbreviation in parentheses: "Walk Time (min)", "Walking Distance (mi)", "Street Crossing Delay (sec)".
- Errors say what is wrong and how to fix it, and name the expected range or format. Example: "Files must be 5 MB or smaller."
- Do not add explanatory paragraphs to steps, including instruction lines at the top of a step. Use a hint only to explain why an action is unavailable. How-to text belongs in Help.

---

## 9. Map styling

- **Stop markers:** navy dots with a white outline and the stop name beside them. Selected stops take an orange outline.
- **Walksheds** before scoring: slate fill at 18% opacity with a slate outline, beneath basemap labels ([decision 0021](../decisions/0021-neutral-walkshed-fill-with-outline.md)). Scored walksheds take the score palette. Illustrative circular buffers are dashed and labelled in the legend.
- **Pedestrian network** display: quiet grey `#8f99a3`.
- **Basemap:** Walking road lines stay at 35% opacity with or without the pedestrian network. Trails use muted green (`#81957b`), 1.1px width and 66% opacity in both states. [Decision 0038](../decisions/0038-consistent-walking-basemap-styling.md) records the road and trail styling. Interstate shields, faded rail and the `#F5F5F5` background follow [decision 0036](../decisions/0036-walking-basemap-overview-emphasis.md).
- **Debug layers** (reachable and downloaded streets, inspected street) keep their distinct colours. They appear only through Developer Settings.
- **Legends** describe what is visible: a row appears and disappears with its layer.
- **Scored outputs** use sample values today. An approved scoring method needs its palette confirmed with the method owner, colour-vision-safe and distinct from navy and orange, and recorded in a decision.

---

## 10. Accessibility baseline

The legal requirement is WCAG 2.1 AA; the engineering target is WCAG 2.2 AA (R-09).

- Keyboard access to every function, with a visible focus ring (3px navy).
- The skip link goes to the analysis steps.
- No horizontal scrolling at 320 CSS px. Content is usable at 400% zoom.
- Names, roles and states use native elements first, then the WAI-ARIA Authoring Practices patterns named in section 6.
- In forced-colors mode, every control keeps a visible boundary.
- Automated checks do not establish conformance. Each interface change records a manual keyboard and narrow-width check (`docs/validation.md`).

---

## 11. Process

- **Briefs.** A significant interface change starts as a brief in `docs/design/briefs/NNNN-slug/`, with:
  - `README.md`: the specification.
  - `mockups/`: static HTML and PNG references. Purple callouts mark annotations. Mockups are illustrative where the brief says so.
  - Drafts of any decisions and guideline changes it needs.

  The implementing pull request moves the drafts into place and updates the briefs index. See `briefs/README.md`.
- **Changing these guidelines.**
  - Edit this file in the pull request that needs the change, and say why in the description.
  - Changes to the layout regions, colour roles, terminology or the undo-versus-confirm rule also need a decision record.
  - Wording and clarifications do not.
- **Colours and sizes** change in the CSS, with this document updated to match.
- **Mockups** are evidence, not specifications. When a brief and its mockup disagree, the brief wins. The implementing PR lists visible differences from the mockups.
