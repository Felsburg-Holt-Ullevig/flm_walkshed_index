# Pedestrian policy 0.4 — proposed revision

Purpose: Proposes revision 0.4 of the pedestrian policy to resolve unknown categories.
Status: Proposed. **proposal for implementation**, developer direction recorded 2026-12-04. Not yet accepted as policy. The governing rules remain [`pedestrian-policy.md`](pedestrian-policy.md) (0.3) until this revision is implemented, reviewed and accepted. Acceptance requires the method owner's approval, a decision record, and a new rule/scenario version (`pedestrian-policy-0.4` / `public-walk-experiment-0.4`).
Read when: Evaluating or implementing the proposed 0.4 policy changes.
Skip when: Working under the current accepted policy 0.3.

## Purpose

Policy 0.3 leaves many segments **unknown**. Unknowns are kept out of the routing graph, and a segment touching an unknown node is quarantined. The 0.3 walk-tile build omitted 11,645 unknown candidates, compared with 24,170 exclusions. Many unknowns are ordinary walkable features: multi-use trails, customer parking lots, gates, bollards, platforms, and tags that differ only in case.

Revision 0.4 resolves most unknown categories with practical defaults. These defaults suit a general pedestrian walkshed for transit access. Remaining unknowns stay excluded, as before.

Scope note: this revision changes eligibility and graph-building rules only. Users are not shown which streets were included by assumption; that belongs to layer creation and audit review. Reason codes and warnings are still recorded in audit outputs, so every change stays traceable.

## Summary of changes

| # | Topic | 0.3 behaviour | 0.4 behaviour |
|---|---|---|---|
| 1 | `highway=cycleway` without foot tags | unknown | **include** |
| 2 | Access values `destination`, `customers` | unknown | **include** (permission) |
| 3 | Access values `delivery`, `agricultural`, `forestry` | unknown | **exclude** |
| 4 | Conditional restrictions (`*:conditional`) | unknown | **ignored**; base tags decide |
| 5 | `foot:forward` / `foot:backward` | unknown | **supported** as walking direction |
| 6 | Platforms | unknown | **include** |
| 7 | Elevators | unknown | **include, with a fixed 30 s cost** |
| 8 | `level` on outdoor ways | unknown | **descriptive only** |
| 9 | Pedestrian areas (`area=yes`) | unknown | **walk the outline** |
| 10 | Bollards, cycle barriers | unknown without permission | **pass** |
| 11 | Gates | unknown without permission | **pass** unless prohibited or locked |
| 12 | Stiles, kissing gates, turnstiles | unknown without permission | **pass** |
| 13 | Entrances | unknown without permission | **pass** |
| 14 | Vehicle-only barrier types | unknown | **pass** |
| 15 | Unknown/blocked nodes | quarantine every incident segment | **block passage through the node only** |
| 16 | Tag value case and whitespace | exact match; variants unknown | **normalise known values** |
| 17 | Foot restriction relations | block complete routing | **block the junction only** |

All other 0.3 rules are unchanged. That includes motorway/trunk exclusion, lifecycle exclusion, foot/access precedence, `private`/`no` exclusions, physical-barrier blocking, locked nodes, sidewalk-evidence fields, units, speed, and shared-node-ID topology.

## Detailed rules

Reason and warning codes below are proposals. Implementers may adjust names for consistency, but each new behaviour needs a distinct code in the audit.

### 1. Cycleways

- `highway=cycleway` with no foot or access decision becomes **include**: reason `H_CYCLEWAY_ASSUMED_WALKABLE`, warning `W_FOOT_ASSUMED`. Its `geometry_role` remains `cycleway`.
- Explicit `foot=no`/`private` (or `access=no`/`private` with foot absent) still excludes.
- `highway=bridleway` is **not** changed and stays unknown without explicit permission.

### 2–3. Access values

Apply these to both `foot` and `access`, keeping the existing precedence (foot over access):

