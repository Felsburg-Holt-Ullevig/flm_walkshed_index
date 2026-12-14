# Documentation organization and agent reading routes: implementation brief

Purpose: Specifies document headers, the documentation index and reading routes, scoped instruction files, the policy/records split and `pnpm docs:check`.
Status: Implemented. All five phases; see [decision 0029](../decisions/0029-documentation-headers-and-reading-routes.md)
Read when: Tracing why the documentation conventions are as they are.
Skip when: Following the conventions; use [`docs/README.md`](../README.md).

Prepared: 2026-12-14
Approver: project lead

This brief specifies changes to how the repository's Markdown documentation is organized, labelled and checked. The goal is that an agent reads less, finds the governing document for a task without searching, and cannot let indexes and decision records drift silently.

The companion guide [`github-settings-guide.md`](github-settings-guide.md) covers GitHub settings that the project lead changes by hand. This brief does not change GitHub settings.

## 1. Summary

The repository tracks 89 Markdown files, about 11,700 lines. The four files that `AGENTS.md` "Start here" names come to about 420 lines. Most of the reading cost comes from the open instruction to read "the relevant methodology, data-contract, and validation documents under `docs/`". There is no index for that, and four long files hold about half the total:

| File | Lines | Current state |
|---|---|---|
| `docs/walkshed/reference-code.md` | 1,858 | Port source for an implemented plan |
| `docs/walkshed/implementation-plan.md` | 1,490 | Implemented (phases 0–6), experimental |
| `docs/design/briefs/0001-workspace-layout/README.md` | 1,391 | Implemented |
| `docs/design/briefs/0002-workspace-refresh/README.md` | 942 | Implemented |

`pipeline/` holds 28 further Markdown files, several of them superseded proposals (for example `pedestrian-policy-0.2.md` and `pedestrian-policy-0.4-proposal.md` beside `pedestrian-policy.md`).

The work is in five phases. Each phase is one branch and one pull request.

| Phase | Outcome |
|---|---|
| 1 | Every tracked guidance document starts with a short standard header saying what it is, whether it is current and when to read it |
| 2 | A documentation index with a reading route per task type, used by `AGENTS.md` and the issue template |
| 3 | Short scoped instruction files in the directories where scoped rules apply |
| 4 | Long documents split so that current policy is separate from historical evidence, and the decision index gains a one-line rule per record |
| 5 | A `pnpm docs:check` script, run in CI, that enforces the header, index and decision-record conventions |

### 1.1 Settled decisions

- Implemented briefs and plans stay where they are. `docs/design/briefs/README.md` says a brief stays in place as the record of what was specified. Status headers, not file moves, tell agents to skip them.
- Decision records keep their meaning. Only the index and headers change. Accepted records are not reworded.
- The documentation check uses Node and the existing toolchain. It adds no dependency.
- The check runs as a step inside the existing **Verify foundation** job, so it is a required check without a ruleset change.
- `AGENTS.md` remains the single shared policy. Scoped files link to it and add only rules specific to their directory. They do not restate shared rules.

### 1.2 Out of scope

- The Git, push, pull request and merge rules in `AGENTS.md` ("Git and publication") and `DEVELOPER.md` ("Roles and review"). Leave their wording unchanged.
- Agent tool permission settings (`.claude/settings.json`, Codex configuration).
- CI checks that are not about documentation: commit-message attribution scans, commit identity checks, dependency licence review, bundle-size reporting and pull request body checks. These are listed in §8 as candidates for a separate brief.
- Rewriting the content of methodology, contract or validation policy. Moving text between files is in scope. Changing what a rule means is not.
- `docs/planning/`, which is ignored and must stay untracked.

## 2. Working rules

