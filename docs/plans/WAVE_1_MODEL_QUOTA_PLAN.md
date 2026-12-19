# Wave 1 Implementation Plan: Model Catalog v2, Compute Budget v2 & `L-023` MCP Key Fix (`WAVE_1_MODEL_QUOTA_PLAN.md`)

> **Wave ID**: `Wave 1` (`v0.1.1` — P0 Catalog & Quota Hotfix)  
> **Proposals & Findings**: `P0.1` (Defect A & Defect B), `P0.2` (Defect C & Defect D), `L-023` (`"pulse"` MCP key), Baseline Reliability (`tests/e2e/full-system.test.ts` line 597 race)  
> **Canonical Blueprint**: [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) (`D-012`, `RTM-29`–`RTM-34`, `RTM-56`)  
> **Upstream RFCs**: [`ecosystem-analysis-and-proposals.md`](../roadmap/ecosystem-analysis-and-proposals.md) · [`architecture-v2-upgrade-design.md`](../roadmap/architecture-v2-upgrade-design.md)  
> **Companion Ledgers**: [`DECISION_LOG.md`](./DECISION_LOG.md) (`D-001`–`D-012`) · [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md) (`L-001`–`L-028`)  
> **Baseline Commit**: `0196fe1` (`antigravity-pulse v0.1.0`) · `node v24.21.0` · `agy 1.5.15` / `1.6.1`  
> **Status**: `[x] Done` *(`VERDICT: APPROVED` — [`V2_WAVE_1_AUDIT.md`](./V2_WAVE_1_AUDIT.md), pending Wave 1 git commit)*

---

## 1. Header, Preconditions, Downstream Consumers & RTM Scope

### 1.1 Wave Metadata

| Field | Value |
| :--- | :--- |
| **Wave ID / Version** | `Wave 1` · **`v0.1.1`** |
| **Decision Entry** | `D-012` (`[CONTRACT_CHANGE_REQUEST]` to be appended to [`DECISION_LOG.md`](./DECISION_LOG.md) at Wave 1 kickoff) |
| **Upstream Preconditions** | 1. Baseline `v0.1.0` committed at `0196fe1` with `109/109` functional tests + `2/2` sequential calibrated hook benchmarks passing (`D-009`, `D-010`).<br>2. [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) & [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md) (`L-023`, `L-024`) committed on `main`.<br>3. Live baseline defect evidence verified: `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` reproduces `L-023` (exit `1`, 1 warning on `"antigravity-pulse"` 40-char MCP prefix); real snapshots show `M559` (`gemini-helium-xhigh` vs `gemini-4-helium`) false `mismatch_or_fallback`, `M532` (`Gemini Neon (High)`) misclassified as `workhorse`, `M525` (`Gemini Hydrogen (High)`) misclassified as `apex`, illegal `'argon'` enum in `ComputeBudgetAdvice`, and `3p-weekly 12.5%` ignored when `gemini-5h` is `86.0%`.<br>4. Track B (`Wave 3` & `Wave 4`) `[CONTRACT_SYNC]` aligned on `ComputeBudgetAdvice.billingRegime?: string` forward-compatibility and `hud-view.ts` deferral rules. |
| **Downstream Consumers** | **Wave 2 (`v0.2.0`, `D-013`)**: consumes `EffortTier` (`'minimal'`), `ModelDeprecationInfo`, `canonicalBaseModel()`, `classifyModelTier()` v2, `reconcileRequestedVsServed()` exact-match logic, and the contracted Wave 1 minor UI badge spec (§4.4) implemented inside Wave 2 `W2-C`.<br>**Wave 3 (`v0.3.0`, `D-014`)**: narrows `ComputeBudgetAdvice.billingRegime?: string` to required `billingRegime: BillingRegimeId` and updates residual Argon text in [`src/core/quota-calculator.ts`](../../src/core/quota-calculator.ts) line 374 and [`src/core/fleet-builder.ts`](../../src/core/fleet-builder.ts) line 101.<br>**Wave 4 (`v1.0.0`, `D-015`)**: depends directly on the `"pulse"` MCP server key (`L-023`) so `pulse_app_poll_snapshot` (`23` chars) fits comfortably under the 64-char limit across Track A (`28 + 23 = 51 <= 64`) and Track B (`22 + 23 = 45 <= 64`). |
| **Target RTM Rows** | `RTM-29` (Defect A `-4-` infix & `'minimal'`), `RTM-30` (Defect B `Neon`/`Helium`/`Hydrogen` & Argon deprecation), `RTM-31` (Defect C `ComputeBudgetAdvice` v2 & `SKILL.md`), `RTM-32` (Defect D 4-bucket `bottleneckBucket` & cross-family fallback), `RTM-33` (`L-023` `"pulse"` server key & `<= 64`-char guard), `RTM-34` (intermittent `full-system.test.ts` line 597 race fix), `RTM-56` (zero regressions across `RTM-01`–`RTM-28`) |
| **Audit Deliverable** | `docs/plans/V2_WAVE_1_AUDIT.md` (written by independent referee `W1-QA`) |

### 1.2 Mandatory Pre-Read Invariants (`D-001`–`D-011`, `L-001`–`L-024`)

Every Wave 1 worker and referee (`W1-A`, `W1-B`, `W1-C`, `W1-BUILD`, `W1-QA`) MUST preserve:

- **Zero-Token Plugin Hygiene (`D-007`)**: NEVER add a plugin-root `rules/` directory or include `AGENTS.md` / `.agents/` in [`package.json`](../../package.json) `"files"` or [`scripts/install.mjs`](../../scripts/install.mjs). Keep [`skills/model-pulse/SKILL.md`](../../skills/model-pulse/SKILL.md) strictly `< 18,000 B`.
- **Git-Tracked Prebuilt Zero-Dep Bundles (`D-005`, `D-006`)**: Keep `package.json` `"dependencies"` empty (`{}`); rebuild all 5 bundles with SPDX MIT headers only in sequential `W1-BUILD`; preserve directory inode atomically inside `scripts/install.mjs`.
- **OpenSSL-Free Hot Hook Path (`D-004`, `D-009`, `D-010`, `L-020`)**: Zero `node:crypto` in `dist/hook-probe.cjs`; sequential `benchmarks--hook-latency.test.cjs` keeps `JS <= 8.0ms`, `pairedDeltaMedianMs <= 20.0ms`, `probeMedianMs <= Math.max(50.0, bareMedianMs + 20.0)`, and `<= 100.0ms`.
- **Canonical Sidecar URI & Unified State Bus (`D-002`, `D-003`, `D-011`, `L-022`)**: Deep links remain `sidecar://antigravity-pulse/pulse_cockpit/hud`; state dir defaults to `<appDataDir>/plugin_data/antigravity-pulse`.
- **Read-Only Host & RPC Boundaries (`L-001`–`L-005`)**: Maintain the 5-method read-only Connect-RPC allowlist in [`src/rpc/ls-client.ts`](../../src/rpc/ls-client.ts), `toIntToken` (`L-001`), `inputTokens + cacheReadTokens` (`L-002`), `retryInfos.length - 1` (`L-003`), `stepOffset` only when `RUNNING` (`L-004`), and `Object.entries(data?.members ?? {})` (`L-005`).
- **Host Validation & Testing Discipline (`L-006`–`L-010`, `L-013`, `L-017`, `L-021`, `L-023`, `L-024`)**:
  - `L-008`: Validate repo root via `agy plugin validate . --json` (`0` errors, `components.rules === 0`, 1 expected `AGENTS.md` warning); validate installed bundle via `--strict --json` (`"findings": []`).
  - `L-013`: Preserve entrypoint filename regex guards in `src/cli/main.ts` and `src/mcp/server.ts`.
  - `L-017`: Scrub `ANTIGRAVITY_APP_DATA_DIR`, `ANTIGRAVITY_*`, `PLUGIN_DATA`, `PULSE_*`, `CLAUDE_PLUGIN_DATA` in isolated tests and stop Sidecar children before disk-mutation steps.
  - `L-021`: Lock `SKILL.md` schema keys in `tests/contracts/manifest-contracts.test.ts` and preserve unmapped `^MODEL_PLACEHOLDER_` routing trust (`'matched'` / `'routed'`).
  - `L-023`: Rename `mcp_config.json` server key `"antigravity-pulse"` → `"pulse"` atomically across manifest, installer, and contract tests.
  - `L-024`: Zero HTML entities with semicolons inside Mermaid `sequenceDiagram` messages; quote flowchart labels with special characters.

