# 0029. Documentation headers and reading routes

Status: Accepted
Date: 2026-12-14

## Context
Guidance documents had no common way to say whether they were current or when to read them, and `AGENTS.md` asked agents to find "the relevant" documents under `docs/` without an index. Agents searched or read long, implemented briefs and plans to find governing rules.

## Decision
Guidance documents start with Purpose, Status, Read when and optional Skip when lines. `docs/README.md` lists every guidance document and gives a reading route per task type, which `AGENTS.md` "Start here" refers to. Issues may list additional governing documents. Directories with scoped rules carry a short `AGENTS.md` that links to authoritative text. Task and dated-review records are kept separately from policy. A `docs:check` script enforces the conventions in CI as a step of the Verify foundation job.

## Alternatives considered
- Move implemented briefs and plans to an archive folder: breaks links and contradicts the briefs README, which keeps briefs in place.
- Front matter (YAML) headers: does not render as readable text on GitHub.
- Index only, without headers: the index drifts from the files and gives no signal inside a document opened directly.

## Consequences
Agents read the always-read set plus one route. Every new guidance document needs a header and an index entry, which CI checks. Moving policy and records apart adds one file per area. Nested `AGENTS.md` files are loaded by Claude Code when it reads files in that directory; Codex loads them only from the repository root down to its working directory, so the root reading routes remain the authoritative path.

## Revisit when
Reading routes no longer fit the task types in issues, or nested instruction files are loaded consistently enough by all agent tools to replace the root routes.
