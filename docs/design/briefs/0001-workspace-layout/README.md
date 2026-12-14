# Brief 0001: Workspace layout, point inputs and interface foundations

Purpose: Specifies the original workspace layout, point inputs and interface foundations.
Status: Implemented
Read when: Tracing why an interface element is specified as it is.
Skip when: Making a new interface change; use [design guidelines](../../guidelines.md).

Date: 2026-12-07
Design direction: approved by the project lead (color option A, layout as drawn in `mockups/`)

This brief preserves the original workspace specification. It replaces the prototype side panel with a stepped analysis sidebar and adds map controls, a message stack, a results drawer, a Help dialog and keyboard entry of points by coordinates. The [design guidelines](../../guidelines.md) and [decision records](../../../decisions/README.md#index) describe the current design, including the later changes to step headings and point numbering.

Do not change walkshed calculations, defaults, storage formats or the basemap. This is an interface task.

---

## 0. How to use this brief

### 0.1 Reading order

1. `AGENTS.md`, `architecture_overview.md`, `DEVELOPER.md`, `docs/validation.md` (repository rules).
2. This README, all of it.
3. [Design guidelines](../../guidelines.md) for the shared tokens, components and rules.
4. [Decision records 0018–0021](../../../decisions/README.md#index) for the workspace layout, point terminology, coordinate entry and walkshed fill.
5. The mockups. Use the PNGs for appearance and the HTML files for exact measurements:

   | File | Shows |
   |---|---|
   | [`desktop-1440.png`](mockups/desktop-1440.png) | 1440 × 900, points loaded, Point B selected, both steps open |
   | [`laptop-1280.png`](mockups/laptop-1280.png) | 1280 × 800, Add by Coordinates open with an error, Map Layers open, walksheds out of date |
   | [`phone-390.png`](mockups/phone-390.png) | 390 wide, stacked layout |
   | [`annotations.png`](mockups/annotations.png) | numbered notes for the purple callouts |
   | [`color-options.png`](mockups/color-options.png) | the adopted option A and the two rejected options |

### 0.2 Precedence when sources disagree

1. This README.
2. [Design guidelines](../../guidelines.md).
3. Mockup PNGs.
4. Mockup HTML.

Specific differences that are intentional:

- **Font.** The mockups are drawn in Inter. The application keeps the CDOT Trebuchet MS stack (section 3.2). Trebuchet has only regular (400) and bold (700). Wherever a mockup uses weight 500, use 400. Wherever it uses 600, use 700.
- **Callouts.** The purple numbered circles are annotations. Do not implement them.
- **Placeholders.** The grid background is a map placeholder. Point names, coordinates and walkshed shapes are illustrative.
- **Minus sign.** Mockups print coordinates with a typographic minus (−). The application prints an ASCII hyphen-minus (-) so that copied coordinates paste into other tools.
- **Icons.** Phone mockup icons are text glyphs (⤢, ≡). Use the SVG icons in section 4.3.
- **Scale bar.** The desktop mockup draws the scale beside the attribution. Place it directly above the attribution (section 6.7).
- **Marker name label.** The "Point B" label beside the selected marker in `desktop-1440.png` is not part of this brief. Do not build it.
- **Results chevron.** The mockups draw a chevron before "Results". This brief renders no chevron until the drawer has content (section 6.11).

### 0.3 What "done" means

The acceptance checklist in section 13 passes. The checks in section 12 are run and reported as pass, fail or not run. The documentation in section 11 is updated. The decision records are placed as described in section 1.

---

## 1. Place the design package first

Do this in the first commit, before any code changes, so that reviewers see the rules before the implementation.

1. Find the next free decision numbers: `ls docs/decisions/`. The drafts are numbered 0018–0021 on the assumption that 0017 is the latest. If another record has taken a number since, renumber all four in order. Then update every reference: file names, titles, cross-links between the drafts, this README, `drafts/guidelines.md` and `mockups/annotations.html` ("Related Records" column).
2. Move the drafts with `git mv` so history is kept:

   ```bash
   git mv docs/design/briefs/0001-workspace-layout/drafts/guidelines.md docs/design/guidelines.md
   ```

   ```bash
   git mv docs/design/briefs/0001-workspace-layout/drafts/decisions/0018-workspace-layout-and-interface-design.md docs/decisions/
   ```

   ```bash
   git mv docs/design/briefs/0001-workspace-layout/drafts/decisions/0019-point-as-the-interface-term.md docs/decisions/
   ```

   ```bash
   git mv docs/design/briefs/0001-workspace-layout/drafts/decisions/0020-add-points-by-coordinates.md docs/decisions/
   ```

   ```bash
   git mv docs/design/briefs/0001-workspace-layout/drafts/decisions/0021-neutral-walkshed-fill-with-outline.md docs/decisions/
   ```

   Then remove the empty `drafts/` folder. Git does not track empty folders, so this happens on its own once the files are moved.
3. In the moved files:
   - The links inside the drafts are already written for their final locations, so they look broken until moved. After moving, open each link and confirm it resolves. Fix any that do not, and any that changed because of renumbering.
   - Change each record's `Status:` line from `Proposed` to the status given in its draft header comment. Change each `Date:` to the date of the pull request. Remove the header comments, including the one at the top of `guidelines.md`.
4. In this README, change the links that point into `drafts/` so they point to the new locations. Keep the brief itself in `docs/design/briefs/0001-workspace-layout/` as the record of what was specified.
5. Update `docs/decisions/README.md`:
   - Add index rows for the four records.
   - Change the 0016 row's status to "Accepted for the prototype; keyboard alternative added by 0020".
   - Change the 0017 row's status to "Accepted for experimental development; fill display superseded by 0021".
   - Remove the two stray blank lines inside the index table (after the 0010 and 0012 rows). They split the table when rendered.
6. Edit only the `Status:` line of the two older records:
   - 0016: `Status: Accepted for the prototype; keyboard alternative added by [0020](0020-add-points-by-coordinates.md)`
   - 0017: `Status: Accepted for experimental development; the fill colour, opacity and outline in "Display" are superseded by [0021](0021-neutral-walkshed-fill-with-outline.md)`

   Do not change the body text of accepted records.
7. Add `docs/design/README.md`, a short index:
   - `guidelines.md` is the living interface guide.
   - `briefs/` holds one folder per implementation brief, numbered like decisions. See `briefs/README.md`.

---

## 2. Scope

### 2.1 In scope

| Area | Summary | Section |
|---|---|---|
| Styles | Split `src/ui/styles.css` into token, base, control, layout, overlay and feature files; adopt the option A tokens | 3, 4 |
| Shell layout | Header, sidebar, map region, results drawer; stacked layout below 48rem | 5 |
| Header | Title, place search, environment pill, Help, Methodology and User Guide; a menu at narrow widths | 6.1 |
| Help | Native modal dialog with quick start, shortcuts and build ID | 6.2 |
| Steps | Collapsible numbered steps: Points, Walkshed Settings, inactive Index Analysis | 6.3 |
| Points | Add Point (map), Add by Coordinates (form), filter, list rows with an actions menu, inline edit, Undo/Redo/Clear All, empty and full states | 6.4 |
| Walkshed Settings | Walk time slider with number field, Advanced Settings (walking speed), Generate/Update Walksheds, Cancel, Clear Walksheds, reasons when unavailable | 6.5 |
| Developer Settings | Street source and every debug tool moved out of the user workflow | 6.6 |
| Map controls | React controls replacing MapLibre's NavigationControl: Zoom In, Zoom Out, Zoom to All Points, Map Layers | 6.7 |
| Map Layers | Popover with Points, Walksheds and Simplified Basemap Labels | 6.8 |
| Legend | Bottom-left card, collapsible | 6.9 |
| Message stack | Top-center messages replacing `.map-status` | 6.10 |
| Results drawer | Bottom bar with a summary line, built to expand later | 6.11 |
| Narrow layout | Order, menu, larger-screen notice, 44px targets | 6.12 |
| Map styling | Neutral walkshed fill with outline; markers unchanged | 7 |
| Terminology | "Point" in all interface text; default names "Point N" | 8 |
| Tests and documentation | Updated and new browser and unit tests; documentation edits | 10, 11 |

### 2.2 Out of scope

Do not build these. Leave no visible placeholder for them unless stated.

- Import File (point file import). Not shown until it works.
- Project menu, save/open session files, sign-in.
- Any Index Analysis controls or explanatory text. Step 3 is a heading only.
- Results table, point details or charts in the drawer. Only the summary line and the expandable container.
- Per-point walkshed status markers (dashed or "no walkshed yet" states).
- A Pedestrian Network layer in Map Layers. The debug street layers stay in Developer Settings.
- Basemap style switching in the interface. It stays address-only (`?basemap=`).
- Distance mode, extra walk-time bands, or any change to walkshed defaults or validation ranges.
- A resizable sidebar or drawer splitter.
- A logo. None is shown until CDOT branding rights are confirmed.
- Persisting step open/closed state or layer visibility between visits. The existing `labels` address parameter keeps working.
- New runtime dependencies. Everything here uses React, the platform and MapLibre, which are already present. If you believe a dependency is required, stop and ask.

---

## 3. Tokens

### 3.1 Colour tokens (exact values)

Define these in `src/ui/styles/tokens.css`. Do not use hex values outside `tokens.css`, except inside the MapLibre paint objects named in section 7.

```css
:root {
  /* Brand (CDOT brand quick guide; provisional until CDOT confirms branding for this application) */
  --color-navy: #001970;          /* primary actions, selection, step numbers; white text 15.3:1 */
  --color-navy-hover: #00125a;    /* primary hover */
  --color-navy-tint: #eef0f8;     /* selected rows, pressed toggles, open forms */
  --color-navy-tint-border: #9aa3cf;
  --color-navy-tint-subtle: #f6f7fc; /* Add by Coordinates form background */
  --color-orange: #e57200;        /* decorative only: header rule, selection ring and bar. Never text, never the only cue */
  --color-red: #c3002f;           /* errors and destructive text; 6.25:1 on white */

  /* Neutrals (slate) */
  --color-text: #0f172a;          /* 17.9:1 */
  --color-text-secondary: #334155;/* labels, inactive step titles; 10.4:1 */
  --color-text-muted: #475569;    /* coordinates, counts, hints; 7.58:1 */
  --color-text-disabled: #64748b; /* 4.76:1 */
  --color-surface: #ffffff;
  --color-surface-subtle: #f8fafc;  /* page background behind cards, Developer Settings panel */
  --color-surface-hover: #f1f5f9;   /* ghost and menu item hover */
  --color-divider: #e2e8f0;         /* section rules, list rows, card borders */
  --color-border-button: #cbd5e1;   /* secondary button border (the label carries the meaning) */
  --color-border-input: #64748b;    /* text input border; 4.76:1 meets WCAG 1.4.11 */
  --color-border-strong: #94a3b8;   /* secondary button hover border, marker outline in the legend */

  /* Status */
  --color-warning-bg: #fffbeb;
  --color-warning-border: #f59e0b;
  --color-warning-text: #78350f;    /* 9.3:1 on --color-warning-bg */
  --color-warning-icon: #b45309;
  --color-warning-pill-bg: #fef3c7;
  --color-warning-pill-border: #fcd34d;
  --color-warning-pill-text: #92400e; /* 6.4:1 on the pill */
  --color-error-bg: #fef2f2;
  --color-error-border: #c3002f;
  --color-error-text: #7f1d1d;
  --color-danger-border: #fecaca;   /* Clear All border; decorative */

  /* Map */
  --color-map-background: #f2f2f0;  /* shown before tiles load */
  --color-walkshed: #475569;        /* legend swatch; matches the map fill in section 7 */

  /* Focus */
  --color-focus: #001970;
  --color-focus-on-dark: #ffffff;
}
```

Remove the old tokens (`--cdot-dark-blue`, `--cdot-orange`, `--cdot-red`, `--text`, `--text-muted`, `--surface`, `--surface-muted`, `--border`, `--control-border`, `--focus`, `--panel-width`) and replace every use.

### 3.2 Typography

```css
:root {
  --font-body: "Trebuchet MS", "Lucida Grande", "Lucida Sans Unicode", "Lucida Sans", Tahoma, sans-serif;
  --font-mono: ui-monospace, "Cascadia Mono", Consolas, "Liberation Mono", monospace;

  --text-xs: 0.75rem;    /* 12px: coordinates, counts, field labels, hints, legend, pills */
  --text-sm: 0.8125rem;  /* 13px: messages, notices, menu hints */
  --text-base: 0.875rem; /* 14px: body, list names, inputs, buttons */
  --text-md: 0.9375rem;  /* 15px: step titles */
  --text-lg: 1.0625rem;  /* 17px: application title (h1) */
  --text-xl: 1.25rem;    /* 20px: dialog titles */

  --weight-regular: 400;
  --weight-bold: 700;

  --leading-tight: 1.2;
  --leading-normal: 1.45;
}
```

- Body: `--text-base`, `--weight-regular`, `--leading-normal`, `--color-text`.
- Use only weights 400 and 700. Keep `font-synthesis: none`.
- Numbers that line up (coordinates, counts, walk time) use `font-variant-numeric: tabular-nums`.

### 3.3 Space, size, radius, shadow, layer

```css
:root {
  --space-1: 0.25rem;  /* 4 */
  --space-2: 0.5rem;   /* 8 */
  --space-3: 0.75rem;  /* 12 */
  --space-4: 1rem;     /* 16 */
  --space-5: 1.25rem;  /* 20 */
  --space-6: 1.5rem;   /* 24 */

  --header-height: 3.5rem;            /* 56px content; plus the 4px orange rule */
  --header-rule: 4px;
  --sidebar-width: clamp(20rem, 26.5vw, 22.5rem); /* 320px to 360px; 340px at 1280 */
  --control-height: 2.25rem;          /* 36px: buttons, inputs, map controls */
  --control-height-primary: 2.5rem;   /* 40px: Add Point, Add by Coordinates, Generate Walksheds */
  --control-height-touch: 2.75rem;    /* 44px: every control in the stacked layout */
  --step-header-height: 3.5rem;       /* 56px */
  --drawer-height: 2.75rem;           /* 44px collapsed */
  --drawer-expanded-height: min(40vh, 22rem); /* reserved for later content */
  --map-inset: 1rem;                  /* map overlay distance from the map edge; 0.75rem when stacked */
  --icon-size: 1rem;                  /* 16px */

  --radius-sm: 4px;    /* swatches, small tags */
  --radius-md: 6px;    /* buttons, inputs, map controls */
  --radius-lg: 8px;    /* cards, lists, popovers, legend, forms, warning messages */
  --radius-xl: 12px;   /* dialogs */
  --radius-pill: 999px;

  --shadow-sm: 0 1px 2px rgb(15 23 42 / 12%);   /* map controls */
  --shadow-md: 0 4px 12px rgb(15 23 42 / 16%);  /* popovers, menus, legend, messages */
  --shadow-lg: 0 12px 32px rgb(15 23 42 / 24%); /* dialogs */

  --z-map-overlay: 2;   /* legend, street inspector */
  --z-map-controls: 3;
  --z-map-messages: 4;
  --z-popover: 10;      /* menus and popovers, inside the sidebar or the map */
  --z-header: 20;       /* header and its search results above the map */
  --z-skip-link: 40;
  /* Modal dialogs use the browser top layer (showModal) and need no z-index. */

  --duration-fast: 150ms;
}

@media (prefers-reduced-motion: reduce) {
  :root { --duration-fast: 0ms; }
}
```

---

## 4. Code structure

### 4.1 Files

Create or change these. Names are fixed; reviewers will look for them.

```text
src/ui/styles/index.css            imports the files below, in this order
src/ui/styles/tokens.css           section 3 only: custom properties, no selectors except :root and the reduced-motion query
src/ui/styles/base.css             reset, body, headings, links, focus ring, .visually-hidden, .skip-link
src/ui/styles/controls.css         .button variants, .field*, checkboxes, range input, .pill, .link-button
src/ui/styles/layout.css           .app grid, header, sidebar, step sections, map region, drawer, breakpoints
src/ui/styles/overlays.css         popover, menu, dialog, map controls, legend, message stack, narrow notice
src/ui/styles/features.css         points list and forms, walkshed settings, developer settings, street inspector, network review
src/ui/styles.css                  deleted; src/main.tsx imports './ui/styles/index.css'

src/ui/icons.tsx                   inline SVG icon components (section 4.3)
src/ui/links.ts                    Methodology and User Guide addresses (section 6.1)

src/ui/layout/AppHeader.tsx        header, desktop links, narrow menu, environment pill
src/ui/layout/HelpDialog.tsx       Help dialog (uses Dialog)
src/ui/layout/Sidebar.tsx          the analysis sidebar container (scroll area + footer slot)
src/ui/layout/StepSection.tsx      numbered collapsible step (accordion item)
src/ui/layout/Disclosure.tsx       generic button + region disclosure (Advanced Settings, Developer Settings, Legend)
src/ui/layout/BottomDrawer.tsx     results drawer
src/ui/layout/MapOverlay.tsx       positioned overlay slots inside the map region
src/ui/layout/MessageStack.tsx     renders map messages
src/ui/layout/messages.ts          pure selection and ordering of map messages (Vitest-tested)
src/ui/layout/messages.test.ts
src/ui/layout/Popover.tsx          non-modal anchored popover
src/ui/layout/MenuButton.tsx       button + role="menu" (row actions)
src/ui/layout/Dialog.tsx           native <dialog> wrapper with showModal
src/ui/layout/NarrowNotice.tsx     dismissible larger-screen notice

src/ui/locations/PointsStep.tsx        replaces LocationsPanel.tsx (delete the old file)
src/ui/locations/AddByCoordinates.tsx  the coordinate form
src/ui/locations/PointRow.tsx          list row, actions menu, inline edit form
src/ui/locations/PointForm.tsx         shared fields and validation display for add and edit
src/ui/locations/overlay.ts            (edit) visibility option

src/ui/walkshed/WalkshedSettingsStep.tsx  user settings and actions (split from WalkshedPanel.tsx)
src/ui/walkshed/DeveloperSettings.tsx     street source and debug tools (split from WalkshedPanel.tsx)
src/ui/walkshed/WalkshedPanel.tsx         deleted after the split
src/ui/walkshed/overlay.ts                (edit) outline layer, visibility option
src/ui/walkshed/use-walkshed.ts           (edit) message wording only (section 8.2)

src/ui/map/MapView.tsx             (edit) remove NavigationControl, scale bottom-right, controller additions, initial bounds, data-zoom
src/ui/map/MapControls.tsx         zoom, fit and Map Layers buttons
src/ui/map/MapLayersPopover.tsx    layer checkboxes
src/ui/map/Legend.tsx
src/ui/map/bounds.ts               pure: bounds of points (Vitest-tested)
src/ui/map/bounds.test.ts

src/ui/shell/AppShell.tsx          (edit) composes everything; owns state as today

src/domain/coordinates.ts          pure: parse and validate typed latitude/longitude (Vitest-tested)
src/domain/coordinates.test.ts
src/domain/locations.ts            (edit) optional name on add; "Point N" default; change strings
src/domain/walkshed/settings.ts    (edit) BAND_COLORS and FILL_OPACITY values only (section 7)
src/vite-env.d.ts                  (edit) VITE_METHODOLOGY_URL, VITE_USER_GUIDE_URL
```

`StreetInspector.tsx`, `PlaceSearch.tsx`, `use-walkshed.ts` logic, `compose-style.ts`, workers, adapters and application modules keep their behaviour.

### 4.2 Class names

- Use plain, component-scoped class names with a component prefix and `--modifier` suffixes. Examples: `.button`, `.button--primary`, `.step`, `.step__header`, `.point-row`, `.point-row--selected`. A reader can then find any rule from the component name.
- Express state with ARIA attributes (`[aria-expanded="true"]`, `[aria-pressed="true"]`, `[aria-invalid="true"]`) or `data-*`, not extra classes, when an ARIA attribute already carries it.
- Keep the selectors that tests and documentation already rely on, which section 10 lists. The map container keeps class `map-area`, its `data-*` attributes, and `data-testid="map"` on the MapLibre container.

### 4.3 Icons (`src/ui/icons.tsx`)

Each icon is a component with props `{ size?: number }` (default 16). It renders:

```tsx
<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
  strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">…</svg>
```

Icons never carry meaning alone. The button holding one always has visible text or an `aria-label`. Paths, drawn for this project:

| Component | Content inside `<svg>` |
|---|---|
| `IconPlus` | `<path d="M12 5v14M5 12h14"/>` (Add Point uses `strokeWidth={2.4}`) |
| `IconMinus` | `<path d="M5 12h14"/>` |
| `IconSearch` | `<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>` |
| `IconChevronDown` | `<path d="M6 9l6 6 6-6"/>` |
| `IconMore` | `<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>` |
| `IconLayers` | `<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5"/>` |
| `IconFit` | `<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><circle cx="12" cy="12" r="2"/>` |
| `IconClose` | `<path d="M6 6l12 12M18 6 6 18"/>` |
| `IconWarning` | `<path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4"/><path d="M12 17h.01"/>` |
| `IconMenu` | `<path d="M4 7h16M4 12h16M4 17h16"/>` |
| `IconSliders` | `<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>` |

The chevron rotates 180° (`transform: rotate(180deg)`) when its control is expanded, with `transition: transform var(--duration-fast)`.

---

## 5. Layout

### 5.1 Regions (≥ 48rem wide)

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ HEADER  56px navy + 4px orange rule                                          │
├───────────────────┬──────────────────────────────────────────────────────────┤
│ SIDEBAR           │ MAP REGION                                               │
│ var(--sidebar-    │  top-center: message stack        top-right: controls    │
│ width)            │                                                          │
│ scrolls           │  bottom-left: legend     bottom-right: scale, attribution│
│                   ├──────────────────────────────────────────────────────────┤
│ Developer Settings│ RESULTS DRAWER  44px                                     │
└───────────────────┴──────────────────────────────────────────────────────────┘
```

DOM order inside `<main class="app-body">`: map region, then sidebar, then drawer. CSS grid places the sidebar on the left.

```css
.app { display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100dvh; }
.app-body {
  display: grid;
  grid-template-columns: var(--sidebar-width) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  grid-template-areas: "sidebar map" "sidebar drawer";
  min-height: 0;
}
.map-region { grid-area: map; position: relative; min-height: 0; }
.sidebar    { grid-area: sidebar; }
.drawer     { grid-area: drawer; }
```

This DOM order puts the map, then the steps, in the same order in the DOM, in keyboard focus and in the stacked layout. Desktop keyboard order is therefore:

1. skip link
2. header search
3. header links
4. map controls and message actions
5. legend toggle
6. sidebar
7. drawer

The skip link moves past the first four groups.

### 5.2 Breakpoints

| Width | Behaviour |
|---|---|
| ≥ 85rem (1360px) | Everything as drawn in `desktop-1440.png`, including the "Development Preview" pill |
| 48rem–85rem | Same layout. The pill is hidden. The sidebar width comes from the clamp: 320px at 1024 and 340px at 1280. |
| < 48rem | Stacked layout (section 6.12). `NARROW_QUERY` in `AppShell.tsx` stays `(max-width: 48rem)`. Keep the CSS breakpoint and the query identical. |

Check 1440×900, 1280×800, 1024×768, 768×1024, 390×844 and 320×640.

### 5.3 Sidebar

- `<aside id="panel" class="sidebar" aria-label="Analysis Steps" tabindex="-1">`, with `border-right: 1px solid var(--color-divider)`, `background: var(--color-surface)`, `overflow-y: auto`, and `display: flex; flex-direction: column`.
- Children, in order:
  1. Step 1, Points.
  2. Step 2, Walkshed Settings.
  3. Step 3, Index Analysis.
  4. A storage warning, when present (section 6.4.9).
  5. Developer Settings, with `margin-top: auto` so it sits at the bottom when content is short and scrolls with the content when long. It has `border-top: 1px solid var(--color-divider)`.
- The skip link text is **Skip to Analysis Steps**. It targets `#panel`. Keep the existing focus behaviour: the panel takes focus with `tabindex="-1"` and shows an inset focus ring.

---

## 6. Components and regions

All measurements are CSS pixels at 100% zoom. Use rem in CSS: 1rem = 16px. Markup sketches use HTML attribute names (`class`, `for`) for readability; write `className` and `htmlFor` in JSX.

### 6.1 Header (`AppHeader.tsx`)

`<header class="app-header">`

- **Container:**
  - `display: flex; align-items: center; gap: var(--space-4)`.
  - `min-height: var(--header-height)` and `padding: 0 var(--space-4)`.
  - `background: var(--color-navy)`, `color: #fff`, `border-bottom: var(--header-rule) solid var(--color-orange)`.
  - `position: relative; z-index: var(--z-header)`.
- **Contents, left to right:**
  1. `<h1>` "First/Last Mile Walkshed Index": `--text-lg`, bold, `white-space: nowrap`, `line-height: var(--leading-tight)`.
  2. **Place search.** The existing `PlaceSearch`, restyled:
     - Wrapper: `flex: 0 1 20rem; min-width: 12rem`. Remove the old `margin-left: auto`.
     - Input: height `--control-height`, white background, `border: 1px solid transparent` (white on navy needs no visible border), radius `--radius-md`, `padding: 0 var(--space-3) 0 2.25rem`.
     - `IconSearch` at 16px, `--color-text-muted`, absolutely placed 10px from the left and vertically centred, `pointer-events: none`.
     - Placeholder "Search places". Accessible name stays "Search places".
     - Focus ring: `outline: 3px solid var(--color-focus-on-dark)` with offset 2px.
     - The results list keeps its behaviour and takes popover styling: `--radius-lg`, `--shadow-md`, border `--color-divider`.
  3. **Environment pill.** A `<span class="pill pill--on-dark">` reading "Development Preview":
     - `--text-xs`, white text, `border: 1px solid rgb(255 255 255 / 60%)`, radius `--radius-pill`, `padding: 2px 8px`, `white-space: nowrap`.
     - Hidden below 85rem (`display: none`).
     - Read its text from a constant `ENVIRONMENT_LABEL` in `AppHeader.tsx`.
  4. **Navigation.** `<nav class="header-nav" aria-label="Help and Documentation">` with `margin-left: auto`, containing `<ul>` with `display: flex; gap: var(--space-5); list-style: none; margin: 0; padding: 0`:
     - **Help.** `<button type="button" class="header-link" aria-haspopup="dialog">Help</button>`. Opens the Help dialog.
     - **Methodology.** `<a class="header-link" href={METHODOLOGY_URL} target="_blank" rel="noopener">Methodology<span class="visually-hidden"> (opens in a new tab)</span></a>`.
     - **User Guide.** The same pattern with `USER_GUIDE_URL`.
     - `.header-link` style:
       - `--text-base`, white, `text-decoration: underline`, `text-underline-offset: 3px`, `text-decoration-thickness: 1px`.
       - Hover: thickness 2px.
       - Button reset for Help: `background: none; border: 0; padding: 0; font: inherit; color: inherit; cursor: pointer`.
       - Focus: `outline: 3px solid var(--color-focus-on-dark); outline-offset: 2px`.
       - No icon.
- **Links (`src/ui/links.ts`):**

  ```ts
  const REPOSITORY_DOCS = 'https://github.com/Felsburg-Holt-Ullevig/flm_walkshed_index/blob/main/docs/';
  export const METHODOLOGY_URL = import.meta.env.VITE_METHODOLOGY_URL || `${REPOSITORY_DOCS}methodology.md`;
  export const USER_GUIDE_URL = import.meta.env.VITE_USER_GUIDE_URL || `${REPOSITORY_DOCS}prototype-overview.md`;
  ```

  Declare both variables as optional strings in `src/vite-env.d.ts`, with doc comments, like the existing basemap variables. They are public addresses, not secrets.
- **Narrow menu (< 48rem):**
  - The header wraps into two rows.
  - Row 1: the h1 (`font-size: 1rem`, `flex: 1`, wrapping allowed) and a menu button `<button type="button" class="button button--icon button--on-dark" aria-label="Menu" aria-expanded aria-controls="header-menu">` showing `IconMenu` at 20px. The button is 44×44.
  - Row 2: the search, `flex-basis: 100%`, input height `--control-height-touch`.
  - Padding `var(--space-2) var(--space-2) var(--space-3) var(--space-4)`.
  - The `nav` list becomes `#header-menu`. It is hidden until expanded, then shown as a white panel below the header's right edge:
    - `position: absolute; right: var(--space-2); top: 100%`, `min-width: 12rem`.
    - `--radius-lg`, `--shadow-md`, `z-index: var(--z-popover)`.
    - Items stacked; each link or button is `display: flex; align-items: center; min-height: 44px; padding: 0 var(--space-4)`, in `--color-text` with no underline. Hover background `--color-surface-hover`.
  - Escape or a click outside closes it and returns focus to the menu button.
  - This is a disclosure of navigation links, not `role="menu"`.

### 6.2 Help dialog (`HelpDialog.tsx`, `Dialog.tsx`)

- **`Dialog`:**
  - Wraps a native `<dialog class="dialog" aria-labelledby={titleId}>`. Opens with `showModal()`.
  - Closes on Escape (native `cancel`) and on its Close button.
  - On close, returns focus to the element that opened it.
  - Style:
    - `width: min(32rem, calc(100vw - 2rem))`, `max-height: calc(100dvh - 2rem)`, `overflow: auto`.
    - `padding: var(--space-6)`, `border: 0`, radius `--radius-xl`, `--shadow-lg`.
    - `::backdrop { background: rgb(15 23 42 / 40%); }`.
- **Help content.** Headings and wording are exact:

  ```text
  <h2 id=…>Help</h2>                                        (--text-xl, bold, margin 0 0 var(--space-4))

  <h3>Quick Start</h3>                                      (--text-base, bold, margin var(--space-4) 0 var(--space-2))
  <ol>
    <li>Select Add Point, then click the map. Or select Add by Coordinates and type a latitude and longitude.</li>
    <li>Set the walk time under Walkshed Settings.</li>
    <li>Select Generate Walksheds.</li>
  </ol>

  <h3>Keyboard Shortcuts</h3>
  <table> (no borders; first column bold, nowrap, padding-right var(--space-4))
    Esc                      Stop adding points, or close a menu or dialog
    Ctrl+Z (⌘Z on Mac)       Undo
    Ctrl+Shift+Z or Ctrl+Y   Redo
  </table>
  Use <th scope="row"> for the key column and a visually hidden <caption>Keyboard shortcuts</caption>.

  <h3>About</h3>
  <p>Development preview. Results are experimental and not authoritative.</p>
  <p class="build">Build {__APP_COMMIT__}</p>             (--text-xs, --color-text-muted)

  footer: <button class="button">Close</button>             (right-aligned, margin-top var(--space-6))
  ```

- The build identifier moves here from the sidebar. Nothing else on the page shows it.

### 6.3 Steps (`StepSection.tsx`)

Each step is one item of an accordion following the WAI-ARIA Authoring Practices pattern. More than one step may be open at once.

```tsx
<section class="step" data-state={open ? 'open' : 'collapsed'} aria-labelledby={`${id}-heading`}>
  <h2 class="step__heading">
    <button type="button" class="step__header" id={`${id}-heading`}
            aria-expanded={open} aria-controls={`${id}-panel`}>
      <span class="step__number" aria-hidden="true">{number}</span>
      <span class="step__titles">
        <span class="step__title">{title}</span>
        {!open && summary && <span class="step__summary">{summary}</span>}
      </span>
      {status}                         {/* e.g. <span class="pill pill--warning">Out of Date</span> */}
      <IconChevronDown class="step__chevron" />
    </button>
  </h2>
  <div class="step__panel" id={`${id}-panel`} role="region" aria-labelledby={`${id}-heading`} hidden={!open}>
    {children}
  </div>
</section>
```

- **`.step`:** `border-bottom: 1px solid var(--color-divider)`.
- **`.step__heading`:** `margin: 0; font-size: inherit`.
- **`.step__header`:**
  - `display: flex; align-items: center; gap: 10px; width: 100%`.
  - `min-height: var(--step-header-height)`, `padding: var(--space-2) var(--space-4)`.
  - `background: var(--color-surface)`, `border: 0`, `text-align: left`, `cursor: pointer`. Hover background `--color-surface-subtle`.
  - Focus ring inset: `outline-offset: -3px`.
- **`.step__number`:**
  - 24×24, `border-radius: 50%`, `display: grid; place-items: center`.
  - `background: var(--color-navy)`, white text.
  - `--text-xs`, bold, `flex: none`.
- **`.step__titles`:** `flex: 1; min-width: 0; display: flex; flex-direction: column`.
- **`.step__title`:** `--text-md`, bold, `--color-text`.
- **`.step__summary`:** `--text-xs`, `--color-text-muted`, `margin-top: 2px`, tabular numbers.
- **`.step__chevron`:** 16px, `--color-text-muted`. Rotated 180° when expanded.
- **`.step__panel`:** `display: flex; flex-direction: column; gap: var(--space-3)`, `padding: 0 var(--space-4) var(--space-4)`.
- **Inactive step.** Use `<StepSection inactive>` for Index Analysis.
  - It renders `<h2 class="step__heading step__header step__header--inactive">`: a heading, not a button.
  - Contents: the number, then "Index Analysis", then a visually hidden " (not yet available)". No chevron, no panel.
  - The number takes `background: var(--color-border-button); color: var(--color-text-secondary)`. The title takes `--color-text-secondary`. No hover. `cursor: default`.
- **Initial state.**
  - ≥ 48rem: Points open, Walkshed Settings open.
  - < 48rem: Points open, Walkshed Settings collapsed.
  - Compute this once on mount, as `startOpen` does today. Afterwards the user controls it.
- **Summaries, shown only while collapsed:**
  - Points: `"{n} points"`, or `"1 point"`, or `"No points"`.
  - Walkshed Settings: `"{minutes} min · {speed} mph"` from the current valid values. Show `"Check settings"` when either field is invalid.
- **Status slot.** Walkshed Settings shows `<span class="pill pill--warning">Out of Date</span>` whenever results exist and are stale, open or collapsed.
  - `.pill--warning`: `background: var(--color-warning-pill-bg)`, `border: 1px solid var(--color-warning-pill-border)`, `color: var(--color-warning-pill-text)`.
  - Size: `--text-xs`, bold, `padding: 1px 8px`, radius `--radius-pill`, `white-space: nowrap`.

### 6.4 Points step (`PointsStep.tsx` and related files)

The step id is `step-points`. Content order inside the panel follows. Section 6.4.10 lists each state.

#### 6.4.1 Action row

`<div class="points-actions">` with `display: flex; flex-wrap: wrap; gap: var(--space-2)`.

- **Add Point:** `<button type="button" class="button button--primary button--large" aria-pressed={addMode}>`, containing `IconPlus` (strokeWidth 2.4) followed by "Add Point".
  - Height `--control-height-primary`, `padding: 0 var(--space-4)`, `gap: 6px`, `--text-base`, bold.
  - Pressed (`aria-pressed="true"`): `background: var(--color-navy-tint); color: var(--color-navy); border: 2px solid var(--color-navy)`. The label stays "Add Point". The message stack shows the instruction (section 6.10).
  - Disabled when there are 100 points and add mode is off.
  - Toggling on at narrow widths scrolls the map into view, as today.
  - Turning add mode on also turns the Points map layer on (section 6.8).
- **Add by Coordinates:** `<button type="button" class="button button--large" aria-expanded={formOpen} aria-controls="add-by-coordinates">`.
  - Height `--control-height-primary`, regular weight.
  - Expanded: `background: var(--color-navy-tint); border-color: var(--color-navy); color: var(--color-navy)`.
  - Disabled when there are 100 points.
- When there are 100 points, show below the row `<p class="hint">Maximum of 100 points reached.</p>` (`--text-xs`, `--color-text-muted`, margin 0).

#### 6.4.2 Add by Coordinates form (`AddByCoordinates.tsx`)

Rendered only while expanded, directly below the action row. See `laptop-1280.png`.

- **Container:**
  - `<form id="add-by-coordinates" class="point-form" aria-labelledby="abc-title" novalidate>`.
  - `border: 1px solid var(--color-navy-tint-border)`, `background: var(--color-navy-tint-subtle)`, radius `--radius-lg`.
  - `padding: var(--space-3)`, `display: flex; flex-direction: column; gap: var(--space-2)`.
- **Title:** `<h3 id="abc-title" class="point-form__title">Add by Coordinates</h3>`, `--text-sm`, bold, margin 0.
- **Fields.** Each field is a label above an input; see section 6.13 for field styling.
  1. **Name (optional).** Label "Name", followed by `<span class="field-label__optional">(optional)</span>` in regular weight and `--color-text-muted`. Text input. Placeholder: the next default name, e.g. "Point 5". `autocomplete="off"`.
  2. **Latitude and Longitude.** Two columns: `display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2)`. Labels "Latitude" and "Longitude". Text inputs with `inputmode="decimal"`, `autocomplete="off"`, `spellcheck="false"`. No placeholders.
- **Buttons:** `<div class="button-row">` containing:
  - `<button type="submit" class="button button--primary">Add</button>` (height `--control-height`, bold).
  - `<button type="button" class="button">Cancel</button>`.
- **Validation.** Validation is pure, in `src/domain/coordinates.ts`:

  ```ts
  export type CoordinateField = 'lat' | 'lng';
  export type CoordinateResult =
    | { ok: true; lat: number; lng: number }
    | { ok: false; errors: Partial<Record<CoordinateField, string>> };
  export function parseCoordinates(latText: string, lngText: string): CoordinateResult;
  ```

  - **Parsing.** Trim. Accept ASCII "-" and the typographic minus "−" (U+2212). Accept at most one leading sign, digits, and an optional decimal point with digits. Reject anything else, including commas, degree symbols and exponents.
  - **Checks, in order.** Stop at the first failing rule for each field.

    Messages are exact. `{value}` is the negated longitude formatted with `toFixed(5)` and an ASCII minus, for example `-105.01200`.

    | Condition | Field | Message |
    |---|---|---|
    | empty | that field | `Enter a latitude.` / `Enter a longitude.` |
    | not a decimal number | that field | `Enter latitude in decimal degrees, for example 39.75330.` / `Enter longitude in decimal degrees, for example -104.99000.` |
    | lat in [−112.5, −97.5] and lng in [34.5, 43.5] | lat | `Latitude and longitude look swapped. Latitude comes first in Colorado, around 37 to 41.` |
    | lng > 0 and −lng in [−112.5, −97.5] | lng | `Longitude must be negative in Colorado. Did you mean {value}?` |
    | lat outside [34.5, 43.5] | lat | `Latitude must be between 34.5 and 43.5 (in or near Colorado).` |
    | lng outside [−112.5, −97.5] | lng | `Longitude must be between -112.5 and -97.5 (in or near Colorado).` |

    Take the bounds from `LOCATION_BOUNDS`. Do not repeat the numbers in code.
  - **Showing errors.** On submit with errors:
    - Each error is a `<p id="{field-id}-error" class="field-error">` directly below its input.
    - The input gets `aria-invalid="true"` and `aria-describedby` set to the error id.
    - Focus moves to the first invalid field.
    - Do not use `role="alert"`: the focus move announces the error.
  - Errors clear for a field when its value changes.
- **Submit with valid values:**
  - Dispatch `add` with `{ id, lng, lat, name }`. Name is the trimmed text, or undefined when empty.
  - Select the new point and call `controller.flyTo(lng, lat, Math.max(controller.getZoom(), 15))`.
  - Clear all three fields and keep the form open with focus on Name, so several points can be entered in a row.
  - Show the notice `Added {name}.` with an Undo action (section 6.10).
- **Closing.** Cancel, or Escape anywhere in the form, closes it, clears it and returns focus to the Add by Coordinates button. Escape inside the form must not also stop add mode: call `stopPropagation`.
- **Domain change (`src/domain/locations.ts`).** The `add` action gains `name?: string`.
  - A trimmed, non-empty name is used as given. Otherwise the name is `Point ${nextNumber}`.
  - `nextNumber` increments in both cases, so default names never repeat.
  - Change strings become `add {name}`, unchanged in form.
  - Add Vitest cases: a named add, an empty-name add, and default names after a named add.

#### 6.4.3 Filter

Shown when there is at least one point.

```tsx
<div class="points-filter">
  <label class="field-label" for="points-filter">Filter Points</label>
  <div class="points-filter__row">                 {/* display:flex; align-items:center; gap: var(--space-2) */}
    <input id="points-filter" class="field-input" type="search" placeholder="Name"
           aria-describedby="points-filter-count" style="flex:1; min-width:0" />
    <span id="points-filter-count" class="points-filter__count">3 of 3 points</span>
  </div>
</div>
```

- `.points-filter__count`: `--text-xs`, `--color-text-muted`, `white-space: nowrap`, tabular numbers. Text: `"{shown} of {total} points"`, or `"1 of 1 point"` when the total is 1.
- **Matching:** case-insensitive substring of the name, after `trim()` and `toLocaleLowerCase()` on both sides. Coordinates are not matched.
- The filter only hides list rows. It never hides map markers, changes numbering, changes selection or changes analysis input. A selected point that is filtered out stays selected.
- With no matches: `<p class="hint">No points match “{text}”.</p>` in place of the list.
- The filter text is not stored. It clears when the list becomes empty.

#### 6.4.4 List

`<ol class="point-list" aria-label="Points">` with `list-style: none; margin: 0; padding: 0`, `border: 1px solid var(--color-divider)`, radius `--radius-lg`, `overflow: hidden`.

Each row (`PointRow.tsx`):

```tsx
<li class="point-row" data-selected={selected || undefined}>
  <div class="point-row__main">
    <button type="button" class="point-row__select" aria-pressed={selected}>
      <span class="point-badge" aria-hidden="true">{number}</span>
      <span class="point-row__text">
        <span class="point-row__name">{name}{selected && <span class="point-row__tag"> · Selected</span>}</span>
        <span class="point-row__coords">{lat.toFixed(5)}, {lng.toFixed(5)}</span>
      </span>
    </button>
    <MenuButton label={`Actions for ${name}`} items={[Edit, Zoom To, Delete]} />
  </div>
  {editing && <PointForm mode="edit" … />}
</li>
```

- **`.point-row`:** `border-bottom: 1px solid var(--color-divider)`. The last row has none.
  - Selected: `background: var(--color-navy-tint)` and `box-shadow: inset 4px 0 0 var(--color-orange)`.
- **`.point-row__main`:** `display: flex; align-items: center; gap: var(--space-1); padding: var(--space-1) var(--space-1) var(--space-1) var(--space-3); min-height: 48px`.
- **`.point-row__select`:**
  - `flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px`.
  - `padding: 6px 0`, `border: 0`, `background: transparent`, `text-align: left`, `color: inherit`, `cursor: pointer`.
  - Focus outline offset 2px.
- **`.point-badge`:** 22×22, round, `background: var(--color-navy)`, white `--text-xs` bold, `display: grid; place-items: center; flex: none`. It is the same navy as the map marker.
  - Selected: `box-shadow: 0 0 0 2px var(--color-surface), 0 0 0 4px var(--color-orange)`.
- **`.point-row__name`:** `--text-base`, regular, `--color-text`, `overflow-wrap: anywhere`.
- **`.point-row__tag`:** `--text-xs`, `--color-navy`.
- **`.point-row__coords`:** `display: block`, `--text-xs`, `--color-text-muted`, tabular numbers. Format: latitude then longitude, 5 decimals, ASCII minus.
- **Behaviour:**
  - Activating the row button toggles selection.
  - Selecting on the map scrolls the row into view with `block: 'nearest'`, as today.
  - Number badges use each point's position in the full list, not the filtered list.

#### 6.4.5 Row actions menu (`MenuButton.tsx`)

- **Trigger:** `<button type="button" class="button button--icon button--ghost" aria-label="Actions for {name}" aria-haspopup="menu" aria-expanded={open} aria-controls={menuId}>` showing `IconMore`. Size 32×32 at desktop; 44×44 when stacked.
- **Menu:**
  - `<ul role="menu" id={menuId} aria-label="Actions for {name}">`, each item `<li role="none"><button type="button" role="menuitem" tabindex="-1">…</button></li>`. Implement the APG menu keyboard pattern below with roving focus; no library.
  - Rendered inside the `li`, with `position: absolute`. Anchor: below the trigger, right edges aligned, 4px gap. If it would overflow the bottom of the sidebar's scroll area, place it above the trigger.
  - Style: `min-width: 10rem`, white, `border: 1px solid var(--color-divider)`, radius `--radius-lg`, `--shadow-md`, `padding: var(--space-1) 0`, `z-index: var(--z-popover)`.
  - Items: `min-height: var(--control-height)` (44px when stacked), `padding: 0 var(--space-3)`, `--text-base`. Hover and focus background `--color-surface-hover`. Focus shows the standard ring, inset.
  - Item order and exact labels: **Edit**, **Zoom To**, **Delete**. Delete uses `color: var(--color-red)`.
- **Keyboard (WAI-ARIA APG menu button):**
  - Enter, Space or ArrowDown on the trigger opens the menu and focuses the first item. ArrowUp opens it and focuses the last.
  - Inside the menu: ArrowDown and ArrowUp move with wrapping. Home and End jump to the ends. Enter or Space activates.
  - Escape closes the menu, returns focus to the trigger and stops propagation. Tab closes the menu and lets focus move on.
  - A click outside closes it. Only one menu is open at a time.
- **Actions:**
  - **Edit:** select the point and open the inline edit form below the row, with focus on Name.
  - **Zoom To:** select the point and call `controller.flyTo(lng, lat)`.
  - **Delete:**
    - Dispatch `remove`.
    - Show the notice `Deleted {name}.` with Undo.
    - Move focus to the select button of the row that now occupies the same position. If there is none, use the previous row. If the list is empty, use Add Point.
    - No confirmation dialog (decision 0018).

#### 6.4.6 Inline edit form

`PointForm` in edit mode is rendered inside the `li` below `.point-row__main`.

- Padding `0 var(--space-3) var(--space-3) 44px`, so it aligns with the name. Background inherited from the selected row.
- Fields: Name (required), then Latitude and Longitude in two columns. The inputs are prefilled with 5-decimal values.
- Buttons: **Save** (primary) and **Cancel**.
- Validation:
  - An empty name gives `Enter a name.` on Name.
  - Coordinates use `parseCoordinates` with the messages in 6.4.2.
  - Unchanged coordinate fields keep full stored precision, as the current `EditForm` does.
- Escape cancels and returns focus to the row's actions trigger.
- Saving returns focus to the row's select button.

#### 6.4.7 History row

`<div class="button-row points-history">`: `display: flex; gap: var(--space-2); align-items: center`.

- **Undo** and **Redo** (`.button`, secondary). Keep the current accessible names and titles: `Undo: {change}` and `Redo: {change}`. Disabled when unavailable.
- A spacer: `<span style="flex:1">`.
- **Clear All:** `.button .button--danger`, i.e. secondary with `color: var(--color-red); border-color: var(--color-danger-border)`, and hover background `--color-error-bg`. Disabled when there are no points.
  - On activation: dispatch `clear`, turn add mode off, and show the notice `Cleared {n} points.` (or `Cleared 1 point.`) with Undo.

#### 6.4.8 Empty state

With no points, the panel shows the action row (and the form if open), then `<p class="hint">No points yet.</p>`, then the history row. There is no filter and no list.

#### 6.4.9 Storage warning

When saving to browser storage fails, show below the steps (sidebar child 4):

`<p class="hint hint--warning">Browser storage is unavailable; points will not be kept after reload.</p>`

`.hint--warning` uses `color: var(--color-warning-text)` and `padding: 0 var(--space-4)`.

#### 6.4.10 States to check

- No points.
- 1 point.
- 3 points, one selected.
- 100 points (buttons disabled and hint shown).
- Filter with matches; filter with no matches.
- Add mode on.
- Coordinate form open, with each error message.
- Edit form open.
- Menu open.
- Storage unavailable.

### 6.5 Walkshed Settings step (`WalkshedSettingsStep.tsx`)

The step id is `step-walkshed`. Its props come from `walkshed.panel` (unchanged), plus `pointCount: number`.

1. **Walk Time:**

   ```tsx
   <div class="walk-time">
     <label id="walk-time-label" class="field-label" for="walk-time-number">Walk Time</label>
     <div class="walk-time__row">                       {/* display:flex; align-items:center; gap: var(--space-3) */}
       <input type="range" class="walk-time__slider" min="1" max={MAX_MINUTES} step="1"
              aria-labelledby="walk-time-label" aria-valuetext={`${value} minutes`} />
       <input id="walk-time-number" class="field-input walk-time__number" inputMode="numeric"
              aria-describedby="walk-time-unit [walk-time-error]" aria-invalid={…} />
       <span id="walk-time-unit" class="walk-time__unit">min</span>
     </div>
     {error && <p id="walk-time-error" class="field-error">{error}</p>}
   </div>
   ```

   - **Slider:** `flex: 1`, `accent-color: var(--color-navy)`, `height: var(--control-height)`. Its value is the last valid minutes value.
   - **Number field:** width 3.5rem, `text-align: right`, tabular numbers. Text stays the source of truth (`minutesText`). Typing a valid whole number updates the slider. Moving the slider sets the text with `onMinutesText(String(value))`.
   - **Unit:** `--text-sm`, `--color-text-muted`.
   - The existing minutes validation and messages are unchanged.
2. **Advanced Settings.** A `Disclosure`:
   - **Trigger:** `<button type="button" class="disclosure-trigger disclosure-trigger--dashed" aria-expanded aria-controls="advanced-settings">`.
     - Full width, height `--control-height`, `padding: 0 var(--space-3)`.
     - `border: 1px dashed var(--color-border-button)`, radius `--radius-md`, white background, `--text-sm`, `--color-text-secondary`.
     - `display: flex; justify-content: space-between; align-items: center`.
     - Text: "Advanced Settings", then `<span class="disclosure-trigger__summary"> · {speed} mph</span>` in `--color-text-muted` (or " · check speed" when invalid), then the chevron.
   - **Panel** (`id="advanced-settings"`, `padding-top: var(--space-2)`):
     - Label "Walking Speed (mph)". Input width 5rem, `inputmode="decimal"`.
     - Hint below: `<p class="field-hint">0.5 to 6.0 mph. Default 2.8.</p>`.
     - The existing speed error, when present.
   - Collapsed by default. If the speed field becomes invalid while collapsed, the summary says "check speed" so the error is not hidden silently.
3. **Primary action.** Full width, height `--control-height-primary`, bold.
   - While not running: `<button class="button button--primary button--large button--block">`.
     - Label **Generate Walksheds**. The label is **Update Walksheds** when results exist and are stale.
     - Disabled when `!canBuild`.
   - While running: a secondary full-width **Cancel** button in the same place.
4. **Why the action is unavailable.** When not running and `!canBuild`, show exactly one `<p class="field-hint">` under the button, first match wins:
   - no points: `Add at least one point.`
   - no street source: `Set a street source in Developer Settings to generate walksheds.`
   - invalid fields: none. The field errors already explain.
5. **Clear Walksheds.** Shown only when results exist and nothing is running.
   - `<button type="button" class="link-button">Clear Walksheds</button>`, left-aligned below the primary action.
   - `.link-button`: no background or border, `padding: 0`, `--text-sm`, `--color-text-secondary`, underline with 3px offset, `min-height: 24px`.
6. **Status.** `<p role="status" class="walkshed-status" data-kind={status.kind}>` with `--text-xs` and `margin: 0`. Error kind uses `--color-red`. It shows `status.text` (wording in section 8.2).

The old line "Out of date — build again." is removed. Staleness is shown by the step pill, the message stack warning and the button label.

### 6.6 Developer Settings (`DeveloperSettings.tsx`)

The last child of the sidebar. A `Disclosure`, collapsed by default at every width.

- **Trigger:**
  - `<h2 class="dev-settings__heading">` containing `<button type="button" class="dev-settings__trigger" aria-expanded aria-controls="developer-settings">`.
  - The button shows `IconSliders` (14px), then "Developer Settings", then the chevron.
  - Style: `--text-sm`, regular, `--color-text-muted`, full width, `min-height: 44px`, `padding: 0 var(--space-4)`, transparent background, `gap: var(--space-2)`, left-aligned. Hover: `--color-text`.
- **Panel** (`id="developer-settings"`):
  - `background: var(--color-surface-subtle)`, `padding: var(--space-3) var(--space-4) var(--space-4)`.
  - `--text-sm`, `display: flex; flex-direction: column; gap: var(--space-4)`.
  - Subsections, each with an `<h3>` (`--text-xs`, bold, Title Case as written, `--color-text-secondary`, margin 0 0 `--space-2`):
    1. **Street Source:**
       - The current address (`--font-mono`, `--text-xs`, `overflow-wrap: anywhere`), or "Not set".
       - The source check message.
       - A **Set Street Source…** button with the existing inline form. The field is labelled **Street Layer Address**; the form has **Save** and **Cancel**. Behaviour is unchanged.
    2. **Debug Layers:** checkboxes **Show Reachable Streets** and **Show Downloaded Streets**.
    3. **Last Run:**
       - The timing line, source lines and squares line, unchanged.
       - The per-point table: caption "Points", headers "Point", "Result", "Detail".
       - **Download Walksheds (GeoJSON)**.
    4. **Street Inspector:**
       - The hint `After a run, click a street on the map, or enter its object ID, to see its details.`
       - The field **Street Object ID** and the button **Inspect Street**.
- Move the source form, debug checkboxes, table, download and inspect form out of `WalkshedPanel.tsx` into this component without changing their logic. Rename classes from `.walkshed-debug` to `.dev-settings` and update the tests (section 10).

### 6.7 Map controls (`MapControls.tsx`, `MapView.tsx`)

- **In `MapView.tsx`:**
  - Remove `map.addControl(new NavigationControl(...))`.
  - Move `ScaleControl` to `'bottom-right'` and keep its options. MapLibre stacks later bottom-corner controls above earlier ones, so add it after the map is created; the attribution is added by default. Confirm in the browser that the scale sits directly above the attribution. The existing test checks this.
  - **`MapController` additions:**

    ```ts
    getZoom: () => number;       // map.getZoom()
    zoomIn: () => void;          // map.zoomIn({ duration })
    zoomOut: () => void;         // map.zoomOut({ duration })
    fitPoints: (points: readonly { lng: number; lat: number }[]) => void;
    // map.fitBounds(pointsBounds(points), { padding: 72, maxZoom: 16, duration }); no-op for zero points
    ```

    `duration` is 0 when `matchMedia('(prefers-reduced-motion: reduce)')` matches, otherwise MapLibre's default. Apply the same rule to the existing `flyTo`.
  - **Initial view.** New prop `initialPoints?: readonly { lng: number; lat: number }[]`. When it is non-empty at construction, pass `bounds: pointsBounds(initialPoints)` and `fitBoundsOptions: { padding: 72, maxZoom: 16 }` to the `Map` constructor instead of `center`/`zoom`. `AppShell` passes the points loaded from storage, captured once on mount.
  - **View attributes for tests.** On `load` and on every `moveend`, set two attributes directly on the MapLibre container element (the one with `data-testid="map"`), without React state:
    - `data-zoom`: `map.getZoom().toFixed(2)`
    - `data-bounds`: the visible bounds as `west,south,east,north`, each `toFixed(5)`, from `map.getBounds()`
- **`src/ui/map/bounds.ts`:** `pointsBounds(points): [[west, south], [east, north]]`. Pure; throws on an empty array. Vitest cases: one point (identical corners), several points, and point order not mattering.
- **`MapControls`:**
  - Placed in the top-right overlay slot: `position: absolute; top: var(--map-inset); right: var(--map-inset); z-index: var(--z-map-controls)`.
  - `display: flex; flex-direction: column; align-items: flex-end; gap: var(--space-2)`.
  - **Group 1, zoom (hidden below 48rem):**
    - One card: white, `border: 1px solid var(--color-border-button)`, radius `--radius-md`, `--shadow-sm`, `overflow: hidden`, `display: flex; flex-direction: column`.
    - Two buttons, each 36×36, separated by `border-top: 1px solid var(--color-divider)`:
      - `aria-label="Zoom In"`, `title="Zoom In"`, `IconPlus`.
      - `aria-label="Zoom Out"`, `title="Zoom Out"`, `IconMinus`.
  - **Group 2:** a single-button card, `aria-label="Zoom to All Points"`, `title` the same, `IconFit`. Disabled when there are no points. Calls `fitPoints(all points)` and ignores the filter.
  - **Group 3:** a single-button card, `aria-label="Map Layers"`, `title` the same, `aria-expanded`, `aria-controls="map-layers"`, `IconLayers`. Expanded: `background: var(--color-navy-tint); border-color: var(--color-navy); color: var(--color-navy)`.
  - **Map control buttons:** `--color-text`, transparent border, hover `--color-surface-hover`, inset focus ring (`outline-offset: -3px`).
  - Below 48rem, buttons are 44×44 and `--map-inset` is 0.75rem.

### 6.8 Map Layers popover (`MapLayersPopover.tsx`, `Popover.tsx`)

- **`Popover`:**
  - Non-modal. Rendered in the DOM immediately after its trigger, so Tab moves from the trigger into it.
  - Closes on Escape (focus returns to the trigger; stop propagation), on a click outside, or on toggling the trigger.
  - Opening does not move focus.
- **Placement:** to the left of the Map Layers button, top edges aligned. `position: absolute; right: calc(100% + var(--space-2)); top: 0`.
  - Below 48rem: below the button, right-aligned: `top: calc(100% + var(--space-2)); right: 0`.
- **Style:** `width: 17rem`, white, `border: 1px solid var(--color-divider)`, radius `--radius-lg`, `--shadow-md`, `padding: var(--space-3) var(--space-4)`, `z-index: var(--z-popover)`.
- **Contents** (`id="map-layers"`, `role="group"`, `aria-labelledby="map-layers-title"`):
  - `<h2 id="map-layers-title">Map Layers</h2>` (`--text-sm`, bold, margin 0 0 `--space-2`).
  - Checkbox **Points** (default on).
  - Checkbox **Walksheds** (default on).
  - A divider: `<hr>` with `border-top: 1px solid var(--color-divider)` and margin `--space-2` 0.
  - Checkbox **Simplified Basemap Labels**. It replaces "Walkshed labels" with the same meaning: checked means `labels === 'walkshed'`. The `labels=original` address parameter behaviour is unchanged.
  - Checkbox rows use `.check`: `display: flex; gap: var(--space-2); align-items: center; min-height: 32px` (44px when stacked), `--text-base`. Checkboxes are 20×20 with `accent-color: var(--color-navy)`.
- **Layer visibility:**
  - `AppShell` holds `layers: { points: boolean; walksheds: boolean }` (not persisted).
  - Pass `{ visible: layers.points }` to `locationsOverlay` and `{ fillVisible: layers.walksheds }` to `walkshedOverlay`.
  - The overlays set `layout: { visibility: visible ? 'visible' : 'none' }` on the marker and number layers, or on the fill and outline layers. Debug street layers are not affected.
  - `.map-area` gets `data-points-visible` and `data-walksheds-visible` (`"true"` or `"false"`) for tests.
  - While Points is off, points cannot be clicked or dragged on the map; the list still works.
  - Turning add mode on sets `points: true`.
- Remove the sidebar "Map options" `<details>`.

### 6.9 Legend (`Legend.tsx`)

- **Slot:** bottom-left. `position: absolute; left: var(--map-inset); bottom: calc(var(--map-inset) + 8px); z-index: var(--z-map-overlay)`. The extra 8px clears MapLibre's logo area if one is shown.
- **Card:** white, `border: 1px solid var(--color-divider)`, radius `--radius-lg`, `--shadow-md`, `padding: var(--space-2) var(--space-3)`, `--text-xs`, `max-width: 16rem`.
- **Structure:**
  - `<section aria-labelledby="legend-title">` containing `<h2>` with a `Disclosure` trigger button: "Legend" (bold `--text-xs`), then the chevron.
  - Open by default at ≥ 48rem; collapsed below.
  - Rows: `display: flex; align-items: center; gap: var(--space-2); min-height: 22px`.
- **Rows:**

  | Swatch (14×14 unless noted) | Label |
  |---|---|
  | circle, `background: var(--color-navy)`, `border: 2px solid #fff`, `box-shadow: 0 0 0 1px var(--color-border-strong)` | Point |
  | circle, navy, `border: 2px solid #fff`, `box-shadow: 0 0 0 2px var(--color-orange)` | Selected Point |
  | rectangle 16×10, `background: rgb(71 85 105 / 18%)`, `border: 1.5px solid var(--color-walkshed)`, radius 2px | Network Walkshed (Unscored) once any walkshed exists; Walkshed (Not Yet Generated) before |

- Hide the Point and Selected Point rows while the Points layer is off. Hide the walkshed row while the Walksheds layer is off.

### 6.10 Message stack (`messages.ts`, `MessageStack.tsx`)

This replaces `.map-status` and the `Notice` handling in `AppShell`.

- **Pure selection** (`src/ui/layout/messages.ts`):

  ```ts
  export type MessageKind = 'mode' | 'error' | 'warning' | 'notice' | 'status';
  export interface MapMessage {
    id: string;                 // stable key, e.g. 'add-mode', 'stale', 'basemap'
    kind: MessageKind;
    text: string;
    strong?: string;            // optional bold lead text, e.g. 'Walksheds are out of date.'
    action?: { label: string; run: () => void };
    hidden?: boolean;           // in the live region but visually hidden
  }
  export interface MessageInput {
    addMode: boolean;
    notice: { text: string; action?: { label: string; run: () => void } } | null;
    walkshedsStale: boolean;    // results exist and are stale
    onUpdateWalksheds?: () => void;  // present when an update can run now
    basemap: { kind: 'loading' | 'ready' | 'partial' | 'unavailable'; text: string };
  }
  export function selectMapMessages(input: MessageInput): MapMessage[];
  ```

- **Rules, in output order:**
  1. `addMode`: `{ id: 'add-mode', kind: 'mode', text: 'Click the map to add a point. Press Esc to stop.' }`. While add mode is on, the `notice` is not shown.
  2. Basemap `unavailable`: kind `error`, with the existing text.
  3. `walkshedsStale`: `{ id: 'stale', kind: 'warning', strong: 'Walksheds are out of date.', text: 'Inputs changed since the last run.' }`, with action `{ label: 'Update Walksheds', run: onUpdateWalksheds }` when that callback is present.
  4. Basemap `partial`: kind `warning`, with the existing text.
  5. `notice`, when present and not in add mode: kind `notice`.
  6. Basemap `loading`: kind `status`. Basemap `ready`: kind `status` with `hidden: true`, which keeps today's behaviour for assistive technology and tests.
- **Rendering:**
  - **Container:** `<div class="map-messages" role="status">` placed in the map region.
    - At ≥ 48rem: `position: absolute; top: var(--map-inset); left: 50%; transform: translateX(-50%); z-index: var(--z-map-messages)`.
    - `width: max-content; max-width: calc(100% - 2 * (var(--map-inset) + var(--control-height) + var(--space-4)))`, so it never covers the controls.
    - `display: flex; flex-direction: column; align-items: center; gap: var(--space-2); pointer-events: none`. Children use `pointer-events: auto`.
  - **`mode`, `notice`, `status`:** a pill.
    - `background: var(--color-navy)`, white text, `--text-sm`, `padding: var(--space-2) var(--space-4)`, radius `--radius-pill`, `--shadow-md`.
    - `display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap`. `border: 1px solid transparent`, for forced-colors mode.
    - Action: `<button class="message__action">`, transparent with white text, underline with 3px offset, bold, `min-height: 24px`, focus ring `--color-focus-on-dark`.
  - **`warning`:** a card.
    - `background: var(--color-warning-bg)`, `border: 1px solid var(--color-warning-border)`, radius `--radius-lg`, `padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3)`.
    - `color: var(--color-warning-text)`, `--text-sm`, `display: flex; align-items: center; gap: var(--space-3)`, `--shadow-md`.
    - Contents: `IconWarning` in `--color-warning-icon`, then `<strong>` lead text, then text.
    - Action: `.button .button--primary` at height 32px with `--text-sm`.
  - **`error`:** like `warning`, with `--color-error-bg`, `--color-error-border`, `--color-error-text` and `IconWarning` in `--color-red`.
  - `hidden` messages use `.visually-hidden`.
- Notices persist until the next user action replaces or clears them, as now. Nothing auto-dismisses.
- **Notice text:** `Showing {place}.` with action `Add Point Here`; `Added {name}.`, `Deleted {name}.` and `Cleared {n} points.`, each with `Undo`; and on load with saved points, `Showing all {n} points.` (`Showing the saved point.` for one). The load notice has no action.
- **Vitest (`messages.test.ts`):**
  - Ordering when every input is active.
  - Add mode hides the notice.
  - The stale message has no action without the callback.
  - Ready basemap is hidden; loading basemap is visible.
  - Partial is a warning; unavailable is an error.

### 6.11 Results drawer (`BottomDrawer.tsx`)

- **API:**

  ```tsx
  interface BottomDrawerProps {
    title: string;                 // 'Results'
    summary: string;               // one line
    children?: React.ReactNode;    // expandable content; none in this brief
    expanded?: boolean;
    onExpandedChange?: (expanded: boolean) => void;
  }
  ```

- **Markup:** `<section class="drawer" aria-labelledby="drawer-title">`. Header row:
  - `display: flex; align-items: center; gap: var(--space-3)`, `min-height: var(--drawer-height)`, `padding: 0 var(--space-4)`.
  - `border-top: 1px solid var(--color-divider)`, white background.
- **Without children** (this brief): `<h2 id="drawer-title" class="drawer__title">Results</h2>` as plain text (`--text-base`, bold), followed by `<p class="drawer__summary">` (`--text-sm`, `--color-text-muted`, margin 0). No chevron and no button.
- **With children** (later briefs):
  - The title becomes `<h2><button aria-expanded aria-controls="drawer-panel">` with a chevron before the text.
  - The panel `<div id="drawer-panel" role="region" aria-labelledby="drawer-title">` has `height: var(--drawer-expanded-height)` and `overflow: auto`.
  - Build this path now. Nothing passes children yet, so it is checked by type checking only. State in the PR that the expandable path has no browser test until its first use.
- **Summary text:**
  - No results and not running: `Appear here after you generate walksheds.`
  - Running: `Generating walksheds…`
  - Done: `{n} walksheds generated.` (`1 walkshed generated.`). Append ` {r} points rejected.` (`1 point rejected.`) when rejections exist.
  - Error: `Walksheds could not be generated. See Walkshed Settings for details.`
  - Cleared: back to the first text.

### 6.12 Narrow layout (< 48rem)

See `phone-390.png`.

- **Page:** `.app` becomes `display: block; height: auto; min-height: 100dvh`. `.app-body` becomes `display: flex; flex-direction: column`, in DOM order: map region, sidebar, drawer.
- **Narrow notice (`NarrowNotice.tsx`):** below the header and before `main`.
  - `<div class="narrow-notice" role="note">`: `display: flex; gap: var(--space-3); align-items: flex-start`, `padding: 10px var(--space-2) 10px var(--space-4)`.
  - `background: var(--color-navy-tint)`, `border-bottom: 1px solid var(--color-navy-tint-border)`, `color: var(--color-navy)`, `--text-sm`.
  - Text: `This tool is designed for larger screens. You can still review and edit points here.`
  - Dismiss: 44×44 ghost icon button, `aria-label="Dismiss notice"`, `IconClose`.
  - Dismissal is stored in `sessionStorage` under `flm-walkshed-index:narrow-notice-dismissed`; treat a storage error as not dismissed.
  - After dismissal, focus moves to the menu button.
  - Rendered only below 48rem, using the same media query.
- **Map region:**
  - `height: clamp(18rem, 50vh, 28rem)`, `flex: none`.
  - The message stack is static and full width below the map: `position: static; transform: none; max-width: none; width: auto`. It has a white background and a bottom divider.
  - Pills and cards inside it keep their styles, left-aligned (`align-items: stretch`). The `pointer-events` rules do not apply.
  - Controls: only Zoom to All Points and Map Layers, 44×44. The zoom group is hidden; pinch zoom remains.
  - Legend collapsed.
- **Sidebar:**
  - `overflow: visible`, no right border.
  - The point list gets `max-height: 16rem; overflow-y: auto`.
  - Every button, input and menu item has a minimum height of `--control-height-touch`.
  - The Add Point and Add by Coordinates row becomes `display: grid; grid-template-columns: 1fr 1fr`. Add by Coordinates may wrap to two lines (`white-space: normal; line-height: 1.2`).
- **Drawer:** after the sidebar, in flow, with a top border.
- **No horizontal scrolling** at 390 or 320 CSS px, with every section expanded and every form open.

### 6.13 Shared controls (`controls.css`)

| Class | Specification |
|---|---|
| `.button` (secondary, the default) | `display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height: var(--control-height); padding: 0 var(--space-3); border:1px solid var(--color-border-button); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text); font: inherit; font-size: var(--text-base); white-space: nowrap; cursor:pointer`. Hover: `background: var(--color-surface-subtle); border-color: var(--color-border-strong)` |
| `.button--primary` | `background: var(--color-navy); border-color: var(--color-navy); color:#fff; font-weight:700`. Hover: `--color-navy-hover` |
| `.button--large` | `min-height: var(--control-height-primary); padding: 0 var(--space-4)` |
| `.button--block` | `width:100%` |
| `.button--ghost` | `border-color: transparent; background: transparent`. Hover: `--color-surface-hover` |
| `.button--icon` | `width: var(--control-height); padding:0` (square) |
| `.button--danger` | `color: var(--color-red); border-color: var(--color-danger-border)`. Hover: `background: var(--color-error-bg)` |
| `.button--on-dark` | `color:#fff; background: transparent; border-color: transparent`. Hover: `rgb(255 255 255 / 12%)`. Focus: `--color-focus-on-dark` |
| `:disabled` (every variant) | `background: var(--color-surface); border-color: var(--color-divider); color: var(--color-text-disabled); cursor: not-allowed`. Primary disabled: `background: var(--color-divider); border-color: var(--color-divider); color: var(--color-text-disabled)` |
| `.field-label` | `display:block; margin-bottom: var(--space-1); font-size: var(--text-xs); font-weight:700; color: var(--color-text-secondary)` |
| `.field-input` | `width:100%; min-height: var(--control-height); padding: 0 10px; border:1px solid var(--color-border-input); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text); font: inherit; font-size: var(--text-base)`. Placeholder: `--color-text-disabled`. `[aria-invalid="true"]`: `border-color: var(--color-red); box-shadow: inset 0 0 0 1px var(--color-red)` |
| `.field-error` | `margin: var(--space-1) 0 0; font-size: var(--text-xs); color: var(--color-red)` |
| `.field-hint`, `.hint` | `margin: var(--space-1) 0 0; font-size: var(--text-xs); color: var(--color-text-muted)` |
| `.button-row` | `display:flex; flex-wrap:wrap; gap: var(--space-2); align-items:center` |
| Focus (`base.css`) | `:focus-visible { outline: 3px solid var(--color-focus); outline-offset: 2px; }`. On navy surfaces use `--color-focus-on-dark`. Inside the map canvas, keep the existing inset rule |
| `@media (forced-colors: active)` | Buttons keep `border: 1px solid ButtonText`; pills and messages keep a 1px border. Do not rely on background colour alone |

Below 48rem: `.button`, `.field-input` and menu items take `min-height: var(--control-height-touch)`, and `.button--icon` is 44×44.

---

## 7. Map styling

- **Markers** (`src/ui/locations/overlay.ts`): no colour or size change. They stay navy `#001970`, radius 11 with a white 2px stroke, and selected radius 14 with an orange 4px stroke. Add the visibility option from 6.8.
- **Walkshed fill** (decision 0021), in `src/domain/walkshed/settings.ts`:
  - `BAND_COLORS = ['#475569', '#64748b', '#94a3b8']`. Only band 0 is built today; the other two are for the hidden bands decision 0017 reserves.
  - `FILL_OPACITY = 0.18`.
  - Leave `STREETS_COLOR` and the debug colours unchanged.
- **Walkshed outline** (`src/ui/walkshed/overlay.ts`): add `WALKSHED_OUTLINE_LAYER_ID = 'app/walkshed-outline'`.
  - A `line` layer on the fill source, in `belowLabels` directly after the fill.
  - Paint: `line-color` from `bandColorExpression()`, `line-width: 1.5`, `line-opacity: 1`.
  - Layout: `line-join: 'round'` plus visibility.
  - Update `overlay.test.ts`: the outline exists, follows the fill, uses the band expression, and visibility applies to both.
- Record before and after screenshots of the same build in the PR. Use the synthetic FeatureServer fixture from the walkshed browser test.

---

## 8. Copy

### 8.1 Capitalisation rule

**Title Case** applies to:

- headings
- buttons
- menu items
- links in navigation
- field labels
- checkbox labels
- legend entries
- dialog titles
- `aria-label`s of icon buttons

Capitalise every word except articles (a, an, the), coordinating conjunctions (and, but, or, nor) and prepositions of four or fewer letters (by, for, from, in, into, of, on, to, with). Those are capitalised only when they are the first or last word. Examples: "Add by Coordinates", "Zoom to All Points", "Zoom To".

**Sentence case** applies to:

- messages
- hints
- errors
- placeholders
- table cells
- body text

Use "Select" in instructions, not "Click", except where the map itself needs a pointer ("Click the map…").

### 8.2 Copy deck (old → new)

| Where | Old | New |
|---|---|---|
| Skip link | Skip to locations | Skip to Analysis Steps |
| Sidebar `aria-label` | Locations, walksheds and map options | Analysis Steps |
| Points heading | Locations (N of 100) | Points (step 1; no count) |
| Add button | Add on map | Add Point |
| Add-mode message | Click the map to add a location. Press Esc to stop. | Click the map to add a point. Press Esc to stop. |
| Search offer | Add location here | Add Point Here |
| Row buttons | Edit / Zoom to / Delete | menu items Edit / Zoom To / Delete |
| History | Undo / Redo / Clear | Undo / Redo / Clear All |
| Clear notice | Cleared N locations. | Cleared N points. |
| Empty | No locations yet. | No points yet. |
| Maximum | The maximum of 100 locations is reached. | Maximum of 100 points reached. |
| Storage | Browser storage is unavailable; locations will not be kept after reload. | …; points will not be kept after reload. |
| Edit form coordinate error | Enter a latitude and longitude in or near Colorado. | per-field messages in 6.4.2 |
| Default point name | Location N | Point N |
| Undo/redo change text | add/move/edit/delete Location N; clear all locations | add/move/edit/delete Point N; clear all points |
| Walkshed section | Walksheds (details summary) | Walkshed Settings (step 2) |
| Walk time label | Walk time (minutes) | Walk Time (number field and slider; unit "min") |
| Speed label | Walking speed (mph) | Walking Speed (mph), under Advanced Settings |
| Build button | Build walksheds | Generate Walksheds / Update Walksheds |
| Clear results | Clear | Clear Walksheds |
| Running status | Building walksheds… | Generating walksheds… |
| Done status | Built N walkshed(s). [N location(s) rejected — see Debug.] | Generated N walksheds. [R points rejected; see Developer Settings.] (singular forms for 1) |
| None built | No walksheds built — N location(s) rejected — see Debug. | No walksheds generated. N points rejected; see Developer Settings. |
| Cancelled (`src/application/walkshed/engine.ts` `CANCELLED`) | Build cancelled. | Walkshed generation cancelled. |
| Cleared | Walksheds cleared. | Walksheds cleared. (unchanged) |
| Stale line | Out of date — build again. | removed (pill, warning and button label instead) |
| Source button | Set street source… | Set Street Source… |
| Source field | Street layer address | Street Layer Address |
| Debug section | Debug (details) | Developer Settings (sidebar footer) |
| Debug checkboxes | Show reachable streets / Show downloaded streets | Show Reachable Streets / Show Downloaded Streets |
| Debug table | caption Locations; Location / Result / Detail | caption Points; Point / Result / Detail |
| Download | Download walksheds (GeoJSON) | Download Walksheds (GeoJSON) |
| Inspect hint | After a build, click a street on the map, or enter its object id, to see its details. | After a run, click a street on the map, or enter its object ID, to see its details. |
| Inspect field / button | Street object id / Inspect street | Street Object ID / Inspect Street |
| Timing line | No build yet. / Last build: … | No run yet. / Last run: … |
| Map options | Map options / Walkshed labels | Map Layers popover / Simplified Basemap Labels |
| Basemap messages | (all) | unchanged, except "Locations still display." becomes "Points still display." |
| Build ID | Build {commit} in the sidebar | Build {commit} in the Help dialog |

Replace the `plural` helper in `use-walkshed.ts` with one that writes real singular and plural forms: `(n, one, many = one + 's') => \`${n} ${n === 1 ? one : many}\``. Search `src/ui`, `src/application` and the browser tests for remaining user-visible "location" text. Code identifiers and storage keys keep "location" (decision 0019).

---

## 9. Keyboard, focus and announcements

- **Tab order** follows DOM order (5.1). No positive `tabindex`.
- **Global keys** (existing handler in `AppShell`):
  - Escape stops add mode only when no menu, popover, form or dialog handled it first. Those components stop propagation.
  - Ctrl/⌘+Z and Ctrl/⌘+Shift+Z or Ctrl+Y keep working outside text fields.
- **Focus on open:**
  - Coordinate form and edit form: their first field.
  - Menu: its first item.
  - Dialog: the first focusable element, which is the dialog's Close button unless content adds earlier controls. Use `autofocus` on Close.
  - Popover, Advanced Settings, Developer Settings and Legend: focus stays on the trigger.
- **Focus on close:**
  - Back to the trigger, for menu, popover, dialog and the Escape/Cancel of forms.
  - Delete: section 6.4.5.
  - Narrow notice: the menu button.
- **Live regions:**
  - The message stack (`role="status"`).
  - The walkshed status line (`role="status"`).
  - No others. Field errors are announced by focus and `aria-describedby`.
- **Contrast:**
  - All text meets 4.5:1. Every token pairing in section 3 already does; do not introduce others.
  - Input borders, the focus ring and the selected-marker cues meet 3:1.
  - Orange is never the only cue: selection is also shown by size, the tinted row, aria-pressed and "Selected" text.
- **Target size:** at least 24×24 everywhere (WCAG 2.2 2.5.8) and 44×44 in the stacked layout.
- **Reduced motion:** no chevron transitions and no map animation when the user prefers reduced motion.

---

## 10. Tests

### 10.1 Update existing browser tests

Keep each test's purpose. Change selectors and expected text as follows.

| File | Change |
|---|---|
| `tests/browser/shell.spec.ts` | `Walkshed labels` checkbox → open **Map Layers** (button) and use checkbox **Simplified Basemap Labels**. `Skip to locations` → `Skip to Analysis Steps`. `getByText(/^Build …/)` → open Help, then expect the build text, then close it. The status helper becomes `page.locator('.map-messages')`. Reflow test: the larger-screen notice is visible; the map's top is above 360px; the map's height is at least 288px; open Map Layers and see the checkbox; no horizontal scroll with Points, Walkshed Settings and Developer Settings expanded. Keep the scale-above-attribution assertion. |
| `tests/browser/locations.spec.ts` | `Add on map` → `Add Point`. Add-mode text → `Click the map to add a point`. `Location 3` → `Point 3`. `Undo: move Location 1` → `Undo: move Point 1`. `Add location here` → `Add Point Here`. `Cleared 2 locations.` → `Cleared 2 points.`. Heading `/Locations/` → button `Points` in the step header. Edit, Zoom To and Delete are reached through the row's **Actions for {name}** menu. `.locations` → `#step-points-panel`. Clear → `Clear All`. The coordinate error expects the per-field message. |
| `tests/browser/walkshed.spec.ts` | `Build walksheds` → `Generate Walksheds`. `.walkshed-debug` → `.dev-settings` (open **Developer Settings** first). `Set street source` → `Set Street Source`. `Street layer address` → `Street Layer Address`. Labels `Show reachable streets` / `Show downloaded streets` / `Street object id` → Title Case. `Built 1 walkshed(s).` → `Generated 1 walkshed.`. `1 location(s) rejected` → `1 point rejected`. `Build cancelled.` → `Walkshed generation cancelled.`. `Out of date — build again.` → the step pill `Out of Date` **and** the message `Walksheds are out of date.`. Then select **Update Walksheds** in the message and expect a fresh result. `.walkshed-section > summary` → the Walkshed Settings step button. `.walkshed` Clear → `Clear Walksheds`. `Last build:` → `Last run:`. `Zoom to` → menu item `Zoom To`. |
| `src/application/walkshed/engine.test.ts` | The cancelled message text. |
| `src/domain/locations.test.ts` | Default names and change strings become `Point N`. Add the named-add cases from 6.4.2. |
| `src/ui/walkshed/overlay.test.ts` | Outline layer and visibility (section 7). |

### 10.2 Add browser tests

In the existing files. Use the stubs already present. Name each test by its behaviour.

1. **Header links.**
   - Methodology and User Guide have `target="_blank"`, `rel` containing `noopener`, and accessible names ending "(opens in a new tab)".
   - Help opens a dialog named "Help".
   - Escape closes it and focus returns to Help.
2. **Map controls.**
   - Zoom In raises `data-zoom` by 1 (±0.05); Zoom Out lowers it by 1.
   - Add two points by coordinates about 0.2° apart. Pan away by zooming out three times. Zoom to All Points: both points lie inside `data-bounds`.
   - The button is disabled with no points.
3. **Map Layers.**
   - Unchecking Points sets `data-points-visible="false"`, and the canvas screenshot differs from the one taken before (use the `expect.poll` pattern already in `shell.spec.ts`).
   - Unchecking Walksheds sets `data-walksheds-visible="false"`.
   - Escape closes the popover and returns focus to Map Layers.
4. **Add by Coordinates.**
   - Valid entry adds "Point N" with the given coordinates, selects it, and keeps the form open with empty fields.
   - Each of the six error rules shows its exact message, focuses the field and sets `aria-invalid`.
   - Escape closes the form and returns focus.
   - A named entry uses the name.
5. **Row actions menu by keyboard.**
   - Tab to "Actions for Point 1", press Enter, ArrowDown to Zoom To, press Enter: the view moves.
   - Open the menu again, press End and Enter (Delete): the notice "Deleted Point 1." appears with Undo, and focus is on the next row.
   - Undo restores the point.
6. **Filter.** With Points 1–3, typing "2" leaves one list row and shows "1 of 3 points". Zoom to All Points still fits all three: each point lies inside `data-bounds`.
7. **Steps.**
   - Collapsing Walkshed Settings shows "15 min · 2.8 mph".
   - After building and then moving a point, the collapsed header shows "Out of Date".
8. **Narrow.**
   - At 390 wide, the menu button reveals Help, Methodology and User Guide.
   - The notice dismisses and stays dismissed after a reload in the same tab (`sessionStorage`).
9. **Initial view.** Reloading with two saved points about 0.2° apart opens with both inside `data-bounds`, and the message stack shows "Showing all 2 points.".

### 10.3 Add unit tests

- `src/domain/coordinates.test.ts`:
  - every rule and message in 6.4.2
  - both minus signs
  - surrounding spaces
  - rejected forms (`39,75`, `39°`, `1e2`, `--1`, empty)
  - bounds exactly on the edge (inclusive)
- `src/ui/map/bounds.test.ts`: section 6.7.
- `src/ui/layout/messages.test.ts`: section 6.10.

### 10.4 Screenshots

Save, do not commit, to `data/staging/prototype/` (ignored), from the browser tests or a script:

- `workspace-1440.png` (1440×900, three points, one selected)
- `workspace-1280.png` (1280×800, coordinate form with the positive-longitude error, Map Layers open, walksheds stale)
- `workspace-1024.png`
- `workspace-390.png`, `workspace-320.png` (full page)

Compare each with the matching mockup and list visible differences in the PR.

---

## 11. Documentation updates

Make these in the same PR. Keep wording neutral and public-safe (AGENTS.md "Public writing").

| File | Edit |
|---|---|
| `AGENTS.md` | Under "Architecture and analytical integrity", add one bullet: `Follow [docs/design/guidelines.md](docs/design/guidelines.md) for interface layout, tokens, copy and interaction patterns. Implementation briefs live in docs/design/briefs/.` Add nothing else. |
| `architecture_overview.md` | Update the "Updated:" date and status sentence. Rewrite the shell description in "Implemented structure" to cover the header (search, Help, Methodology, User Guide), the stepped sidebar (Points, Walkshed Settings, inactive Index Analysis, Developer Settings), map controls, Map Layers, the legend, the message stack, the results drawer and coordinate entry. In the tree, replace `+ styles.css` with `+ styles/ (tokens, base, controls, layout, overlays, features)`. Add `src/ui/layout/` (shell layout primitives: steps, disclosure, popover, menu button, dialog, drawer, message stack) and `src/ui/icons.tsx`. Change `src/ui/locations/` to "points step, coordinate form and numbered-marker overlay" and `src/ui/walkshed/` to "Walkshed Settings step, Developer Settings, state hook and map overlays". Add `src/domain/coordinates.ts typed latitude/longitude parsing and validation`. |
| `DEVELOPER.md` | Walkshed steps: (3) "Add points, then open **Developer Settings** at the foot of the side panel, choose **Set Street Source…**, paste the layer address ending in `/FeatureServer/0` and save." (4) "In **Walkshed Settings**, set the walk time (and speed under **Advanced Settings**) and select **Generate Walksheds**. Changed inputs mark results out of date until the next run." Change "The Walksheds section of the side panel…" to the new names. "The page footer shows the short commit identifier of the deployed build" becomes "The **Help** dialog shows the short commit identifier of the deployed build." Under "Where files belong", add `docs/design/: interface guidelines and implementation briefs.` |
| `tools/featureserver/README.md` | "Open **Walksheds → Set street source…**" becomes "Open **Developer Settings → Set Street Source…**". |
| `docs/validation.md` | In "Map shell checks", replace the description of `shell.spec.ts` keyboard and options coverage with the new coverage (Help dialog, header links, map controls, Map Layers, narrow menu and notice), and add the coordinate, bounds and message unit suites. In "Experimental browser walkshed checks", rename Debug to Developer Settings. Do not claim WCAG conformance. |
| `docs/requirements.md` | Status column only: R-04 → `In progress: map click, coordinate entry, edit, move and delete; import not started`. R-09 → `In progress: keyboard alternative for adding points (decision 0020); conformance not claimed`. Do not change requirement text. |
| `docs/prototype-overview.md` | "User-defined origins": replace "This coordinate-origin workflow is specified but not implemented in the browser harness." with "The map application accepts points by map click or typed latitude and longitude (decision 0020); snapping follows decision 0017 for the experimental walkshed." |
| `README.md` | In the prototype sentence, replace "a map options panel" with "a stepped analysis sidebar, map controls and a Map Layers control". Replace "coordinate-origin UI" in the future-work list with "point import". |
| `docs/decisions/README.md` | Section 1, step 5. |
| `docs/design/README.md` | Create (section 1, step 7). |
| `docs/design/briefs/README.md` | Change brief 0001's status to "Implemented" with a link to the pull request. Change "once brief 0001 is implemented" to nothing (the guidelines now exist). |
| `docs/walkshed/implementation-plan.md` | No change. It is a historical plan. |

---

## 12. Verification

Run these and report each as pass, fail or not run, with any limitations (see `docs/validation.md`):

```bash
pnpm lint
```

```bash
pnpm typecheck
```

```bash
pnpm test
```

```bash
pnpm build
```

```bash
pnpm test:browser
```

`pnpm test:browser` serves `dist/`, so build first. The walkshed suite needs Python 3.9+ with SQLite R-tree support. If it cannot run, say so; do not mark it as passing.

Manual checks, recorded in the PR:

1. Run `pnpm dev`, then for each width in 5.2 compare against the mockups.
2. Complete the whole workflow by keyboard only:
   1. skip link
   2. add a point by coordinates
   3. edit it
   4. zoom to it through the menu
   5. delete it and undo
   6. generate walksheds against the local FeatureServer
   7. toggle Map Layers
   8. open and close Help
3. Check the same at 200% and 400% browser zoom. At 400% the stacked layout must appear with no horizontal scrolling.
4. Check Windows High Contrast or `forced-colors` emulation in Chromium DevTools: buttons, pills and messages still have visible boundaries.

---

## 13. Acceptance checklist

- [ ] The drafts are moved, numbered and indexed; 0016 and 0017 status lines are updated (section 1).
- [ ] `src/ui/styles.css` is gone. Tokens exist exactly as listed. No raw hex outside `tokens.css` and the map paint objects.
- [ ] Desktop and laptop layouts match the mockups in structure, order, sizes and colours (allowing for the font difference).
- [ ] The phone layout matches `phone-390.png`, with no horizontal scrolling at 390 and 320.
- [ ] Every string in 8.2 is updated. No user-visible "location" text remains.
- [ ] Add by Coordinates works with all six messages, and keyboard-only point entry is possible.
- [ ] The row actions menu follows the APG menu button keyboard pattern.
- [ ] Map controls replace NavigationControl. The scale sits above the attribution at the bottom right.
- [ ] Map Layers toggles Points, Walksheds and Simplified Basemap Labels. The label address parameter still works.
- [ ] The message stack shows mode, error, warning, notice and basemap messages in the specified order, in one polite live region.
- [ ] The stale state shows the step pill, the warning with Update Walksheds, and the Update Walksheds button label.
- [ ] Developer Settings holds the street source and every debug tool. The street inspector works as before.
- [ ] The results drawer shows the summary line. `BottomDrawer` supports children for later use.
- [ ] The walkshed fill is slate at 0.18 with a 1.5px outline. Markers are unchanged.
- [ ] Section 10 tests are updated and added. Section 12 commands are reported.
- [ ] Section 11 documentation edits are made.
- [ ] No new runtime dependencies (`package.json` dependencies unchanged).

---

## 14. Building on this later

Later briefs add to these extension points rather than reshaping the layout.

| Future element | Where it goes | How |
|---|---|---|
| Walkshed summary table, point details | `BottomDrawer` children | Pass children. The drawer becomes expandable to `--drawer-expanded-height`. Tabs inside the drawer, if needed, follow the APG tabs pattern. A keyboard-operable resize splitter is a separate brief. |
| Index Analysis controls | Step 3 | Drop `inactive`, add a panel. Numbering stays 1–3. A fourth step (e.g. Export) is another `StepSection`. |
| Settings that are not part of the workflow (units, display preferences) | `Dialog` opened from a header link **Settings**, placed before Help | Use the same `Dialog` primitive and the copy rules. Do not add settings to Developer Settings; that section is for development tools only and is removed or hidden when a production network source exists. |
| Contextual panels (e.g. a point inspector over the map) | Map overlay slot `top-left`, or a right-side panel | Use the `MapOverlay` slot with `z-index: var(--z-map-overlay)`, the card style (white, `--radius-lg`, `--shadow-md`) and a Close button. A docked right panel becomes a third grid column; specify it in its own brief. |
| New map messages | `selectMapMessages` | Add a rule, a kind and a test. Do not create separate floating banners. |
| New map layers | `MapLayersPopover` | Add a checkbox in a titled group, plus a legend row that appears with the layer. |
| Import File | Points action row, after Add by Coordinates | A secondary `.button--large`, shown only when it works. |
| Project menu (save/open) | Header, left of the links | A `MenuButton` styled as a header link. |
| Logo | Header, left of the title | Only after CDOT confirms branding. Height 32px. Decorative logos need `alt=""`. |