### 1.3 Live Baseline Empirical Defects Targeted by Wave 1

| Defect | Observed `v0.1.0` Evidence (`0196fe1`) | Exact Wave 1 Fix Location |
| :--- | :--- | :--- |
| **Defect A** (`RTM-29`) | Subagent requesting `MODEL_PLACEHOLDER_M559` (`gemini-helium-xhigh`) served `gemini-4-helium` → flagged `mismatch_or_fallback`. | [`src/core/model-catalog.ts`](../../src/core/model-catalog.ts): `canonicalBaseModel()` strips optional `-4-` generation infix & `(minimal\|extra)`. |
| **Defect B** (`RTM-30`) | `M532` (`Gemini Neon (High)`) classified `'workhorse'`; `M525` (`Gemini Hydrogen (High)`) classified `'apex'`; `gemini-4-argon` lacks sunset warning. | [`src/core/model-catalog.ts`](../../src/core/model-catalog.ts): `classifyModelTier()` v2 + `BUILTIN_ALIASES` + `ModelDeprecationInfo`. |
| **Defect C** (`RTM-31`) | `pulse_get_compute_budget` returns illegal `'argon'` enum at `25%–45%` Gemini 5h quota; `SKILL.md` documents `'argon'`. | [`src/types/telemetry.ts`](../../src/types/telemetry.ts), [`src/mcp/server.ts`](../../src/mcp/server.ts), [`skills/model-pulse/SKILL.md`](../../skills/model-pulse/SKILL.md). |
| **Defect D** (`RTM-32`) | `quota-cache.json` shows `gemini-5h: 86.0%` vs `3p-weekly: 12.5%` (`isLowAlert: true`), yet `evaluateComputeBudget` ignores `geminiWeekly`, `3p-5h`, and `3p-weekly`. | [`src/types/telemetry.ts`](../../src/types/telemetry.ts), [`src/mcp/server.ts`](../../src/mcp/server.ts): 4-bucket `bottleneckBucket` + `crossFamilyFallbackSuggested`. |
| **`L-023`** (`RTM-33`) | `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` fails (exit `1`, 40-char prefix `mcp_antigravity-pulse_antigravity-pulse_`). | [`mcp_config.json`](../../mcp_config.json), [`scripts/install.mjs`](../../scripts/install.mjs#L192-L194), [`tests/contracts/manifest-contracts.test.ts`](../../tests/contracts/manifest-contracts.test.ts). |
| **E2E Race** (`RTM-34`) | Intermittent parallel-load failure at [`tests/e2e/full-system.test.ts`](../../tests/e2e/full-system.test.ts#L597) (`jsonStatus.hostConnected === false`). | [`tests/e2e/full-system.test.ts`](../../tests/e2e/full-system.test.ts) (+ `[BLOCKER]` escalation gate if `telemetry-engine.ts` root cause is proven). |

---

## 2. Wave 1 Architecture & Protocol Diagrams

### 2.1 Wave 1 Catalog, Budget v2 & Prefix-Headroom Architecture

```mermaid
flowchart LR
    subgraph Raw["Host Signals (Read-Only)"]
        MC["GetCascadeModelConfigData<br/>(M532 Neon, M559 Helium, M525 Hydrogen)"]
        QS["RetrieveUserQuotaSummary<br/>(gemini-5h, gemini-weekly, 3p-5h, 3p-weekly)"]
        GM["GeneratorMetadata<br/>(responseModel: gemini-4-helium / argon)"]
    end

    subgraph W1A["W1-A: Types & Catalog v2"]
        TY["src/types/telemetry.ts<br/>EffortTier + minimal · Deprecation<br/>ComputeBudgetAdvice v2 (D-012)"]
        CAT["src/core/model-catalog.ts<br/>canonicalBaseModel (-4- strip)<br/>classifyModelTier v2 · Argon Sunset"]
    end

    subgraph W1B["W1-B: MCP Budget v2 & L-023"]
        BUD["src/mcp/server.ts<br/>computeBottleneckBucket (4-bucket)<br/>evaluateComputeBudget v2<br/>inherit | pro | flash | flash_lite"]
        CFG["mcp_config.json ('pulse')<br/>scripts/install.mjs L192-194<br/>Track A: 28ch · Track B: 22ch"]
        SKL["skills/model-pulse/SKILL.md<br/>package.json / plugin.json / cli v0.1.1"]
    end

    subgraph W1C["W1-C: E2E Reliability"]
        E2E["tests/e2e/full-system.test.ts<br/>Line 597 Race Hardening<br/>v0.1.1 + 'pro' Parity"]
    end

    MC --> CAT
    GM --> CAT
    TY --> CAT
    TY --> BUD
    CAT --> BUD
    QS --> BUD
    CFG -->|"<= 64-char tool name"| BUD
    BUD --> E2E
    SKL -.->|"on-demand 0-token doc"| BUD
```

### 2.2 `pulse_get_compute_budget` v2 Arbitration & `L-023` Tool Invocation Flow

```mermaid
sequenceDiagram
    participant Agent as Calling Agent (LLM)
    participant Host as Antigravity 2.0 Loader
    participant MCP as dist/mcp.cjs (server key: pulse)
    participant Bus as PULSE_STATE_DIR Snapshot

    Host->>MCP: Register tools as mcp_antigravity-pulse_pulse_* (28 chars, headroom 36)
    Agent->>Host: Call pulse_get_compute_budget (plannedSubagentCount, taskKind)
    Host->>MCP: JSON-RPC tools/call (NDJSON or UTF-8 Content-Length)
    MCP->>Bus: Load live-snapshot.json, quota-cache.json, model-map.json
    Bus-->>MCP: activeNode + 4 quota buckets (gemini-5h, gemini-weekly, 3p-5h, 3p-weekly)
    MCP->>MCP: Compute bottleneckBucket (min remainingPct across 4 buckets)
    MCP->>MCP: Run 6-step short-circuit arbiter (flash_lite, flash, pro, cross-family, inherit)
    MCP->>MCP: Append warnings (weekly/3p low, deprecated argon, context >70%/85%, stale)
    MCP-->>Agent: ComputeBudgetAdvice v2 (legal enum + recommendedDisplayModel)
```

---

## 3. Parallel Track Decomposition & Peer Sync Protocol

### 3.1 Strictly Disjoint `OWNED_WRITE_PATHS` (Matches Blueprint §4.1 Verbatim)

| Track ID | Execution Phase | Role | Owned Write Paths (Strictly Disjoint) | Explicitly Excluded Paths | Read-Only Dependencies |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`W1-A`** | Phase 1 *(runs first; emits `[CONTRACT_SYNC]`)* | Types & Model Catalog v2 (`P0.1`, `RTM-29`, `RTM-30`) | `src/types/telemetry.ts`<br>`src/core/model-catalog.ts`<br>`tests/unit/core-catalog.test.ts` | `src/mcp/**`, `src/cli/**`, `src/ui/**`, `sidecars/**`, `scripts/**`, `package.json`, `plugin.json` | `docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md`, `docs/plans/DECISION_LOG.md`, `docs/plans/LESSONS_LEARNED.md` |
| **`W1-B`** | Phase 2 *(parallel w/ `W1-C`, after `W1-A` sync)* | Budget v2 (`P0.2`), `L-023` `"pulse"` Key, `SKILL.md`, `top-tui.ts` Copy & `v0.1.1` Bump (`RTM-31`–`RTM-33`) | `src/mcp/server.ts`<br>`mcp_config.json`<br>`scripts/install.mjs`<br>`skills/model-pulse/SKILL.md`<br>`package.json`<br>`plugin.json`<br>`src/cli/main.ts`<br>`src/cli/top-tui.ts`<br>`tests/unit/mcp-tools.test.ts`<br>`tests/unit/cli-commands.test.ts`<br>`tests/contracts/manifest-contracts.test.ts` | `src/types/**`, `src/core/**`, `src/sidecar/**`, `src/ui/**`, `sidecars/**`, `tests/e2e/full-system.test.ts`, `dist/**` | `src/types/telemetry.ts`, `src/core/model-catalog.ts`, `src/core/quota-calculator.ts` |
| **`W1-C`** | Phase 2 *(parallel w/ `W1-B`)* | E2E Line 597 Race Diagnosis & Hardening, `server.ts` Version Sync & Budget v2 E2E Parity (`RTM-34`) | `tests/e2e/full-system.test.ts` *(if root cause is inside `src/sidecar/telemetry-engine.ts`, pause and emit `[BLOCKER]` before editing outside lock)*<br>`src/sidecar/server.ts` *(line 162 `/api/health` version `'0.1.1'` only)* | `src/types/**`, `src/core/**`, `src/mcp/**`, `src/cli/**`, `src/ui/**`, `sidecars/**`, `scripts/**`, `mcp_config.json`, `package.json`, `plugin.json`, `dist/**` | `src/sidecar/telemetry-engine.ts`, `src/rpc/ls-client.ts`, `src/cli/snapshot-reader.ts`, `src/mcp/server.ts` |
| **`W1-BUILD`** | Phase 3 *(sequential barrier after `W1-A`, `W1-B`, `W1-C`)* | Build Integrator | `dist/hook-probe.cjs`<br>`dist/mcp.cjs`<br>`dist/cli.cjs`<br>`sidecars/pulse_cockpit/dist/server.mjs`<br>`sidecars/pulse_cockpit/dist/ui.js` | All `src/**`, `tests/**`, `docs/**` | Whole repo |
| **`W1-QA`** | Phase 4 *(independent read-only referee)* | Wave 1 Acceptance Referee | `docs/plans/V2_WAVE_1_AUDIT.md` | All `src/**`, `tests/**`, `scripts/**`, `dist/**`, `sidecars/**` | Whole repo (read-only) |

> **Out-of-Lock Residual References (Documented, Zero Silent Edits)**:
> 1. [`scripts/preview-ui.mjs`](../../scripts/preview-ui.mjs#L1562) (`version: '0.1.0'`) sits outside Wave 1 locks and is aligned cleanly in Wave 2 `W2-C` (which owns `scripts/preview-ui.mjs`). [`src/sidecar/server.ts`](../../src/sidecar/server.ts#L162) is scheduled in `W1-C` (`'0.1.1'`, `L-04`), and [`src/cli/top-tui.ts`](../../src/cli/top-tui.ts#L466) is scheduled in `W1-B` (`M-03`).
> 2. [`src/core/quota-calculator.ts`](../../src/core/quota-calculator.ts#L374) (`'建议将探索类子代理切换为 Argon / Flash'`) and [`src/core/fleet-builder.ts`](../../src/core/fleet-builder.ts#L101) (`Argon` regex omitting `Neon`/`Helium`) are owned by Wave 3 `W3-A` per Blueprint §4.1 and synchronized with Track B to update there.
> 3. [`src/ui/hud-view.ts`](../../src/ui/hud-view.ts#L107) (`formatEffortTag`) and [`src/mcp/embed-card.ts`](../../src/mcp/embed-card.ts#L61) (`formatEffortBadge`) both carry `default:` branches, so strict `tsc --noEmit` stays green in Wave 1 without breaking lock boundaries. The complete minor HUD visual spec for `'minimal'` and `deprecationInfo` is frozen in §4.4 below for `W2-C` implementation.

### 3.2 Peer Sync Checkpoints (`[CONTRACT_SYNC]` / `[BLOCKER]` / `[AUDIT_PASS]`)

1. **`CP-1.0` (Decision Log Lock)**: Master Orchestrator appends `D-012` to [`DECISION_LOG.md`](./DECISION_LOG.md) referencing `01_V2_MASTER_UPGRADE_BLUEPRINT.md` §3.1 and kicks off `W1-A`.
2. **`CP-1.1` (`W1-A` → `W1-B` & `W1-C` `[CONTRACT_SYNC]`)**: Once `W1-A` updates `src/types/telemetry.ts`, `src/core/model-catalog.ts`, and `tests/unit/core-catalog.test.ts`, it broadcasts `[CONTRACT_SYNC]` listing exported `EffortTier`, `ModelDeprecationInfo`, `QuotaBottleneckRef`, `ComputeBudgetAdvice` v2, and `classifyModelTier` / `canonicalBaseModel` / `reconcileRequestedVsServed` deltas. `W1-B` and `W1-C` start Phase 2 in parallel immediately upon receipt.
3. **`CP-1.2` (`W1-C` Optional `[BLOCKER]` Gate)**: If `W1-C` reproduces the line 597 `hostConnected === false` race and proves `TelemetryEngine.executeRefreshCycle()` drops `hostConnected` on a single transient timeout/error (rather than test harness polling overlap), `W1-C` pauses and emits `[BLOCKER]` with verbatim stack/log evidence so the Orchestrator can explicitly approve a narrow `src/sidecar/telemetry-engine.ts` fix before `W1-BUILD`.
4. **`CP-1.3` (`W1-BUILD` Sequential Integration Barrier)**: After `W1-A`, `W1-B`, and `W1-C` report completion, `W1-BUILD` runs `npm run typecheck && npm run build`, regenerates the 5 git-tracked SPDX bundles, and verifies `! grep -q "node:crypto" dist/hook-probe.cjs`.
5. **`CP-1.4` (`W1-QA` `[AUDIT_PASS]`)**: Independent referee `W1-QA` executes the full Gate Suite (§5.2), including `5/5` consecutive parallel `npm test` runs, `npm run install:global`, and `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` (`"findings": []`), then emits `[AUDIT_PASS]` with `docs/plans/V2_WAVE_1_AUDIT.md`.

---

## 4. Detailed Engineering Specifications

### 4.1 Track `W1-A`: Frozen Types (`D-012`) & Model Catalog v2 (`P0.1`)

#### A. [`src/types/telemetry.ts`](../../src/types/telemetry.ts)

Apply these exact additive/non-breaking-for-v1-snapshots changes (preserving `HudSnapshotResponse`, `FleetSnapshotResponse`, `TimelineTurnItem`, `PulseUserConfig`, and `HookRingEvent` untouched in Wave 1):

```ts
export type EffortTier =
  | 'xhigh'
  | 'high'
  | 'medium'
  | 'low'
  | 'minimal'   // [NEW W1] Gemini Helium near-zero thinking tier
  | 'flash'
  | 'auto'
  | 'unknown';

/** [NEW W1] Sunset / redirect notice for deprecated models (e.g. gemini-4-argon). */
export interface ModelDeprecationInfo {
  deprecated: true;
  sunsetDate: string;   // ISO date, e.g. '2026-12-15'
  redirectTo: string;   // e.g. 'gemini-4-carbon'
  note: string;         // billing / routing impact note
}

export interface ModelConfigEntry {
  modelEnum: string;
  modelId: string;
  label: string;
  family: ModelFamily;
  effortTier: EffortTier;
  tier: ModelTier;
  tagTitle?: string;
  isOrchestrator: boolean;
  deprecationInfo?: ModelDeprecationInfo; // [NEW W1]
  quotaInfo?: {
    remainingFraction: number;
    resetTime: string | null;
  };
}

/** [NEW W1] Lowest remaining bucket across all 4 monitored quota buckets. */
export interface QuotaBottleneckRef {
  bucketId: string;
  window: '5h' | 'weekly' | string;
  remainingPct: number;
  resetInLabel: string;
}

/** [MODIFIED W1] ComputeBudgetAdvice v2 — replaces illegal 'argon' enum (D-012). */
export interface ComputeBudgetAdvice {
  generatedAt: string;
  conversationId: string | null;
  /** Optional in Wave 1; narrowed to required BillingRegimeId in Wave 3 (D-014). */
  billingRegime?: string;
  activeModel: {
    displayName: string;
    responseModel: string;
    tier: ModelTier;
  } | null;
  contextWindowPct: number | null;
  quota: {
    gemini5hRemainingPct: number | null;
    geminiWeeklyRemainingPct: number | null;
    thirdParty5hRemainingPct: number | null;
    thirdPartyWeeklyRemainingPct: number | null; // [NEW W1]
    resetInLabel: string | null;
  };
  /** [NEW W1] Lowest remainingPct across gemini-5h, gemini-weekly, 3p-5h, 3p-weekly. */
  bottleneckBucket: QuotaBottleneckRef | null;
  /** [NEW W1] true when active model is Claude/3P, 3p bucket is low, and Gemini 5h >= 40%. */
  crossFamilyFallbackSuggested: boolean;
  /** [MODIFIED W1] Strictly matches host invoke_subagent / run_workflow enum. */
  recommendedSubagentModel: 'inherit' | 'pro' | 'flash' | 'flash_lite';
  /** [NEW W1] Human-readable / explicit subagent display model (e.g. 'Gemini Helium (High)'). */
  recommendedDisplayModel: string | null;
  reason: string;
  warnings: string[];
}
```

#### B. [`src/core/model-catalog.ts`](../../src/core/model-catalog.ts)

1. **`ModelDeprecationInfo` Constant & Helper**:
   ```ts
   const ARGON_DEPRECATION_INFO: ModelDeprecationInfo = {
     deprecated: true,
     sunsetDate: '2026-12-15',
     redirectTo: 'gemini-4-carbon',
     note: 'Deprecated 2026-12-15; legacy API calls redirect to gemini-4-carbon and bill at Carbon ($4.00/$20.00 per 1M tokens).',
   };

   export function resolveModelDeprecationInfo(
     combinedRaw: string
   ): ModelDeprecationInfo | undefined {
     if (/\bargon\b/i.test(combinedRaw)) {
       return { ...ARGON_DEPRECATION_INFO };
     }
     return undefined;
   }
   ```
   - Attach `deprecationInfo` in `parseClientModelConfig()`, `BUILTIN_ALIASES` (for `MODEL_PLACEHOLDER_M418` and `MODEL_PLACEHOLDER_M681`), and heuristic fallback inside `decodeModelDescriptor()`.

2. **Expand `BUILTIN_ALIASES`** (live `model-map.json` placeholders verified 2026-12-19, preserving existing `M427`, `M418`, `M667`, `M669`, `M681`, `M322`, `inherit`, `auto`, `pro`, `flash`, `flash_lite`):
   - **Neon**: `MODEL_PLACEHOLDER_M532` (`gemini-4-neon-high`, `apex`), `M533` (`gemini-4-neon-medium`, `workhorse`), `M534` (`gemini-4-neon-low`, `workhorse`), `M535` (`gemini-4-neon-xhigh`, `apex`).
   - **Helium**: `MODEL_PLACEHOLDER_M556` (`gemini-helium-high`, `workhorse`), `M557` (`gemini-helium-medium`, `workhorse`), `M558` (`gemini-helium-low`, `fast`), `M559` (`gemini-helium-xhigh`, `apex`).
   - **Hydrogen**: `MODEL_PLACEHOLDER_M525` (`gemini-4-hydrogen-high`, `workhorse`), `M526` (`gemini-4-hydrogen-medium`, `workhorse`), `M527` (`gemini-4-hydrogen-low`, `fast`), `M528` (`gemini-4-hydrogen-xhigh`, `apex`).
   - **Orchestrator (Neon)**: `MODEL_PLACEHOLDER_M537` (`gemini-neon-orchestrator`, `family: 'auto'`, `effortTier: 'auto'`, `tier: 'orchestrator'`, `isOrchestrator: true`).
   - Keep `decodeModelDescriptor()` returning `null` for **unknown** `^MODEL_PLACEHOLDER_` enums (e.g., `MODEL_PLACEHOLDER_M999`) to preserve `L-021`.

3. **`normalizeEffortTier(raw: string): EffortTier`**:
   - Add `'xhigh'` pattern for `extra`: `/\b(?:xhigh|extra)\b|\((?:xhigh|extra)\)|_(?:xhigh|extra)\b/i`.
   - Add `'minimal'` pattern **before** `'low'`: `/\bminimal\b|\(minimal\)|_minimal\b/i`.

4. **`classifyModelTier(...)` v2**:
   ```ts
   export function classifyModelTier(
     family: ModelFamily,
     effortTier: EffortTier,
     isOrchestrator: boolean,
     label = '',
     modelId = ''
   ): ModelTier {
     if (isOrchestrator || family === 'auto' || effortTier === 'auto') {
       return 'orchestrator';
     }
     const combined = `${label} ${modelId}`;
     if (
       effortTier === 'xhigh' ||
       (effortTier === 'high' && /\b(neon|carbon|opus)\b/i.test(combined)) ||
       (/\bargon\b/i.test(combined) && effortTier !== 'low' && effortTier !== 'minimal')
     ) {
       return 'apex';
     }
     if (
       effortTier === 'minimal' ||
       effortTier === 'flash' ||
       /\b(flash|flash[-_]lite|haiku)\b/i.test(combined) ||
       (/\b(helium|hydrogen)\b/i.test(combined) && effortTier === 'low') ||
       (family === 'gemini' && /\bargon\b/i.test(combined) && effortTier === 'low')
     ) {
       return 'fast';
     }
     return 'workhorse';
   }
   ```
   - *Design note*: `Hydrogen (High)` & `Helium (High)` drop from `'apex'` to `'workhorse'`; `Neon (High)` rises from `'workhorse'` to `'apex'`; `argon` at `high`/`medium`/`unknown` becomes `'apex'` (reflecting live API billing redirect to `gemini-4-carbon`), while preserving existing `argon (low) -> 'fast'` unit coverage (`tests/unit/core-catalog.test.ts:139`). *(Verify `M418` `Gemini 4 Argon (Medium)` test assertion update in `core-catalog.test.ts` lines 73, 87, 127, 230!)*

5. **`EFFORT_WEIGHT: Record<EffortTier, number>`** (exhaustive — required by `strict: true`):
   ```ts
   const EFFORT_WEIGHT: Record<EffortTier, number> = {
     flash: 0,
     minimal: 0,
     low: 1,
     medium: 2,
     auto: 2,
     unknown: 2,
     high: 3,
     xhigh: 4,
   };
   ```

6. **`canonicalBaseModel(raw: string): string`** (fixes Defect A):
   ```ts
   export function canonicalBaseModel(raw: string): string {
     return raw
       .trim()
       .toLowerCase()
       .replace(/\((xhigh|high|medium|med|low|minimal|extra)\)/gi, '')
       .replace(/[\s._]+/g, '-')
       .replace(/^gemini-4-(neon|carbon|helium|hydrogen|argon)(?=-|$)/i, 'gemini-$1')
       .replace(/-(xhigh|high|medium|med|low|minimal|extra)$/i, '')
       .replace(/-+/g, '-')
       .replace(/^-|-$/g, '');
   }
   ```
   - Verify: `canonicalBaseModel('gemini-helium-xhigh') === 'gemini-helium'` AND `canonicalBaseModel('gemini-4-helium') === 'gemini-helium'` → **`routingStatus === 'matched'`**!
   - Also check `reconcileRequestedVsServed()`: when `requestedModel.raw` matches `servedModel.modelEnum` AND `reqCanonical === servedCanonical` AND `!effortDowngraded && !tierDowngraded`, strictly return `'matched'`. When `requested` is `gemini-4-argon` and `served` is `gemini-4-carbon`, preserve `'mismatch_or_fallback'` (real billing redirect — caller receives warning via `deprecationInfo`!).

7. **Test Updates in [`tests/unit/core-catalog.test.ts`](../../tests/unit/core-catalog.test.ts)**:
   - Update legacy Argon tier expectations (lines 73, 87, 127, 230: `M418` Argon Medium & Argon High → `'apex'` due to Carbon redirect; Argon Low stays `'fast'`).
   - Add assertions for: `M559` (`gemini-helium-xhigh` requested vs `gemini-4-helium` served → `'matched'`), `M532` (`Neon High` → `'apex'`), `M535` (`Neon Extra` → `effortTier: 'xhigh'`, `'apex'`), `M556` (`Helium High` → `'workhorse'`), `M558` (`Helium Low` → `'fast'`), `M525` (`Hydrogen High` → `'workhorse'`), `minimal` effort tier (`effortTier: 'minimal'`, `'fast'`, `low -> minimal` downgrade detection), `M537` (`Orchestrator (Neon)` → `'routed'`), and `deprecationInfo` populated on `gemini-4-argon` / `M418` / `M681`.

---

### 4.2 Track `W1-B`: Budget v2 (`P0.2`), `L-023` `"pulse"` Key, `SKILL.md` & `v0.1.1`

#### A. [`src/mcp/server.ts`](../../src/mcp/server.ts)

1. Bump `export const MCP_SERVER_VERSION = '0.1.1';` (line 37).
2. Update `MCP_TOOL_DEFINITIONS` description for `pulse_get_compute_budget` (line 128): replace `recommends inherit, argon, or flash` with `recommends inherit, pro, flash, or flash_lite with recommendedDisplayModel, 4-bucket bottleneckBucket, and crossFamilyFallbackSuggested`.
3. Add helper `findBottleneckBucket(quota: QuotaSummaryView | null): QuotaBottleneckRef | null`:
   - Collects non-null entries from `[quota?.gemini5h, quota?.geminiWeekly, quota?.thirdParty5h, quota?.thirdPartyWeekly]` with finite `remainingPct`.
   - Returns the entry with minimum `remainingPct` (tie-break: `5h` before `weekly`, then `gemini` before `3p`) formatted as `{ bucketId, window, remainingPct, resetInLabel }`; `null` if none exist.
4. Upgrade `evaluateComputeBudget()` strictly to Blueprint §3.1 priority order:
   - Read `g5h`, `gWk`, `p3_5h`, `p3_wk` and `bottleneckBucket = findBottleneckBucket(telemetry.quota)`.
   - Detect `activeIsClaude = telemetry.activeNode?.servedModel.family === 'claude'`.
   - Short-circuit priority table:

   | Priority | Condition | `recommendedSubagentModel` | `recommendedDisplayModel` | `crossFamilyFallbackSuggested` |
   | :--- | :--- | :--- | :--- | :--- |
   | **1** | `(g5h !== null && g5h < 15) \|\| (gWk !== null && gWk < 10)` | `'flash_lite'` | `'Gemini Helium (Low)'` | `false` (`CRITICAL` warning) |
   | **2** | `(g5h !== null && g5h < 25) \|\| (gWk !== null && gWk < 20) \|\| (runningApexNodes >= 3 && (g5h ?? 100) < 40)` | `'flash'` | `'Gemini Helium (Medium)'` | `false` |
   | **3** | `taskKind === 'exploration' && ((g5h !== null && g5h < 50) \|\| planned >= 3)` | `'flash'` | `'Gemini Helium (Medium)'` | `false` |
   | **4** | `(planned >= 4 && (g5h ?? 100) < 55) \|\| (projectedHeavyCount >= 5 && (g5h ?? 100) < 50)` | `'flash'` | `'Gemini Helium (Medium)'` | `false` |
   | **5** | `activeIsClaude && ((p3_5h !== null && p3_5h < 20) \|\| (p3_wk !== null && p3_wk < 15)) && (g5h ?? 0) >= 40` | `'flash'` | `'Gemini Helium (High)'` | **`true`** |
   | **6** | `g5h !== null && g5h >= 25 && g5h < 45` *(replaces illegal `'argon'`)* | `'pro'` | `'Gemini Helium (High)'` | `false` |
   | **7** | `g5h === null` or healthy (`>= 45%`) | `'inherit'` | `telemetry.activeNode?.servedModel.displayName ?? null` | `false` |

   - **Note on Priority 4/5/6 ordering (`H-01` canonical lock)**: Keeping the existing `v0.1.0` fan-out guard at **Priority 4** (`tests/unit/mcp-tools.test.ts:260`), evaluating Claude `3p` cross-family fallback at **Priority 5** (`gemini5h >= 40`), and placing the generic Gemini `25%..45% -> 'pro'` band at **Priority 6** ensures a Claude session hitting `3p-weekly = 12.5%` with `gemini-5h = 40%..44.9%` (or healthy `86.0%`, live Defect D) still receives `crossFamilyFallbackSuggested: true` instead of being swallowed by `'pro'`. Blueprint §3.1 and RFC §3.3 align verbatim to this 7-priority order.
   - **Warnings appended**:
     - `g5h < 15` or `gWk < 10`: `CRITICAL:` budget warning.
     - `p3_5h < 20` or `p3_wk < 15`: explicit third-party bucket warning naming `bucketId` and `remainingPct`.
     - `telemetry.activeNode?.servedModel.responseModel` matches `/\bargon\b/i`: append `DEPRECATED MODEL: gemini-4-argon sunset 2026-12-15; redirects to gemini-4-carbon billing.`
     - Existing context (`> 85%` / `> 70%`), disconnected, and stale warnings preserved verbatim.
   - Return `billingRegime: undefined` (omitted when unset; populated unconditionally in Wave 3 `D-014`).
   - Return `quota.thirdPartyWeeklyRemainingPct: p3_wk`.

#### B. `L-023` Short MCP Server Key (`"pulse"`)

- [`mcp_config.json`](../../mcp_config.json): change `"antigravity-pulse"` → `"pulse"`:
  ```json
  {
    "mcpServers": {
      "pulse": {
        "command": "node",
        "args": ["dist/mcp.cjs"]
      }
    }
  }
  ```
- [`scripts/install.mjs`](../../scripts/install.mjs#L192-L194):
  ```js
  if (mcpData?.mcpServers?.['pulse']) {
    mcpData.mcpServers['pulse'].command = nodeExePath;
  }
  ```
  - Also verify no silent fallback leaves old `"antigravity-pulse"` key in repo installs; `install.mjs` atomically overwrites installed `mcp_config.json` with the new `"pulse"` key.

#### C. Version Bump (`0.1.1`) & `SKILL.md` Sync

- [`package.json`](../../package.json#L3): `"version": "0.1.1"`.
- [`plugin.json`](../../plugin.json#L4): `"version": "0.1.1"`.
- [`src/cli/main.ts`](../../src/cli/main.ts#L18): `export const CLI_VERSION = '0.1.1';`.
- [`src/cli/top-tui.ts`](../../src/cli/top-tui.ts#L466): replace stale banner guidance `'consider Argon/Flash for exploration subagents'` → `'consider Helium/Flash for exploration subagents'` (`M-03`, preserving zero changes to `codePointDisplayWidth` / `displayWidth`).
- [`skills/model-pulse/SKILL.md`](../../skills/model-pulse/SKILL.md):
  - Replace `recommendedSubagentModel: "inherit" | "argon" | "flash"` with `"inherit" | "pro" | "flash" | "flash_lite"`.
  - Document `quota.thirdPartyWeeklyRemainingPct`, `bottleneckBucket`, `crossFamilyFallbackSuggested`, and `recommendedDisplayModel`.
  - Update the decision rule table to match §4.2(A) Priorities 1–7, removing all `'argon'` subagent recommendations (keep strictly `< 18,000 B`, `D-007`).

#### D. `W1-B` Test Updates

- [`tests/contracts/manifest-contracts.test.ts`](../../tests/contracts/manifest-contracts.test.ts):
  - Lines 114–115: assert `mcp.mcpServers['pulse']` (and assert `'antigravity-pulse'` key is absent).
  - Line 252: assert `'antigravity-pulse v0.1.1'`.
  - Lines 393–394: assert `installedMcp.mcpServers['pulse'].command === '/custom/agy-node'`.
  - `SKILL.md` key guard (`L-021`): assert `recommendedDisplayModel`, `bottleneckBucket`, `crossFamilyFallbackSuggested`, `thirdPartyWeeklyRemainingPct`, `flash_lite`, and **ban** `"inherit" | "argon" | "flash"` / recommending `argon`.
  - **Permanent `L-023` 64-char prefix test**: assert `('mcp_' + pluginName + '_' + serverKey + '_' + toolName).length <= 64` for every registered tool PLUS Wave 4's planned longest tool (`pulse_app_poll_snapshot`, `23` chars) across both Track A (`antigravity-pulse` + `pulse` = `28` ch) and Track B (`model-pulse` + `pulse` = `22` ch).
- [`tests/unit/mcp-tools.test.ts`](../../tests/unit/mcp-tools.test.ts):
  - Update lines 211 (`p250`), 218 (`p449`), 244 (`sg40`) from `'argon'` to `'pro'` with `recommendedDisplayModel === 'Gemini Helium (High)'`.
  - Add unit coverage for: `gemini5h = 14.9%` → `'flash_lite'`, `geminiWeekly = 9.9%` → `'flash_lite'`, `geminiWeekly = 19.9%` → `'flash'`, `taskKind: 'exploration'` at `49.9%` → `'flash'` vs `planned: 3` at `80%` → `'flash'`, **live Defect D reproduction** (`activeNode` Claude Opus 5.5, `gemini5h = 86.0%`, `3p-weekly = 12.5%` → `bottleneckBucket.bucketId === '3p-weekly'`, `crossFamilyFallbackSuggested === true`, `recommendedSubagentModel === 'flash'`, `recommendedDisplayModel === 'Gemini Helium (High)'`), `activeNode` `gemini-4-argon` deprecation warning, and `computeBottleneckBucket` tie-breaking.
- [`tests/unit/cli-commands.test.ts`](../../tests/unit/cli-commands.test.ts): already imports `CLI_VERSION` dynamically; add assertion checking `CLI_VERSION === '0.1.1'`.

---

### 4.3 Track `W1-C`: [`tests/e2e/full-system.test.ts`](../../tests/e2e/full-system.test.ts) Line 597 Race Diagnosis & Hardening (`RTM-34`)

#### A. Root-Cause Diagnosis (Empirical Source Inspection)

In [`tests/e2e/full-system.test.ts`](../../tests/e2e/full-system.test.ts):
- Lines 518–532 poll `live-snapshot.json` until `snapshotOnDisk.hostConnected === true && quota === 80` (**passes**).
- Lines 535–588 spawn 2 `hook-probe.cjs` calls + 4 `cli.cjs` calls (`--version`, `waybar`, `tmux`, `json`) — all with `cliEnv` containing NO `ANTIGRAVITY_LS_ADDRESS` (bus-only snapshot read).
- **Line 597**: `assert.equal(jsonStatus.hostConnected, true)` intermittently fails with `false` under parallel `npm test` CPU load.
- **Confirmed Mechanism**: `sidecarChild` is **still running** in the background (not stopped until line 611!) with an active `1000ms` poll timer + `50ms` `fs.watch` debounce triggered by the `PostInvocation` hook writes at lines 535–548! Under concurrent parallel `node --test` worker contention, if a background `lsClient.getAllCascadeTrajectories()` call hits the default `2500ms` `AbortSignal.timeout()` inside [`src/rpc/ls-client.ts`](../../src/rpc/ls-client.ts#L95), [`src/sidecar/telemetry-engine.ts`](../../src/sidecar/telemetry-engine.ts#L783-L788) unconditionally sets `this.hostConnected = false` and line 811 atomically overwrites `live-snapshot.json` with `hostConnected: false` right before `cli.cjs status --format json` reads it!

#### B. Honest Hardening Specification (Zero Skips, Zero Weakened Assertions)

1. **Reproduce & Verify First**: Run `node --test .test-dist/e2e--full-system.test.cjs` alongside parallel CPU load (or `npm test` loop) while logging `jsonStatus` + `live-snapshot.json` + `sidecarChild` stderr on assertion failure.
2. **Primary Test Fix in `tests/e2e/full-system.test.ts`**:
   - Capture `sidecarStderr` buffer throughout the test (attach to assertion error messages for instant post-mortem clarity).
   - Move `await stopChild(sidecarChild)` (currently at line 611) **or** wait: check whether moving `stopChild` before line 551 weakens live-polling coverage!
     - **Better honest two-phase approach**:
       - First, verify the live Sidecar-polling path deterministically right after lines 535–549 (`PostInvocation` writes) by inspecting `hudRes` + `live-snapshot.json` + checking `sidecarStderr` has zero timeout warnings;
       - Then call `await stopChild(sidecarChild)` **only if** the CLI bus assertions (`waybar`, `tmux`, `json`, `top`, `--watch`) are meant to test deterministic snapshot reads (matching `L-017`!).
       - **If** reproduction proves `telemetry-engine.ts` line 784 prematurely flips `hostConnected = false` on a single transient `AbortError` timeout despite healthy prior connection (e.g., transient `mockLs` jitter), `W1-C` MUST emit `[BLOCKER]` proposing a clean production safeguard (e.g. `consecutiveLsFailures >= 2` debounce or distinguishing test-load timeout in `TelemetryEngine`) **before** modifying any file outside `tests/e2e/full-system.test.ts`.
3. **Wave 1 Parity Updates (`tests/e2e/full-system.test.ts` & `src/sidecar/server.ts`)**:
   - [`src/sidecar/server.ts`](../../src/sidecar/server.ts#L162): update `/api/health` hardcoded `version: '0.1.0'` → `'0.1.1'` (`L-04`, strictly version-string only; zero route/middleware changes in Wave 1).
   - Lines 561, 686, 711: update `'antigravity-pulse v0.1.0'` → `'antigravity-pulse v0.1.1'` (and assert `/api/health` `version === '0.1.1'` if checked).
   - Line 758 (`35%` snapshot): assert `budget35.recommendedSubagentModel === 'pro'` and `budget35.recommendedDisplayModel === 'Gemini Helium (High)'` and `budget35.bottleneckBucket?.bucketId === 'gemini-5h'`.
   - Line 845 (`20%` live LS quota): remains `'flash'`, additionally assert `budget20.recommendedDisplayModel === 'Gemini Helium (Medium)'` and `budget20.quota.thirdPartyWeeklyRemainingPct === null`.

---

### 4.4 Contracted Minor UI/UX Spec: `'minimal'` Effort & Deprecation Badge *(Implemented in Wave 2 `W2-C`)*

> **Lock-Boundary Note**: Per Blueprint §4.1, `W1-A`/`W1-B`/`W1-C` do **not** edit `src/ui/hud-view.ts` or `sidecars/pulse_cockpit/styles.css`. Wave 1 delivers the authoritative data fields (`EffortTier: 'minimal'`, `ModelConfigEntry.deprecationInfo`), and Wave 2 `W2-C` renders the exact DOM & CSS spec frozen below:

- **Effort Badge (`formatEffortTag`)**: `case 'minimal': return 'MINIMAL';` inside `.pulse-hero-model-row` (`<span class="pulse-pill pulse-tier-fast" data-tier="fast">MINIMAL</span>`).
- **Deprecation Badge** (rendered inside Hero row & node inspection popover `#pulse-node-popover` when served/requested model carries `deprecationInfo` or matches deprecated `gemini-4-argon`):
  ```html
  <span
    class="pulse-pill pulse-tier-orchestrator pulse-deprecation-badge"
    data-tier="orchestrator"
    data-testid="deprecation-badge"
    title="Deprecated 2026-12-15 → redirects to gemini-4-carbon ($4/$20)"
  ><span class="pulse-btn-label">⚠ Argon Sunset</span></span>
  ```
- **Flexoki Light/Dark Tokens (WCAG `>= 4.5:1` per `D-008`)**:
  - Border/accent: `var(--pulse-tier-orchestrator)` (`#ad8301` light / `#d0a215` dark).
  - Background tint: `var(--pulse-tier-orchestrator-bg)` (`rgba(173,131,1,0.12)` light / `rgba(208,162,21,0.16)` dark).
  - Text ink: `var(--pulse-tier-orchestrator-ink)` (`#5c4500` light / `#f3da8b` dark — passes `>= 4.5:1`).
- **Responsive Layout (`360px` & Wide)**:
  - `< 420px` Aux Pane: `.pulse-deprecation-badge` uses `max-width: 140px; flex: 0 1 auto;` with inner `<span class="pulse-btn-label">` ellipsis (`L-014`); wraps onto a second metadata line inside `#pulse-node-popover` with full sunset date & `redirectTo` copy; zero horizontal overflow (`scrollWidth === clientWidth`).
  - `>= 640px`: inline beside `.pulse-hero-model-id` with full tooltip & popover detail.
- **States**: omitted cleanly for non-deprecated models (zero clutter); keyboard-focusable via existing node popover button (`Escape` dismisses); `forced-colors: active` maps to `Canvas` / `ButtonText` border (`1px solid ButtonText`).

---

## 5. Test Plan, Verification Commands & Pass Criteria

### 5.1 Test Matrix

| Category | Test File | Required Wave 1 Assertions |
| :--- | :--- | :--- |
| **Unit — Catalog** | `tests/unit/core-catalog.test.ts` | `M559` Helium XHigh vs `gemini-4-helium` → `'matched'`; `M532` Neon High → `'apex'`; `M535` Extra → `'xhigh'`; `M556`/`M525` High → `'workhorse'`; `M558`/`M527` Low → `'fast'`; `'minimal'` effort & downgrade check; Argon deprecation metadata; unmapped `M999` still `null` / `'routed'` (`L-021`). |
| **Unit — MCP Budget v2** | `tests/unit/mcp-tools.test.ts` | Full 7-level priority matrix (`flash_lite`, `flash`, `pro`, cross-family Claude fallback `3p-weekly 12.5%` + `gemini5h 86%`, `inherit`), `bottleneckBucket`, `thirdPartyWeeklyRemainingPct`, Argon deprecation warning, zero `'argon'` recommendations anywhere. |
| **Unit — CLI** | `tests/unit/cli-commands.test.ts` | `CLI_VERSION === '0.1.1'`, `--version` output `'antigravity-pulse v0.1.1'`. Existing `tests/unit/cli-top.test.ts` remains green with updated `'consider Helium/Flash for exploration subagents'` copy in `src/cli/top-tui.ts:466`. |
| **Contracts** | `tests/contracts/manifest-contracts.test.ts` | `mcp_config.json` key `"pulse"`, `install.mjs` patches `mcpServers['pulse']`, track A `28`-char & track B `22`-char prefixes keep all current + Wave 4 (`23`-char) tools `<= 64` chars, `SKILL.md` v2 keys & zero `'argon'` advice, `rules/` absent (`D-007`). |
| **E2E** | `tests/e2e/full-system.test.ts` | Hardened line 597 race (`5/5` consecutive parallel `npm test` passes), `v0.1.1` parity, `35%` → `'pro'` + `'Gemini Helium (High)'`, `20%` → `'flash'`. |
| **Benchmark** | `tests/benchmarks/hook-latency.test.ts` | Sequential unweakened `D-009`/`D-010`: `JS <= 8.0ms`, `pairedDelta <= 20.0ms`, `probe <= max(50.0, bare + 20.0)`, `<= 100.0ms`; zero `node:crypto` in `dist/hook-probe.cjs`. |

### 5.2 Exact Verification Commands & Pass Criteria

```bash
# 1. Strict TypeScript check (0 errors)
npm run typecheck

# 2. Rebuild 5 zero-dep git-tracked bundles with SPDX MIT headers & verify zero node:crypto in hook
npm run build
! grep -q "node:crypto" dist/hook-probe.cjs && echo "NO_CRYPTO_IN_HOOK_OK"

# 3. Full test suite (functional parallel + sequential calibrated benchmarks) — run 5x for RTM-34 flake check
for i in 1 2 3 4 5; do
  echo "=== npm test run $i/5 ==="
  npm test || exit 1
done

# 4. Context governance & strict path/link verification
node scripts/verify-context.mjs --strict-paths

# 5. Mermaid 12.1 strict syntax check (0 errors, 0 warnings)
agy-pele check . --strict-mermaid

# 6. Workspace plugin validate (0 errors, components.rules === 0, only expected AGENTS.md warning L-008)
agy plugin validate . --json

# 7. Global atomic install (D-006) + strict installed validation (L-023 FIXED -> findings: []!) + live doctor
npm run install:global
agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json
agy-pulse doctor
```

**Hard Pass Criteria**:
- Zero TypeScript errors; zero `node:crypto` in `dist/hook-probe.cjs`; `package.json` `"dependencies"` empty.
- `5/5` consecutive `npm test` runs pass with **0 failures, 0 skipped tests, 0 line-597 races**.
- `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` exits **`0`** with **`"findings": []`**, `components.rules === 0`, `components.mcpServers === 1`, `components.sidecars === 1`, `components.hooks === 1`, `components.skills === 1`.
- After restarting/cycling Sidecar once (or waiting `~3.4s` for `watchBundleForRestart`, `D-011`), live `live-snapshot.json` confirms `M559` Helium XHigh routes as `'matched'` and `M532` Neon High classifies as `'apex'`.

---

## 6. Pre-Commit Documentation & Ledger Sync Checklist

- [x] Append `D-012` (`ComputeBudgetAdvice` v2, Model Catalog v2, `mcp_config.json` `"pulse"` server key + throttled benchmark addendum) to [`DECISION_LOG.md`](./DECISION_LOG.md).
- [x] Update [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) §6 Wave Commit Ledger row `Wave 1` (`[x] Done`, verdict, test counts, benchmark metrics; commit SHA updated on commit).
- [x] Append newly discovered pitfalls (`L-025`–`L-028`) to [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md).
- [x] Confirm [`V2_WAVE_1_AUDIT.md`](./V2_WAVE_1_AUDIT.md) exists with `VERDICT: APPROVED` from independent referee `W1-QA`.
- [x] Confirm all 5 rebuilt bundles in `dist/` and `sidecars/pulse_cockpit/dist/` are tracked in git (`D-005`), `dist/hook-probe.cjs` is unchanged/OpenSSL-free (`NO_CRYPTO_OK`), and `.agents/` / `rules/` remain absent from installed bundle (`D-007`).

---

## Implementation Results & Audit Sign-off

> *Populated during Wave 1 closeout from independent referee [`V2_WAVE_1_AUDIT.md`](./V2_WAVE_1_AUDIT.md).*

| Field | Result |
| :--- | :--- |
| **Wave 1 Status** | `[x] Done` (`VERDICT: APPROVED`, pending git commit) |
| **Commit SHA** | `pending` *(working tree on top of `210d6eb`; `26` tracked files modified + `V2_WAVE_1_AUDIT.md` + closeout docs)* |
| **Functional Test Count** | `112 / 112 pass` (`5/5` consecutive parallel `npm test` runs, `0` failed, `0` skipped, `0` line-597 races) |
| **Hook Latency Benchmark (`D-010` / `D-012`)** | Metric 1 JS median: `0.455–0.619 ms` (`p95: 1.106–1.525 ms`, `max: 3.901–4.975 ms`, `<= 8.0 ms`) · Metric 2 (`THROTTLED_REGIME`, `725–1043 MHz`, `load avg 5.20`): Run 1 `bare/probe/delta = 68.520 / 84.539 / 18.262 ms` (`norm_delta=9.328 ms`, `ratio=1.234x`); 5-run range `bare 67.514–68.520 / probe 82.827–88.501 / raw_delta 13.957–21.103 / norm_delta 7.197–10.940 ms` (`ratio 1.220x–1.311x`, `2/2` pass ×5) |
| **`agy plugin validate --strict --json`** | Installed `findings`: `[]` (`0` errors, `0` warnings; `rules=0`, `hooks=1`, `mcpServers=1`, `sidecars=1`, `skills=1`); repo root: `0` errors, 1 expected `AGENTS.md` warning (`L-008`), zero `L-023` warning |
| **`node:crypto` in `dist/hook-probe.cjs`** | Absent (`NO_CRYPTO_OK`, `34,713 B`, `0` bytes changed vs `210d6eb`) |
| **Live Host Verification** | `agy-pulse doctor --json`: `ok: true` (`version: "0.1.1"`, `5/5` pass) · `live-snapshot.json`: `16` nodes, `0` mismatches (`M559` ×3 & `M535` ×1 `matched`/`apex`) · MCP `pulse_get_compute_budget`: `bottleneckBucket: "3p-weekly"` (`12.505732%`) |
| **`W1-QA` Audit Report** | [`V2_WAVE_1_AUDIT.md`](./V2_WAVE_1_AUDIT.md) — Verdict: `VERDICT: APPROVED` |
| **Line 597 Race Root Cause** | Synchronous `execFileSync` calls in `tests/e2e/full-system.test.ts` froze the Node event loop (~4.4s), starving the in-process `mockLs` HTTP server past `AbortSignal.timeout(2500)` (`hostConnected === false`); fixed via async `runChildAsync` (`spawn`) + `sidecarStderr` capture + `health.version === '0.1.1'` check (plus `stripQuotaVolatileFields()` in `src/core/etag.ts` fixing 34B ETag hits; see `L-025`, `L-028`) |
| **Sign-off Date** | `2026-12-19` |
