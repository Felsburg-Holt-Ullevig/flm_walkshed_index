# Interface design guidelines

Purpose: Defines how the interface looks, reads and behaves, so new features fit the same workspace.
Status: Current. Working draft; the project lead approves changes
Read when: Making any interface change, adding a component, or choosing tokens and copy.

Updated: 2026-12-11
First applied by: [brief 0001](briefs/0001-workspace-layout/README.md)

These guidelines describe how the application's interface looks, reads and behaves. They exist so that each new feature fits the same workspace without a new layout. They are rules of thumb that hold until a reviewed change replaces them.

**Where the values live:**

- `src/ui/styles/tokens.css` is the single source of exact values (colours, sizes, radii, shadows, layers).
- This document gives each token its role and the rules for using it.
- Where this document and `tokens.css` disagree, fix the disagreement in the same pull request.

---

## 1. Principles

1. **The map and the workflow share the screen.** The map is the largest region. The analysis steps sit beside it, not over it. Results open below the map, not over the steps.
2. **One workflow, in order.** The sidebar presents steps in the order a user works: Add Points, Create Walksheds, Run Index Analysis, and later steps as they arrive. A step that is not yet available is shown inactive, without explanatory filler.
3. **Explicit actions, visible state.** Nothing recalculates on its own (requirement R-08). When inputs change, the map shows an update notice while outdated walkshed polygons are visible. The walkshed action changes to Update Walksheds, and the Results table identifies outdated rows.
4. **Undo instead of confirmation.** Destructive actions on the user's own inputs act at once and offer Undo. Open Project and New Project ask for confirmation when they would replace a project with unsaved changes and points.
5. **Every map action has a non-map route.** Anything done by clicking or dragging on the map can also be done from the sidebar with a keyboard (R-09).
6. **Development tools stay out of the user path.** Street sources, debug layers and inspectors belong in Developer Settings, collapsed at the foot of the sidebar.
7. **Neutral until scored.** Interface colour comes from the muted blue accent, CDOT navy for header text, and neutral slate. Analysis geometry stays neutral grey until an approved scoring method gives colour a meaning. A later score palette therefore never collides with interface colours.
8. **Show only what works.** Features are shown once their actions work. Placeholders appear only where layout stability needs them (the empty Results drawer and inactive Run Index Analysis step). Run Index Analysis becomes active only when sample values are enabled in Developer Settings.

---

## 2. Layout

### 2.1 Regions

| Region | Position (≥ 48rem) | Contents | Rules |
|---|---|---|---|
| Header | top, full width, 56px minimum height plus a 1px border | CDOT logo, then title, place search, Project, Help, Methodology, User Guide | Grey background (`--color-header-bg`) with navy text. |
| Sidebar | left, `--sidebar-width` (320–360px by default) | Steps, then Developer Settings | Scrolls independently. Drag the full-height divider on the right edge or focus it and use Left/Right to adjust the width. Home/End set the minimum/maximum. Each step has a 2px divider and inset content. More than one can be open. |
| Map region | right of the sidebar | Map, overlay slots | Overlays use the five slots in 2.2 only. |
| Results drawer | below the map, right of the sidebar | Results title, summary and per-point table | 44px minimum collapsed height. The caret opens a preview of up to six rows. On desktop, drag the top edge from any height, including closed, or focus the bar and use Up/Down to resize. Home/End set the minimum/maximum. Double-click either resize bar or press Enter on it to restore the default size. The table scrolls within its own region. |
| Dialogs | browser top layer | Help, Upload File, project save, replacement and file errors | Modal, native `<dialog>`. |

DOM order is header, map region, sidebar, sidebar resize handle, drawer. CSS grid places the sidebar on the left. The skip link jumps to the sidebar.

### 2.2 Map overlay slots

| Slot | Holds | Z layer |
|---|---|---|
| top-center | Message stack | `--z-map-messages` |
| top-right | Map controls (zoom, fit, layers), with their popovers opening to the left | `--z-map-controls`; popovers `--z-popover` |
| top-left | Contextual cards (street inspector; later, point details) | `--z-map-overlay` |
| bottom-left | Legend | `--z-map-overlay` |
| bottom-right | Attribution button left of the scale, with credits above (MapLibre controls) | MapLibre |

