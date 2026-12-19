# Wave 3 Implementation Plan: 5-State Billing Regime & 2027 FinOps Ledger (`WAVE_3_BILLING_FINOPS_PLAN.md`)

> **Wave ID**: `Wave 3` (`v0.3.0` · Proposals `P1.5` & `P2.6`)  
> **Goal**: 5-State Zero-Secret Billing Regime Detector, 2027-01-12 Cache Pricing (`1.25x` write / `0.05x` read, `5m TTL`) & Bust Diagnostics, Strict Apex Overthinking Savings, Local `1 MiB` FinOps Ledger (Zero `node:crypto`), `agy-pulse report` CLI, Adaptive Fuel Bar & `/fleet` Shadow USD Radar  
> **Canonical Blueprint**: [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) (§1.3, §2, §3.3, §4, §5 `RTM-41`–`RTM-46`)  
> **Upstream RFCs**: [`docs/roadmap/architecture-v2-upgrade-design.md`](../roadmap/architecture-v2-upgrade-design.md) (§5) · [`docs/roadmap/ecosystem-analysis-and-proposals.md`](../roadmap/ecosystem-analysis-and-proposals.md) (§2.3, §3.2–§3.3, §5 `P1.5`–`P2.6`)  
> **Companion Ledgers**: [`DECISION_LOG.md`](./DECISION_LOG.md) (`D-001`–`D-014`, reserving `D-015`) · [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md) (`L-001`–`L-040`)  
> **Status**: `[x] Done` *(`VERDICT: APPROVED` — [`V2_WAVE_3_AUDIT.md`](./V2_WAVE_3_AUDIT.md), `w3-vis-v3` Visual QA `PASS`, pending atomic Wave 3 commit)*

---

## 1. Header, Preconditions, Downstream Consumers & RTM Scope

### 1.1 Wave Metadata

| Field | Value |
| :--- | :--- |
| **Wave ID / Version** | `Wave 3` -> **`v0.3.0`** (`package.json`, `plugin.json`, `src/cli/main.ts`, `scripts/preview-ui.mjs`) |
| **Proposals Absorbed** | `P1.5` (5-State Account Billing Regime Adaptation) + `P2.6` (2027 Implicit Cache FinOps Ledger & `agy-pulse report` CLI) |
| **Contract Decision** | **`D-014`** (`[CONTRACT_CHANGE_REQUEST]` reserved in [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) §3.3; appended to [`DECISION_LOG.md`](./DECISION_LOG.md) at Wave 3 kickoff) |
| **Upstream Preconditions** | 1. **Wave 1 (`v0.1.1`, `D-012`)** committed & `V2_WAVE_1_AUDIT.md` = `PASS`: `EffortTier` includes `'minimal'`; `ModelDeprecationInfo` marks `gemini-4-argon` (`2026-12-15` -> `gemini-4-carbon`); `ComputeBudgetAdvice` v2 live with `billingRegime?: string`, `thirdPartyWeeklyRemainingPct`, `bottleneckBucket`, `crossFamilyFallbackSuggested`, `recommendedSubagentModel: 'inherit' \| 'pro' \| 'flash' \| 'flash_lite'`, `recommendedDisplayModel`; `mcp_config.json` server key is `"pulse"` (`L-023`).<br>2. **Wave 2 (`v0.2.0`, `D-013`)** committed & `V2_WAVE_2_AUDIT.md` = `PASS`: `OrchestratorRole`, `TurnTransitionKind`, `OrchestratorTurnMeta`, `OrchestratorSplitSummary`, `PulseUserConfig.stampOnOrchestratorHandoff`, `TimelineTurnItem` orchestrator fields, `BuildTimelineResult.orchestratorSplit`, `agy-pulse statusline`, and `/hud` `PLAN ⇄ EXEC` relay bar + Split Ledger (`data-slot="orchestrator-split"`) live.<br>3. `src/core/timeline-builder.ts` retains `OVERTHINKING_RATIO_THRESHOLD_PCT = 75`, `OVERTHINKING_SHORT_RESPONSE_MAX_TOKENS = 500`, and `isOverthinkingTurn()` untouched. |
| **Downstream Consumers** | **Wave 4 (`v1.0.0`, `D-015`)**: consumes required `ComputeBudgetAdvice.billingRegime: BillingRegimeId`, `QuotaSummaryView.billingRegime`, `TurnFinOpsMetrics`, `FinOpsSummary`, `FleetProjectGroup.{shadowCostUsd,cacheSavedUsd}`, adaptive 5-regime Fuel Bar, Fleet `Quota / Shadow USD` sort toggle, and `finops-ledger.jsonl` paths in `StateDirPaths` directly inside `ui://model-pulse/cockpit.html` & `ui://model-pulse/card.html` via `PulseTransportAdapter`. |
| **Target RTM Rows** | `RTM-41`, `RTM-42`, `RTM-43`, `RTM-44`, `RTM-45`, `RTM-46` *(plus `RTM-56` regression parity on `RTM-01`–`RTM-40`)* |

### 1.2 Mandatory Pre-Read Invariants (`D-001`–`D-014`, `L-001`–`L-024`)

