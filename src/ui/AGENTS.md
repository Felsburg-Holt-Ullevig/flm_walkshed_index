# Scoped instructions: `src/ui/`

These add to the root [`AGENTS.md`](../../AGENTS.md). Shared rules are not repeated here.

- Layout, tokens, copy and interaction patterns: [design guidelines](../../docs/design/guidelines.md). Exact values live in [`styles/tokens.css`](styles/tokens.css); fix any disagreement with the guidelines in the same pull request.
- The interface term for user-defined origins is "point" ([decision 0019](../../docs/decisions/0019-point-as-the-interface-term.md)).
- Calculations belong in `src/domain/`; external services and files belong in `src/adapters/`.
- Verification: the "UI/map" row of "Verification by change" in [validation](../../docs/validation.md), including inspection of the running app at desktop and narrow widths and keyboard checks.
- Reading route: "Interface change" in [`docs/README.md`](../../docs/README.md).