Do not place floating elements elsewhere on the map. A new overlay either fits a slot or needs a brief that changes this table.

### 2.3 Breakpoints

| Width | Layout |
|---|---|
| ≥ 48rem | Full desktop layout |
| < 48rem | Stacked: header (with menu), larger-screen notice, map, messages, steps, Developer Settings, results. The map stays pinned as the page scrolls. Controls are at least 44px. No horizontal scrolling at 320 CSS px. |

The CSS breakpoint and the `NARROW_QUERY` constant in `AppShell.tsx` must stay identical.

---

## 3. Colour

Interface palette adopted in [decision 0024](../decisions/0024-grey-header-cdot-logo-and-muted-blue-accent.md). No teal or green-blue hues in the interface.

| Role | Token | Value | Use | Never |
|---|---|---|---|---|
| Brand navy | `--color-navy` | `#001970` | Header text, title, focus ring | Large background fills inside the sidebar |
| Muted blue accent | `--color-accent` / `--color-accent-hover` | `#3b5a8f` / `#2f4b7c` | Primary buttons, pressed and expanded toggles, checkbox accent | Analysis geometry |
| Accent tint | `--color-accent-tint` / `--color-accent-tint-border` / `--color-accent-tint-subtle` | `#eef2f8` / `#7f93b8` / `#f6f8fb` | Selected rows, pressed toggles, open inline forms, narrow notice | Text |
| Header | `--color-header-bg` / `--color-header-border` | `#e4ebf0` / `#aabcc9` | Header background and border | — |
| CDOT orange | `--color-orange` | `#e57200` | Selection ring on map markers, selected-row bar | Text, icons, buttons, or as the only sign of a state (3.1:1 on white) |
| CDOT red | `--color-red` | `#c3002f` | Errors, invalid input borders, destructive labels | Decoration |
| Slate text | `--color-text` / `-secondary` / `-muted` / `-disabled` | `#0f172a` / `#334155` / `#475569` / `#64748b` | Body / labels / secondary lines / disabled and placeholders | Text below `-muted` on tinted backgrounds without checking contrast |
| Dividers | `--color-divider` | `#e2e8f0` | Section rules, list rows, card borders | Input borders |
| Input border | `--color-border-input` | `#64748b` | Text inputs (3:1 required, WCAG 1.4.11) | — |
| Button border | `--color-border-button` | `#cbd5e1` | Secondary buttons, where the label identifies the control | Inputs |
| Warning | `--color-warning-*` | amber | Out-of-date results, partial basemap | Errors |
| Walkshed geometry | `--color-walkshed` and map paint | `#475569`, fill 18% | Unscored walkshed fill and outline | Interface controls |
| Annotation purple | none | `#6d28d9` | Mockup callouts only | The application |

**Rules:**

- Every text pairing meets 4.5:1. Every non-text boundary that identifies a control or state meets 3:1.
- Record the ratio beside any new pairing in `tokens.css`.
- A state is never shown by colour alone. Pair it with shape, size, text, an icon or an ARIA state.
- Raw hex values appear only in `tokens.css` and in MapLibre paint objects. Paint values must match a token and carry a comment naming it.
- Yellow is never used on light backgrounds (CDOT brand guide).

---

## 4. Typography

- **Font.** The CDOT brand stack (`--font-body`: Trebuchet MS first). It has two weights: 400 and 700. Do not specify 500 or 600. Mockups may be drawn in another face; the application does not change font to match a mockup.
- **Scale:**

  | Token | Size | Use |
  |---|---|---|
  | `--text-xs` | 12px | Labels, coordinates, counts, hints, pills, legend |
  | `--text-sm` | 13px | Messages, notices, secondary buttons in dense areas |
  | `--text-base` | 14px | Body, list names, inputs, buttons |
  | `--text-md` | 15px | Step titles |
  | `--text-lg` | 17px | Application title |
  | `--text-xl` | 20px | Dialog titles |

- **Numbers that align** (coordinates, counts, minutes) use tabular figures. Coordinates show five decimals, latitude first, with an ASCII hyphen-minus so they paste cleanly.
- **Headings follow the page outline:**
  - h1 is the application title.
  - h2 is a step, the drawer title, or a dialog title. Developer Settings uses a native disclosure summary.
  - h3 is a subsection within those.