- **Zero-Secret BYOK Boundary (`D-014`, Invariant §1.3 #3)**: `src/core/billing-regime.ts` MUST **NEVER** call `readFileSync` (or `openSync`/`readFile`/`createReadStream`, or parse/log/cache contents) on `~/.config/antigravity/byok-secrets.json`. Only filesystem presence/metadata (`existsSync` / `statSync`) and boolean env emptiness checks (`Boolean(env.GEMINI_API_KEY?.trim())`) are permitted. Enforced by both static AST & runtime spy assertions in `tests/contracts/readonly-guard.test.ts`.
- **Workspace & PAYG Honesty Redlines (`D-014`, Invariant §1.3 #4)**: For `workspace_shared_team`, `workspace_or_gcp_payg`, and `byok_gemini_api`, NO UI panel, Fuel Bar, Fleet card, CLI report, or MCP summary may render consumer `5h / Weekly` reset countdowns or link to `one.google.com/ai/credits` or `/credits`. `byok_gemini_api` MUST display direct API billing, no automatic fallback to plan quota, and third-party Claude unavailability.
- **OpenSSL-Free Hot Paths (`D-004`, `D-009`, `D-010`, `L-020`)**: New `appendFinopsLedgerLine` / `rotateFinopsLedgerIfNeeded` helpers in `src/state/state-dir.ts` MUST contain **zero `node:crypto` imports**; `dist/hook-probe.cjs` stays completely crypto-free and passes sequential calibrated latency gates (`JS <= 8.0ms`, `pairedDelta <= 20.0ms`, `probe <= max(50.0ms, bare+20.0ms)`, `<= 100.0ms`).
- **Zero-Prompt-Body Ledger Privacy (`D-014`)**: `$PULSE_STATE_DIR/finops-ledger.jsonl` (`0o600`, `1 MiB` rotate to `finops-ledger.prev.jsonl`) stores metadata/metrics ONLY — strictly zero prompt text, zero response text, zero code snippets, zero API keys.
- **Overthinking Metric Separation (Empirical Reconciliation)**: Preserve existing `timeline-builder.ts` `isOverthinkingTurn()` (`>= 75%` and `responseOutputTokens <= 500 || tier === 'apex'`) untouched for UI badge continuity. Compute FinOps `isStrictApexOverthinking` and `estimatedHeliumSavingsUsd` strictly as `tier === 'apex' && thinkingRatioPct >= 80 && responseOutputTokens <= 500`.
- **Int64, Cache & Retry Baselines (`L-001`–`L-003`)**: Reuse `toIntToken()`, `computeCacheHitPct()` (`cacheReadTokens / (inputTokens + cacheReadTokens) * 100`), and `computeRetryCount()` (`Math.max(0, len - 1)`); never divide by `inputTokens` alone.
- **Config Compatibility (`D-013` / `D-014`)**: `loadConfig()` MUST backfill `preview2027CachePricing: false` and `pricingOverrides: {}` (alongside Wave 2's `stampOnOrchestratorHandoff: false`) on legacy `v0.1.x` / `v0.2.x` `config.json` files (keeping `version: 1` non-breaking).
- **Narrow `360px` & Theme Contrast (`D-008`, `L-012`, `L-014`, `L-016`)**: Reuse Flexoki tokens and WCAG `>= 4.5:1` `*-ink` pairs, keep `overflow: clip` on `.pulse-progress`, separate `-webkit`/`-moz` `<progress>` rules, wrap truncated pill text in `<span class="pulse-btn-label">`, and preserve `.pulse-fleet-drawer-item .pulse-node-kind { flex: 0 0 auto; max-width: none }`.
- **Mermaid 12.1 Hygiene (`L-024`)**: Zero `&amp;`/`&lt;`/`&gt;` semicolons inside `sequenceDiagram` message bodies.

### 1.3 Upstream Wave 1 & Wave 2 Handoff Interfaces (Synced with Track A)

Consumed strictly as finalized by Track A `[CONTRACT_SYNC]`:
- `src/types/telemetry.ts`: `EffortTier` (incl. `'minimal'`), `ModelDeprecationInfo`, `QuotaBottleneckRef`, `ComputeBudgetAdvice` v2 (`billingRegime?: string` -> narrowed by `W3-A` to required `billingRegime: BillingRegimeId`), `OrchestratorRole`, `TurnTransitionKind`, `OrchestratorTurnMeta`, `OrchestratorSplitSummary`, `PulseUserConfig.stampOnOrchestratorHandoff`, `TimelineTurnItem.{orchestratorRole,transitionKind,plannerModelLabel,executorModelLabel}?`, `TimelineSnapshotResponse.orchestratorSplit?`, `CascadeNodeView.orchestratorMeta?`.
- `src/core/timeline-builder.ts`: `OVERTHINKING_RATIO_THRESHOLD_PCT = 75`, `OVERTHINKING_SHORT_RESPONSE_MAX_TOKENS = 500`, `isOverthinkingTurn()`, `BuildTimelineInput.stepsByCascade?`, `BuildTimelineResult.orchestratorSplit?`.
- `src/ui/hud-view.ts`: Wave 2 DOM hooks preserved intact — `[data-testid="hero-relay-bar"]`, `[data-testid="timeline-role-badge"]`, `<div class="pulse-split-ledger tabular-nums" data-testid="timeline-split-ledger">` with `<div class="pulse-split-ledger-row" data-slot="orchestrator-split">`, `[data-testid="toggle-handoff-stamp"]` / `HudRenderBindings.onToggleHandoffStamp()`, and `formatEffortTag('minimal') => 'MINIMAL'` + `.pulse-deprecation-badge`.
- `scripts/preview-ui.mjs`: Wave 2 adds `'orchestrator'` to `VALID_SCENARIOS`; Wave 3 extends it cleanly.
- Deferred cleanup owned by `W3-A`: `src/core/quota-calculator.ts:374` (`'Argon / Flash'` -> `'Helium / Flash'`) and `src/core/fleet-builder.ts:101` (add `Neon|Helium` & `minimal: '(Min)'`).

---

## 2. Billing Regime & 2027 FinOps Architecture

### 2.1 End-to-End Billing & FinOps Data Flow

```mermaid
flowchart TB
    subgraph Signals["Read-Only Inputs (Zero-Secret)"]
        QuotaRpc["RetrieveUserQuotaSummary<br/>(buckets, remainingFraction, remainingAmount, groupId)"]
        UsageRpc["GeneratorMetadata.chatModel.usage<br/>(input, cacheRead, output, thinking, apiProvider)"]
        EnvMeta["Env Boolean Flags Only<br/>(GEMINI_API_KEY?, AGY_ADC_AUTH?)"]
        ByokStat["~/.config/antigravity/byok-secrets.json<br/>(existsSync / statSync ONLY — ZERO readFileSync)"]
        Cfg["$PULSE_STATE_DIR/config.json<br/>(preview2027CachePricing, pricingOverrides)"]
    end

    subgraph Engine["Wave 3 Pure Core (src/core/)"]
        Bill["billing-regime.ts<br/>5-State Detector"]
        Fin["finops-calculator.ts<br/>2026-12 Pricing + 2027 1.25x/0.05x<br/>Bust Diag + Strict Overthinking"]
        QCalc["quota-calculator.ts<br/>+ BillingRegimeView + remainingAmount"]
        TL["timeline-builder.ts<br/>+ turnFinOps (preserves 75% badge)"]
        FL["fleet-builder.ts<br/>+ Project/Burner Shadow USD + FinOpsSummary"]
    end

    subgraph Persist["$PULSE_STATE_DIR (0600, Zero node:crypto)"]
        TE["TelemetryEngine<br/>2048-key LRU dedup (<cid>:<firstStep>)"]
        Ledg["finops-ledger.jsonl (1 MiB max)<br/>-> finops-ledger.prev.jsonl"]
    end

    subgraph Surfaces["Wave 3 Delivery Surfaces"]
        HUD["/hud Adaptive Fuel Bar<br/>+ FinOps Fold + Split Cost Slots"]
        Fleet["/fleet Billing Header<br/>+ Top 5 Quota vs Shadow USD Toggle"]
        Rep["agy-pulse report CLI<br/>5h/24h/7d/30d · text/json/markdown"]
        Mcp["dist/mcp.cjs<br/>ComputeBudgetAdvice.billingRegime"]
    end

    QuotaRpc --> Bill
    EnvMeta --> Bill
    ByokStat --> Bill
    UsageRpc --> Bill
    Bill --> QCalc
    QCalc --> HUD
    QCalc --> Fleet
    QCalc --> Mcp

    UsageRpc --> Fin
    Cfg --> Fin
    Fin --> TL
    Fin --> FL
    TL --> HUD
    FL --> Fleet
    Fin --> TE
    TE -->|"O_APPEND (no prompt body)"| Ledg
    Ledg --> Rep
```

### 2.2 Per-Cycle FinOps Accounting & Ledger Rotation Sequence

```mermaid
sequenceDiagram
    participant LS as ReadOnlyLsClient
    participant TE as TelemetryEngine (Sidecar)
    participant Fin as finops-calculator.ts
    participant Dir as state-dir.ts (zero crypto)
    participant Rep as agy-pulse report CLI

    LS-->>TE: GeneratorMetadata entries + RetrieveUserQuotaSummary
    TE->>Fin: detectBillingRegime (existsSync/statSync only, zero readFileSync)
    TE->>Fin: computeTurnFinOpsMetrics (turn + prevTurnTs + prevCacheRead + config)
    Fin-->>TE: TurnFinOpsMetrics (cachePolicyApplied, shadowCostUsd, cacheBustKind, strictOverthinking)
    loop Each completed turn in chronological order
        TE->>TE: Check 2048-key LRU set for turnKey = cascadeId:firstStepIndex
        alt Unseen turnKey
            TE->>Dir: appendFinopsLedgerLine (mode 0600, single JSON line, no prompt body)
            TE->>Dir: rotateFinopsLedgerIfNeeded (1 MiB -> finops-ledger.prev.jsonl)
        end
    end
    Rep->>Dir: readFinopsLedgerEntries (prev + current, strictly local)
    Rep-->>Rep: Aggregate window, group-by, bust counts, Top 5 Overthinking, Plan vs Exec split
```

---

## 3. Parallel Track Decomposition, Disjoint Ownership & Peer Protocol

### 3.1 Strictly Disjoint `OWNED_WRITE_PATHS` (Matches Blueprint §4.1)

| Track ID | Execution Phase | Role | Owned Write Paths (Strictly Disjoint) | Shared Read-Only Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| **`W3-A`** | Phase 1 (runs first; emits `[CONTRACT_SYNC]` immediately after types lock) | `D-014` Types, `state-dir` Ledger, `billing-regime`, `finops-calculator`, `quota`/`timeline`/`fleet`/`engine`/`mcp` & Guard/MCP Tests | `src/types/telemetry.ts`<br>`src/types/rpc.ts`<br>`src/state/state-dir.ts`<br>`src/state/config-store.ts`<br>`src/core/billing-regime.ts`<br>`src/core/finops-calculator.ts`<br>`src/core/quota-calculator.ts`<br>`src/core/timeline-builder.ts`<br>`src/core/fleet-builder.ts`<br>`src/sidecar/telemetry-engine.ts`<br>`src/mcp/server.ts`<br>`tests/unit/billing-regime.test.ts`<br>`tests/unit/finops-calculator.test.ts`<br>`tests/unit/state-dir.test.ts`<br>`tests/unit/mcp-tools.test.ts`<br>`tests/contracts/readonly-guard.test.ts` | `src/rpc/ls-client.ts`, `src/core/orchestrator-detector.ts`, `src/core/model-catalog.ts` |
| **`W3-B`** | Phase 2 (parallel w/ `W3-C` after `W3-A` sync) | `agy-pulse report` CLI (`P2.6`) & `v0.3.0` Bump | `src/cli/report.ts`<br>`src/cli/main.ts`<br>`package.json`<br>`plugin.json`<br>`tests/unit/cli-report.test.ts`<br>`tests/unit/cli-commands.test.ts` | `src/core/finops-calculator.ts`, `src/state/state-dir.ts`, `src/cli/top-tui.ts` |
| **`W3-C`** | Phase 2 (parallel w/ `W3-B` after `W3-A` sync) | Adaptive Fuel Bar, FinOps Fold, `/fleet` Shadow USD Toggle, `server.ts` Config Allowlist (`H-02`), `styles.css`, Preview Fixtures & E2E | `src/ui/hud-view.ts`<br>`src/ui/fleet-view.ts`<br>`src/ui/state.ts`<br>`src/sidecar/server.ts`<br>`sidecars/pulse_cockpit/styles.css`<br>`scripts/preview-ui.mjs`<br>`tests/e2e/fleet-timeline.test.ts` | `src/types/telemetry.ts`, `src/state/config-store.ts`, `src/core/formatters.ts`, `DESIGN.md` |
| **`W3-BUILD`** | Phase 3 (sequential barrier) | Build Integrator | `dist/hook-probe.cjs`<br>`dist/mcp.cjs`<br>`dist/cli.cjs`<br>`sidecars/pulse_cockpit/dist/server.mjs`<br>`sidecars/pulse_cockpit/dist/ui.js` | Entire repository |
| **`W3-QA`** | Phase 4 (independent referee) | Wave 3 Referee + 5-State Visual & Compliance QA | `docs/plans/V2_WAVE_3_AUDIT.md` | Entire repository (read-only) |

> **Disjointness & Additive Contract Notes**:
> 1. **Disjoint `W3-C` Config-Toggle Wiring (`H-02`)**: `src/sidecar/server.ts`, `src/ui/state.ts`, and `scripts/preview-ui.mjs` belong exclusively to `W3-C` (zero overlap with `W3-A` or `W3-B`; `W3-C` executes in Phase 2 after `W3-A` freezes `config-store.ts`). Reflect `src/sidecar/server.ts` in `W3-C` and `tests/unit/mcp-tools.test.ts` in `W3-A` inside `01_V2_MASTER_UPGRADE_BLUEPRINT.md` §4.1.
> 2. **Additive `D-014` Fields (`M-02`)**: `QuotaBucketView.remainingAmount?`, `FleetTreeSummary.{shadowCostUsd?, cacheSavedUsd?}`, `QuotaBurnerEntry.{shadowCostUsd?, cacheSavedUsd?}`, and `FleetSnapshotResponse.topCostBurners?` are aligned verbatim with `01_V2_MASTER_UPGRADE_BLUEPRINT.md` §3.3 so the `/fleet` **Top 5 Quota vs Shadow USD sort toggle** never recomputes pricing in browser JS and all existing `v0.1`/`v0.2` fixtures remain valid. Confirm inside `D-014` when logging `DECISION_LOG.md`.

### 3.2 Peer Sync Checkpoints (`[CONTRACT_SYNC]`)

1. **`CP-3.0` (Wave 2 Closeout Verification)**: Confirm Wave 2 commit SHA, `V2_WAVE_2_AUDIT.md` `PASS`, and all Wave 2 `data-slot` hooks present before starting `W3-A`.
2. **`CP-3.1` (`W3-A` Contract Freeze -> Unblocks `W3-B` & `W3-C`)**: `W3-A` writes `src/types/telemetry.ts`, `src/types/rpc.ts`, `src/state/state-dir.ts` (`finopsLedger` / `readFinopsLedgerEntries`), `src/core/billing-regime.ts`, and `src/core/finops-calculator.ts`, then broadcasts `[CONTRACT_SYNC]` with exact exported function names and finalized `QuotaBurnerEntry` / `FleetProjectGroup` / `FinOpsSummary` fields.
3. **`CP-3.2` (Parallel Build Barrier — `W3-BUILD`)**: After `W3-A`, `W3-B`, and `W3-C` complete, orchestrator runs `npm run typecheck && npm run build && npm test` (parallel functional + sequential hook benchmark) and checks `! grep -q "node:crypto" dist/hook-probe.cjs`.
4. **`CP-3.3` (`W3-QA` Independent Audit & 5-Regime Visual QA)**: `W3-QA` executes all automated suites, BYOK zero-`readFileSync` spy, Workspace zero-countdown/credits guard, and `W3-V1`–`W3-V6` browser captures across `360×820` & `1024×820` Light/Dark, signing `docs/plans/V2_WAVE_3_AUDIT.md`.

---

## 4. Detailed Backend, Protocol/CLI/MCP & Frontend UI/UX Specifications

### 4.1 Track `W3-A`: Types, Zero-Secret Billing, FinOps Engine, Ledger & Sidecar/MCP Wiring

#### A. `src/types/rpc.ts` & `src/types/telemetry.ts` (`D-014`)

- **`src/types/rpc.ts`**: Add optional count-metered field on `QuotaBucketRaw`:
  ```ts
  export interface QuotaBucketRaw {
    bucketId?: string;
    displayName?: string;
    window?: string;
    remainingFraction?: number;
    remainingAmount?: number | string; // [NEW W3] CLI v1.5.29 count-metered / trial bucket
    resetTime?: string | null;
  }
  ```
- **`src/types/telemetry.ts`**:
  ```ts
  export type BillingRegimeId =
    | 'consumer_metered'
    | 'byok_gemini_api'
    | 'workspace_shared_team'
    | 'workspace_or_gcp_payg'
    | 'count_metered_or_trial';

  export interface BillingRegimeView {
    regime: BillingRegimeId;
    label: string;                   // e.g. 'Gemini Teams Quota（共享配额）'
    showConsumerCountdowns: boolean; // MUST be false for team/payg/byok
    showCreditsUpsell: boolean;      // MUST be false for workspace/payg/byok
    thirdPartyAvailable: boolean;    // false for byok_gemini_api
    noQuotaFallbackWarning: boolean; // true for byok_gemini_api
    reason: string;
  }

  export interface ModelPricingEntry {
    modelKey: string;
    inputUsdPer1M: number;
    outputUsdPer1M: number;          // includes thinkingOutputTokens
    cacheReadMultiplier: number;     // 0.05 for Gemini 4 (95% discount); 0.10 for Claude
    cacheWriteMultiplier: number;    // 1.0 pre-2027-01-12; 1.25 from 2027-01-12 UTC
    minCacheTtlMs: number;           // 300_000 (5 min guaranteed TTL)
    pricingEstimated?: boolean;      // true for 3P public list estimates
  }

  export type CacheBustKind = 'none' | 'ttl_cold_rewrite' | 'prefix_mutation_bust';

  export interface TurnFinOpsMetrics {
    modelKey: string;
    cachePolicyApplied: 'legacy' | '2027-01-12';
    writeCostUsd: number;
    readCostUsd: number;
    outputCostUsd: number;
    shadowCostUsd: number;
    cacheSavedUsd: number;           // may be negative under 1.25x cold-write premium
    interTurnGapMs: number | null;
    cacheBustKind: CacheBustKind;
    isStrictApexOverthinking: boolean; // tier==='apex' && thinkingRatioPct>=80 && responseOutputTokens<=500
    estimatedHeliumSavingsUsd: number;
    pricingEstimated: boolean;
  }

  export interface FinOpsSummary {
    windowLabel: string;
    cachePolicy: 'auto' | 'legacy' | '2027-01-12';
    totalShadowCostUsd: number;
    totalCacheSavedUsd: number;
    avgCacheHitPct: number;
    ttlColdRewriteCount: number;
    prefixMutationBustCount: number;
    overthinkingTurnCount: number;
    estimatedHeliumSavingsUsd: number;
    plannerShadowCostUsd: number;
    executorShadowCostUsd: number;
    hasEstimatedPricing: boolean;
  }

  export interface FinOpsLedgerEntry {
    turnKey: string;                 // '<cascadeId>:<firstStepIndex>' dedup key
    ts: string;
    cascadeId: string;
    projectKey: string;
    projectName: string;
    modelKey: string;
    orchestratorRole: OrchestratorRole;
    inputTokens: number;
    cacheReadTokens: number;
    outputTokens: number;
    thinkingOutputTokens: number;
    responseOutputTokens: number;
    interTurnGapMs: number | null;
    cacheBustKind: CacheBustKind;
    shadowCostUsd: number;
    cacheSavedUsd: number;
    isStrictApexOverthinking: boolean;
    estimatedHeliumSavingsUsd: number;
    cachePolicyApplied: 'legacy' | '2027-01-12';
    pricingEstimated: boolean;
  }

  // Additive fields on existing interfaces:
  // QuotaBucketView.remainingAmount?: number | null;
  // QuotaSummaryView.billingRegime?: BillingRegimeView;
  // PulseUserConfig.preview2027CachePricing: boolean; // default false
  // PulseUserConfig.pricingOverrides: Record<string, Partial<ModelPricingEntry>>; // default {}
  // ComputeBudgetAdvice.billingRegime: BillingRegimeId; // narrowed from Wave 1 optional string
  // TimelineTurnItem.turnFinOps?: TurnFinOpsMetrics;
  // FleetTreeSummary.{ shadowCostUsd?: number; cacheSavedUsd?: number };
  // FleetProjectGroup.{ shadowCostUsd?: number; cacheSavedUsd?: number };
  // QuotaBurnerEntry.{ shadowCostUsd?: number; cacheSavedUsd?: number };
  // FleetSnapshotResponse.{ finOpsSummary?: FinOpsSummary; topCostBurners?: QuotaBurnerEntry[] };
  ```
  > Why `topCostBurners?` alongside `topQuotaBurners`? `topQuotaBurners` stays sorted by `consumed5hPct` (100% backward compatible), while `topCostBurners` lets the Fleet UI toggle cleanly between **Top 5 Quota** and **Top 5 Shadow USD** even if the 5 highest-cost sessions differ from the 5 highest-`Δ5h%` sessions!

#### B. `src/core/billing-regime.ts` (New — 5-State Zero-Secret Detector)

```ts
export interface DetectBillingRegimeInput {
  quotaRaw?: RetrieveUserQuotaSummaryResponse | null;
  quotaBuckets?: QuotaBucketView[];
  apiProviders?: string[];
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  /** DI seam for unit tests — production uses fs.existsSync / fs.statSync ONLY. */
  fileExists?: (absPath: string) => boolean;
  fileStat?: (absPath: string) => { size: number; mtimeMs: number } | null;
}

export function getByokSecretsPath(homeDir?: string): string;
export function detectBillingRegime(input: DetectBillingRegimeInput): BillingRegimeView;
```

- **Strict Detection Precedence** (top-down short-circuit):
  1. **`byok_gemini_api`**: `Boolean(env.GEMINI_API_KEY?.trim())` OR any `apiProvider` matching `/gemini[-_ ]?(?:api|direct|byok)/i` OR `hasByokSecretsFile` (`existsSync` / `statSync` on `path.join(homeDir, '.config', 'antigravity', 'byok-secrets.json')` — **zero `readFileSync`, zero JSON parsing!**) **when** standard consumer `5h`/`weekly` quota buckets are absent or un-decremented. Set: `showConsumerCountdowns: false`, `showCreditsUpsell: false`, `thirdPartyAvailable: false`, `noQuotaFallbackWarning: true`, `label: 'BYOK Gemini API Key'`.
  2. **`workspace_or_gcp_payg`**: `Boolean(env.AGY_ADC_AUTH?.trim())` (truthy non-`'0'`/`'false'`) OR group/bucket labels matching `/\b(?:payg|pay[-_ ]?as[-_ ]?you[-_ ]?go|vertex|workspace\s+ai\s+credits)\b/i` without consumer `5h`/`weekly` reset buckets. Set: `showConsumerCountdowns: false`, `showCreditsUpsell: false`, `thirdPartyAvailable: true`, `noQuotaFallbackWarning: false`, `label: 'PAYG 按量计费'`.
  3. **`workspace_shared_team`**: group/bucket `groupId`/`displayName` matching `/\b(?:teams?|business|enterprise|shared[-_ ]?quota)\b/i` and NO consumer `5h`/`weekly` rolling reset buckets. Set: `showConsumerCountdowns: false`, `showCreditsUpsell: false`, `thirdPartyAvailable: true`, `noQuotaFallbackWarning: false`, `label: 'Gemini Teams Quota（共享配额）'`.
  4. **`count_metered_or_trial`**: buckets carry `remainingAmount !== undefined` without `remainingFraction`, OR `quotaBuckets.length === 0`. Set: `showConsumerCountdowns: false`, `showCreditsUpsell: false`, `thirdPartyAvailable: true`, `noQuotaFallbackWarning: false`, `label: remainingAmount !== null ? '${remainingAmount} remaining' : 'Quota info unavailable'`. (Fixes CLI `v1.5.29` false `0.0% 耗尽`!)
  5. **`consumer_metered`**: standard `gemini-5h` / `gemini-weekly` buckets with numeric `remainingFraction`. Set: `showConsumerCountdowns: true`, `showCreditsUpsell: false` (never push unsolicited upsell), `thirdPartyAvailable: true`, `noQuotaFallbackWarning: false`, `label: 'Consumer Plan (5h / Weekly)'`.

#### C. `src/core/finops-calculator.ts` (New — 2027 Cache Pricing, Bust Diagnostics & Helium Savings)

- **Effective Cutoff Constant**: `export const CACHE_POLICY_2027_EFFECTIVE_MS = Date.parse('2027-01-12T00:00:00Z');`
- **Guaranteed TTL**: `export const MIN_CACHE_TTL_MS = 300_000;` (`5 min`)
- **Bust Thresholds**: `CACHE_BUST_DROP_RATIO = 0.50` (`> 50%` drop vs previous turn's `cacheReadTokens`) AND `CACHE_BUST_MIN_INPUT_TOKENS = 8_000` (uncached `inputTokens > 8_000`).
- **Strict Overthinking Thresholds**: `STRICT_APEX_THINKING_RATIO_PCT = 80` AND `STRICT_APEX_MAX_RESPONSE_TOKENS = 500` AND `tier === 'apex'`.
- **Built-In Versioned Baseline Pricing Table (USD / 1M Tokens, 2026-12)**:

  | `modelKey` (canonical) | Input USD / 1M | Output USD / 1M *(incl. thinking)* | `cacheReadMultiplier` | `cacheWriteMultiplier` *(base -> 2027)* | `pricingEstimated` |
  | :--- | ---: | ---: | ---: | :--- | :--- |
  | `gemini-4-carbon` | `4.00` | `20.00` | `0.05` (`$0.20`) | `1.0` -> `1.25` | `false` |
  | `gemini-4-argon` *(redirect -> Carbon)* | `4.00` | `20.00` | `0.05` (`$0.20`) | `1.0` -> `1.25` | `false` |
  | `gemini-4-neon` | `3.00` | `15.00` | `0.05` (`$0.15`) | `1.0` -> `1.25` | `false` |
  | `gemini-helium` | `1.50` | `7.50` | `0.05` (`$0.075`) | `1.0` -> `1.25` | `false` |
  | `gemini-4-hydrogen` | `1.50` | `7.50` | `0.05` (`$0.075`) | `1.0` -> `1.25` | `false` |
  | `gemini-3.5-flash-lite` / `gemini-3.1-flash-lite` | `0.25` | `1.50` | `0.05` (`$0.0125`) | `1.0` -> `1.25` | `true` *(baseline estimate)* |
  | `claude-opus-5-5` | `15.00` | `75.00` | `0.10` (`$1.50`) | `1.0` -> `1.25` | `true` *(public list est.)* |
  | `claude-sonnet-5-5` | `3.00` | `15.00` | `0.10` (`$0.30`) | `1.0` -> `1.25` | `true` *(public list est.)* |

  > Normalize lookup keys via canonical regex (`gemini-4-argon` -> Carbon rates; `gemini-4-helium` / `gemini-helium` -> `gemini-helium`; unknown model -> safe fallback to `gemini-helium` rate with `pricingEstimated: true`). Apply `config.pricingOverrides[modelKey]` field-by-field safely after finite non-negative validation.

- **Exported Pure Functions**:
  ```ts
  export function resolveEffectiveCachePolicy(
    tsMs: number,
    policyMode: 'auto' | 'legacy' | '2027-01-12',
    preview2027CachePricing?: boolean
  ): 'legacy' | '2027-01-12';

  export function resolveModelPricing(
    rawModel: string,
    overrides?: Record<string, Partial<ModelPricingEntry>>
  ): ModelPricingEntry;

  export function computeTurnFinOpsMetrics(input: {
    responseModel: string;
    modelDisplayName?: string;
    tier: ModelTier;
    inputTokens: number;
    cacheReadTokens: number;
    outputTokens: number;
    thinkingOutputTokens: number;
    responseOutputTokens: number;
    thinkingRatioPct: number;
    tsMs: number | null;
    prevTurnTsMs: number | null;
    prevTurnCacheReadTokens: number | null;
    policyMode?: 'auto' | 'legacy' | '2027-01-12';
    preview2027CachePricing?: boolean;
    pricingOverrides?: Record<string, Partial<ModelPricingEntry>>;
  }): TurnFinOpsMetrics;

  export function aggregateFinOpsSummary(
    entries: Array<Pick<FinOpsLedgerEntry,
      'inputTokens' | 'cacheReadTokens' | 'cacheBustKind' | 'shadowCostUsd' |
      'cacheSavedUsd' | 'isStrictApexOverthinking' | 'estimatedHeliumSavingsUsd' |
      'orchestratorRole' | 'pricingEstimated'
    >>,
    windowLabel: string,
    cachePolicy: 'auto' | 'legacy' | '2027-01-12'
  ): FinOpsSummary;
  ```
- **Exact Formulas**:
  - `effectiveWriteMult = cachePolicyApplied === '2027-01-12' ? 1.25 : 1.0`
  - `writeCostUsd = (inputTokens / 1e6) * pricing.inputUsdPer1M * effectiveWriteMult`
  - `readCostUsd = (cacheReadTokens / 1e6) * pricing.inputUsdPer1M * pricing.cacheReadMultiplier`
  - `outputCostUsd = (outputTokens / 1e6) * pricing.outputUsdPer1M`
  - `shadowCostUsd = writeCostUsd + readCostUsd + outputCostUsd`
  - `noCacheBaselineUsd = ((inputTokens + cacheReadTokens) / 1e6) * pricing.inputUsdPer1M`
  - `cacheSavedUsd = noCacheBaselineUsd - (writeCostUsd + readCostUsd)` *(intentionally allowed `< 0` under `1.25x` cold write!)*
  - `interTurnGapMs`: `tsMs !== null && prevTurnTsMs !== null && tsMs >= prevTurnTsMs ? tsMs - prevTurnTsMs : null`
  - `cacheBustKind`: when `prevTurnCacheReadTokens !== null && prevTurnCacheReadTokens > 0 && cacheReadTokens < prevTurnCacheReadTokens * 0.5 && inputTokens > 8_000`: if `interTurnGapMs !== null && interTurnGapMs > 300_000` -> `'ttl_cold_rewrite'`; else -> `'prefix_mutation_bust'`; otherwise `'none'`.
  - `isStrictApexOverthinking = tier === 'apex' && thinkingRatioPct >= 80 && responseOutputTokens <= 500 && outputTokens > 0`.
  - `estimatedHeliumSavingsUsd`: when `isStrictApexOverthinking`, `Math.max(0, shadowCostUsd - heliumEquivalentShadowCostUsd)`; else `0`.

#### D. `src/state/state-dir.ts` & `src/state/config-store.ts`

- **`src/state/state-dir.ts` (ZERO `node:crypto` imports!)**:
  - `export const FINOPS_LEDGER_MAX_BYTES = 1024 * 1024;` (`1 MiB`)
  - Add `finopsLedger` (`<stateDir>/finops-ledger.jsonl`) and `finopsLedgerPrev` (`<stateDir>/finops-ledger.prev.jsonl`) to `StateDirPaths` & `getStatePaths()`.
  - Export:
    - `appendFinopsLedgerLine(entry: FinOpsLedgerEntry, overrideDir?: string): string` (single-line `O_APPEND` via `appendFileSync`, `mode: 0o600`, `tryChmod` on POSIX).
    - `rotateFinopsLedgerIfNeeded(overrideDir?: string, maxBytes = FINOPS_LEDGER_MAX_BYTES): { rotated: boolean; prevPath?: string; sizeBytes: number }` (renames `finops-ledger.jsonl` -> `finops-ledger.prev.jsonl` when `sizeBytes > maxBytes`).
    - `readFinopsLedgerEntries(overrideDir?: string): FinOpsLedgerEntry[]` (reads `prev` then `current`, skipping malformed/partial lines gracefully, returning chronological order).
  - **Test update**: `tests/unit/state-dir.test.ts` updates `Object.keys(paths).sort()` assertion + adds `1 MiB` rotation, `0o600` mode, malformed-line skip, and zero-`node:crypto` assertions.
- **`src/state/config-store.ts`**:
  - Add to `DEFAULT_PULSE_USER_CONFIG`: `preview2027CachePricing: false`, `pricingOverrides: {}`.
  - Validate strictly in `validateConfigPatch`:
    - `preview2027CachePricing`: boolean only.
    - `pricingOverrides`: plain record; keys strip `__proto__`/`constructor`/`prototype` and match safe model key regex `/^[a-z0-9._-]{1,64}$/i`; values allow ONLY finite non-negative numbers on `inputUsdPer1M`, `outputUsdPer1M`, `cacheReadMultiplier` (`0..10`), `cacheWriteMultiplier` (`0..10`), `minCacheTtlMs` (`0..86_400_000`), and boolean `pricingEstimated`.
  - Backfill defaults in `loadConfig()` for pre-Wave-3 `config.json` files.

#### E. Core & Runtime Integrations (`quota-calculator`, `timeline-builder`, `fleet-builder`, `telemetry-engine`, `mcp/server`)

- **`src/core/quota-calculator.ts`**:
  - Parse `remainingAmount` in `toBucketView()` (finite non-negative number -> `QuotaBucketView.remainingAmount`).
  - Call `detectBillingRegime()` inside `normalizeQuotaSummary()` (accepting optional `billingInput?`) and attach `quota.billingRegime`.
  - Update line 374 stale string `'建议将探索类子代理切换为 Argon / Flash'` -> `'建议将探索类子代理切换为 Helium / Flash'`.
- **`src/core/timeline-builder.ts`**:
  - Keep `OVERTHINKING_RATIO_THRESHOLD_PCT = 75`, `OVERTHINKING_SHORT_RESPONSE_MAX_TOKENS = 500`, and `isOverthinkingTurn()` **unchanged**.
  - Add optional `preview2027CachePricing?`, `pricingOverrides?`, `cachePolicy?` to `BuildTimelineInput`.
  - In chronological pass (tracking `prevTurnTsMsByCascade` & `prevTurnCacheReadByCascade`), attach `turnFinOps?: TurnFinOpsMetrics` to each turn **without altering Wave 2's `orchestratorRole` / `transitionKind` / `orchestratorSplit`**.
- **`src/core/fleet-builder.ts`**:
  - Update `compactModelLabel` line 101 to include `Neon|Helium` and `EFFORT_SHORT_MAP` to include `minimal: '(Min)'`.
  - Aggregate per-tree, per-project, and per-burner `shadowCostUsd` & `cacheSavedUsd` (from optional `turnFinOpsByCascade` / `ledgerEntries` or live `generatorMetadataByCascade` passed via `BuildFleetInput`).
  - Populate `topCostBurners` (Top 5 sorted by `shadowCostUsd` desc) and `finOpsSummary` (`windowLabel: '5h Window'`).
- **`src/sidecar/telemetry-engine.ts`**:
  - Maintain `ledgerDedupKeys: string[]` + `ledgerDedupSet: Set<string>` (max **`2048`** FIFO/LRU keys, hydrated on startup from tail of `finops-ledger.prev.jsonl` + `finops-ledger.jsonl`).
  - On each refresh cycle when `generatorMetadataByCascade` updates, compute `TurnFinOpsMetrics` chronologically per cascade, append unseen `<cascadeId>:<firstStepIndex>` `FinOpsLedgerEntry` rows (**zero prompt/response/code bodies**), and call `rotateFinopsLedgerIfNeeded()`.
  - Pass `billingRegime` input + `generatorMetadataByCascade` + `config.{preview2027CachePricing,pricingOverrides}` into `normalizeQuotaSummary`, `buildTimelineTurns`, and `buildFleetSnapshot`.
- **`src/mcp/server.ts`**:
  - Populate **required** `ComputeBudgetAdvice.billingRegime: BillingRegimeId` (narrowed from Wave 1 optional `string`).
  - Include BYOK/Workspace-honest warnings (e.g. `byok_gemini_api`: warn direct API billing & Claude unavailable; `workspace_shared_team` / `workspace_or_gcp_payg`: omit consumer reset countdown text!).

---

### 4.2 Track `W3-B`: `agy-pulse report` CLI (`src/cli/report.ts`) & `v0.3.0` Version Bump

- **CLI Command Interface**:
  ```bash
  agy-pulse report [--window <5h|24h|7d|30d>] [--group-by <project|model|cascade|day>] [--format <text|json|markdown>] [--cache-policy <auto|legacy|2027-01-12>] [--state-dir <path>] [--help]
  ```
- **Defaults**: `--window 24h`, `--group-by project`, `--format text`, `--cache-policy auto`.
- **Execution**:
  - Reads `finops-ledger.prev.jsonl` + `finops-ledger.jsonl` via `readFinopsLedgerEntries()` strictly locally (zero network I/O).
  - Re-prices each entry cleanly under `--cache-policy` (`auto` uses entry timestamp vs `2027-01-12T00:00:00Z` and `config.preview2027CachePricing`; `legacy` forces `1.0x` write; `2027-01-12` forces `1.25x` write — enabling instant "what-if 2027 billing impact" simulations!).
  - Outputs 5 core sections (in `text`, `markdown`, and structured `json` `schemaVersion: 1`):
    1. **Headline Summary**: Total Shadow USD, Avg Cache Hit %, Net Cache Saved USD *(explicitly annotates negative cold-write premium when `< 0`)*, Estimated-Pricing Disclaimer if `hasEstimatedPricing === true`.
    2. **Grouped Breakdown (`project | model | cascade | day`)**: Turns, Total In/Out Tokens, Cache Hit %, Shadow USD, Net Saved USD.
    3. **Cache Bust Diagnostics**: `ttl_cold_rewrite` (`> 5m` idle) count vs `prefix_mutation_bust` (`<= 5m` prefix/tool change) count + actionable hints.
    4. **Top 5 Overthinking Sessions (`tier === 'apex' && >= 80% && <= 500`)**: Cascade title/ID, count, `estimatedHeliumSavingsUsd`.
    5. **Orchestrator `Planner vs Executor` Cost Split**: Planner Shadow USD & share % vs Executor Shadow USD & share %.
  - Uses `codePointDisplayWidth` / `displayWidth` (`L-018`) from `src/cli/top-tui.ts` for CJK-aligned `text` tables.
  - Empty ledger returns cleanly (`exit 0`) with a clear diagnostic message (zero crash).
  - Invalid flag value returns `exit 2` with help text.
- **Version Bump (`0.3.0`)**:
  - `src/cli/main.ts`: `CLI_VERSION = '0.3.0'`, register `command === 'report'`, update `getMainHelpText()`.
  - `package.json` & `plugin.json`: `"version": "0.3.0"`.
  - Update `tests/unit/cli-commands.test.ts` (`'antigravity-pulse v0.3.0'`, `report` dispatch).

---

### 4.3 Track `W3-C`: Complete Frontend UI/UX Specification (`hud-view.ts`, `fleet-view.ts`, `state.ts`, `styles.css`, `preview-ui.mjs`)

#### A. 5-Regime Adaptive Fuel Bar & Compliance Guardrails (`[data-testid="fuel-bar"]` & `[data-testid="fleet-fuel-bar"]`)

| `BillingRegimeId` | Fuel Bar Primary Line (Left) | Secondary Line (Right / Line 2) | Badge & Notice (`[data-testid="billing-notice-banner"]`) | Hard Redline |
| :--- | :--- | :--- | :--- | :--- |
| **`consumer_metered`** | `Gemini 5h: 86.0% (3h 05m) · W: 40.8%` | `3P 5h: 100% · 本树 -1.68%` *(or `3P Wk: 12.5%!` alert if low)* | None | Existing 8-decimal precision & countdowns |
| **`byok_gemini_api`** | `<span class="pulse-billing-badge" data-regime="byok_gemini_api">BYOK</span> API Key · 本树 $0.42` | `Cache 91.2% · ⚠ 无计划回退` | Banner in Quota tab & Overview: `"直接按 API Key 计费 · 不扣减计划配额 · 无自动回退至计划配额 · 第三方 Claude 不可用"` | **Zero `5h/Weekly` countdowns · Zero `credits` links** |
| **`workspace_shared_team`** | `<span class="pulse-billing-badge" data-regime="workspace_shared_team">Teams</span> Gemini Teams Quota（共享配额）` | `本树 $0.42 / 248k tok` | Subtitle inside Quota tab: `"Google Workspace 共享配额池（无消费级 5h/Weekly 重置计时）"` | **ZERO `5h/Weekly` countdowns · ZERO `one.google.com/ai/credits` or `/credits`** |
| **`workspace_or_gcp_payg`** | `<span class="pulse-billing-badge" data-regime="workspace_or_gcp_payg">PAYG</span> 按量计费 · 本树预估 $0.42` | `Cache 91.2% · 2027 1.25x` *(when active)* | Banner inside Quota tab: `"PAYG / Vertex 按 Token 实耗计费（估算 Shadow USD，非账单）"` | **ZERO `5h/Weekly` countdowns · ZERO `one.google.com/ai/credits` or `/credits`** |
| **`count_metered_or_trial`** | `<span class="pulse-billing-badge" data-regime="count_metered_or_trial">Trial</span> <N> remaining` *(or `Quota info unavailable`)* | `按 Token 追踪 · 本树 48.2k tok` | Neutral note: `"计数型/试用配额 — 不折算为 0.0% 耗尽"` | **Never display red `0.0%` depleted alarm when fraction is null** |

> In `/hud` **Quota tab** (`#pulse-panel-quota`) and `/fleet` **Global Quota** section (`[data-testid="fleet-quota"]`): when `billingRegime.showConsumerCountdowns === false`, replace the 4 `5h / Weekly` countdown bucket cards with a clean **Billing Regime Status Card** (`data-testid="billing-notice-banner"`) showing the regime label, policy note, token/shadow USD totals, and (for `count_metered_or_trial`) count-based remaining amounts.

#### B. Compact FinOps Fold Summary in `/hud` (`[data-testid="hud-finops-summary"]`) & Split Ledger Cost Slots

1. **Inside `/hud` Quota Tab** (and optionally compact summary chip above `#pulse-panel-timeline` list):
   ```html
   <details class="pulse-finops-fold" data-testid="hud-finops-summary">
     <summary class="pulse-finops-summary-head tabular-nums">
       <span class="pulse-btn-label">FinOps 精算 · Shadow $0.42 · Cache 省 $0.31</span>
       <span class="pulse-pill pulse-tier-orchestrator" data-tier="orchestrator">2027 1.25x</span> <!-- only if active -->
     </summary>
     <div class="pulse-finops-fold-body tabular-nums">
       <!-- 2x2 metric grid: Shadow USD | Net Cache Saved (red ink if < 0!) | TTL Cold Rewrite | Prefix Bust -->
       <!-- Strict Apex Overthinking row: count + Helium 预计省 $X.XX -->
       <!-- Estimated-pricing disclaimer footnote if hasEstimatedPricing === true -->
       <!-- Preview 2027 1.25x Toggle button: data-action="toggle-2027-pricing" aria-pressed="true|false" -->
     </div>
   </details>
   ```
   - Closed by default (`open` omitted) so `360px` density stays crisp and calm.
   - Negative `cacheSavedUsd` renders in `--pulse-tier-alert-ink` with explicit `-$0.14 (冷写溢价)` label (WCAG 1.4.1 non-color cue!).
2. **Inside Wave 2 Timeline Split Ledger (`data-slot="orchestrator-split"`)**:
   - Append two compact cost spans right alongside Wave 2's turn/time split (zero structural overwrite of Wave 2 markup):
     - `<span data-slot="split-cost-planner"> · $0.18</span>`
     - `<span data-slot="split-cost-executor"> · $0.24</span>`
3. **Per-Turn FinOps Micro-Chip (`data-slot="finops-turn-summary"`)**:
   - Append subtle cost/bust line in `.pulse-timeline-meta-row`: `Shadow $0.08`, plus alert pill ONLY on bust:
     - `ttl_cold_rewrite`: `<span class="pulse-pill pulse-tier-orchestrator" data-testid="turn-cache-bust" data-bust="ttl_cold_rewrite">⏱ TTL 冷重写</span>`
     - `prefix_mutation_bust`: `<span class="pulse-pill pulse-tier-alert" data-testid="turn-cache-bust" data-bust="prefix_mutation_bust">⚠ 前缀失效</span>`

#### C. `/fleet` Billing Regime Header & Top 5 `Quota` vs `Shadow USD` Sort Toggle

- **`[data-testid="fleet-headline"]`**: Append `.pulse-billing-badge` pill when `quota.billingRegime` is non-consumer (e.g., `Teams`, `BYOK`, `PAYG`, `Trial`).
- **Top 5 Burners Header (`[data-testid="fleet-burners"]`)**:
  ```html
  <div class="pulse-section-head">
    <h2 class="pulse-section-title">Top 5 Burners</h2>
    <div class="pulse-fleet-sort-group" role="group" aria-label="Burner sort mode" data-testid="fleet-burners-sort">
      <button type="button" class="pulse-btn-compact" data-action="set-fleet-burner-sort" data-sort="quota" aria-pressed="true">ΔQuota%</button>
      <button type="button" class="pulse-btn-compact" data-action="set-fleet-burner-sort" data-sort="usd" aria-pressed="false">Shadow USD</button>
    </div>
  </div>
  ```
  - Auto-default to `'usd'` when `billingRegime.showConsumerCountdowns === false` (so Workspace/PAYG/BYOK teams see dollar impact immediately!), while allowing manual toggle to `'quota'` / `'usd'` via local `FleetUiLocalState.burnerSortMode: 'quota' | 'usd'` (in `src/ui/state.ts`).
  - Each burner row shows `~$X.XX` (with `est.` cue when `hasEstimatedPricing`) alongside `ΔQuota%` (hidden/replaced with `N/A` when `showConsumerCountdowns === false`).
  - Project group headers render compact `$X.XX` shadow cost pill when `project.shadowCostUsd > 0`.

#### D. Flexoki Light/Dark CSS Tokens, Breakpoints & States (`sidecars/pulse_cockpit/styles.css`)

- **Strict Reuse of Existing Tokens (Zero Hardcoded Hexes)**:
  - `.pulse-billing-badge`: `1px solid var(--pulse-border)`, `background: var(--pulse-surface-alt)`, `color: var(--pulse-fg)`, `font-size: 10px`, `font-weight: 600`, `border-radius: 4px`, `padding: 1px 5px`, `flex: 0 0 auto`. Variants: `[data-regime="byok_gemini_api"]` uses `--pulse-tier-orchestrator` border + `--pulse-tier-orchestrator-ink` text + `--pulse-tier-orchestrator-bg`; `[data-regime="workspace_shared_team"]` & `[data-regime="workspace_or_gcp_payg"]` use `--pulse-tier-workhorse*`; `[data-regime="count_metered_or_trial"]` uses `--pulse-tier-fast*`.
  - `.pulse-finops-fold`: `border: 1px solid var(--pulse-border)`, `border-radius: var(--pulse-radius-md)`, `background: var(--pulse-surface)`, `padding: 6px 8px`. `<summary>` stays single-row with `cursor: pointer`, `:focus-visible` `2px solid var(--pulse-accent)`, and `<span class="pulse-btn-label">` ellipsis.
  - `.pulse-finops-grid`: `display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;`.
  - `.pulse-cost-negative`: `color: var(--pulse-tier-alert-ink); font-weight: 600;`.
  - `.pulse-fleet-sort-group`: `display: inline-flex; gap: 4px; flex: 0 0 auto;`.
- **Breakpoints**:
  - `360px` (`<= 420px`): Fuel Bar keeps 2 compact lines (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap`), `.pulse-billing-badge` stays `flex: 0 0 auto`, FinOps grid remains crisp `2×2`, Top 5 burner sort pills wrap cleanly without clipping (`scrollWidth === clientWidth`).
  - `1024px` (`>= 640px`): Fleet grid expands to 2-column (`1.35fr` projects / `1fr` burners+quota); project Shadow USD badges and `Top 5` toggle sit cleanly on one header row.
- **Accessibility**: `forced-colors: active` rules cover `.pulse-finops-fold`, `.pulse-billing-badge`, and `.pulse-fleet-sort-group button[aria-pressed="true"]` (`Highlight` border); all negative savings and bust kinds pair color with text glyphs (`⏱`, `⚠`, `-`).
- **States**: Loading (`"正在读取计费态与精算数据…"`), Empty (`"当前窗口暂无已落账调用"`), Estimated Pricing (`"* Claude / 3P 按公开列表价估算，非实际账单"`), Negative Cold-Write (`"-$X.XX 冷写溢价"`).

#### E. `src/sidecar/server.ts`, `src/ui/state.ts` & `scripts/preview-ui.mjs` Wave 3 Wiring (`H-02`, `L-04`)

- **`src/sidecar/server.ts` (owned exclusively by `W3-C`)**:
  - Add `'preview2027CachePricing'` to `allowedPostKeys` (lines 68–74, alongside Wave 2's `'stampOnOrchestratorHandoff'`) so `POST /api/config` accepts the `/hud` **Preview 2027 1.25x** toggle instead of returning HTTP `400`.
  - Bump `/api/health` `version` (line 162) to `'0.3.0'` in lockstep with `package.json`, `plugin.json`, and `src/cli/main.ts`.
- **`src/ui/state.ts` (owned exclusively by `W3-C`)**:
  - Widen `applyConfigPatch` `Pick<PulseUserConfig, ...>` (line 586) to include `'preview2027CachePricing'` (preserving Wave 2's `'stampOnOrchestratorHandoff'`), and wire `onToggle2027Pricing()` -> `applyConfigPatch({ preview2027CachePricing: !current })`.
  - Add `burnerSortMode: 'quota' | 'usd'` to `FleetUiLocalState`.
- **`scripts/preview-ui.mjs` Wave 3 Fixtures**:
  - Add `preview2027CachePricing: false` to `previewConfig` and extend `POST /api/config` handler (lines 1576–1622) to validate and persist boolean `preview2027CachePricing` (alongside Wave 2's `stampOnOrchestratorHandoff`).
  - Extend `VALID_SCENARIOS` with canonical hyphenated IDs **and** underscore alias normalization inside `resolveScenario()` / `resolveRequestScenario()`:
    - `'byok'` — BYOK Gemini API Key (`byok_gemini_api`, Claude unavailable warning, no auto-fallback notice, zero consumer countdowns)
    - `'workspace-team'` *(alias `'workspace_team'`)* — Workspace Teams (`workspace_shared_team`, zero `5h/Weekly` countdowns, zero `one.google.com/ai/credits`)
    - `'payg'` — Vertex/Workspace PAYG (`workspace_or_gcp_payg`, estimated Shadow USD)
    - `'count-trial'` *(alias `'count_trial'`)* — Trial / count-metered (`remainingAmount: 42`, zero false `0.0%` depleted alarm)
    - `'finops-cache-bust'` *(alias `'finops_2027'`)* — `preview2027CachePricing: true` (`1.25x` cold write yielding negative `cacheSavedUsd`), 1 `ttl_cold_rewrite` (`6m 20s` gap) + 1 `prefix_mutation_bust` (`45s` gap), 1 strict apex Overthinking turn (`84%` thinking, `310` output tokens, `estimatedHeliumSavingsUsd`), Fleet Top 5 ranking diverges between `ΔQuota%` and `Shadow USD`!
  - Bump `/api/health` preview version (line 1562) to `'0.3.0'`.

---

## 5. Visual QA Matrix (`W3-QA`), Test Plan & Verification Commands

### 5.1 Multi-Viewport Light/Dark Visual QA Matrix

| Check ID | Viewport | Polarity | Scenario | Assertions |
| :--- | :--- | :--- | :--- | :--- |
| **W3-V1** | `360×820` | Light & Dark | `byok` (`/hud` & `/fleet`) | `BYOK` badge crisp, direct-API & no-auto-fallback notice visible, **zero** consumer countdowns or `credits` links, `scrollWidth === clientWidth`. |
| **W3-V2** | `360×820` | Light & Dark | `workspace-team` (`/hud`) | `Gemini Teams Quota（共享配额）` visible, **zero** `5h/Weekly` reset text, **zero** `one.google.com/ai/credits` / `/credits`, `>= 4.5:1` contrast. |
| **W3-V3** | `1024×820` | Light & Dark | `workspace-team` (`/fleet`) | Auto-defaults to `Shadow USD` sort; clean 2-col layout; project Shadow USD pills legible; zero clipping. |
| **W3-V4** | `360×820` | Light & Dark | `finops-cache-bust` (`/hud`) | Expanding `<details class="pulse-finops-fold">` shows negative cold-write premium (`-$X.XX`), `TTL 冷重写` vs `前缀失效` badges, `Helium` savings; Timeline Split Ledger displays cost slots cleanly. |
| **W3-V5** | `1024×820` | Light & Dark | `finops-cache-bust` (`/fleet`) | Toggling `ΔQuota%` <-> `Shadow USD` genuinely reorders the Top 5 list cleanly; `est.` disclaimer visible for Claude 5.5. |
| **W3-V6** | `360×820` | Light | `count-trial` (`/hud`) | Displays `42 remaining` cleanly with **zero** red `0.0%` depleted alarm. |

### 5.2 New & Updated Automated Tests

1. **`tests/unit/billing-regime.test.ts` (New — `W3-A`)**: All 5 regimes + precedence conflicts (e.g., `GEMINI_API_KEY` + consumer buckets vs no buckets; `AGY_ADC_AUTH=false` ignored; `remainingAmount: 42` without `remainingFraction`).
2. **`tests/unit/finops-calculator.test.ts` (New — `W3-A`)**: Pre/post `2027-01-12T00:00:00Z` boundary (`2027-01-11T23:59:59Z` -> `1.0x` vs `2027-01-12T00:00:00Z` -> `1.25x`), negative `cacheSavedUsd` cold-write premium, `pricingOverrides`, `gemini-4-argon` -> Carbon rate, Claude `pricingEstimated: true`, bust boundary (`300000ms` -> `prefix_mutation_bust` vs `300001ms` -> `ttl_cold_rewrite`, drop `<= 50%` or `inputTokens <= 8000` -> `'none'`), strict apex Overthinking boundary (`79.9%` vs `80.0%`, `500` vs `501` tokens, non-apex -> `false`).
3. **`tests/unit/state-dir.test.ts` (Updated — `W3-A`)**: New `finopsLedger` / `finopsLedgerPrev` keys in `StateDirPaths`, `0o600` mode, `1 MiB` rotation, malformed line skip, zero `node:crypto`.
4. **`tests/contracts/readonly-guard.test.ts` (Updated — `W3-A`)**:
   - **Static AST scan** on `src/core/billing-regime.ts`: bans `readFileSync`, `readFile`, `openSync`, `createReadStream`, and `promises.readFile`.
   - **Runtime `fs` spy test**: invokes `detectBillingRegime()` against a temp `byok-secrets.json` containing a sentinel API key string; asserts `readFileSync` was called **`0` times** and the sentinel never appears in returned view or JSON!
   - **Workspace compliance test**: renders `workspace_shared_team` and `workspace_or_gcp_payg` HTML/text fixtures and asserts zero matches for `/one\.google\.com\/ai\/credits/i`, `/\/credits\b/i`, and `/\d+[hm]\s+\d*m?|Reset:/i` consumer countdowns.
5. **`tests/unit/cli-report.test.ts` (New — `W3-B`)**: `--window 5h|24h|7d|30d`, `--group-by project|model|cascade|day`, `--format text|json|markdown`, `--cache-policy auto|legacy|2027-01-12`, CJK display width alignment (`L-018`), empty ledger `exit 0`, bad flag `exit 2`.
6. **`tests/unit/cli-commands.test.ts` (Updated — `W3-B`)**: `antigravity-pulse v0.3.0`, `report` dispatch.
7. **`tests/unit/mcp-tools.test.ts` (Updated — `W3-A`, `M-02`)**: Asserts required `ComputeBudgetAdvice.billingRegime` across all 5 regimes, BYOK direct-API / Claude-unavailable warnings, and Workspace/PAYG omission of consumer reset countdown text.
8. **`tests/e2e/fleet-timeline.test.ts` (Updated — `W3-C`)**: End-to-end verification of `byok`, `workspace-team`, `finops-cache-bust` scenarios, `POST /api/config` acceptance of `preview2027CachePricing` (`200 OK`, no `400` from `allowedPostKeys`), negative cold-write rendering, Top 5 `Quota` vs `Shadow USD` reorder, and `preview-ui.mjs` alias resolution.

### 5.3 Executable Verification Commands & Pass Criteria

```bash
# 1. TypeScript strict check (0 errors)
npm run typecheck

# 2. Rebuild 5 zero-dep bundles (dist/* & sidecars/pulse_cockpit/dist/*)
npm run build

# 3. Verify zero node:crypto in hook-probe.cjs (D-010, L-020)
! grep -q "node:crypto" dist/hook-probe.cjs

# 4. Run full test suite (parallel functional + sequential calibrated hook benchmark, D-009/D-010)
npm test

# 5. Live CLI report smoke test against empty / fixture state dir
agy-pulse --version
node dist/cli.cjs report --window 7d --group-by model --format markdown --cache-policy 2027-01-12

# 6. Context governance & Mermaid 12.1 strict syntax checks
node scripts/verify-context.mjs --strict-paths
agy-pele check . --strict-mermaid

# 7. Track A plugin validation (repo root: 1 expected AGENTS.md warning; installed: findings: [])
agy plugin validate . --json
npm run install:global
agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json
```

**Pass Criteria (`W3-QA`)**: All commands exit `0`; `0` test failures / `0` skips; `readonly-guard.test.ts` BYOK zero-`readFileSync` & Workspace zero-countdown/credits checks green; `benchmarks--hook-latency.test.cjs` keeps unweakened `D-009`/`D-010` caps; `W3-V1`–`W3-V6` pass with `scrollWidth === clientWidth`, `>= 4.5:1` contrast, and `0` console errors; `V2_WAVE_3_AUDIT.md` signed `PASS`.

---

## 6. Pre-Commit Documentation & Ledger Sync Checklist

- [x] Append approved **`D-014`** entry (5-regime detector, pricing table, `2027-01-12` `1.25x`/`0.05x`, `finops-ledger.jsonl` schema, additive `QuotaBurnerEntry` / `FleetTreeSummary` / `topCostBurners?` refinement, `agy-pulse report`, plus Pre-Build Compliance Addendum) to [`DECISION_LOG.md`](./DECISION_LOG.md). *(Note `W3-F03`: `tests/unit/timeline-fleet.test.ts` 4-line config/version update also tracked in audit.)*
- [x] Append newly discovered Wave 3 pricing / billing / CLI / CSS pitfalls (`L-034`–`L-040`) to [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md).
- [x] Update [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) §6 commit ledger (`Wave 2` SHA `0b34f9c`, `Wave 3` `[x] Done`, test counts, benchmark numbers, and `V2_WAVE_3_AUDIT.md` verdict; Wave 3 SHA updated on commit).
- [x] Verify `git status --short` shows all 5 rebuilt bundles updated cleanly (`NO_CRYPTO_OK`, `6/6` SHA-256 install parity) and zero `.stitch/` / temp artifacts staged.
- [x] Re-run `node scripts/verify-context.mjs --strict-paths` and `agy-pele check . --strict-mermaid` (`0` errors, `0` warnings).

---

## Implementation Results & Audit Sign-off

> *Populated during Wave 3 closeout from independent referee [`V2_WAVE_3_AUDIT.md`](./V2_WAVE_3_AUDIT.md).*

- **Wave 3 Audit Verdict ([`V2_WAVE_3_AUDIT.md`](./V2_WAVE_3_AUDIT.md))**: **`VERDICT: APPROVED`** (`0` Critical / `0` High / `0` Medium; `2` `[LOW]` + `5` `[INFO]`)
- **Commit SHA (`v0.3.0`)**: `pending` *(working tree on top of `0b34f9c` — Wave 2 `v0.2.0`)*
- **Track Completion**: `W3-A [x]` · `W3-B [x]` · `W3-C [x]` · `W3-BUILD [x]` · `W3-QA [x]`
- **Test & Benchmark Counts**: Functional **`155/155`** (`34` suites, `0` fail, `0` skipped, `7778.51ms`) · Sequential Hook Benchmark **`2/2`** (`JS median=0.554ms`, `p95=1.569ms`, `max=4.960ms` | throttled `scale=1.93x`: `bare=67.488ms`, `probe=84.052ms`, `raw_delta=18.018ms`, `norm_delta=9.344ms`, `ratio=1.245x`)
- **Zero-Secret, Crypto-Free & Workspace Guard Verdict**: `PASS` — `src/core/billing-regime.ts` imports `existsSync`/`statSync` only (`0` forbidden `fs` calls); `readonly-guard.test.ts` AST + `require('node:fs')` spy non-vacuous (`existsSync >= 1`, `statSync >= 1`, `readFileSync === 0`, sentinel absent); `0` `node:crypto` refs in `dist/hook-probe.cjs` (`44K`), `dist/cli.cjs` (`278K`), `src/state/state-dir.ts`, `src/cli/report.ts`; `0` `/credits` URLs in `src/`; `embed-card.ts` compliance patch closed in Wave 3.
- **Install, Strict Validation & Live CLI**: `19` files installed atomically (`6/6` SHA-256 `MATCH`); repo root `agy plugin validate . --json`: `0` errors / `rules=0` / 1 expected `AGENTS.md` warn (`L-008`); installed `--strict --json`: `"findings": []`; `agy-pulse --version`: `antigravity-pulse v0.3.0`; `doctor --json`: `ok: true` (`5/5` pass); `agy-pulse report` exact 8-decimal CJK fixture math (`$1.016` / `-$0.102` cold-write premium / `$0.70175` Helium savings / `planner $0.62 vs executor $0.04725`).
- **Visual QA (`w3-vis`, `w3-vis-v2`, `w3-vis-v3`)**: `PASS` — `overflowOk: true`, `allTruncated: []` (`v2`/`v3`), `badAA: 0` (min `5.47:1`; `.pulse-node-kind` fixed to `5.75:1` Light / `5.70:1` Dark), `creditsLinks: 0`, `hasCountdown: false` on BYOK/Teams/Trial, `totalErrors: 0`, `6` PNGs visually inspected.
- **Non-Blocking `[LOW]` / `[INFO]` Audit Notes (`W3-F01`–`W3-F07`)**:
  - `W3-F01` / `W3-F02` `[LOW]`: Two minor `scripts/preview-ui.mjs` model-label cosmetic mismatches (`W3-V3` Burner `#4` `Argon (Medium)` vs `Helium (High)`; `W3-V5` Burner `#1` `Claude Opus 5.5` vs `Gemini 4 Carbon (High)`).
  - `W3-F03` `[INFO]`: `tests/unit/timeline-fleet.test.ts` benign 4-line update (config defaults + `'0.3.0'` health assertion) outside original §3.1 table.
  - `W3-F04` `[INFO]`: `readonly-guard.test.ts:737` asserts JSON scope (`billingRegime`, `advice`); rendered HTML compliance is verified in `fleet-timeline.test.ts` and `mcp-embed-card.test.ts`.
  - `W3-F05` `[INFO]`: `w3-vis` v1 timing race on `ariaPressed`/`splitCostPlanner` superseded by `w3-vis-v2`/`w3-vis-v3` and actual PNGs.
  - `W3-F06` `[INFO]`: `W3-V5` Burner `#3` `312k tok` wraps cleanly to line 2 (zero clipping).
  - `W3-F07` `[INFO]`: `billing-regime.ts:144-148` `remainingAmount: null` guard safe today via `quota-calculator.ts:268`; harden null check in future refactor.
- **Wave 2 `[INFO]` Carry-Forwards Closed**: `.pulse-node-kind` `--pulse-subtle-ink` (`5.75:1`/`5.70:1`), `topology-builder.ts` `orchestratorMeta` + `L-030`, `telemetry-engine.ts:157` `stripQuotaVolatileFields` (`L-028`).
- **Sign-off Date**: `2026-12-19`
