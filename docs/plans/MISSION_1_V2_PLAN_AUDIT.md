# MISSION I Step M1.4 — Independent Cold-Eyes Audit Report (`MISSION_1_V2_PLAN_AUDIT.md`)

> **Auditor**: Independent Cold-Eyes QA & Architecture Referee  
> **Audit Date**: 2026-12-19 *(Round 1: `REJECTED` → Remediated → Round 2 Re-Audit: `APPROVED`)*  
> **Workspace**: `/home/springtian/code_projects/antigravity-pulse` (baseline `0196fe1`, `node v24.21.0`)  
> **Scope**: Read-only audit of all 12 MISSION I artifacts (zero edits made to audited plans, ledgers, or code)

---

## 1. Executive Summary

MISSION I's v2 planning suite is structurally strong: all 7 evolution proposals (`P0.1`, `P0.2`, `P1.3`, `P1.4`, `P1.5`, `P2.6`, `P2.7`), `L-023` (`"pulse"` MCP server key + `scripts/install.mjs` lines 192–194), `tests/e2e/full-system.test.ts:597` race hardening, Stitch UI/UX refinement (`--project 9409889379743133909`), full Frontend UI/UX specs (`360px` / wide, Light/Dark Flexoki WCAG `>= 4.5:1`), and multi-viewport Visual QA are concretely mapped across **`28` requirements (`RTM-29`–`RTM-56`)** and `WAVE_1`–`WAVE_4`. Every automated governance, Mermaid 12.1, link, byte-budget, KaTeX, crypto-free hook, and intra-wave file-lock disjointness check **PASSES** with zero overlapping `OWNED_WRITE_PATHS` inside any concurrent wave.

However, ruthless cross-checking against live repository source code surfaced **3 HIGH blocking inconsistencies** and **3 MEDIUM drift/coverage gaps** that would cause contract contradiction, live HTTP 400 runtime failures on Wave 2/3 `/hud` toggles, and a guaranteed Wave 4 `npm test` failure if left unremediated before MISSION II begins:

