# Design briefs

Purpose: Explains how interface design briefs are written, numbered and implemented, and lists each brief with its status.
Status: Current
Read when: Writing or implementing a design brief, or finding which brief specified an interface change.

A brief is the complete specification for one interface change, written so that an implementer does not need to make design decisions. Each brief has its own folder, numbered in order:

```text
docs/design/briefs/NNNN-short-slug/
  README.md      the specification: scope, tokens, layout, components, copy, behaviour, tests, documentation edits, acceptance checklist
  mockups/       static HTML and PNG references; purple numbered callouts are annotations, not interface
  drafts/        decision records and guideline changes, moved into place by the implementing pull request
```

The implementing pull request does four things:

- moves the drafts into place
- implements the brief
- records visible differences from the mockups
- updates this index

A brief stays in place afterwards as the record of what was specified. Later changes go into a new brief or into the guidelines, not into an implemented brief. Shared rules are in [`../guidelines.md`](../guidelines.md).

| No. | Brief | Status |
|---|---|---|
| 0001 | [Workspace layout, point inputs and interface foundations](0001-workspace-layout/README.md) | Implemented |
| 0002 | [Workspace refresh: header, point upload, results drawer, sample index and project files](0002-workspace-refresh/README.md) | Implemented |
