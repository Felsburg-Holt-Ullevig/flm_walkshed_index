# Scoped instructions: `pipeline/`

These add to the root [`AGENTS.md`](../AGENTS.md). Shared rules are not repeated here.

- Start from [`README.md`](README.md): it is the command guide and says which pipeline document governs each stage.
- The current pedestrian policy is [`pedestrian-policy.md`](pedestrian-policy.md) (0.3). Version 0.2 is superseded and 0.4 is a proposal; check each document's `Status:` header before relying on it.
- The locked environment is Windows x86-64, CPython 3.12; see [`environment-win-py312.md`](environment-win-py312.md). Tests: `python -m pytest pipeline/tests pipeline/tools/tests` from the repository root.
- CI uses synthetic fixtures only. Raw, staging and generated data stay in the ignored `data/` paths, never in commits.
- Contract changes go with the code that uses them, in one pull request ([decision 0001](../docs/decisions/0001-single-repository-for-application-preparation-pipeline-and-contracts.md)).
- Reading route: "Offline pipeline or network package" in [`docs/README.md`](../docs/README.md).