- Read `AGENTS.md`, `architecture_overview.md`, `DEVELOPER.md`, `docs/decisions/README.md` and `docs/design/briefs/README.md` before starting.
- Branch from the latest `origin/main`. If the previous phase's pull request has not merged, branch from its branch and say so in the pull request.
- Stage paths explicitly. Use `git mv` for any file move so history follows the file.
- Every moved or renamed heading or file must have its inbound links updated in the same pull request. Search with `git grep -n '<old path or anchor>'`.
- When moving text, move it verbatim. If wording must change to make sense in its new place, list each change in the pull request.
- Checks for each phase, from the repository root:
  - `pnpm lint`
  - `pnpm build` (phase 5 and any phase that changes scripts or configuration)
  - `pnpm test` (phase 5)
  - `pnpm docs:check` (phase 5 onward)
- Report pass, fail and not-run separately in each pull request.
- Follow "Public writing" in `AGENTS.md` for commits, pull requests and documents.

## 3. Phase 1: standard document headers

### 3.1 Header format

Directly under the title of each guidance document, add this block. Each line is a plain paragraph line so it renders on GitHub without front matter.

```markdown
# Title

Purpose: One sentence saying what the document is for.
Status: Current | Implemented | Superseded by <link> | Proposed | Historical record
Read when: The task types or situations that need this document.
Skip when: Optional. Situations where an agent should not read it.
```

Rules:

- `Status` values have fixed meanings:
  - **Current**: governs present work.
  - **Implemented**: a brief or plan whose work is done. It records what was specified. New work follows the guidelines or a newer brief.
  - **Superseded by**: replaced; name and link the replacement.
  - **Proposed**: not yet approved; must not be treated as governing.
  - **Historical record**: evidence or a dated review kept for traceability.
- Where a document already has a `Status:` line (for example `implementation-plan.md`), keep its wording and add the missing lines.
- Decision records already have `Status:` and `Date:`. Do not add this block to them; phase 4 handles the decision index.
- Keep each line to one sentence. The header is for routing, not a summary.

### 3.2 Which files get a header

All tracked Markdown files except:

- decision records under `docs/decisions/NNNN-*.md`
- `README.md` at the repository root, `SECURITY.md`, `CLAUDE.md`, and `.github/` templates
- README files whose only content is a short folder listing (for example `docs/design/README.md`)

List every file that received a header in the pull request, with the status assigned. Where the correct status is unclear (for example whether `pipeline/pedestrian-policy-0.2.md` is superseded or still referenced), do not guess. Mark it `Status: Current` with a `<!-- status unconfirmed -->` comment and list it under "Needs a decision" in the pull request.

### 3.3 Specific headers

Use these for the four largest files:

- `docs/walkshed/reference-code.md`: Status: Historical record. Read when: porting or debugging a named function from the walkshed engine. Skip when: any other task.
- `docs/walkshed/implementation-plan.md`: keep its status line. Read when: tracing why the walkshed engine is structured as it is. Skip when: starting new work; use the architecture overview and decision 0017.
- `docs/design/briefs/0001-workspace-layout/README.md` and `0002-workspace-refresh/README.md`: Status: Implemented. Read when: tracing why an interface element is specified as it is. Skip when: making a new interface change; use `docs/design/guidelines.md`.

## 4. Phase 2: documentation index and reading routes

### 4.1 Create `docs/README.md`

Sections, in order:

1. **Always read.** The documents every session needs: `AGENTS.md`, `architecture_overview.md`, `DEVELOPER.md`, `docs/requirements.md`. One line each on why.
2. **Reading routes by task type.** A table. Draft rows below; confirm each against the current files and adjust.

   | Task type | Read | Also check |
   |---|---|---|
   | Interface change | `docs/design/guidelines.md`, `docs/validation.md` (Verification by change, Browsers and accessibility) | Decisions 0018–0027; the active brief if the issue names one |
   | Walkshed engine or street loading | `architecture_overview.md` (Runtime analysis options), decisions 0017 and 0028 | `docs/walkshed/faster-street-downloads.md` if the issue names it |
   | Domain calculation or scoring | `docs/methodology.md`, `docs/validation.md` (Analytical benchmark governance) | Decisions 0009–0013 |
   | Offline pipeline or network package | `pipeline/README.md`, `docs/data-contract.md`, `contracts/network-package/v1/README.md` | `pipeline/pedestrian-policy.md`, `pipeline/routing-graph-contract.md` |
   | Census or spatial allocation | `pipeline/census-variable-spec.md`, `pipeline/spatial-allocation-spec.md` | Decision 0013, `contracts/allocation-experiment/v1/README.md` |
   | Data source or basemap | `docs/data-contract.md`, decisions 0014 and 0015 | `public/data/README.md` |
   | Dependencies, toolchain or CI | `DEVELOPER.md` (Setup, Automated checks), decisions 0003–0007 | `docs/validation.md` (Checks available now) |
   | Documentation only | This file, `docs/validation.md` (Verification by change) | `docs/decisions/README.md` |
   | Independent review | `docs/independent-review.md` | Its own "Read first" list |