| Value | 0.4 result | Reason |
|---|---|---|
| `destination` | permission | `A_FOOT_DESTINATION` / `A_ACCESS_DESTINATION` |
| `customers` | permission | `A_FOOT_CUSTOMERS` / `A_ACCESS_CUSTOMERS` |
| `delivery`, `agricultural`, `forestry` | exclude | `A_FOOT_DENY_PURPOSE` / `A_ACCESS_DENY_PURPOSE` |
| `use_sidepath` | unknown (unchanged; not decided) | `A_FOOT_UNSUPPORTED` |
| any other unlisted value, including empty | unknown (unchanged) | existing codes |

Through-travel is not modelled. `destination` and `customers` ways may be used as part of any route.

### 4. Conditional restrictions

- Every `*:conditional` key is **ignored** for eligibility and direction. This includes `foot:conditional`, `access:conditional`, `oneway:conditional`, `oneway:foot:conditional` and vehicle-only conditionals. The unconditional tags decide the result.
- Record the warning `W_CONDITIONAL_IGNORED` with the raw key and value. No opening-hours parser is needed.

### 5. One-sided foot tags

- `foot:forward` and `foot:backward` set walking permission per direction of the way's original node order:
  - `yes`/`designated`/`permissive` allow that direction
  - `no`/`private` forbid it
  - any other value is unknown, as in 0.3
- Combine them with the way's general result and `oneway:foot` as follows:
  - Start from the direction set allowed by the general rules and `oneway:foot`.
  - Remove any direction that a one-sided tag forbids.
  - A one-sided permission does not add a direction that `oneway:foot` forbids.
  - If no direction remains, the way is excluded with reason `D_NO_DIRECTION`.
- Other `foot:*`/`access:*` variants not listed here stay unknown.

### 6. Platforms

- `highway=platform`, `railway=platform` and `public_transport=platform` become **include**, with reason `H_PLATFORM` and geometry role `other_pedestrian`.
- Linear platforms are edges. Area platforms follow rule 9.
- Connection uses shared node IDs only. No platform-to-street connector is created.

### 7. Elevators

- `highway=elevator` is **included**.
  - **Elevator way:** its edge costs its length-based time **plus 30 s**.
  - **Elevator node:** it passes, and passing through it adds **30 s**.
- Reason `H_ELEVATOR`, cost field `fixed_seconds = 30`.
- This is the first fixed time cost in the policy. Graph and routing outputs need a field carrying it, for example `extra_seconds`. Base travel time remains distance-derived elsewhere.
- **Open item for implementation:** the experimental browser walkshed uses length only. An elevator delay needs either a cost field in the exported street layer (and support in the browser method), or an equivalent length added at export: 30 s at the policy speed is about 123 ft. Choose one and document it.
- `indoor` corridors and other indoor ways stay unknown. Station access through indoor space is not modelled beyond elevators.

### 8. `level` tags

- A `level` tag no longer makes a way unknown when `indoor` is absent or `no`. It is retained as descriptive evidence.
- `indoor` values other than absent or `no` remain unknown.

### 9. Pedestrian areas

- Closed ways or multipolygons with `area=yes` and an otherwise included class become walkable along their **outline**. Examples are `highway=pedestrian`, `highway=footway`, and platforms (rule 6).
- Each consecutive pair of outline nodes is an edge, connected to other ways only at shared node IDs. Reason `H_AREA_OUTLINE`, warning `W_AREA_APPROXIMATED`.
- No crossing lines through the interior and no polygon walking. A street that touches the area without sharing a node does not connect.

### 10–14. Node barriers

| Barrier value | 0.4 result | Code |
|---|---|---|
| `bollard`, `cycle_barrier` | pass | `B_PEDESTRIAN_PERMEABLE` |
| `gate`, `lift_gate`, `swing_gate` | pass, unless the node has `foot`/`access` = `no`/`private` or `locked=yes` | `B_GATE_PASS` |
| `stile`, `kissing_gate`, `turnstile` | pass | `B_PEDESTRIAN_PERMEABLE` |
| `entrance` (as a barrier value), or any `entrance=*` tag | pass | `B_ENTRANCE_PASS` |
| `height_restrictor`, `sump_buster`, `chain` | pass | `B_VEHICLE_ONLY` |
| `kerb` | pass (unchanged from 0.3) | `B_KERB_PASS` |
| `wall`, `fence`, `hedge`, `retaining_wall`, `block`, `jersey_barrier` | block (unchanged) | `B_PHYSICAL_BLOCK` |
| any other value, including empty | unknown (unchanged) | `B_UNRESOLVED` |

