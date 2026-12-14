# Brief 0002. Workspace refresh: header, point upload, results drawer, sample index and project files

Purpose: Specifies the header, point upload, results drawer, sample index and project file changes to the workspace.
Status: Implemented
Read when: Tracing why an interface element is specified as it is.
Skip when: Making a new interface change; use [design guidelines](../../guidelines.md).

Base: `main` at `6a71bcc` (after PRs #30 and #31)
Applies: [design guidelines](../../guidelines.md), [AGENTS.md](../../../../AGENTS.md)

This brief is the full specification for six phases of interface work. Each phase is one branch and one pull request. An implementer should not need to make design decisions; where something is not specified, follow `docs/design/guidelines.md` and the existing code it points to.

Some code is ported from the branch `origin/codex/team-preview-2026-12-10` (the "team branch"). Read those files with `git show origin/codex/team-preview-2026-12-10:<path>`. Port only the files and functions named here. Do not merge or cherry-pick that branch.

---

## 1. Summary

| Phase | Outcome | New decision |
|---|---|---|
| 0 | Branch, install and baseline checks | none |
| 1 | Grey header with the CDOT logo and navy text; muted blue accent replaces navy on controls; preview labels removed; orange ring removed from list badges | 0024 |
| 2 | **Upload File** beside Add by Coordinates, for CSV, GeoJSON and KML point files; three equal buttons in one row | 0025 |
| 2b | Optional: zipped shapefiles. Do not start without the project lead's approval of the new dependency | none (amends 0025) |
| 3 | The Results drawer expands to a per-point walkshed table | none |
| 4 | **Run Index** with sample values, available only from Developer Settings; index columns in the Results table | 0026 |
| 5 | **Project** menu in the header: New Project, Open Project and Save Project, for a small `.flm.json` file of inputs | 0027 |
| 6 | Documentation consistency pass and final checks | none |

Decision numbers assume 0023 is still the latest on `main`. If another record has taken a number, use the next free one and update every reference in this brief's phases.

### 1.1 Decisions already made

These are settled. Do not reopen them in the pull requests.

- **Header:** background `#E4EBF0`, a 1px `#AABCC9` bottom border (no orange rule), and the CDOT logo before the title. Header text, links and the narrow-menu icon are CDOT navy `#001970`.
- **Accent:** the muted blue `#3B5A8F` replaces navy on every control and interface accent: primary buttons, pressed toggles, list badges, map point markers, checkbox accent colour, the active search result and the selected-row tint family. Button shapes, sizes and variants stay exactly as they are on `main`.
- **Navy is kept** for header text and the focus ring.
- **No teal.** Do not port any colour from the team branch's `workspace.css` (for example `#416984`, `#263B49`, `#2B5875`, `#526575`, `#C8D3DC`). The header background and border are the only team-branch colours used.
- **Preview wording removed:** "Development Preview", "Development preview" and "Concept preview" do not appear in the interface.
- **Point selection:** the list keeps the tinted row and the orange left bar, and loses the orange ring around the number badge. The map keeps the larger marker with the orange ring.
- **Point upload** is a dialog opened by an **Upload File** button placed after Add by Coordinates. All three buttons sit in one row at every width.
- **Index results** use sample values. They are reachable only after a developer ticks **Use Sample Index Values** in Developer Settings. They never colour the map.
- **Project files** hold inputs only: project name, points with their numbers, Walk Time and Walking Speed. They hold no walkshed geometry, index values or street source.
- **The pedestrian network layer, its viewport loader and the local GeoPackage auto-start are not ported.**
- **No circular fallback buffer.** Rejected points stay rejected. The rule in `AGENTS.md` against substituting circular buffers stays as written.

### 1.2 Not ported from the team branch

| Team-branch element | Reason |
|---|---|
| Three-tab layout (Stations / Walksheds / Index), `workflow-bar`, resize handles | The single sidebar on `main` stays |
| App Testing and test stations (`TestStationInputs.tsx`, sample station files) | Developer Settings covers testing |
| Pedestrian network layer (`use-network-layer.ts`, `display-network.ts`, `network-scope.ts`, `network-overlay.ts`) | Overlaps the downloaded-streets debug layer and adds a second download path |
| Local GeoPackage auto-start (`localPedestrianNetwork` plugin in `vite.config.ts`) | Out of scope |
| Illustrative walkshed fixtures (`illustrative-run.ts`) and the circular buffer | Rejected by the project lead; `AGENTS.md` forbids silent substitutes |
| Exports (`ExportResults.tsx`, `results-export.ts`, `@mapbox/shp-write`, `fflate`) | Deferred to a later brief (R-05) |
| Transit ridership inputs (`TransitInputs.tsx`) | Deferred until the methodology defines them |
| The large Ajv project schema (`project-file.ts`, `workspace-document.ts`) | Replaced by the smaller inputs-only format in phase 5 |
| Team decision records 0022–0025, `DEVELOPER.md` preview URL, `docs/requirements.md` edits | Not adopted; their numbers are reused here for new records |

---

## 2. Working rules for every phase

1. Read `AGENTS.md`, `architecture_overview.md`, `docs/design/guidelines.md` and `docs/validation.md` before starting.
2. Branch from the latest `origin/main`, named `codex/<phase-slug>` (for example `codex/grey-header-and-accent`). If the previous phase's PR is not merged yet, branch from that PR's branch and say so in the PR description.
3. Commit with the repository-local identity described in `DEVELOPER.md`. Do not add tool attribution.
4. Run, in this order, and report pass, fail and not-run separately in the PR:

   ```powershell
   pnpm lint
   ```
   ```powershell
   pnpm build
   ```
   ```powershell
   pnpm test
   ```
   ```powershell
   pnpm test:browser
   ```

5. For each phase, inspect the running app (`pnpm dev`) at 1440×900, 1280×800, 768×1024, 390×844 and 320×640. Tab through every new control. Record what you checked in the PR description.
6. Do not edit brief 0001. It is the record of what was implemented then.
7. Public writing (commits, PRs, docs) follows the "Public writing" section of `AGENTS.md`.

---

## 3. Phase 0. Setup and baseline

1. Create a worktree from `origin/main`:

   ```powershell
   git worktree add .worktrees/grey-header -b codex/grey-header-and-accent origin/main
   ```

2. Copy this brief into the new worktree at `docs/design/briefs/0002-workspace-refresh/README.md`. Phase 1's PR commits it, and adds a row to `docs/design/briefs/README.md`: `| 0002 | [Workspace refresh: header, point upload, results drawer, sample index and project files](0002-workspace-refresh/README.md) | In progress |`.
3. Run `pnpm install --frozen-lockfile`, then the four checks in section 2. Record the baseline results. If a browser test already fails on `main`, note it and do not fix it in this work.

---

## 4. Phase 1. Grey header, CDOT logo and muted blue accent

Branch: `codex/grey-header-and-accent`

### 4.1 Tokens (`src/ui/styles/tokens.css`)

Replace the brand block's navy family with the following. Keep every other token.

```css
  /* Brand (CDOT brand quick guide; provisional until CDOT confirms branding for this application) */
  --color-navy: #001970; /* header text and title, focus ring; 12.70:1 on --color-header-bg */
  --color-accent: #3b5a8f; /* primary buttons, pressed toggles, point badges and markers; white text 6.90:1 */
  --color-accent-hover: #2f4b7c; /* primary hover; white text 8.68:1 */
  --color-accent-tint: #eef2f8; /* selected rows, pressed toggles, open forms; accent text 6.14:1, body text 15.89:1 */
  --color-accent-tint-border: #7f93b8; /* 3.10:1 on white */
  --color-accent-tint-subtle: #f6f8fb; /* Add by Coordinates form background */
  --color-header-bg: #e4ebf0; /* header background; navy text 12.70:1 */
  --color-header-border: #aabcc9; /* header bottom border; decorative */
  --color-orange: #e57200; /* decorative only: map selection ring, selected-row bar. Never text, never the only cue */
  --color-red: #c3002f; /* errors and destructive text; 6.25:1 on white */
```

- Delete `--color-navy-hover`, `--color-navy-tint`, `--color-navy-tint-border`, `--color-navy-tint-subtle`, `--color-focus-on-dark` and `--header-rule`.
- Change the `--header-height` comment to `/* 56px content; plus the 1px border */`.
- Keep `--color-focus: #001970`.

### 4.2 Replace navy on controls

1. Search `src/ui/styles/` for `--color-navy`. Outside `tokens.css`, change every `var(--color-navy)` to `var(--color-accent)` **except** in:
   - `.skip-link` (`layout.css`), which keeps navy;
   - the header rules in 4.3.
2. Change every `var(--color-navy-tint)` to `var(--color-accent-tint)`, `var(--color-navy-tint-border)` to `var(--color-accent-tint-border)`, and `var(--color-navy-tint-subtle)` to `var(--color-accent-tint-subtle)`.
3. If any rule used `--color-navy-hover`, use `--color-accent-hover`. Add a primary hover rule to `controls.css` if none exists:

   ```css
   .button--primary:hover:not(:disabled) {
     background: var(--color-accent-hover);
   }
   ```

4. In `src/ui/locations/overlay.ts`, change `'circle-color': '#001970'` to `'circle-color': '#3b5a8f', // --color-accent`. Leave the selected stroke `#e57200` (comment `// --color-orange`) and the white stroke as they are.
5. Search `src/` and `tests/` for `#001970` and `001970`. At `6a71bcc`, only `overlay.ts` and `tokens.css` contain it. If another use has been added since, decide by the rule in step 1.

### 4.3 Header (`src/ui/layout/AppHeader.tsx`, `src/ui/styles/layout.css`, `src/ui/styles/features.css`)

**Logo file.** Copy the logo from the team branch:

```powershell
git checkout origin/codex/team-preview-2026-12-10 -- public/cdot-logo.png
```

It is a 3044×667 PNG with transparency (82 KB). Commit it unchanged.

**Markup.** In `AppHeader.tsx`:

- Replace `<h1>First/Last Mile Walkshed Index</h1>` with:

  ```tsx
  <div className="app-brand">
    <img
      className="app-brand__logo"
      src={`${import.meta.env.BASE_URL}cdot-logo.png`}
      alt="Colorado Department of Transportation"
      width={3044}
      height={667}
    />
    <h1>First/Last Mile Walkshed Index</h1>
  </div>
  ```

- Delete `<span className="environment-pill">Development Preview</span>`.

**CSS.** In `layout.css`:

- `.app-header` (first rule): `background: var(--color-header-bg); color: var(--color-navy); border-bottom: 1px solid var(--color-header-border);`
- `.app-header` (second rule, with `min-height`): `min-height: calc(var(--header-height) + 1px);` and delete `border-bottom-width: var(--header-rule);`.
- Add:

  ```css
  .app-brand {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
  }
  .app-brand__logo {
    display: block;
    flex: none;
    width: 9rem;
    height: auto;
  }
  .app-brand h1 {
    padding-left: var(--space-3);
    border-left: 1px solid var(--color-header-border);
  }
  ```

- `.header-link:focus-visible` (desktop): `outline-color: var(--color-focus);`.
- Delete the `.environment-pill` rules, including the one in `@media (width >= 85rem)`.
- In `@media (width < 48rem)`:
  - `.header-menu-trigger`: `color: var(--color-navy);`
  - `.app-brand` takes the space the `h1` used to take: move `flex: 1` from `.app-header h1` to `.app-brand`. Then add `.app-brand__logo { width: min(7rem, 30vw); }`.
  - Change the `.narrow-notice` `color` to `var(--color-accent)`. Its tint tokens were already renamed in 4.2.

In `features.css`:

- Delete the rule `.place-search input:focus-visible { outline-color: var(--color-surface); }` and the comment above it. The default navy focus ring is visible on the grey header (12.70:1).
- `.place-search [role="option"][aria-selected="true"]` uses the accent background after 4.2.

### 4.4 Remove the badge ring

In `features.css`, delete:

```css
li[data-selected] .location-number {
  box-shadow: 0 0 0 3px var(--color-orange);
}
```

Keep the `.point-list [data-selected="true"]` and `.location-list.point-list li[data-selected]` rules (tint and orange bar). In `overlays.css`, keep `.legend__point--selected`, because the legend describes the map marker, which keeps its ring.

### 4.5 Copy

- `src/ui/layout/HelpDialog.tsx`, About section: change `Development preview. Results are experimental and not authoritative.` to `Results are experimental and not authoritative.`
- Search `src/` for `preview` (case-insensitive) and confirm that no other interface text uses it. Code identifiers such as `prefetch` and test file paths are fine.

### 4.6 Tests

In `tests/browser/shell.spec.ts`, add one test, `shows the CDOT logo and no preview label`:

- `page.getByRole('img', { name: 'Colorado Department of Transportation' })` is visible.
- `page.locator('.app-header')` does not contain the text `Preview` (case-insensitive regex).
- The computed `background-color` of `.app-header` is `rgb(228, 235, 240)`.

In `tests/browser/locations.spec.ts`, inside the existing selection test, assert that a selected row's `.location-number` has a computed `box-shadow` that does not contain `rgb(229, 114, 0)`.

Run the full browser suite. Existing tests that locate the title by `getByRole('heading', { level: 1 })` keep working.

### 4.7 Documentation

1. **New** `docs/decisions/0024-grey-header-cdot-logo-and-muted-blue-accent.md`, using the template in `docs/decisions/README.md`:
   - Status: `Accepted for the prototype`. Date: the PR date.
   - Context: decision 0018 chose a navy header, navy controls and no logo until CDOT confirmed branding. The project lead has directed a lighter header with the CDOT logo and a softer control colour.
   - Decision: the bullets in section 1.1 of this brief about header, accent, navy, teal, preview wording and point selection, with the token values from 4.1.
   - Alternatives considered: navy header kept (rejected by the project lead); team-branch steel blue `#416984` (reads as teal); darker accents `#2F4B7C` and `#34508A` (closer to navy, less distinct from the header text).
   - Consequences: CDOT branding use remains provisional until CDOT confirms it; the logo file is in `public/`; the orange header rule is gone, so orange marks selection only.
   - Revisit when: CDOT issues branding guidance for this application.
2. `docs/decisions/0018-workspace-layout-and-interface-design.md`: change only the Status line to `Accepted for the prototype; header colour, logo, environment label and control colour superseded by 0024`. Update its row in `docs/decisions/README.md` the same way, and add the 0024 row.
3. `docs/design/guidelines.md` (update the `Updated:` date):
   - §1 principle 7: "Interface colour comes from the muted blue accent, CDOT navy for header text, and neutral slate."
   - §2.1 Header row: "top, full width, 56px + 1px border" and "Grey background (`--color-header-bg`) with navy text. CDOT logo, then title, place search, a future Project menu, Help, Methodology, User Guide."
   - §2.3: merge the first two rows into `| ≥ 48rem | Full desktop layout |`.
   - §3 table: replace the Brand navy and Navy tint rows with rows for `--color-navy` (header text, title, focus ring), `--color-accent` (primary buttons, point markers and badges, pressed and expanded toggles, checkbox accent), `--color-accent-tint` family and `--color-header-bg` / `--color-header-border`. Change the CDOT orange row's Use to "Selection ring on map markers, selected-row bar". Add a rule: "No teal or green-blue hues in the interface."
   - §7 Selection: "Selection is shown on the map by marker size and the orange ring, and in the list by the tinted row with the orange bar, by "Selected" text, and by `aria-pressed`."
   - §9 Point markers: "Muted blue circles (`--color-accent`), radius 11, with a 2px white stroke and white numbers."
4. `docs/design/briefs/README.md`: the 0002 row from Phase 0.

### 4.8 Acceptance

- [ ] The header is grey with navy text, a thin grey bottom border and the logo left of the title at all five widths. The logo does not distort and the title is not clipped at 320px.
- [ ] No orange appears in the header.
- [ ] Add Point, Generate Walksheds, pressed Add Point, map markers and list badges use `#3B5A8F`. Hover darkens primary buttons.
- [ ] Focus rings are navy and visible in the header, sidebar and dialogs.
- [ ] A selected point shows a tinted row and orange bar in the list, with no ring on its badge; on the map, a larger marker with an orange ring.
- [ ] No interface text contains "preview".
- [ ] `pnpm lint`, `pnpm build`, `pnpm test` and `pnpm test:browser` pass.

---

## 5. Phase 2. Upload File

Branch: `codex/point-file-upload`

### 5.1 Behaviour

- **Upload File** opens a modal dialog. The user picks a CSV, GeoJSON or KML file. The app reads it locally, nothing is uploaded to a server, and shows every record in a preview table with a status.
- Valid records are included by default, except possible duplicates, which start unticked. Records that need correction cannot be included.
- With existing points, the user chooses **Add to Current Points** (default) or **Replace Current Points**.
- Adding is one undoable step. The map fits to the imported points and a notice offers Undo.
- A file-level error, such as an unreadable file or missing coordinate columns, leaves current points unchanged.

Limits: 5 MB file, 2,000 records read, and `MAX_LOCATIONS` (100) points in total.

### 5.2 Domain (`src/domain/point-import.ts`, new, pure)

```ts
import { inBounds } from './locations';

export const MAX_IMPORT_RECORDS = 2000;
export const MAX_IMPORT_NAME_LENGTH = 200;

/** One record read from a point file, before the user decides to include it. */
export interface PointCandidate {
  /** 1-based record number in the file, shown in the preview. */
  record: number;
  name: string;
  lng: number | null;
  lat: number | null;
  /** Set by the reader when the record's geometry is unusable. */
  issue: string | null;
}

export function candidateIssue(c: PointCandidate): string | null;
export function isPossibleDuplicate(
  c: PointCandidate,
  earlier: readonly { lng: number | null; lat: number | null }[],
): boolean;
```

- `candidateIssue` returns, in order: `c.issue`; `'Latitude and longitude are required.'` when either is null or not finite; `'Outside the supported Colorado area.'` when `!inBounds(lng, lat)`; `'Name must be 200 characters or fewer.'`; otherwise `null`.
- `isPossibleDuplicate` is true when an earlier entry has the same latitude and longitude after rounding both to five decimals.

Unit tests (`src/domain/point-import.test.ts`): each issue; a valid candidate; duplicates at five decimals; not duplicates at the sixth decimal.

### 5.3 Adapter (`src/adapters/point-file.ts`, new)

Port from the team branch's `src/adapters/station-file.ts`, with these changes:

| Team function | New function | Changes |
|---|---|---|
| `parseCsvRows` | `parseCsvRows` | Unchanged apart from messages. The row limit message becomes `Files can contain at most 2,000 records.` |
| `parseStationCsv` | `parsePointCsv(text): PointCandidate[]` | Return `PointCandidate`. `name` = the `name`, `station_name` or `stop_name` column; if that is empty, the `id`, `station_id`, `stop_id`, `objectid` or `fid` column; otherwise `''`. Drop `sourceId`. Missing columns message: `CSV needs latitude and longitude columns in WGS 84 decimal degrees.` |
| `parseStationGeoJson` | `parsePointGeoJson(value: unknown): PointCandidate[]` | Same field rules. Non-collection message: `Choose a GeoJSON FeatureCollection of points.` |
| KML branch of `readStationFile` | `parsePointKml(text: string): PointCandidate[]` | Same logic; issue text `One point per record is required.` |
| `checkShapefileZip`, ZIP branch | not ported | Phase 2b |
| `readStationFile` | `readPointFile(file: File): Promise<PointCandidate[]>` | Extensions `csv`, `geojson`, `json`, `kml`. Size message: `Files must be 5 MB or smaller.` Unknown type: `Choose a CSV, GeoJSON or KML file.` Empty: `No point records were found in this file.` |

Replace "station" with "point" in every message. Remove "for this prototype".

`DOMParser` is not available in the Vitest (Node) environment. Unit-test CSV and GeoJSON in `src/adapters/point-file.test.ts`: quoted fields, CRLF, BOM, an unclosed quote, a wrong column count, duplicate headings, a `crs` that is not WGS 84, a non-Point geometry, the record limit and the name fallback. Test KML in the browser suite (5.7).

### 5.4 Reducer (`src/domain/locations.ts`)

Add one action and one history flag.

```ts
  | {
      type: 'addMany';
      points: readonly { id: string; lng: number; lat: number; name?: string }[];
      replace: boolean;
      /** History text, e.g. "import 12 points from stations.csv". */
      change: string;
    }
```

- Add `resetsNumbering?: true` to `HistoryEntry`. In `restoreSet`, replace the test `entry.change === CLEAR_CHANGE` with `entry.resetsNumbering`. In `commit`, accept an optional `resetsNumbering` argument and store it. The `clear` case passes `true`.
- `addMany`:
  - The base is `EMPTY_SET` when `replace` is true, otherwise `present`.
  - Return `state` unchanged if `points` is empty, if any point fails `inBounds`, if base count + points count exceeds `MAX_LOCATIONS`, or if any id repeats or already exists in the base.
  - Assign numbers from `base.nextNumber` in order. Names are trimmed, or `defaultPointName(number)` when empty.
  - Commit with `change` and `resetsNumbering: replace`.

Unit tests (`src/domain/locations.test.ts`): append numbering; replace numbering starts at 1; undo of a replace restores the previous set and its `nextNumber`; redo; each rejection case; the existing Clear All tests still pass.

### 5.5 Interface

**Button row** (`src/ui/locations/PointsStep.tsx`): after the Add by Coordinates button, add:

```tsx
<button
  type="button"
  className="button button--large"
  ref={uploadTrigger}
  aria-haspopup="dialog"
  onClick={() => uploadDialog.current?.showModal()}
>
  Upload File
</button>
```

It stays enabled when the list is full, because Replace is still possible. Render `<UploadPointsDialog>` after the row. Pass the dialog ref and `onClose={() => uploadTrigger.current?.focus()}`. New props on `PointsStep`: `onImport: (points: ImportedPoint[], replace: boolean, fileName: string) => void`. `ImportedPoint` is `{ lng: number; lat: number; name: string }`.

**Row layout** (`features.css`): replace the `.point-actions` flex behaviour with:

```css
.point-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
}
.point-actions .button {
  padding-inline: var(--space-2);
  white-space: normal;
  line-height: var(--leading-tight);
  text-align: center;
}
```

Delete the `@media (width < 48rem)` override that sets two columns. Labels may wrap to two lines. All three buttons share the row height: `--control-height-primary` on desktop and `--control-height-touch` when stacked.

**Dialog** (`src/ui/locations/UploadPointsDialog.tsx`, new). Use `Dialog` from `src/ui/layout/Dialog.tsx`, following `HelpDialog`. Title id `upload-title`. Contents, in order:

1. `<h2 id="upload-title">Upload File</h2>`
2. A field label `Point File` for `<input type="file" id="point-file" accept=".csv,.geojson,.json,.kml">`, with the `field-hint`: `CSV, GeoJSON or KML in WGS 84 decimal degrees. Up to 5 MB and 2,000 records.` Clear the input value after each read so the same file can be chosen again.
3. While reading: `<p role="status">Reading {fileName}…</p>`.
4. A file-level error: `<p className="field-error" role="alert">`, linked to the input with `aria-describedby` and `aria-invalid`.
5. After a successful read, a status line: `{fileName}: {n} records · {ready} ready · {duplicates} possible duplicates · {invalid} need correction`. Omit zero parts except `ready`.
6. If there are existing points, a `<fieldset>` with `<legend>Current Points</legend>` and two radio `.check` labels: `Add to Current Points ({count})` (default) and `Replace Current Points`.
7. A preview table inside `<div className="upload-preview" role="region" aria-label="File records" tabIndex={0}>` (`max-height: 16rem; overflow: auto`):
   - Columns: Include (a checkbox with `aria-label="Include record {record}"`), Record, Name, Latitude, Longitude, Status.
   - Coordinates show five decimals, latitude first, in tabular figures.
   - Status is `Ready`, `Possible duplicate`, or the issue text.
   - Records with an issue get a disabled, unticked checkbox.
   - Duplicates start unticked, comparing each record with current points when adding and with earlier records in the file. Explicit ticks are kept when the mode changes.
   - An empty name shows `Automatic` in muted text. The imported point gets the default `Point N` name.
8. A capacity error (`role="alert"`) when the ticked records plus current points (when adding) exceed 100: `Select at most {remaining} records. The limit is 100 points.`
9. `<footer>`: a secondary **Cancel** button, then the primary button `Add {n} Points` (or `Replace with {n} Points`; `Point` when n is 1). The primary button is disabled when n is 0, while reading or over the limit.

On submit, call `onImport` with the ticked records in file order, then `dialog.close()`. Closing the dialog by any route resets its state.

**AppShell wiring** (`src/ui/shell/AppShell.tsx`):

```tsx
onImport={(points, replace, fileName) => {
  const withIds = points.map((p) => ({ ...p, id: crypto.randomUUID() }));
  const count = withIds.length;
  dispatch({
    type: 'addMany',
    points: withIds,
    replace,
    change: `import ${count} ${count === 1 ? 'point' : 'points'} from ${fileName}`,
  });
  setSelectedId(null);
  setAddMode(false);
  controller.current?.fitPoints(withIds);
  setNotice({
    text: `${replace ? 'Replaced points with' : 'Added'} ${count} ${count === 1 ? 'point' : 'points'} from ${fileName}.`,
    action: { label: 'Undo', run: undo },
  });
}}
```

`MapController.fitPoints` already accepts `readonly { lng: number; lat: number }[]`.

**Styles:** add `.upload-preview` table rules to `features.css`: `width: 100%`, collapsed borders, `--text-sm`, a sticky header with `--color-surface` background, and `--color-divider` row borders. Reuse `.field-*`, `.check` and `.button` classes; add no new colours.

**Help:** in `HelpDialog.tsx`, Quick Start step 1 becomes: `Select Add Point, then click the map. Or select Add by Coordinates to type a latitude and longitude, or Upload File to add points from a CSV, GeoJSON or KML file.`

### 5.6 Phase 2b (optional): zipped shapefiles

Do not start this without the project lead's written approval in the PR or issue. When approved:

- Add `shpjs` 6.2.0 (MIT) with `pnpm add shpjs@6.2.0`. Load it only through `await import('shpjs')` so it stays out of the main bundle.
- Port `checkShapefileZip` and the ZIP branch from the team branch. Add `.zip` to `accept`, and add "zipped shapefile" to the hint and error text.
- Report the added chunk size from `pnpm build` output in the PR.
- Amend decision 0025 with the dependency, licence and size.

### 5.7 Tests

Browser (`tests/browser/locations.spec.ts`, new tests; create fixtures in `tests/browser/fixtures/` with three Denver-area points, one duplicate and one record outside Colorado):

- `uploads a CSV and adds the ready records with one undo`: the status counts are right; Add; the list shows the new numbered points; the notice's Undo removes them all.
- `replaces current points from a GeoJSON file`: Replace numbering starts at 1; Undo restores the previous points and numbers.
- `reads a KML file`.
- `reports an unreadable file without changing points`.
- `upload dialog works from the keyboard and returns focus`: Tab to Upload File; Enter; choose the file with `setInputFiles`; Tab through the checkboxes and buttons; Escape closes; focus is on Upload File.
- At 320px, the three buttons are in one row (equal `boundingBox().y`) and none overflows its text (`scrollWidth <= clientWidth`).

### 5.8 Documentation

- **New** `docs/decisions/0025-point-file-upload.md`:
  - Status `Accepted for the prototype`.
  - Decision: the formats, the limits, the WGS 84 requirement, local-only reading, duplicate and issue rules, add or replace as one undoable step, and no stored source ids.
  - Alternatives: the team branch's editable preview cells (more code, and errors are better fixed in the source file); shapefile in the first release (needs a dependency).
  - Revisit when: the data model revision adds source identifiers, or users need shapefiles.
- `docs/requirements.md` R-04 status: `In progress: map click, coordinate entry, edit, move, delete and CSV/GeoJSON/KML upload; ridership fields not started`.
- `docs/design/guidelines.md` §6: add a row for `UploadPointsDialog` (native dialog, preview table, Include checkboxes). Add Upload File to the list of point actions in §8 terminology if one is listed.
- `architecture_overview.md`: add `src/domain/point-import.ts` and `src/adapters/point-file.ts` to the tree and the data-flow text.
- `docs/validation.md`: describe the new unit and browser coverage.

### 5.9 Acceptance

- [ ] The three buttons sit in one row at all five widths, with equal heights and no clipped text.
- [ ] CSV, GeoJSON and KML fixtures import with the right counts. The duplicate starts unticked and the out-of-area record cannot be ticked.
- [ ] One Undo removes an append. One Undo after a replace restores the prior points with their numbers.
- [ ] File-level errors leave the points untouched.
- [ ] The dialog is fully keyboard-operable and returns focus to Upload File.
- [ ] All checks pass.

---

## 6. Phase 3. Results drawer: per-point walkshed table

Branch: `codex/results-drawer-table`

### 6.1 Behaviour

- Once walksheds have been generated, the Results drawer gets content. Its title becomes a toggle button with a chevron, which `BottomDrawer` already supports. The drawer opens to `--drawer-expanded-height`.
- The drawer stays collapsed until the user opens it.
- The table lists every current point with its walkshed status. This puts rejection reasons in the user's path, not only in Developer Settings.
- Selecting a point name in the table selects it on the map and in the list, and the reverse.

### 6.2 Per-point status (`src/domain/walkshed/results.ts`)

Add:

```ts
export type PointResult =
  | { kind: 'generated' }
  | { kind: 'rejected'; reason: string }
  | { kind: 'not-generated' }
  | { kind: 'out-of-date' };

/**
 * Status of each current location against the last build. A location missing from the run is
 * not generated; one whose signature changed is out of date.
 */
export function pointResults(
  run: RunRecord | null,
  locations: readonly { id: string; lng: number; lat: number }[],
  input: SignatureInput,
  reasons: ReadonlyMap<string, string>,
): Map<string, PointResult>;
```

Rules, checked in this order for each location:

1. No run, or no entry for the location: `not-generated`.
2. The entry signature differs from `locationSignature(location, input)`: `out-of-date`.
3. Status `ok`: `generated`.
4. Status `rejected`: `rejected`, with `reasons.get(id) ?? 'No reason reported.'`.

Unit tests go in the existing `src/domain/walkshed/results.test.ts`. Cover all four kinds and the effect of a settings change.

In `use-walkshed.ts`:

- Build `reasons` from `run.reply.entries` (`locationId` → `reason`).
- Compute `pointResults(...)` in a `useMemo` with the same `signatureInput` arguments as `view`.
- Return `pointResults` and `runId: run?.record.runId ?? null` from the hook.

### 6.3 Table (`src/ui/results/ResultsTable.tsx`, new)

```ts
export interface ResultRow {
  id: string;
  number: number;
  name: string;
  walkshed: PointResult;
}
export function ResultsTable(props: {
  rows: readonly ResultRow[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}): JSX.Element;
```

Phase 4 adds index columns to this component.

Markup:

- `<div className="results-table" role="region" aria-label="Results table" tabIndex={0}>` wraps `<table>` with `<caption className="visually-hidden">Walkshed results by point</caption>`.
- Columns, each `<th scope="col">` holding a sort button:

  | Column | Content | Default sort when first chosen |
  |---|---|---|
  | No. | `.location-number` badge, `aria-hidden`, with the number also in visually hidden text | ascending (the initial sort) |
  | Point | `<button type="button" className="results-table__point" aria-pressed={selected}>{name}</button>` | ascending |
  | Walkshed | `Generated`, `Rejected: {reason}`, `Not generated` or `Out of date` | ascending, by kind and then reason |

- **Sorting:** each header is `<th aria-sort="ascending|descending|none"><button type="button" className="results-table__sort">{label}</button></th>`. Pressing the current column reverses it. Pressing another column applies its default direction. Empty values sort last in both directions. Do not port the team branch's right-click sort popover.
- **Selection:** `<tr data-selected={selected || undefined}>` uses the same tint and orange bar as the point list. Pressing a selected point's button clears the selection. When `selectedId` changes from outside, scroll that row into view with `{ block: 'nearest' }`.
- **Text:** `Out of date` uses `--color-warning-text`. `Rejected: …` uses body text.

Styles (`features.css`):

- The table fills the width with collapsed borders, `--text-sm` and `--leading-normal`.
- Cells have `padding: var(--space-2) var(--space-3)` and a `--color-divider` bottom border.
- `<th>` is sticky (`top: 0`) on `--color-surface` and bold.
- Numbers use tabular figures and align right.
- `.results-table__sort` and `.results-table__point` look like text (no border or background, inherit font) and have at least a 24px target (44px below 48rem).
- Show a sort indicator glyph after the active header label (▲ or ▼, `aria-hidden`).

### 6.4 Drawer wiring (`AppShell.tsx`)

- Add `const [resultsOpen, setResultsOpen] = useState(false);`.
- Pass `expanded={resultsOpen}` and `onExpandedChange={setResultsOpen}` to `BottomDrawer`.
- Its children are `walkshed.panel.hasResults ? <ResultsTable … /> : null`.
- Build the rows from `locations` and `walkshed.pointResults`.
- When the walksheds are cleared, set `resultsOpen` to false.

`#drawer-panel` already has the expanded height and overflow. Make sure the sticky header sticks inside `#drawer-panel`. If the inner wrapper does not scroll, give `.results-table` `height: 100%; overflow: auto`. Below 48rem, the drawer is in flow after the sidebar. Use `height: auto; max-height: 60vh` there so the page does not scroll inside a short box.

### 6.5 Summary copy (`src/ui/layout/results-summary.ts`)

- `Review the rejected points in Developer Settings before trying again.` becomes `Open Results to see why each point was rejected.`
- The two `… see Developer Settings.` endings in `use-walkshed.ts` status texts become `… see Results.`
- `Appear here after you generate walksheds.` stays.

Update `results-summary.test.ts` and any browser assertions on these strings (search `tests/` for `Developer Settings`).

### 6.6 Tests

Browser, in `tests/browser/walkshed.spec.ts`:

- `results drawer lists each point's walkshed status`: build with one good and one rejected point (reuse the existing fixtures A and R); open Results; the rows show `Generated` and `Rejected: No walkable street within 500 ft`.
- `results table selection follows the map and list`: select in the table, and the list row is selected; select in the list, and the table row is selected.
- `results table sorts from the keyboard`: Tab to the Point header; Enter; `aria-sort` changes.
- `moving a point marks its row out of date`.
- At 390px: the drawer is below the sidebar, the table scrolls horizontally inside its region, and the page does not scroll horizontally.

### 6.7 Documentation

- `docs/design/guidelines.md` §6 `BottomDrawer` row: "Results: per-point table (walkshed status; index columns when sample index is enabled)". §2.1 drawer row: "44px collapsed; expands to `--drawer-expanded-height` when results exist."
- `architecture_overview.md`: add `src/ui/results/`.
- `docs/validation.md`: describe the coverage.

### 6.8 Acceptance

- [ ] Before any build, the drawer shows a title and summary only, with no toggle.
- [ ] After a build, the toggle appears. Opening shows one row per current point with the right status.
- [ ] Selection syncs both ways. Sorting works by pointer and keyboard, and `aria-sort` is correct.
- [ ] At 320px there is no page-level horizontal scroll.
- [ ] All checks pass.

---

## 7. Phase 4. Sample index (Developer Settings only)

Branch: `codex/sample-index`

### 7.1 Behaviour

- Developer Settings gains an **Index Analysis** group with one checkbox: **Use Sample Index Values**. It is off by default and lasts for the session only; it is not stored.
- When the checkbox is off, nothing changes from phase 3: the Index Analysis step is inactive and the table has no index columns.
- When it is on:
  - The Index Analysis step becomes a normal step with a **Run Index** primary button.
  - Run Index needs current walksheds: at least one generated walkshed, and walksheds not out of date.
  - Running produces deterministic sample values (0–100) for each point with a generated walkshed, opens the Results drawer, and adds the index columns.
- When walksheds are regenerated or become out of date, the index is out of date. The step shows the Out of Date pill and the button reads **Update Index**.
- Clearing walksheds, or turning the checkbox off, clears the index.
- **The map is not coloured by index values.** Walksheds stay neutral (decision 0021, guidelines §1.7).

### 7.2 Sample values (`src/ui/results/sample-index.ts`, new)

These are not a method, so they live in `src/ui/`, not `src/domain/`.

Port `sampleValue` and `illustrativeIndexRows` from the team branch's `src/ui/results/illustrative-index.ts`, renamed:

```ts
export interface SampleIndexRow {
  pointId: string;
  overall: number | null;
  subIndices: [number | null, number | null, number | null];
}
export const SAMPLE_COLUMNS = [
  { key: 'overall', label: 'Overall (Sample)' },
  { key: 'sub-1', label: 'Sub-index 1 (Sample)' },
  { key: 'sub-2', label: 'Sub-index 2 (Sample)' },
  { key: 'sub-3', label: 'Sub-index 3 (Sample)' },
] as const;
/** Deterministic placeholder values for interface testing. Not a scoring method. */
export function sampleIndexRows(
  pointIds: readonly string[],
  eligibleIds: readonly string[],
): SampleIndexRow[];
```

Do not port `illustrativeMetrics` or the sub-index names (Population, Transit Ridership, Traffic Safety). Those names belong to the unapproved methodology.

Unit tests (`sample-index.test.ts`):

- Same inputs give the same outputs.
- Values are integers from 0 to 100.
- Ineligible points get `null` everywhere.
- A single eligible point gets 100.
- Order of `pointIds` does not change any point's values.

### 7.3 State (`src/ui/results/use-sample-index.ts`, new)

```ts
export function useSampleIndex(input: {
  enabled: boolean;
  locations: readonly Location[];
  walkshedRunId: number | null;
  walkshedsCurrent: boolean; // hasResults && !stale
  generatedIds: readonly string[];
}): {
  rows: SampleIndexRow[] | null;
  stale: boolean;
  canRun: boolean;
  disabledReason: string | null;
  run: () => void;
  clear: () => void;
};
```

- State is `{ walkshedRunId: number; rows: SampleIndexRow[] } | null`.
- `run()` computes `sampleIndexRows(locations.map(id), generatedIds)` synchronously and stores it with the current `walkshedRunId`.
- `stale` = `state !== null && (state.walkshedRunId !== walkshedRunId || !walkshedsCurrent)`.
- `canRun` = `enabled && walkshedsCurrent && generatedIds.length > 0`.
- `disabledReason`, in order: `Generate walksheds first.` when `walkshedRunId === null`; `Update walksheds first.` when not current; `No point has a walkshed.` when `generatedIds` is empty.
- An effect clears the state when `enabled` becomes false or `walkshedRunId` becomes null.
- Rows for deleted points drop out at render: the table maps `locations`, not `rows`.

### 7.4 Interface

**Developer Settings** (`src/ui/walkshed/DeveloperSettings.tsx`):

- Add two optional props to the component (not to `WalkshedPanelProps`): `sampleIndex?: boolean; onSampleIndex?: (on: boolean) => void;`.
- After the Map Overlays group, add a `dev-group` section with `<h3>Index Analysis</h3>` and a `.check` checkbox **Use Sample Index Values**.

**Step** (`src/ui/results/IndexAnalysisStep.tsx`, new):

- When disabled: `<StepSection id="step-index" title="Index Analysis" inactive />`, unchanged.
- When enabled: `<StepSection id="step-index" title="Index Analysis" initiallyOpen summary={…} status={…}>`.
  - `summary`: `Not run`, or `Sample values · {n} points`.
  - `status`: `<span className="pill pill--neutral">Sample</span>`, plus `<span className="pill pill--warning">Out of Date</span>` when stale.
  - Wrap the body in `<div className="walkshed">` so it reuses the hint and status spacing. It follows `WalkshedSettingsStep`:
    - a primary large block button `Run Index` / `Update Index`;
    - the `field-hint` disabled reason;
    - a `link-button` **Clear Index** when rows exist;
    - `<p role="status" className="walkshed-status">` with `Sample index values calculated for {n} points.` after a run.
  - No explanatory paragraph.
- Add `.pill--neutral` to `controls.css`: `background: var(--color-surface-hover); border: 1px solid var(--color-border-button); color: var(--color-text-secondary);`.

**Table** (`ResultsTable.tsx`):

- Add optional `index?: { rows: SampleIndexRow[]; stale: boolean }`.
- When present, add the columns `Rank`, then the four `SAMPLE_COLUMNS` labels, after Walkshed.
- `Rank` is 1-based by `overall` descending, ties broken by point number. Points with null values show `—` and get no rank.
- Score columns' default sort is descending.
- When `index.stale`, score cells use `--color-text-muted` and the caption adds `(out of date)`.

**Drawer and summary**:

- `AppShell` passes `index` to the table when `useSampleIndex` has rows.
- After `run()`, call `setResultsOpen(true)`.
- When index rows exist, `resultsSummary` appends ` Sample index values shown; not a scoring method.`, or ` Sample index values are out of date.` when stale. Add an `index?: 'current' | 'stale'` field to `ResultsInput` and unit-test both.

### 7.5 Tests

Browser (`tests/browser/walkshed.spec.ts` or a new `index.spec.ts`):

- `index step is inactive until sample values are enabled`.
- `runs the sample index after walksheds and fills the table`: enable; generate; Run Index; the drawer opens; five new headers; values are integers from 0 to 100 or `—`; rank 1 has the highest Overall.
- `moving a point makes the index out of date`: the pill shows; the button reads Update Index; the cells are muted.
- `clearing walksheds clears the index`.
- `turning sample values off restores the inactive step`.
- Keyboard: tick the checkbox, then reach and press Run Index by keyboard.

### 7.6 Documentation

- **New** `docs/decisions/0026-sample-index-values-for-interface-testing.md`:
  - Status `Accepted for development only`.
  - Decision:
    - Deterministic placeholder values exercise the index workflow and table.
    - They are reachable only through Developer Settings.
    - They are labelled "(Sample)" everywhere.
    - They never colour the map, are never saved in project files and are never exported.
    - They do not satisfy R-02 or R-05.
  - Alternatives: show to all users with a label (risk of being read as results); the team branch's named sub-indices and metrics (imply an unapproved methodology).
  - Revisit when: the methodology owner approves an index definition.
- `docs/requirements.md`: R-05 stays `Not started`. Add to its notes: `Sample index values (decision 0026) exercise the table only.`
- `docs/design/guidelines.md` §6: an `IndexAnalysisStep` note, and `.pill--neutral` in the Buttons row. §1.8 "Show only what works": add that the Index Analysis step becomes active only with sample values enabled in Developer Settings.
- `architecture_overview.md`, `docs/validation.md`.

### 7.7 Acceptance

- [ ] With the checkbox off, the app looks and behaves as after phase 3.
- [ ] With it on, Run Index is disabled with the right hint until walksheds are current.
- [ ] Values are stable across runs and reloads for the same point ids.
- [ ] The out-of-date state is shown in the step, the table and the summary.
- [ ] Walksheds stay grey.
- [ ] All checks pass.

---

## 8. Phase 5. Project menu: New, Open and Save

Branch: `codex/project-files`

### 8.1 Behaviour

- A **Project** menu button sits in the header, before Help (guidelines §2.1). Its items are **New Project**, **Open Project…** and **Save Project**.
- **Save Project** opens a small dialog with a **Project Name** field, prefilled with the current name (default `Untitled Project`). Saving downloads `<name>.flm.json` and marks the project saved.
- **Open Project…** opens the browser's file picker for `.json`.
  - A valid file replaces the project name, points (with their numbers), Walk Time and Walking Speed.
  - It clears walksheds and the index.
  - It fits the map to the points.
  - It shows the notice `Opened {name}: {n} points. Generate walksheds to see results.`
- **New Project** resets the name to `Untitled Project`, clears points, walksheds and the index, and keeps Walk Time and Walking Speed.
- **Unsaved changes:** Open and New replace the whole project, and undo cannot restore the name and settings. So, following guidelines §1.4, they ask for confirmation when the current project has points and unsaved changes. The dialog `Replace Unsaved Project?` reads `{name} has unsaved changes.` and has the buttons **Save First**, **Discard Changes** and **Cancel**. Save First runs Save; after the download starts, the pending action continues.
- An invalid file shows an error dialog with the cause, and the current project is unchanged.
- The street source and its token are never saved (decision 0023).

"Unsaved" means the fingerprint `JSON.stringify([name, history.present, minutesText, speedText])` differs from the one recorded at the last save, open or new. On first load the recorded fingerprint is that of an empty untitled project, so restored points from local storage count as unsaved.

### 8.2 File format (`src/adapters/project-file.ts`, new)

```json
{
  "format": "flm-walkshed-project",
  "version": 1,
  "savedAt": "2026-12-11T18:04:05.000Z",
  "appCommit": "6a71bcc",
  "name": "US 85 Stations",
  "points": {
    "nextNumber": 4,
    "locations": [
      { "id": "9b1c…", "number": 1, "name": "Point 1", "lng": -104.99, "lat": 39.75 }
    ]
  },
  "walkshed": { "visibleMinutes": 15, "walkSpeedMph": 2.8 }
}
```

API:

```ts
export const PROJECT_FORMAT = 'flm-walkshed-project';
export const PROJECT_VERSION = 1;
export const MAX_PROJECT_BYTES = 1_000_000;
export interface ProjectInputs {
  name: string;
  points: LocationSet;
  walkshed: { visibleMinutes: number; walkSpeedMph: number };
}
export function serializeProject(p: ProjectInputs, savedAt: Date, appCommit: string): string;
export function parseProject(text: string): { ok: true; project: ProjectInputs } | { ok: false; error: string };
export function projectFileName(name: string): string; // safe characters, max 80, + ".flm.json"
export function downloadText(fileName: string, text: string, type: string): void;
```

Validation:

- **Points:** refactor the body of `parseStoredLocations` in `src/adapters/storage/locations-store.ts` into an exported `validateLocationSet(value: unknown): LocationSet | null`, using the version-2 rules (unique ids; unique numbers below `nextNumber`; names 1–200 characters; `inBounds`; at most `MAX_LOCATIONS`). Use it from both places. The existing store tests must still pass unchanged.
- **Walk Time and Walking Speed:** check with `parseMinutes(String(v))` and `parseSpeed(String(v))` from `src/domain/walkshed/settings.ts`.
- **Name:** trimmed, 1–100 characters.
- **Text over `MAX_PROJECT_BYTES`:** `Project files must be 1 MB or smaller.`
- **Errors:**
  - not JSON, or the wrong `format`: `This is not a walkshed project file.`
  - `version` greater than 1: `This project was saved by a newer version of the application.`
  - any other failure: `This project file is damaged: {field} is invalid.`

`downloadText` moves the Blob-and-link code from `downloadFile` in `use-walkshed.ts`, which then calls it.

Unit tests (`project-file.test.ts`):

- Serialize then parse round-trips.
- Each error.
- Numbers and `nextNumber` are preserved.
- Unknown extra fields are ignored.
- File name sanitising.

### 8.3 Reducer

Add `{ type: 'load'; set: LocationSet }`, which returns `initialState(action.set)` (history reset). Unit-test it.

### 8.4 Interface

**MenuButton generalisation** (`src/ui/layout/MenuButton.tsx`):

- Make `name` and `coordinates` optional, and render the `.point-menu__details` block only when `name` is given. When the details block is absent, omit `aria-describedby`.
- Add optional `trigger?: ReactNode` (default `<IconMore />`) and `triggerClassName?: string` (default `'button button--icon button--ghost'`).
- Existing point menus must behave exactly as before. The point-actions browser test covers this.

**Project menu** (`src/ui/project/ProjectMenu.tsx`, new):

- Render `<MenuButton id="project-menu" label="Project" trigger={<>Project <IconChevronDown /></>} triggerClassName="header-link header-menu-button" items={[…]} />`.
- Place it in `AppHeader` as the first `<li>` of `.header-nav ul`, so it also appears in the narrow header menu.
- Position `.point-menu__items` under the trigger, right-aligned, so it does not overflow the viewport. Check the narrow menu too.

**Dialogs** (`src/ui/project/SaveProjectDialog.tsx` and `ConfirmReplaceDialog.tsx`, new):

- Use `Dialog`, following `HelpDialog`.
- Save: one field, `Project Name` (`field-input`), with an inline error `Enter a project name of 100 characters or fewer.` Buttons: **Cancel**, then the primary **Save Project**.
- Confirm: the copy in 8.1, with buttons **Cancel**, **Discard Changes** (`button` with danger text colour) and the primary **Save First**.
- Errors from Open use an error dialog titled `Could Not Open Project` with the message and an **OK** button. Do not use a map notice, so the cause cannot be missed.

**State and wiring** (`AppShell.tsx`, or a small `src/ui/project/use-project.ts` hook if `AppShell` would grow by more than about 60 lines):

- `projectName` state, and `savedFingerprint` state.
- `useWalkshed` must let the shell set Walk Time and Walking Speed. Use the existing `panel.onMinutesText` and `panel.onSpeedText` with `String(value)`.
- Open sequence:
  1. `dispatch({ type: 'load', set })`;
  2. set the name and settings;
  3. `walkshed.panel.onClear()`;
  4. clear the sample index;
  5. `setSelectedId(null)`;
  6. `fitPoints`;
  7. set the notice;
  8. record the fingerprint after the state settles, in an effect keyed on a `justOpened` counter.
- Set `document.title` to `{projectName} – First/Last Mile Walkshed Index` when the name is not `Untitled Project`.

**Help:** add a Quick Start line: `Use the Project menu to save your points and settings to a file and open them later.`

### 8.5 Tests

Browser (`tests/browser/project.spec.ts`, new):

- `saves and reopens a project`: add two points; set Walk Time to 20; Save as `Test Project`; capture the download (`page.waitForEvent('download')`); New Project; Open the saved file with `setInputFiles` on the hidden input (or the file chooser event). The name, points, numbers and Walk Time are restored, the walksheds are cleared and the notice is shown.
- `asks before discarding unsaved changes`: Discard Changes replaces; Cancel keeps; Save First downloads, then continues.
- `rejects a damaged project without changing the workspace`.
- `project menu works from the keyboard`: open with Enter; arrow keys; Escape returns focus; the same at 390px inside the header menu.

### 8.6 Documentation

- **New** `docs/decisions/0027-local-project-files-for-inputs.md`:
  - Status `Accepted for the prototype`.
  - Decision: the format, its contents and exclusions; confirm-before-discard; the street source is never saved.
  - Alternatives: the team branch's full workspace document with geometry, index values and view state (about 300 lines of schema; geometry goes stale when sources change); saving the street source (tokens are session-only, and the source is a developer setting).
  - Revisit when: generation becomes slow enough that saved results matter, or the methodology defines saved index outputs.
- `docs/requirements.md` R-08 status: `In progress: explicit generation, stale marking, and save/restore of inputs to a local versioned file; combined coverage not started`.
- `docs/design/guidelines.md` §2.1: the header lists the Project menu. §6 `MenuButton` row: also used for the Project menu. §1.4: name Open Project and New Project as the confirmation cases.
- `architecture_overview.md`: `src/adapters/project-file.ts`, `src/ui/project/`.
- `docs/validation.md`.

### 8.7 Acceptance

- [ ] A saved file reopens to the same name, points, numbers, Walk Time and Walking Speed.
- [ ] Opening clears walksheds and the index and does not change the street source.
- [ ] Unsaved changes are confirmed before Open or New. A saved project opens without a prompt.
- [ ] A damaged file leaves the workspace untouched and says why.
- [ ] The menu and dialogs work by keyboard at desktop and narrow widths.
- [ ] All checks pass.

---

## 9. Phase 6. Consistency pass

Branch: `codex/workspace-refresh-closeout` (documentation only, unless a check fails)

1. Read `docs/design/guidelines.md` from top to bottom against the running app. Fix any sentence that no longer matches.
2. Confirm that `docs/decisions/README.md` lists 0024–0027 with matching status text.
3. Set this brief's status to `Implemented` in `docs/design/briefs/README.md`. Add a short "Differences from this brief" section to this file listing anything implemented differently and why.
4. Update `architecture_overview.md`'s "Updated:" date and status sentence.
5. Run all four checks and the five-width visual and keyboard review once more on the combined result. Attach screenshots at 1440 and 390 to the PR.

---

## Differences from this brief

- Zipped shapefile upload remains optional and requires project lead approval of its dependency. Upload File supports CSV, GeoJSON and KML.
- Selected list and Results rows use a tint and orange bar. Their buttons expose the pressed state to assistive technology. The point names remain single-line labels.
- The Open Project notice uses singular or plural based on the count. Fitting waits until the new point overlays are in place and uses an immediate camera change so restored points are in view as soon as the project opens.
- The project file reader checks for concurrent edits before applying a file that finished loading. If the workspace changed after the picker opened and has unsaved input, replacement requires confirmation again.

## 10. Open items outside this brief

- Exports (CSV, GeoJSON, PDF report) for R-05.
- A point detail view in the drawer.
- Ridership and forecast input fields (R-04).
- A score palette for the map, once a method is approved (guidelines §9).
- Shapefile upload, if phase 2b is not approved.