3. **All documents.** Every tracked guidance document, grouped by folder, with its `Status` from phase 1 and a one-line purpose. Implemented, superseded and historical documents go in a separate "Records" subsection under each group.

### 4.2 Change `AGENTS.md` "Start here"

This changes shared agent policy. Do not merge without the project lead's written approval in the pull request.

Replace step 2 with:

> 2. Read `DEVELOPER.md` and `docs/requirements.md`. Then follow the reading route for the task type in `docs/README.md`, plus any documents the issue lists under "Governing documents". Skip documents whose header says to skip them for this kind of task.

Steps 1, 3 and 4 stay as they are. Change no other section of `AGENTS.md` in this phase except item 4.4 below.

### 4.3 Add a field to the issue template

In `.github/ISSUE_TEMPLATE/task.yml`, add after `scope`:

```yaml
  - type: textarea
    id: governing-docs
    attributes:
      label: Governing documents
      description: Briefs, decision records, contracts or specifications that govern this task, beyond the reading route in docs/README.md. Leave blank if the route is enough.
    validations:
      required: false
```

### 4.4 Remove stale text

In `AGENTS.md` "Verification", the sentence "The initial static scaffold has no analytical test suite; do not invent passing test counts or use an empty suite as evidence." is out of date: Vitest, Playwright and pytest suites run in CI. Replace it with "Do not invent passing test counts or use an empty or unrelated suite as evidence." Search the other "Always read" documents for statements contradicted by the current scripts and CI, and list each finding in the pull request. Fix only those that are plainly factual (a tool exists or does not). Leave anything that changes policy for the project lead.

### 4.5 Decision record

Add the draft in §7 as `docs/decisions/0029-documentation-headers-and-reading-routes.md` (use the next free number if 0029 is taken) and add its index row.

## 5. Phase 3: scoped instruction files

Add a short `AGENTS.md` in each directory below, with a `CLAUDE.md` beside it containing only `@AGENTS.md`, matching the root pattern.

| Directory | Contents |
|---|---|
| `src/domain/` | The purity rule and where it is enforced (Biome `noRestrictedImports`, `tsconfig.domain.json`); units and missing-data rules from `AGENTS.md` "Architecture and analytical integrity" by link, not restated; reading route row for calculations |
| `src/ui/` | Pointer to `docs/design/guidelines.md` and the UI verification row in `docs/validation.md`; the decision records that name interface terms (0019) |
| `pipeline/` | The supported Python environment and test command; which of the policy files is current; synthetic-fixture-only rule for CI; reading route row for the pipeline |
| `docs/design/` | How briefs, drafts and guidelines relate (from `docs/design/briefs/README.md`), by link |

Rules:

- At most 25 lines each.
- Link to the authoritative text instead of copying it. If a scoped rule is not written anywhere else yet, it belongs in the authoritative document, with a link from the scoped file.
- Add one line to root `AGENTS.md` "Start here": "Directories with their own `AGENTS.md` add scoped rules; read them when working in that directory."

Known limitation to state in the pull request: Claude Code loads a nested `CLAUDE.md` when it reads files in that directory. Codex reads `AGENTS.md` files from the repository root down to its working directory, so a session started at the root may not load the nested files. The root reading route therefore stays the authoritative path, and the scoped files are supplementary.

## 6. Phase 4: separate policy from records