---

## 5. Space, size and shape

- **Spacing:** a 4px scale (`--space-1` … `--space-6`). Sidebar headers have 16px side padding. Expanded content starts 4px farther in, and the point controls use an 8px vertical gap.
- **Control heights:**
  - 36px default, 32px in the desktop sidebar.
  - 40px for standalone primary actions, 36px in the desktop sidebar.
  - 44px in the stacked layout, with 40px sidebar controls.
- **Minimum target:** 24×24px everywhere (WCAG 2.2, 2.5.8).
- **Radii:**
  - 6px: controls.
  - 8px: cards, lists, popovers and forms.
  - 12px: dialogs.
  - Pill: messages and status pills.
- **Elevation:**
  - `--shadow-sm`: map controls.
  - `--shadow-md`: popovers, menus, legend and messages.
  - `--shadow-lg`: dialogs.
  - Sidebar content is flat: it uses dividers, not shadows.

---

## 6. Components

Use these before creating anything new. Each lives in `src/ui/layout/` unless noted.

| Component | Pattern | Use for | Notes |
|---|---|---|---|
| `StepSection` | APG accordion item (heading + button + region) | Each workflow step | Headings are unnumbered. Collapsed steps can show a short summary and status pills. `inactive` renders a heading only. |
| Disclosures | Button with `aria-expanded` or native `details` with `summary` | Advanced Settings, Developer Settings, Legend, narrow header menu | Opening does not move focus. Advanced Settings uses a Show/Hide text toggle. |
| `Popover` | Non-modal, anchored, DOM-adjacent to its trigger | Map Layers; future small option sets | Escape and outside click close it; focus returns to the trigger. |
| `MenuButton` | APG menu button | Point actions and Project menu | Arrow keys, Home/End, Escape, Tab. Destructive items in red, last. |
| `Dialog` | Native `<dialog>` with `showModal()` | Help, point upload, project save, replacement and file errors | Focus returns to the opener or the header menu trigger. |
| `UploadPointsDialog` (`src/ui/locations/`) | Native modal dialog with a scrollable preview table and Include checkboxes | CSV, GeoJSON and KML point files | Inline requirements, expandable examples, and a downloadable CSV template. File errors keep current points. Add or replace uses one undo step. |
| `MessageStack` + `selectMapMessages` | One polite live region | All map-level messages | Add a rule to the pure selector; never a separate banner. |
| `BottomDrawer` | Heading + optional disclosure | Results: per-point table with walkshed status. Rank and sample columns appear after a sample index run. | Gains a toggle after a walkshed run with current points to list. Column header buttons sort the table. |
| `NarrowNotice` | Dismissible note | Larger-screen advice below 48rem | Dismissal lasts for the browser session. |
| `IndexAnalysisStep` (`src/ui/results/`) | Step disclosure | Developer-only sample index, with a Sample pill and an Out of Date pill when the walksheds change | Uses the status spacing from Create Walksheds. |
| Buttons (`.button` variants, `controls.css`) | — | Actions | One primary button per step. Secondary is the default. Ghost for icon triggers. Danger for destructive secondary actions. `link-button` for low-emphasis actions such as Show Advanced Settings. Clear All confirms removal of points and derived results. `.pill--neutral` for neutral status such as Sample. |
| Fields (`.field-label`, `.field-input`, `.field-error`, `.field-hint`) | Label above input | All text entry | Errors sit under their own field, linked by `aria-describedby`, with `aria-invalid`. Focus moves to the first invalid field on submit. |
| Icons (`src/ui/icons.tsx`) | 24-unit stroke SVG, `currentColor` | Controls and status | Decorative only (`aria-hidden`). The control has visible text or an `aria-label`. Draw new icons in the same style; do not import an icon library without a dependency decision. |

- **Point actions** are Add on Map, Coordinates and Upload File. Add on Map uses the primary style. The actions wrap when space is limited.
- **Point rows** show a numbered marker and one line for the name. Default names use the marker number, and add and delete notices show it alongside custom names. The list has an outer border and no dividers between rows. Truncate long names in the list. Coordinates opens the New Point form immediately above the list. Adding selects and reveals the new row. Rename replaces the point name with an input in the same row. Enter saves and Esc cancels. Edit Coordinates opens the same form location with the point’s current latitude and longitude. On desktop the list scrolls within a six-row maximum height, with the point controls outside the list. In the stacked layout the list scrolls with the page. Point action menus open above the list so they remain usable at either edge. [Decision 0022](../decisions/0022-stable-point-numbers.md) defines how numbers are assigned and retained.
- **Walk Time** marks 15, 30, 45, and 60 minutes on the slider and supports one-minute adjustments.

