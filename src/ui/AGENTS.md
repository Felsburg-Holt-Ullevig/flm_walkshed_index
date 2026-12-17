# Scoped instructions: `src/ui/`

These add to the root [`AGENTS.md`](../../AGENTS.md).

- Layout, tokens, copy and interaction patterns: [design guidelines](../../docs/design/guidelines.md). Exact values live in [`styles.css`](styles.css) (type, radius, focus, size and stacking tokens), [`shell/workspace.css`](shell/workspace.css) (workspace colours) and [`map/palette.ts`](map/palette.ts) (map colours); [`design-tokens.test.ts`](design-tokens.test.ts) and `map/palette.test.ts` enforce their use. Fix any disagreement with the guidelines in the same pull request.
- The interface term for user-defined origins is "stop" ([decision 0033](../../docs/decisions/0033-stop-as-the-interface-term.md), superseding 0019).
- Calculations belong in `src/domain/`; external services and files belong in `src/adapters/`.
- Verification: the "UI/map" row of "Verification by change" in [validation](../../docs/validation.md), including inspection of the running app at desktop and narrow widths and keyboard checks.
- Reading route: "Interface change" in [`docs/README.md`](../../docs/README.md).