Node-level `foot`/`access` prohibitions and `locked=yes` still block every barrier type, as in 0.3.

### 15. Blocked and unknown nodes

- A blocked or unknown node **blocks passage through the node**. It no longer quarantines its incident segments.
- Incident segments stay in the graph up to the node, each ending there as a dead end.
- Implementation: split the node so that each incident edge gets its own terminal copy and no path crosses between them. Node identity for audit purposes stays the source node ID.
- A blocked or unknown node still cannot be an origin or destination.

### 16. Tag normalisation

- For the fixed vocabularies listed in the policy (highway classes, access values, `oneway:foot`, barrier values, `locked`, sidewalk values, `area`, `indoor`), compare after trimming surrounding whitespace and lower-casing.
- When normalisation changed the value, record `W_TAG_NORMALIZED` with the raw value. Raw tags stay unchanged in outputs.
- Values still unrecognised after normalisation remain unknown. No semicolon splitting and no spelling correction.

### 17. Relations with foot restrictions

- A relation tagged `restriction:foot`, or `type=restriction` whose `except` does not include `foot`, **blocks its `via` node** (rule 15 applies). It no longer blocks completion or promotion of the whole analysis.
- A `via` that is a way rather than a node blocks that way's end nodes. Reason `R_JUNCTION_BLOCKED`.
- Conditional restriction relations follow rule 4: they are ignored, with `W_CONDITIONAL_IGNORED`.
- Turn semantics (`no_*` and `only_*` limits on specific from→to movements) are not modelled. The whole junction is blocked for walking. This is deliberately simpler and more restrictive than the source data.

## Unchanged and out of scope

- Remaining unknowns are excluded from routing, as in 0.3. This revision does not change how runs with unknowns are labelled or whether they can be promoted; the method owner decides that separately.
- Not part of this revision:
  - user-facing flags for assumed inclusions
  - crossing delays
  - slope, surface or steps costs (steps keep `W_STEPS`)
  - wheelchair routing
  - snapping or connector creation
  - XY node merging
- The Larimer inclusive-road pilot (trunk inclusion) remains a separate profile. If it continues, it should be rebased on 0.4 rules.

## Implementation notes

- **Code:**
  - evaluator: `pipeline/src/flm_pipeline/pedestrian_policy.py`
  - audit adapter: `pipeline/src/flm_pipeline/classification.py`
  - graph assembly: `pipeline/src/flm_pipeline/graph.py` (rules 7, 9, 15 and 17)
  - configuration: `pipeline/config/pedestrian-policy.example.toml`, with new version identifiers. Archive 0.3 policy and configuration as was done for 0.2.
- **Tests:**
  - extend the exact acceptance examples with one case per numbered rule above
  - add negative cases: `foot=private` on a cycleway, a locked gate, `access=delivery`, `barrier=wall` with `foot=yes`, `Foot=YES ` normalised, an unrecognised barrier value
  - add graph tests for node splitting (rule 15), area outlines (rule 9), the elevator cost (rule 7) and relation junction blocking (rule 17)
- **Evidence for review:** re-run classification and the graph build on the same canonical source, then report:
  - include/exclude/unknown counts and lengths by reason code under 0.3 and 0.4
  - the largest connected component before and after
  - walkshed areas for a sample of stations under both versions

  Do not replace 0.3 expectations; record the comparison.
- **Documentation:**
  - promote this file into `pedestrian-policy.md` on acceptance, keeping 0.3 byte-preserved as `pedestrian-policy-0.3.md`
  - add a decision record
  - update the plain-language rules summary if one exists by then