- **`H-01`**: `evaluateComputeBudget()` short-circuit priority contradiction between RFC §3.3 / Blueprint §3.1 (`25..45 -> 'pro'` *before* Claude `3p` cross-family fallback, omitting existing `v0.1.0` fan-out rule) vs `WAVE_1` §4.2(A) (fan-out #4, Claude `3p` fallback #5, `25..45 -> 'pro'` #6).
- **`H-02`**: `src/sidecar/server.ts:68-74` `allowedPostKeys` omits both `'stampOnOrchestratorHandoff'` (Wave 2 prose note never added to lock table) and `'preview2027CachePricing'` (Wave 3 `toggle-2027-pricing` button completely missed in `server.ts`, `state.ts:586`, and `preview-ui.mjs`).
- **`H-03`**: `tests/e2e/full-system.test.ts:750-753` hardcodes the exact `3` v0.1.0 MCP tool names, yet is NOT assigned to any Wave 4 track (`W4-A`, `W4-B`, or `W4-C`) — guaranteed Wave 4 test failure when `tools/list` expands to `6` tools.

Accordingly, this audit honestly returns **`VERDICT: REJECTED`** pending targeted documentation-only remediation listed in §6.

---

## 2. Live Verification Command Outputs (Executed Directly)

### 2.1 `git status --short`

```text
 M .agents/rules/architecture-and-guardrails.md
 M .agents/skills/pulse-dev-workflow/SKILL.md
 M AGENTS.md
 M docs/README.md
 M docs/plans/LESSONS_LEARNED.md
?? docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md
?? docs/plans/WAVE_1_MODEL_QUOTA_PLAN.md
?? docs/plans/WAVE_2_CLI_ORCHESTRATOR_PLAN.md
?? docs/plans/WAVE_3_BILLING_FINOPS_PLAN.md
?? docs/plans/WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md
?? docs/roadmap/
```

**Confirmed**: NO `src/`, `dist/`, `plugin.json`, `mcp_config.json`, or `DECISION_LOG.md` files were modified during MISSION I.

### 2.2 `node scripts/verify-context.mjs --strict-paths`

```text
[verify-context] PASS — AGENTS.md=7428B | rules=1 (alwaysOn=15604B) | skills=1 (+1 plugin) | links=42 | paths=107 on-disk, 0 planned
```

### 2.3 `agy-pele check . --strict-mermaid`

```text
Checked 28 diagram(s) across 31 file(s): 0 error(s), 0 warning(s).
```

### 2.4 `agy plugin validate . --json`

```json
{
  "dir": ".",
  "manifest": "plugin.json",
  "name": "antigravity-pulse",
  "agentPluginsSpec": false,
  "components": {
    "agents": 0,
    "hooks": 1,
    "mcpServers": 1,
    "rules": 0,
    "sidecars": 1,
    "skills": 1,
    "themes": 0
  },
  "findings": [
    {
      "severity": "warning",
      "file": "AGENTS.md",
      "message": "never loaded: plugins load rules only from rules/. Move it to rules/AGENTS.md"
    },
    {
      "severity": "warning",
      "file": "mcp_config.json",
      "message": "server \"antigravity-pulse\": tools with names longer than 24 characters won't load: their names start with \"mcp_antigravity-pulse_antigravity-pulse_\" (40 characters), and a tool name can have at most 64. Shorten the plugin or server name"
    }
  ]
}
```

**Confirmed**: `0` errors, `components.rules === 0`, and only the 2 expected warnings (dev-only root `AGENTS.md` per `L-008`, and pre-existing `L-023` `mcp_config.json` 40-char prefix warning until Wave 1 `D-012` fixes it). Zero new findings.

### 2.5 Byte Sizes, Link Integrity, KaTeX, `L-024`, Crypto-Free Hook & Legacy URI Checks

Executed via read-only Python verification over `docs/plans/*.md`, `docs/roadmap/*.md`, `AGENTS.md`, `.agents/rules/architecture-and-guardrails.md`, `.agents/skills/pulse-dev-workflow/SKILL.md`, and `docs/README.md`:

| Check | Measured Output | Limit / Target | Status |
| :--- | :--- | :--- | :--- |
| `AGENTS.md` | `7428 B` | `< 9,000 B` | PASS |
| `.agents/rules/architecture-and-guardrails.md` | `8176 B` | `< 9,000 B` | PASS |
| Combined `always_on` (`AGENTS.md` + rule) | `15604 B` | `< 18,000 B` | PASS |
| `.agents/skills/pulse-dev-workflow/SKILL.md` | `7504 B` | `< 18,000 B` | PASS |
| `skills/model-pulse/SKILL.md` | `4996 B` | `< 18,000 B` | PASS |
| Relative Markdown links (`docs/plans/*`, `docs/roadmap/*`, MISSION I set) | `723` checked, `0` broken | `0` broken | PASS |
| Escaped backslash-dollar inside backticks (12 MISSION I files) | `0` | `0` | PASS |
| Unescaped prose `$` outside code fences/backticks (12 MISSION I files) | `0` | `0` | PASS |
| `@[label](path)` inlining syntax | `0` actual uses (`2` rule prohibitions only: `AGENTS.md:79`, `STAGE_3_CLI_MCP_GOVERNANCE_PLAN.md:420`) | `0` uses | PASS |
| Legacy `pulse_hud` sidecar URI | `0` active/planned URIs (`5` negative rules / historical PRD references only) | `0` live URIs | PASS |
| HTML entities with `;` in Mermaid `sequenceDiagram` (`L-024`) | `0` | `0` | PASS |
| `node:crypto` or `require('crypto')` in `dist/hook-probe.cjs` (`34713 B`) | `False` / `False` | Absent | PASS |
| `RTM-29`–`RTM-56` table rows in Blueprint §5 | `28` rows (`RTM-29` .. `RTM-56`, exact sequential match) | `28` rows | PASS |

---

## 3. Audit Dimension Checks

### 3.1 Dimension 1 — 100% Proposal & Architectural Coverage (`RTM-29`–`RTM-56`)

Exact RTM count in [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](01_V2_MASTER_UPGRADE_BLUEPRINT.md) §5: **`28` requirements (`RTM-29` through `RTM-56`)**.

| Proposal / Scope Item | Blueprint RTM Rows | Wave Plan Coverage | Status |
| :--- | :--- | :--- | :--- |
| **`P0.1`** (Defects A & B: `-4-` infix, `Neon`/`Helium`, `'minimal'`, Argon sunset) | `RTM-29`, `RTM-30` | `WAVE_1` §4.1 (`W1-A`), minor UI badges deferred to `W2-C` (`WAVE_1` §4.4) | PASS *(minor residual `src/cli/top-tui.ts:466` — see `M-03`)* |
| **`P0.2`** (Defects C & D: `ComputeBudgetAdvice` v2, 4-bucket arbitration, cross-family fallback) | `RTM-31`, `RTM-32` | `WAVE_1` §4.2(A) (`W1-B`) | FAIL — priority conflict (`H-01`) |
| **`L-023`** (`"pulse"` MCP server key + `scripts/install.mjs` L192–194 + `<= 64`-char guard) | `RTM-33` | `WAVE_1` §4.2(B) & §4.2(D) (`W1-B`), Track A `28`ch / Track B `22`ch math verified exact | PASS *(RFC line 108 stale — see `M-03`)* |
| **`tests/e2e/full-system.test.ts:597` race hardening** | `RTM-34` | `WAVE_1` §4.3 (`W1-C`) w/ `[BLOCKER]` escalation gate if `telemetry-engine.ts` root cause | PASS |
| **`P1.3`** (`agy-pulse statusline`, `25ms` stdin, `<=1ms` Bus, CJK width, `exit 0`) | `RTM-35`, `RTM-36` | `WAVE_2` §4.2 (`W2-B`); verified `codePointDisplayWidth` (L75) & `displayWidth` (L114) exported in `src/cli/top-tui.ts` | PASS |
| **`P1.4`** (`Orchestrator` `PLAN ⇄ EXEC` detector, Timeline split, `smart` stamp suppression, `/hud` UI) | `RTM-37`, `RTM-38`, `RTM-39`, `RTM-40` | `WAVE_2` §4.1 (`W2-A`) & §4.3 (`W2-C`) | FAIL — `server.ts` lock missing (`H-02`) |
| **`P1.5`** (5-state zero-secret billing, BYOK stat-only, Workspace redlines) | `RTM-41`, `RTM-42` | `WAVE_3` §4.1(B) (`W3-A`) & §4.3(A) (`W3-C`) | PASS |
| **`P2.6`** (2027 `1.25x/0.05x` pricing, bust diagnostics, strict apex Overthinking, `1 MiB` ledger, `report`) | `RTM-43`, `RTM-44`, `RTM-45`, `RTM-46` | `WAVE_3` §4.1(C–E), §4.2 (`W3-B`), §4.3(B–E) (`W3-C`) | FAIL — `preview2027CachePricing` missing in `server.ts` (`H-02`) |
| **`P2.7`** (`PulseTransportAdapter`, `ui://model-pulse/*`, App-Only RPC, Hybrid Bus+LS `1.5s`, Track B `.marketplace-dist/`) | `RTM-47`, `RTM-48`, `RTM-49`, `RTM-50`, `RTM-51`, `RTM-52` | `WAVE_4` §4.2–§4.4 | FAIL — `full-system.test.ts:750-753` unowned (`H-03`); `128,000 B` typo (`M-01`) |
| **Stitch UI/UX (`--project 9409889379743133909`), Frontend UI/UX & Multi-Viewport Visual QA** | `RTM-40`, `RTM-46`, `RTM-53`, `RTM-54`, `RTM-55`, `RTM-56` | `WAVE_2` §4.3/§5.1, `WAVE_3` §4.3/§5.1 (`W3-V1`–`W3-V6`), `WAVE_4` §4.1 (`W4-STITCH`, `L-011`) & §5 (`W4-V1`–`W4-V7`) | PASS *(Blueprint `RTM-53` should cite `--project 9409889379743133909` — `M-03`)* |

Verified MCP tool-name prefix math (`L-023`):
- Track A prefix `mcp_antigravity-pulse_pulse_` = `28` chars (max tool `pulse_get_compute_budget` = `24` chars → `52 <= 64`; `pulse_app_poll_snapshot` = `23` chars → `51 <= 64`).
- Track B prefix `mcp_model-pulse_pulse_` = `22` chars (`46 <= 64` and `45 <= 64`).

Verified actual source line references quoted in plans:
- `scripts/install.mjs:192-194` — exact (`mcpData.mcpServers['antigravity-pulse']`).
- `tests/contracts/manifest-contracts.test.ts:114-115, 252, 393-394` — exact.
- `tests/unit/core-catalog.test.ts:73, 87, 127, 230` — exact (`workhorse`).
- `tests/unit/mcp-tools.test.ts:211, 218, 244` — exact (`'argon'`).
- `tests/e2e/full-system.test.ts:561, 597, 686, 711, 758, 845` — exact.
- `src/core/quota-calculator.ts:374`, `src/core/fleet-builder.ts:101`, `src/ui/hud-view.ts:107`, `src/mcp/embed-card.ts:61`, `src/sidecar/server.ts:68-74, 162`, `scripts/preview-ui.mjs:1562`, `src/cli/main.ts:18, 57`, `src/mcp/server.ts:37, 128` — all exact.
- `tests/unit/state-dir.test.ts:59-74, 101` — exact.
- `src/types/index.ts` — exists and re-exports `./telemetry` and `./rpc`.
- `LESSONS_LEARNED.md` `L-023` warning string matches live `agy plugin validate . --json` verbatim.

### 3.2 Dimension 2 — Disjoint File-Lock Integrity (`OWNED_WRITE_PATHS`)

Programmatic pairwise intersection (with `{a,b,c}` brace expansion and glob prefix checks) confirmed:
- **Wave 1** (`W1-A` 3, `W1-B` 10, `W1-C` 1, `W1-BUILD` 5, `W1-QA` 1): **0 overlaps**; Blueprint §4.1 == `WAVE_1` §3.1 verbatim.
- **Wave 2** (`W2-A` 9, `W2-B` 6, `W2-C` 5, `W2-BUILD` 5, `W2-QA` 1): **0 overlaps**; Blueprint §4.1 == `WAVE_2` §3.1 verbatim. *(Note: `src/sidecar/server.ts` is missing from both lock tables — `H-02`.)*
- **Wave 3** (`W3-A` 15, `W3-B` 6, `W3-C` 6, `W3-BUILD` 5, `W3-QA` 1): **0 overlaps**; Blueprint §4.1 == `WAVE_3` §3.1 verbatim. *(Note: `src/sidecar/server.ts` and `tests/unit/mcp-tools.test.ts` are missing — `H-02`, `M-02`.)*
- **Wave 4** (`W4-STITCH` 1 scratch, `W4-A` 10, `W4-B` 8, `W4-C` 11, `W4-BUILD` 7, `W4-QA` 1, `V2-DOC-1` 6, `V2-FINAL-QA` 1): **0 overlaps**. Minor Blueprint §4.1 vs `WAVE_4` §3.1 deltas: `W4-STITCH` (gitignored scratch) and `THIRD_PARTY_NOTICES.md` (inside `V2-DOC-1` prose/table in `WAVE_4:154`, omitted from Blueprint line 638). *(Note: `tests/e2e/full-system.test.ts` is missing — `H-03`.)*

### 3.3 Dimension 3 — Cross-Wave Contract Consistency

| Contract | Blueprint §3 | Wave Plan | Verdict |
| :--- | :--- | :--- | :--- |
| **`ComputeBudgetAdvice` v2 (`D-012`)** | §3.1 L340–384 | `WAVE_1` §4.1(A) & §4.2(A); `RFC` §3.3 | **FAIL**: Priority order conflict (`25..45` vs Claude `3p` fallback) + omitted `v0.1.0` fan-out rule (`H-01`); `billingRegime` optionality type drift (`M-02`). |
| **`EffortTier` + `ModelDeprecationInfo` (`D-012`)** | §3.1 L298–329 | `WAVE_1` §4.1(A) | **PASS** (verbatim match). |
| **`OrchestratorTurnMeta` / `OrchestratorSplitSummary` / `TurnTransitionKind` / `stampOnOrchestratorHandoff` (`D-013`)** | §3.2 L392–441 | `WAVE_2` §4.1(A) | **PASS** on types (`verbatim` match); **FAIL** on missing `src/sidecar/server.ts` `allowedPostKeys` lock (`H-02`). |
| **`BillingRegimeId` / `BillingRegimeView` / `ModelPricingEntry` / `TurnFinOpsMetrics` / `FinOpsSummary` / `FinOpsLedgerEntry` / `isStrictApexOverthinking` (`D-014`)** | §3.3 L457–550 | `WAVE_3` §4.1(A) | **PASS** on core interfaces (verbatim match); **MEDIUM** additive fields on `QuotaBucketView`, `FleetTreeSummary`, `QuotaBurnerEntry`, `FleetSnapshotResponse.topCostBurners?` need folding back into Blueprint §3.3 (`M-02`); `cacheReadMultiplier` comment drift (`L-01`); **FAIL** on missing `preview2027CachePricing` in `server.ts` (`H-02`). |
| **`PulseTransportAdapter` / `McpAppPollParams` / `ui://model-pulse/*` / `model-pulse` (`D-015`)** | §3.4 L565–606 | `WAVE_4` §4.2(A), §4.3–§4.4 | **PASS** on interface & URIs (verbatim match); **MEDIUM** `128,000 B` typo vs `122,880 B` (`M-01`). |

---

## 4. Findings Table

| ID | Severity | File(s) & Exact Line(s) | Finding Description | Required Remediation |
| :--- | :--- | :--- | :--- | :--- |
| **`H-01`** | **HIGH** | [`docs/roadmap/architecture-v2-upgrade-design.md`](../roadmap/architecture-v2-upgrade-design.md) L256–263; [`docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md`](01_V2_MASTER_UPGRADE_BLUEPRINT.md) L378–384; [`docs/plans/WAVE_1_MODEL_QUOTA_PLAN.md`](WAVE_1_MODEL_QUOTA_PLAN.md) L346–354 | **Contradictory `evaluateComputeBudget()` short-circuit priority & missing fan-out branch**: RFC §3.3 and Blueprint §3.1 evaluate `gemini5h` `25..45 -> 'pro'` *before* Claude `3p` cross-family fallback (`gemini5h >= 40`), swallowing `gemini5h = 40%..44.9%`, and omit the existing `v0.1.0` fan-out rule in `src/mcp/server.ts` (`(planned >= 4 && (g5h ?? 100) < 55) || (projectedHeavyCount >= 5 && (g5h ?? 100) < 50)`, tested at `tests/unit/mcp-tools.test.ts:260`). `WAVE_1` §4.2(A) correctly keeps fan-out at Priority 4, moves Claude fallback to Priority 5, and pushes `25..45 -> 'pro'` to Priority 6. | Update `architecture-v2-upgrade-design.md` L256–263 and `01_V2_MASTER_UPGRADE_BLUEPRINT.md` L378–384 to match `WAVE_1_MODEL_QUOTA_PLAN.md` L346–352 verbatim (7 priorities, fan-out at #4, Claude cross-family fallback at #5, `25..45 -> 'pro'` at #6). |
| **`H-02`** | **HIGH** | [`src/sidecar/server.ts`](../../src/sidecar/server.ts) L68–74; [`src/ui/state.ts`](../../src/ui/state.ts) L585–587; [`docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md`](01_V2_MASTER_UPGRADE_BLUEPRINT.md) L623, L628; [`docs/plans/WAVE_2_CLI_ORCHESTRATOR_PLAN.md`](WAVE_2_CLI_ORCHESTRATOR_PLAN.md) L108, L117; [`docs/plans/WAVE_3_BILLING_FINOPS_PLAN.md`](WAVE_3_BILLING_FINOPS_PLAN.md) L135, L461, L515 | **Unwired `POST /api/config` allowlist causes HTTP 400 on Wave 2 & Wave 3 `/hud` toggles**: Live `src/sidecar/server.ts:68-74` `allowedPostKeys` rejects any key outside `['inlineStampMode', 'hudSortMode', 'timelineScope', 'smartThresholds', 'pollIntervalsMs']`. Wave 2 flagged `'stampOnOrchestratorHandoff'` in prose (L117) without adding `src/sidecar/server.ts` to `W2-A`'s lock table. Wave 3 adds `<button data-action="toggle-2027-pricing">` (`preview2027CachePricing`) at L461 while completely omitting `'preview2027CachePricing'` from `src/sidecar/server.ts` `allowedPostKeys`, `src/ui/state.ts:586` `applyConfigPatch` `Pick<...>`, and `scripts/preview-ui.mjs` `POST /api/config`. | Add `src/sidecar/server.ts` to `W2-A` (for `'stampOnOrchestratorHandoff'`) and `W3-A` (for `'preview2027CachePricing'`) in both Blueprint §4.1 and `WAVE_2`/`WAVE_3` §3.1 (zero overlap). Specify adding `'preview2027CachePricing'` to `allowedPostKeys`, `src/ui/state.ts:586` `applyConfigPatch`, and `scripts/preview-ui.mjs` `POST /api/config` in `WAVE_3` §4.1/§4.3. |
| **`H-03`** | **HIGH** | [`tests/e2e/full-system.test.ts`](../../tests/e2e/full-system.test.ts) L750–753; [`tests/contracts/manifest-contracts.test.ts`](../../tests/contracts/manifest-contracts.test.ts) L288; [`docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md`](01_V2_MASTER_UPGRADE_BLUEPRINT.md) L633–635; [`docs/plans/WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md`](WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md) L149–151, L675–680 | **Guaranteed Wave 4 `npm test` failure (unowned hardcoded 3-tool assertion)**: `tests/e2e/full-system.test.ts:750-753` asserts `assert.deepEqual(listTools.map((t) => t.name), ['pulse_status_card', 'pulse_get_compute_budget', 'pulse_set_preference'])`, which breaks once Wave 4 expands `tools/list` to 6 tools. Yet `tests/e2e/full-system.test.ts` is absent from `W4-A`, `W4-B`, and `W4-C`. Also `tests/contracts/manifest-contracts.test.ts:288` hardcodes the same 3-tool array (`W4-C` owns the file, but §6.1 item 5 omits mentioning line 288). | Add `tests/e2e/full-system.test.ts` to `W4-B` `OWNED_WRITE_PATHS` in Blueprint §4.1 (L634) and `WAVE_4` §3.1 (L150), with an explicit task to update lines 750–753 to the 6 Wave 4 tool names. Add an explicit line-288 update note for `manifest-contracts.test.ts` in `WAVE_4` §6.1 item 5. |
| **`M-01`** | **MEDIUM** | [`docs/plans/WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md`](WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md) L722, L753 (vs L219, L458, L554, L661 & Blueprint L569) | **Byte-cap mismatch for `dist/mcp-app-card.html`**: Lines 722 and 753 specify `< 128,000 B` (`125 KiB`), contradicting `MCP_APP_CARD_MAX_BYTES = 120 * 1024 = 122,880 B` defined everywhere else in Blueprint and `WAVE_4`. | Change `< 128,000 B` to `< 122,880 B` at `WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md` lines 722 and 753. |
| **`M-02`** | **MEDIUM** | [`docs/roadmap/architecture-v2-upgrade-design.md`](../roadmap/architecture-v2-upgrade-design.md) L227; [`docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md`](01_V2_MASTER_UPGRADE_BLUEPRINT.md) L344, L544–549, L628; [`docs/plans/WAVE_3_BILLING_FINOPS_PLAN.md`](WAVE_3_BILLING_FINOPS_PLAN.md) L135, L141, L254–263, L402–404 | **Contract-type sync drift & unowned Wave 3 MCP test file**: (1) RFC L227 writes `billingRegime: BillingRegimeId;` (missing `?`); Blueprint L344 writes `billingRegime?: BillingRegimeId;` before Wave 3 defines `BillingRegimeId` (only mitigated by prose note L377), while `WAVE_1:199` uses `billingRegime?: string;`. (2) `WAVE_3` L254, L260–263 adds `QuotaBucketView.remainingAmount?`, `FleetTreeSummary.{shadowCostUsd?, cacheSavedUsd?}`, `QuotaBurnerEntry.{shadowCostUsd?, cacheSavedUsd?}`, and `FleetSnapshotResponse.topCostBurners?` not yet folded into Blueprint §3.3 L544–549. (3) `W3-A` edits `src/mcp/server.ts` (required `billingRegime`, BYOK/Workspace warnings) without owning `tests/unit/mcp-tools.test.ts`. | Harmonize RFC L227 & Blueprint L344 to `billingRegime?: string;` (narrowed to required `BillingRegimeId` in `D-014`); fold `WAVE_3`'s additive Quota/Fleet fields into Blueprint §3.3 L544–549; add `tests/unit/mcp-tools.test.ts` to `W3-A` in Blueprint §4.1 and `WAVE_3` §3.1. |
| **`M-03`** | **MEDIUM** | [`docs/roadmap/architecture-v2-upgrade-design.md`](../roadmap/architecture-v2-upgrade-design.md) L6, L108, L496; [`docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md`](01_V2_MASTER_UPGRADE_BLUEPRINT.md) L278, L638, L684; [`src/cli/top-tui.ts`](../../src/cli/top-tui.ts) L466 | **Stale RFC metadata, Blueprint sync omissions & missed `Argon/Flash` CLI string**: (1) RFC L6 cites `L-001–L-022` instead of `L-001–L-024`; RFC L108 says `mcp_config.json [保持]` (misses `L-023` `"pulse"` rename); RFC L496 Wave 3 summary omits `src/types/rpc.ts`, `quota-calculator.ts`, `timeline-builder.ts`, `fleet-builder.ts`, `mcp/server.ts`. (2) Blueprint §2.2 L278 omits `LICENSE`, `THIRD_PARTY_NOTICES.md`, `README.md` (copied in `WAVE_4:623`); Blueprint L638 `V2-DOC-1` omits `THIRD_PARTY_NOTICES.md` (listed in `WAVE_4:154`); Blueprint §4.1 omits `W4-STITCH`; Blueprint `RTM-53` L684 omits explicit `--project 9409889379743133909`. (3) Actual `src/cli/top-tui.ts:466` still contains `'consider Argon/Flash for exploration subagents'` — unscheduled across all 4 wave plans. | Sync RFC L6/L108/L496; add `LICENSE`, `THIRD_PARTY_NOTICES.md`, `README.md` to Blueprint §2.2 L278, `THIRD_PARTY_NOTICES.md` to Blueprint `V2-DOC-1` L638, and `--project 9409889379743133909` to `RTM-53` L684; schedule `src/cli/top-tui.ts:466` cleanup (`'Argon/Flash'` → `'Helium/Flash'`) inside `W2-B` or `W3-B` (adding `src/cli/top-tui.ts` to that track). |
| **`L-01`** | **LOW** | [`docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md`](01_V2_MASTER_UPGRADE_BLUEPRINT.md) L478; [`docs/plans/WAVE_3_BILLING_FINOPS_PLAN.md`](WAVE_3_BILLING_FINOPS_PLAN.md) L192 (vs L308–309) | Comment on `ModelPricingEntry.cacheReadMultiplier` says `// 0.05 (95% discount)`, whereas `WAVE_3` L308–309 sets `0.10` for `claude-opus-5-5` and `claude-sonnet-5-5`. | Clarify comment to `// 0.05 for Gemini 4 (95% discount); 0.10 for Claude`. |
| **`L-02`** | **LOW** | [`docs/plans/WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md`](WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md) L321, L326, L661 | `src/ui/transport.ts` exports both `createSidecarHttpTransport` (uses `window.fetch`) and `createMcpAppBridgeTransport`; L661 test asserts zero `fetch(` in `dist/mcp-app-cockpit.html`, relying on esbuild tree-shaking unused exports. | Verify tree-shaking eliminates `window.fetch` from `dist/mcp-app-cockpit.html`, or split Sidecar vs MCP App transports into separate modules if needed. |
| **`L-03`** | **LOW** | [`docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md`](01_V2_MASTER_UPGRADE_BLUEPRINT.md) L698; [`docs/plans/WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md`](WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md) L154, L159, L623 | `M1.1` ledger row is `[ ] Planned` (normal prior to commit). `THIRD_PARTY_NOTICES.md` is updated in `V2-DOC-1` after Wave 4's initial `pack-marketplace.mjs` run (already flagged in `WAVE_4:159`). | Update `M1.1` status on commit; re-run `npm run pack:marketplace` after `V2-DOC-1` (or update `THIRD_PARTY_NOTICES.md` in `W4-C`) before publishing the Track B archive. |
| **`L-04`** | **LOW** | [`src/sidecar/server.ts`](../../src/sidecar/server.ts) L162 | Hardcoded `version: '0.1.0'` noted as out-of-lock in Waves 1, 3, and 4. | Once `src/sidecar/server.ts` enters `W2-A`/`W3-A` per `H-02`, bump `/api/health` `version` in lockstep (`0.2.0` → `0.3.0`). |

---

## 5. Exact Non-Blocking Strengths Verified

- **Zero runtime dependencies preserved**: `package.json` `"dependencies"` remains empty; `@modelcontextprotocol/ext-apps@2.2.0` is strictly a `devDependency` statically inlined into git-tracked `dist/mcp-app-*.html`.
- **Zero-token plugin & security discipline preserved**: Zero `rules/` planned on Track A or Track B; `pulse_app_poll_snapshot` & `pulse_app_set_config` declare `_meta.ui.visibility: ["app"]`; `dist/hook-probe.cjs` and Wave 3 ledger helpers remain free of `node:crypto`; BYOK detection strictly forbids `readFileSync` on `~/.config/antigravity/byok-secrets.json`; Workspace/PAYG redlines strictly forbid consumer `5h/Weekly` countdowns and `one.google.com/ai/credits` / `/credits` links.
- **Disjoint locks within every wave**: Zero pairwise path overlaps across `W1-A/B/C`, `W2-A/B/C`, `W3-A/B/C`, or `W4-A/B/C` in both Blueprint §4.1 and each wave plan §3.1.
- **Complete tooling hygiene**: `verify-context.mjs --strict-paths` PASS (`107` on-disk, `0` planned), `agy-pele check . --strict-mermaid` (`28` diagrams / `31` files / `0` errors / `0` warnings), `723` links / `0` broken, `0` KaTeX issues, `0` `L-024` semicolon entity issues.

---

## 6. Minimum Patch Set Required to Flip Verdict to `APPROVED`

1. Fix **`H-01`**: Align `architecture-v2-upgrade-design.md` L256–263 and `01_V2_MASTER_UPGRADE_BLUEPRINT.md` L378–384 with `WAVE_1_MODEL_QUOTA_PLAN.md` L346–352.
2. Fix **`H-02`**: Add `src/sidecar/server.ts` to `W2-A` & `W3-A` in Blueprint §4.1 and `WAVE_2`/`WAVE_3` §3.1; add `'preview2027CachePricing'` updates for `server.ts:68-74`, `src/ui/state.ts:586`, and `scripts/preview-ui.mjs` `POST /api/config` in `WAVE_3` §4.1/§4.3.
3. Fix **`H-03`**: Add `tests/e2e/full-system.test.ts` to `W4-B` in Blueprint §4.1 and `WAVE_4` §3.1 (updating lines 750–753 to 6 tools) and note `tests/contracts/manifest-contracts.test.ts:288` in `WAVE_4` §6.1 item 5.
4. Fix **`M-01`–`M-03`**: Correct `128,000 B` → `122,880 B` (`WAVE_4` L722, L753); harmonize `billingRegime?: string`, fold additive `D-014` Quota/Fleet fields into Blueprint §3.3, assign `tests/unit/mcp-tools.test.ts` to `W3-A`; sync stale RFC L6/L108/L496, Blueprint §2.2/L638/L684, and schedule `src/cli/top-tui.ts:466` cleanup.
5. Re-run `node scripts/verify-context.mjs --strict-paths` and `agy-pele check . --strict-mermaid` after patching, then request M1.4 re-audit.

---

## 7. Round 2 Independent Re-Audit Verification (`2026-12-19`)

Following author remediation across all 6 planning/design files, every finding (`H-01`–`H-03`, `M-01`–`M-03`, `L-01`–`L-04`) was independently inspected line-by-line on disk and all live gates were re-executed.

### 7.1 Remediation Closure Table

| ID | Status | Verified Exact Remediation on Disk |
| :--- | :--- | :--- |
| **`H-01`** | **CLOSED** | [`docs/roadmap/architecture-v2-upgrade-design.md`](../roadmap/architecture-v2-upgrade-design.md) L256–264, [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](01_V2_MASTER_UPGRADE_BLUEPRINT.md) L378–385, and [`WAVE_1_MODEL_QUOTA_PLAN.md`](WAVE_1_MODEL_QUOTA_PLAN.md) L346–354 now match verbatim on all 7 priorities (`#4` `v0.1.0` fan-out guard, `#5` Claude `3p` cross-family fallback at `gemini5h >= 40`, `#6` `25%..45% -> 'pro'`, `#7` `'inherit'`). |
| **`H-02`** | **CLOSED** | `src/sidecar/server.ts` is now explicitly locked in **exactly 1 track per wave** with zero overlap: `W1-C` (L162 `'0.1.1'`), `W2-A` (`allowedPostKeys` += `'stampOnOrchestratorHandoff'`, L162 `'0.2.0'`), `W3-C` (`allowedPostKeys` += `'preview2027CachePricing'`, L162 `'0.3.0'`), `W4-B` (L162 `'1.0.0'`). `WAVE_3` L514–518 also explicitly wires `src/ui/state.ts:586` `applyConfigPatch` `Pick<...>` and `scripts/preview-ui.mjs` `POST /api/config` (and `WAVE_2` L552–553 wires `preview-ui.mjs` `stampOnOrchestratorHandoff` + `'0.2.0'`). |
| **`H-03`** | **CLOSED** | `tests/e2e/full-system.test.ts` is locked in `W4-B` (Blueprint L646, `WAVE_4` L150) and `RTM-50` (Blueprint L693), with `WAVE_4` L691–692 updating lines 750–753 to SEP-1865 semantics (**6 declared tools: 4 model-visible + 2 app-only** with `_meta.ui.visibility: ['app']`). `WAVE_4` L677–678 also explicitly covers `tests/contracts/manifest-contracts.test.ts:288` (`W4-C`). |
| **`M-01`** | **CLOSED** | `WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md` L728 & L759 updated from `< 128,000 B` to `< 122,880 B` (`120 * 1024`), matching `MCP_APP_CARD_MAX_BYTES`. |
| **`M-02`** | **CLOSED** | RFC L227 & Blueprint L344/L377 harmonized to `billingRegime?: string;` (narrowed to required `BillingRegimeId` in `D-014`). Blueprint §3.3 L546–560 now includes `QuotaBucketView.remainingAmount?`, `FleetTreeSummary.{shadowCostUsd?, cacheSavedUsd?}`, `QuotaBurnerEntry.{shadowCostUsd?, cacheSavedUsd?}`, `FleetSnapshotResponse.topCostBurners?`, and `POST /api/config` allowlist summary. `tests/unit/mcp-tools.test.ts` is locked in `W3-A` (Blueprint L639, `WAVE_3` L135 & L553). |
| **`M-03`** | **CLOSED** | RFC L6 cites `L-001–L-024`, L108 notes `mcp_config.json` `"pulse"` rename (`L-023`/`D-012`), L495–498 list full Wave 1–4 deliverables. Blueprint §2.2 L278 includes `LICENSE`/`THIRD_PARTY_NOTICES.md`/`README.md`; `V2-DOC-1` L650 owns `THIRD_PARTY_NOTICES.md`; `W4-STITCH` appears in Blueprint §4.1 L644; `RTM-53` L696 cites `--project 9409889379743133909`. `src/cli/top-tui.ts:466` (`'Argon/Flash'` → `'Helium/Flash'`) is locked in `W1-B` (Blueprint L630, `WAVE_1` L123 & L389). |
| **`L-01`** | **CLOSED** | Blueprint L479 & `WAVE_3` L194 clarify `cacheReadMultiplier`: `// 0.05 for Gemini 4 (95% discount); 0.10 for Claude`. |
| **`L-02`** | **CLOSED** | `WAVE_4` L662–663 tests **compiled** `dist/mcp-app-*.html` for zero surviving `fetch(` (verifying `esbuild` tree-shook `createSidecarHttpTransport`). |
| **`L-03`** | **CLOSED** | `V2-DOC-1` (`WAVE_4` L159, L744 & Blueprint L650) explicitly re-runs `npm run pack:marketplace` after updating `THIRD_PARTY_NOTICES.md`. (`M1.1` ledger row stays `[ ] Planned` until MISSION I commit.) |
| **`L-04`** | **CLOSED** | `src/sidecar/server.ts:162` `/api/health` `version` bumped in lockstep across `W1-C` (`'0.1.1'`), `W2-A` (`'0.2.0'`), `W3-C` (`'0.3.0'`), and `W4-B` (`'1.0.0'`). |

### 7.2 Round 2 Live Gate Outputs

```text
[verify-context] PASS — AGENTS.md=7428B | rules=1 (alwaysOn=15604B) | skills=1 (+1 plugin) | links=42 | paths=107 on-disk, 0 planned
Checked 28 diagram(s) across 32 file(s): 0 error(s), 0 warning(s).
```

- `agy plugin validate . --json`: `0` errors, `components.rules === 0`, only the 2 expected warnings (`AGENTS.md` dev-only `L-008` + pre-existing `L-023` `mcp_config.json` 40-char prefix warning).
- `git status --short`: unchanged scope (MISSION I docs + this audit report only; zero `src/`, `dist/`, `plugin.json`, `mcp_config.json`, or `DECISION_LOG.md` changes).
- Programmatic `OWNED_WRITE_PATHS` overlap & parity check:
  - Blueprint §4.1: Wave 1 (`22` paths, `5` tracks), Wave 2 (`27` paths, `5` tracks), Wave 3 (`35` paths, `5` tracks), Wave 4 (`40` paths, `6` tracks), `V2 Sync` (`7` paths), `V2 Final` (`1` path) — **`0` overlaps**.
  - `WAVE_1`–`WAVE_4` §3.1: **`0` overlaps** and **100% path-set parity** with Blueprint §4.1 across all tracks.
- Links / KaTeX / `L-024` / RTM: `753` relative links checked / `0` broken; `0` escaped backslash-dollar in backticks; `0` unescaped prose `$`; `0` `L-024` semicolon HTML entities in `sequenceDiagram`; `28` exact sequential RTM rows (`RTM-29`–`RTM-56`).

### 7.3 Non-Blocking Informational Notes (No Action Required Before MISSION II)

1. `Blueprint §4.1` L646 summarizes `tests/e2e/full-system.test.ts` as `(lines 750–753 hardcoded 3 tools → 6 tools)`, whereas `WAVE_4` L692 provides the precise SEP-1865 breakdown (`6` declared tools: `4` model-visible + `2` app-only `_meta.ui.visibility: ['app']`) — both describe the same 6-tool `tools/list` contract consistently.
2. `Blueprint §3.3` L546 writes `QuotaBucketView.remainingAmount?: number;`, while `WAVE_3` L256 writes `remainingAmount?: number | null;` — `W3-A` should emit `number | null` cleanly under `[CONTRACT_SYNC]` when logging `D-014`.
3. `WAVE_3` L142 still contains the reminder phrase `"Reflect src/sidecar/server.ts in W3-C and tests/unit/mcp-tools.test.ts in W3-A inside 01_V2_MASTER_UPGRADE_BLUEPRINT.md §4.1."` (already done in Blueprint §4.1 L639 & L641).

---

VERDICT: APPROVED