### 6.1 `docs/validation.md`

The file mixes the shared verification policy with task-specific evidence sections (for example "Task 5.3 browser evidence", "Task 5.5 Census ingestion checks", "Local prototype readiness review (November 9, 2026)").

- Keep in `docs/validation.md`: Checks available now; Test tooling; Verification by change; Analytical benchmark governance and its subsections; Browsers and accessibility; Input robustness; Performance evidence; Data source acceptance; Human acceptance and closeout.
- Move verbatim to a new `docs/validation-records.md` (Status: Historical record): every section that records the checks for one task, feature or dated review.
- Where a policy section depends on a moved section (for example an accepted reference list that later work must keep passing), keep a one-line summary and link in `docs/validation.md`. List each such case in the pull request for the project lead to confirm.
- Update inbound links.

### 6.2 `docs/methodology.md` and `docs/data-contract.md`

Apply the same split only where a section is a dated review or task record (for example "Local prototype readiness review (November 9, 2026)" in `docs/data-contract.md`). Accepted and proposed method text stays. Move records into the matching `-records.md` file or into `docs/validation-records.md` if they are check results.

### 6.3 Decision index

In `docs/decisions/README.md`, add a column **Rule** to the index table: one sentence stating the operative rule of each record, written so an agent can follow it without opening the record. For example, 0019: "The interface calls user-defined origins 'points'; data and export terms are unchanged." Take the wording from each record's Decision section. Do not add rules the record does not state. Where a record has been partly superseded, the Rule cell names the superseding record.

Add one line under "Index": "Read the full record when a task touches its subject or its 'Revisit when' condition."

### 6.4 `pipeline/` policy versions

For each superseded or proposed policy file in `pipeline/`, confirm its status from `pipeline/README.md` and the decision records. Set its header. Do not move or delete files.

## 7. Decision record draft

```markdown
# 0029. Documentation headers and reading routes

Status: Accepted
Date: <pull request date>

## Context
Guidance documents had no common way to say whether they were current or when to read them, and AGENTS.md asked agents to find "the relevant" documents under docs/ without an index. Agents searched or read long, implemented briefs and plans to find governing rules.

## Decision
Guidance documents start with Purpose, Status, Read when and optional Skip when lines. docs/README.md lists every guidance document and gives a reading route per task type, which AGENTS.md "Start here" refers to. Issues may list additional governing documents. Directories with scoped rules carry a short AGENTS.md that links to authoritative text. Task and dated-review records are kept separately from policy. A docs:check script enforces the conventions in CI.

## Alternatives considered
- Move implemented briefs and plans to an archive folder: breaks links and contradicts the briefs README, which keeps briefs in place.
- Front matter (YAML) headers: does not render as readable text on GitHub.
- Index only, without headers: the index drifts from the files and gives no signal inside a document opened directly.

## Consequences
Agents read the always-read set plus one route. Every new guidance document needs a header and an index entry, which CI checks. Moving policy and records apart adds one file per area.

## Revisit when
Reading routes no longer fit the task types in issues, or nested instruction files are loaded consistently enough by all agent tools to replace the root routes.
```

## 8. Phase 5: `pnpm docs:check`

### 8.1 Script

Add `scripts/docs-check.mjs` and a package script `"docs:check": "node scripts/docs-check.mjs"`. Use only Node built-ins. Read the list of tracked files with `git ls-files '*.md'`, so ignored folders such as `docs/planning/` are never checked.

Checks, each reported with file and line:

1. **Headers.** Every file in scope (§3.2) has `Purpose:`, `Status:` and `Read when:` lines within the first 12 lines, and `Status` is one of the allowed values. `Superseded by` must contain a link that resolves.
2. **Relative links.** Every relative Markdown link in a tracked file points to a tracked file. Where the link has a `#anchor`, the target file has a heading that produces that anchor under GitHub's slug rules. External `http(s)` links are not fetched.
3. **Documentation index.** Every file that needs a header appears in `docs/README.md`, and every path in `docs/README.md` exists. The status shown in the index matches the file's header.
4. **Decision records.**
   - Filenames are `NNNN-slug.md` with contiguous numbers from 0001.
   - The first line is `# NNNN. Title` with the filename's number.
   - `Status:` and `Date:` (ISO date) lines are present.
   - Each record has exactly one index row in `docs/decisions/README.md`, with the same number and title, and the same status text.