---

## 7. Interaction rules

- **Modes.** A toggled mode (Add Point) uses `aria-pressed`. It shows an instruction in the message stack and ends with Escape or a second press. Only one mode is active at a time.
- **Selection.** The map, Points list and Results table share selection. The selected map marker grows and gains an orange ring. The selected list row and Results row use a tint and orange bar, with `aria-pressed` on their selection buttons.
- **Filtering** affects lists only. It never changes analysis inputs, numbering or the map.
- **Undo.** Point edits go through the undoable reducer and their notices offer Undo. Opening or starting a project resets undo history. Ctrl/⌘+Z and Ctrl/⌘+Shift+Z (or Ctrl+Y) work outside text fields.
- **Escape** closes the innermost open thing: menu, popover, inline form, dialog, then add mode. Each component stops propagation once it has handled Escape.
- **Focus.**
  - Opening a form or menu moves focus into it. Opening a popover or disclosure does not.
  - Closing anything returns focus to its trigger.
  - Deleting an item moves focus to the next item, then the previous, then the add action.
- **Messages.** Restoring browser-stored points on startup fits the map without a point-count notice. Opening a project file fits its points and shows the project name, point count and next step.
  - Text is sentence case and short.
  - The cause comes first, then the remedy.
  - An action appears when one fixes the situation (Undo, Update Walksheds, Add Point Here).
  - Each visible map message has a close button. Closing the add-point instruction hides it while add mode stays active. Closing a notice leaves the action history available in the sidebar.
  - Nothing auto-dismisses.
- **Motion.** 150ms for chevrons. Map transitions use MapLibre defaults. All of it is off under `prefers-reduced-motion`.

---

## 8. Copy

- **Terminology.**
  - "Point" in the interface, for any user-defined origin ([decision 0019](../decisions/0019-point-as-the-interface-term.md)).
  - "Add on Map", "Coordinates", "Upload File".
  - "Walkshed", "Walk Time", "Walking Speed (mph)".
  - "Generate" for running analysis; "Update" when re-running stale results.
  - "Developer Settings" for development tools.
- **Title Case** for headings, buttons, menu items, navigation links, field and checkbox labels, legend entries, dialog titles and icon-button names.
  - Articles, coordinating conjunctions and prepositions of four or fewer letters stay lower case.
  - The exception is the first or last word, which is always capitalised.
- **Sentence case** for messages, hints, errors, placeholders and body text.
- Say "Select" in instructions, except for pointer actions on the map ("Click the map…").
- Units are always visible beside a value (min, mph, ft). Field labels name the unit when the field has no adjacent unit.
- Errors say what is wrong and how to fix it, and name the expected range or format. Example: "Longitude must be negative in Colorado. Did you mean -105.01200?"
- Do not add explanatory paragraphs to steps. Use a hint only to explain why an action is unavailable.

---

## 9. Map styling

- **Point markers:**
  - White circles, radius 11, with a 2px navy outline and navy numbers. Point badges and legend swatches use the same colours.
  - Selected: radius 14 with a 2px orange ring outside the navy outline.
  - Marker numbers match list numbers.
- **Walksheds** before scoring: slate fill at 18% opacity with a 1.5px slate outline, beneath basemap labels ([decision 0021](../decisions/0021-neutral-walkshed-fill-with-outline.md)). Additional bands use lighter slates.
- **Debug layers** (reachable and downloaded streets, inspected street) keep their distinct colours. They appear only through Developer Settings.
- **Legends** describe what is visible: a row appears and disappears with its layer.
- **Scored outputs** will need a palette chosen with the method owner, colour-vision-safe and distinct from navy and orange. Record it in a decision before use.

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
- **Tokens** change only in `tokens.css`, with this document updated to match.
- **Mockups** are evidence, not specifications. When a brief and its mockup disagree, the brief wins. The implementing PR lists visible differences from the mockups.