5. **Design briefs.** Every `docs/design/briefs/NNNN-*/README.md` has a row in `docs/design/briefs/README.md`, and every row points to an existing brief.

### 8.2 Changes compared with the base branch

These run only when the environment variable `DOCS_CHECK_BASE` names a Git ref (for example `origin/main`). Without it the script prints that these checks were skipped.

6. **Accepted decision records.** For each decision record that existed on the base ref, only the `Status:` line and the `Date:` line may differ. Any other change fails and names the record. A record whose base status started with `Proposed` is exempt.
7. **Requirement IDs.** Every `R-NN` ID in the base ref's `docs/requirements.md` table still exists, in the same row order. New IDs may be added.

### 8.3 CI

In `.github/workflows/ci.yml`, job **Verify foundation**:

- Set `fetch-depth: 0` on the checkout step so the base branch is available.
- Add a step after "Lint and check formatting":

  ```yaml
      - name: Check documentation conventions
        env:
          DOCS_CHECK_BASE: ${{ github.event_name == 'pull_request' && format('origin/{0}', github.base_ref) || '' }}
        run: pnpm docs:check
  ```

Do not add a new job. A new job would need a ruleset change before it blocks merging.

### 8.4 Tests

Keep the parsing and checking functions pure, taking file contents as strings, in a module the script imports. Add Vitest tests covering for each check one passing and at least one failing case, using inline strings, not repository files. `vitest.config.ts` includes only `src/**/*.test.ts`; either place the pure module and its tests under `src/` outside `src/domain/` and `src/ui/` (for example `src/tooling/docs-check/`) or widen the include pattern. State the choice in the pull request.

### 8.5 Rollout

The phase 5 pull request must pass its own check, so run `pnpm docs:check` locally and fix every finding first. Findings caused by documents that predate the conventions are fixed in this pull request. Findings that need a decision (an unclear status, a broken link to a document that no longer exists) are listed for the project lead, and the affected file gets a `<!-- docs-check: ignore <check> reason -->` comment that the script honours. Each ignore comment must give a reason. Report the number of ignore comments in the pull request.

## 9. Acceptance checklist

- [ ] Phase 1: every in-scope document has a header; the pull request lists each file and status; unclear statuses are listed under "Needs a decision".
- [ ] Phase 2: `docs/README.md` exists with always-read, routes and all-documents sections; `AGENTS.md` step 2 changed with the project lead's written approval; issue template field added; stale verification sentence fixed; decision record added and indexed.
- [ ] Phase 3: four scoped `AGENTS.md` files of at most 25 lines with `CLAUDE.md` imports; no shared rule restated; the Codex limitation stated.
- [ ] Phase 4: validation policy and records separated with links updated; decision index has a Rule column taken from each record; pipeline policy files have headers.
- [ ] Phase 5: `pnpm docs:check` runs in Verify foundation; Vitest tests cover each check; base-branch checks run on pull requests; the ignore-comment count is reported.
- [ ] No change to the Git, push, pull request or merge rules in `AGENTS.md` or `DEVELOPER.md`.
- [ ] Each pull request reports pass, fail and not-run separately.

## 10. Candidates for a separate brief

Not part of this brief. Recorded so they are not lost:

- CI scan of commit messages and pull request bodies for tool attribution trailers and model names.
- CI check that commit author emails are GitHub noreply addresses.
- `actions/dependency-review-action` with an allowed-licence list, and a bundle-size comparison posted on pull requests.
- Pull request body check that "Closes #", requirement IDs and the pass/fail/not-run lines are filled in.
- Consistency check between token names in `docs/design/guidelines.md` and `src/ui/styles/tokens.css`.
- Forbidden-path and file-size check for raw data, archives and `docs/planning/`.
