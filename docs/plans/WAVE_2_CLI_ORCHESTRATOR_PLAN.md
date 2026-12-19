# Wave 2 Implementation Plan: `agy-pulse statusline` & `Orchestrator` `PLAN ⇄ EXEC` Relay (`WAVE_2_CLI_ORCHESTRATOR_PLAN.md`)

> **Wave ID**: `Wave 2` (`v0.2.0` — P1 CLI `/statusline` & Dual-Model Relay Observability)  
> **Proposals**: `P1.3` (`agy-pulse statusline` — Antigravity `claude-hud`), `P1.4` (`Orchestrator` Planner ⇄ Executor attribution, Split Ledger & `smart` stamp noise suppression)  
> **Canonical Blueprint**: [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) (`D-013`, `RTM-35`–`RTM-40`, `RTM-56`)  
> **Upstream RFCs**: [`ecosystem-analysis-and-proposals.md`](../roadmap/ecosystem-analysis-and-proposals.md) · [`architecture-v2-upgrade-design.md`](../roadmap/architecture-v2-upgrade-design.md)  
> **Design System**: [`DESIGN.md`](../../DESIGN.md) · [`sidecars/pulse_cockpit/styles.css`](../../sidecars/pulse_cockpit/styles.css)  
> **Companion Ledgers**: [`DECISION_LOG.md`](./DECISION_LOG.md) (`D-001`–`D-013`) · [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md) (`L-001`–`L-033`)  
> **Status**: `[x] Done` *(Round 2 `VERDICT: APPROVED` — [`V2_WAVE_2_AUDIT.md`](./V2_WAVE_2_AUDIT.md), `w2-vis-v3` Visual QA `PASS`, pending atomic Wave 2 commit)*

---

## 1. Header, Preconditions, Downstream Consumers & RTM Scope

### 1.1 Wave Metadata

| Field | Value |
| :--- | :--- |
| **Wave ID / Version** | `Wave 2` · **`v0.2.0`** |
| **Decision Entry** | `D-013` (`[CONTRACT_CHANGE_REQUEST]` to be appended to [`DECISION_LOG.md`](./DECISION_LOG.md) at Wave 2 kickoff) |
| **Upstream Preconditions** | 1. **Wave 1 (`v0.1.1`, `D-012`)** committed on `main` with `V2_WAVE_1_AUDIT.md` verdict `APPROVED` (`M559` Helium `'matched'`, `M532` Neon `'apex'`, `"pulse"` MCP key passing `--strict` with `findings: []`, `5/5` E2E flake check passing).<br>2. [`src/cli/top-tui.ts`](../../src/cli/top-tui.ts) already exports East Asian/Emoji cell-width helpers `codePointDisplayWidth` and `displayWidth` (`L-018`) — Wave 2 reuses them directly with zero duplication.<br>3. Track B (`Wave 3` & `Wave 4`) `[CONTRACT_SYNC]` aligned on all additive Wave 2 hooks in `src/types/telemetry.ts`, `src/core/timeline-builder.ts`, `src/cli/main.ts`, `src/ui/hud-view.ts`, `sidecars/pulse_cockpit/styles.css`, and `scripts/preview-ui.mjs`. |
| **Downstream Consumers** | **Wave 3 (`v0.3.0`, `D-014`)**: extends `TimelineTurnItem` with `turnFinOps?: TurnFinOpsMetrics`, appends `<span data-slot="split-cost-planner">` / `<span data-slot="split-cost-executor">` beside Wave 2's `data-slot="orchestrator-split"` ledger row, adds `FinOpsSummary.plannerShadowCostUsd` / `executorShadowCostUsd` driven by `OrchestratorRole`, and reuses `statusline`/`main.ts` CLI conventions for `agy-pulse report`.<br>**Wave 4 (`v1.0.0`, `D-015`)**: wraps `HudRenderBindings` (including Wave 2's `onToggleHandoffStamp()`) behind `PulseTransportAdapter` so both Sidecar HTTP and SEP-1865 `MCP Apps` (`ui://model-pulse/cockpit.html`) inherit `PLAN ⇄ EXEC` relay bars and Split Ledgers with zero code fork. |
| **Target RTM Rows** | `RTM-35` (`statusline` CLI flags, `25ms` stdin cap, `context_window.used_percentage`), `RTM-36` (`statusline` `≤1ms` Bus overlay, `codePointDisplayWidth`, unconditional `exit 0`), `RTM-37` (`orchestrator-detector.ts` pure attribution & Split Summary), `RTM-38` (`TimelineTurnItem` + `stampOnOrchestratorHandoff: false` smart noise suppression + zero `node:crypto`), `RTM-39` (`/hud` dual-relay Hero bar, `PLAN`/`EXEC` Timeline badges, Split Ledger, toggle, `preview-ui.mjs` `orchestrator` scenario), `RTM-40` (Light/Dark `360×820` & `1024×820` Visual QA + `80`/`120`-col CJK `statusline` captures), `RTM-56` (zero regressions on `RTM-01`–`RTM-34`) |
| **Audit Deliverable** | `docs/plans/V2_WAVE_2_AUDIT.md` (written by independent referee `W2-QA`) |

### 1.2 Mandatory Pre-Read Invariants (`D-001`–`D-012`, `L-001`–`L-024`)

- **OpenSSL-Free Zero-Blocking Hot Paths (`D-004`, `D-009`, `D-010`, `L-020`)**: `dist/hook-probe.cjs` (updated in `W2-A`) and `src/cli/statusline.ts` (added in `W2-B`) MUST contain **zero `node:crypto` imports**, zero network I/O, zero `/proc` scraping, and zero recursive directory scans. Sequential `benchmarks--hook-latency.test.cjs` keeps `JS <= 8.0ms`, `pairedDeltaMedianMs <= 20.0ms`, `probeMedianMs <= Math.max(50.0, bareMedianMs + 20.0)`, and `<= 100.0ms`.
- **Fail-Open Circuit-Breaker Protection**: `agy` CLI `/statusline` polls every `300ms` (`5s` timeout) and auto-disables after `30` consecutive failures; `src/cli/statusline.ts` MUST wrap everything in `try/catch`, enforce a hard `25ms` stdin ceiling, and return **unconditional `exit 0`**.
- **Zero-Token Plugin Hygiene (`D-007`) & Canonical URI (`D-002`)**: No plugin `rules/`; inline turn stamps keep `systemMessage: ""` + `metadata.user_markdown` ending with `[Model Pulse](sidecar://antigravity-pulse/pulse_cockpit/hud)`.
- **CJK Width & Narrow `360px` CSS Guardrails (`L-014`, `L-016`, `L-018`)**:
  - `L-018`: Measure/truncate terminal strings exclusively via `codePointDisplayWidth` & `displayWidth` imported from [`src/cli/top-tui.ts`](../../src/cli/top-tui.ts).
  - `L-014`: Wrap truncated pill/button text in `<span class="pulse-btn-label">`; bind `[data-tier]`/`[data-role]`/`[data-phase]` attributes explicitly.
  - `L-016`: Categorical badges (`.pulse-role-badge`, `.pulse-node-kind`) in wrapping rows MUST use `flex: 0 0 auto; max-width: none;` so `PLAN` / `EXEC` never collapse to `P…` / `E…` at `360px`.
- **Overthinking Threshold Stability (Track B `[CONTRACT_SYNC]`)**: Preserve `OVERTHINKING_RATIO_THRESHOLD_PCT = 75`, `OVERTHINKING_SHORT_RESPONSE_MAX_TOKENS = 500`, and `isOverthinkingTurn()` inside [`src/core/timeline-builder.ts`](../../src/core/timeline-builder.ts) untouched (Wave 3 adds separate `isStrictApexOverthinking` inside `finops-calculator.ts`).
- **Mermaid 12.1 Hygiene (`L-024`)**: Zero HTML entities (`&amp;`, `&lt;`, `&gt;`) inside `sequenceDiagram` messages; quote flowchart labels containing special characters.
- **Wave 1 Contract Continuity (`D-012`)**: Preserve `'minimal'` effort tag rendering (`MINIMAL`), Argon deprecation badge (deferred cleanly from Wave 1 §4.4 to `W2-C`), `"pulse"` MCP server key, and `ComputeBudgetAdvice` v2.

---

## 2. Wave 2 Architecture & Sequence Diagrams

### 2.1 `Orchestrator` `PLAN ⇄ EXEC` Dual-Model Relay Data Flow

```mermaid
flowchart LR
    subgraph Signals["Read-Only Inputs"]
        GM["GeneratorMetadata<br/>(M537 / M667 / M669 / M681)"]
        Steps["Optional Tail Steps<br/>(exit_plan_mode / enter_plan_mode / plan review due)"]
        Cfg["$PULSE_STATE_DIR/config.json<br/>(stampOnOrchestratorHandoff: false)"]
        Bus["$PULSE_STATE_DIR/live-snapshot.json<br/>(≤1ms local read)"]
    end

    subgraph W2A["W2-A: Pure Detection & Smart Suppression"]
        Det["src/core/orchestrator-detector.ts<br/>Role Attribution + Split Summary"]
        TL["src/core/timeline-builder.ts<br/>orchestratorRole / transitionKind / orchestratorSplit"]
        MC["src/core/model-catalog.ts<br/>Normal Relay -> matched / routed"]
        HP["src/hook/hook-probe.ts<br/>Suppress Normal Relay Spam (0 crypto)"]
    end

    subgraph W2B["W2-B: CLI /statusline"]
        SL["src/cli/statusline.ts<br/>25ms stdin + Bus Overlay<br/>compact | two-line ANSI (exit 0)"]
        TW["src/cli/top-tui.ts (RO)<br/>codePointDisplayWidth / displayWidth"]
    end

    subgraph W2C["W2-C: /hud Relay UI"]
        HUD["src/ui/hud-view.ts & state.ts<br/>Hero Relay Bar + PLAN/EXEC Badges<br/>Split Ledger + Wave 1 Badges"]
    end

    GM --> Det
    Steps --> Det
    Det --> TL
    Det --> MC
    Det --> HP
    Cfg --> HP
    TL --> HUD
    Bus --> SL
    TW --> SL
    Cfg --> SL
    HUD -.->|"POST /api/config"| Cfg
```

### 2.2 `agy-pulse statusline` Zero-Failure Pipe Sequence (`L-024` Clean)

```mermaid
sequenceDiagram
    participant CLI as agy CLI TUI (300ms poll, 5s limit)
    participant SL as agy-pulse statusline (dist/cli.cjs)
    participant Bus as PULSE_STATE_DIR (local files)

    CLI->>SL: stdin JSON (model, context_window, quota, subagents, cost, cycle_mode)
    SL->>SL: Read stdin with hard 25ms ceiling (destroy/pause on timeout)
    SL->>Bus: Read live-snapshot.json and config.json (≤1ms, zero network I/O)
    Bus-->>SL: Overlay servedModel, routingStatus, orchestratorRole, active nodes
    SL->>SL: Prefer stdin context_window.used_percentage (auto-compact aligned)
    SL->>SL: Truncate via codePointDisplayWidth bounded by terminal_width
    SL-->>CLI: stdout 1 line (compact) or 2 lines (two-line), unconditional exit 0
```

---

## 3. Parallel Track Decomposition & Peer Sync Protocol

### 3.1 Strictly Disjoint `OWNED_WRITE_PATHS` (Matches Blueprint §4.1 Verbatim)

| Track ID | Execution Phase | Role | Owned Write Paths (Strictly Disjoint) | Explicitly Excluded Paths | Read-Only Dependencies |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`W2-A`** | Phase 1 *(runs first; emits `[CONTRACT_SYNC]`)* | `D-013` Types, `config-store`, `server.ts` Allowlist & `0.2.0`, `orchestrator-detector`, `timeline`, `model-catalog`, `hook-probe` (`P1.4`) | `src/types/telemetry.ts`<br>`src/state/config-store.ts`<br>`src/sidecar/server.ts`<br>`src/core/orchestrator-detector.ts` *(NEW)*<br>`src/core/timeline-builder.ts`<br>`src/core/model-catalog.ts`<br>`src/hook/hook-probe.ts`<br>`tests/unit/orchestrator-detector.test.ts` *(NEW)*<br>`tests/unit/timeline-fleet.test.ts`<br>`tests/unit/hook-probe.test.ts` | `src/cli/**`, `src/ui/**`, `sidecars/**`, `scripts/**`, `package.json`, `plugin.json`, `dist/**` | `src/state/state-dir.ts`, `src/core/formatters.ts`, `src/types/rpc.ts` |
| **`W2-B`** | Phase 2 *(parallel w/ `W2-C`, after `W2-A` sync)* | `agy-pulse statusline` CLI (`P1.3`) & `v0.2.0` Bump | `src/cli/statusline.ts` *(NEW)*<br>`src/cli/main.ts`<br>`package.json`<br>`plugin.json`<br>`tests/unit/cli-statusline.test.ts` *(NEW)*<br>`tests/unit/cli-commands.test.ts` | `src/types/**`, `src/core/**`, `src/hook/**`, `src/ui/**`, `sidecars/**`, `scripts/**`, `dist/**` | `src/cli/top-tui.ts` (`codePointDisplayWidth`, `displayWidth`), `src/types/telemetry.ts`, `src/state/state-dir.ts`, `src/state/config-store.ts` |
| **`W2-C`** | Phase 2 *(parallel w/ `W2-B`)* | `/hud` `PLAN ⇄ EXEC` Relay Bar, Split Ledger, Wave 1 Minor Badges & `orchestrator` Fixture | `src/ui/hud-view.ts`<br>`src/ui/state.ts`<br>`sidecars/pulse_cockpit/styles.css`<br>`scripts/preview-ui.mjs`<br>`tests/e2e/fleet-timeline.test.ts` | `src/types/**`, `src/core/**`, `src/hook/**`, `src/cli/**`, `src/ui/fleet-view.ts`, `dist/**` | `src/types/telemetry.ts`, `DESIGN.md`, `WAVE_1_MODEL_QUOTA_PLAN.md` §4.4 |
| **`W2-BUILD`** | Phase 3 *(sequential barrier)* | Build Integrator | `dist/hook-probe.cjs`<br>`dist/mcp.cjs`<br>`dist/cli.cjs`<br>`sidecars/pulse_cockpit/dist/server.mjs`<br>`sidecars/pulse_cockpit/dist/ui.js` | All `src/**`, `tests/**`, `docs/**` | Whole repo |
| **`W2-QA`** | Phase 4 *(independent read-only referee)* | Wave 2 Referee + Visual & CJK QA | `docs/plans/V2_WAVE_2_AUDIT.md` | All `src/**`, `tests/**`, `scripts/**`, `dist/**`, `sidecars/**` | Whole repo (read-only) |

> **Explicit Scope-Lock Notes (Zero Hidden Cross-File Edits)**:
> 1. **`src/core/formatters.ts`**: Blueprint §4.1 does not assign `formatters.ts` to `W2-A`. `W2-A` can format forced handoff / fallback stamps cleanly inside `src/hook/hook-probe.ts` **or** emit a tiny `[CONTRACT_CHANGE_REQUEST]` if extending `InlineTurnStampInput` with optional `orchestratorRole?: OrchestratorRole; transitionKind?: TurnTransitionKind; plannerModelLabel?: string | null; executorModelLabel?: string | null;` (zero conflict with `W2-B`/`W2-C`, keeps `formatInlineTurnStamp` single-source).
> 2. **`src/sidecar/telemetry-engine.ts` & `src/core/topology-builder.ts`**: Owned by Wave 3 (`W3-A`) per Blueprint §4.1. In Wave 2, `buildTimelineTurns()` supports optional `stepsByCascade` AND gracefully infers `PLAN ⇄ EXEC` via dual-model signature fallback when `stepsByCascade` is omitted. `hud-view.ts` renders the Hero dual-relay bar when **either** `activeNode.orchestratorMeta` **or** `uiState.timelineSnapshot?.orchestratorSplit?.isOrchestratorSession` is present! (A 2-line optional follow-up in Wave 3 `W3-A` can pass `stepsByCascade: this.stepsByCascade` into `buildTimelineTurns()` and populate `CascadeNodeView.orchestratorMeta` during `buildTopologyGraph()`.)
> 3. **`src/sidecar/server.ts` `/api/config` allowlist (`H-02`, `L-04`)**: [`src/sidecar/server.ts`](../../src/sidecar/server.ts#L68-L74) is now explicitly inside `W2-A`'s `OWNED_WRITE_PATHS` (zero overlap with `W2-B`/`W2-C`). `W2-A` adds `'stampOnOrchestratorHandoff'` to `allowedPostKeys` and bumps `/api/health` `version` (line 162) from `'0.1.1'` to `'0.2.0'`.

### 3.2 Peer Sync Checkpoints

1. **`CP-2.0`**: Master Orchestrator appends `D-013` to [`DECISION_LOG.md`](./DECISION_LOG.md) referencing `01_V2_MASTER_UPGRADE_BLUEPRINT.md` §3.2 & §4.1 (`W2-A` lock includes `src/sidecar/server.ts`).
2. **`CP-2.1` (`W2-A` → `W2-B`, `W2-C`, Track B `[CONTRACT_SYNC]`)**: After freezing `D-013` types, `config-store.ts`, `orchestrator-detector.ts`, `timeline-builder.ts`, `model-catalog.ts`, and `hook-probe.ts`, `W2-A` broadcasts exact exported names & signatures.
3. **`CP-2.2` (`W2-BUILD`)**: Rebuild all 5 bundles after `W2-A`/`W2-B`/`W2-C` complete; confirm `! grep -q "node:crypto" dist/hook-probe.cjs` and `! grep -q "node:crypto" dist/cli.cjs` (unless only transitive unused — verify `statusline.ts` zero crypto).
4. **`CP-2.3` (`W2-QA` `[AUDIT_PASS]`)**: Full test gates, sequential hook benchmark (`D-009`/`D-010`), `360×820` & `1024×820` Light/Dark browser captures of `?scenario=orchestrator`, and `80`/`120`-column CJK `agy-pulse statusline` terminal captures written to `docs/plans/V2_WAVE_2_AUDIT.md`.

---

## 4. Detailed Engineering Specifications

### 4.1 Track `W2-A`: `D-013` Types, `Orchestrator` Detector, Timeline & Smart Noise Suppression (`P1.4`)

#### A. [`src/types/telemetry.ts`](../../src/types/telemetry.ts)

```ts
// [NEW W2] Orchestrator dual-model relay contracts (D-013)
export type OrchestratorRole = 'planner' | 'executor' | 'standalone';

export type TurnTransitionKind =
  | 'none'
  | 'orchestrator_handoff'   // Planner -> Executor (e.g. after exit_plan_mode)
  | 'orchestrator_review'    // Executor -> Planner (e.g. enter_plan_mode / [plan review due])
  | 'manual_or_auto_switch'  // Non-Orchestrator model switch
  | 'fallback_downgrade';    // Retry / tier downgrade / unexpected mismatch

export interface OrchestratorTurnMeta {
  orchestratorRole: OrchestratorRole;
  transitionKind: TurnTransitionKind;
  plannerModelLabel: string | null;
  executorModelLabel: string | null;
}

export interface OrchestratorSplitSummary {
  isOrchestratorSession: boolean;
  activeRole: OrchestratorRole;
  plannerModel: string | null;
  executorModel: string | null;
  plannerTurns: number;
  executorTurns: number;
  plannerMs: number;
  executorMs: number;
  plannerTokens: number;
  executorTokens: number;
  handoffCount: number;
  reviewCount: number;
}

// [MODIFIED W2] Additive fields (existing v1 fields unchanged; version stays 1)
// PulseUserConfig.stampOnOrchestratorHandoff: boolean;     // default false
// CascadeNodeView.orchestratorMeta?: OrchestratorTurnMeta;
// TimelineTurnItem.orchestratorRole?: OrchestratorRole;
// TimelineTurnItem.transitionKind?: TurnTransitionKind;
// TimelineTurnItem.plannerModelLabel?: string | null;
// TimelineTurnItem.executorModelLabel?: string | null;
// TimelineSnapshotResponse.orchestratorSplit?: OrchestratorSplitSummary;
```

*(Note: `FleetTreeSummary` stays untouched in Wave 2 so Wave 3 extends it cleanly without conflict.)*

#### B. [`src/state/config-store.ts`](../../src/state/config-store.ts)

- Add `stampOnOrchestratorHandoff: false` to `DEFAULT_PULSE_USER_CONFIG`.
- Add `'stampOnOrchestratorHandoff'` to `ALLOWED_ROOT_KEYS` and `PulseUserConfigPatch`.
- Validate strictly inside `validateConfigPatch()`:
  ```ts
  if (Object.hasOwn(patch, 'stampOnOrchestratorHandoff') && patch.stampOnOrchestratorHandoff !== undefined) {
    if (typeof patch.stampOnOrchestratorHandoff !== 'boolean') {
      throw new ConfigValidationError('Invalid stampOnOrchestratorHandoff: expected boolean');
    }
    out.stampOnOrchestratorHandoff = patch.stampOnOrchestratorHandoff;
  }
  ```
- `mergeConfig()` sets `stampOnOrchestratorHandoff: patch.stampOnOrchestratorHandoff ?? base.stampOnOrchestratorHandoff`.
- `loadConfig()` backfills `stampOnOrchestratorHandoff: false` seamlessly when loading existing `v0.1.x` `config.json` files (`version: 1` preserved!).

#### C. `src/core/orchestrator-detector.ts` *(NEW pure zero-dep module)*

Exact exported TypeScript signatures:

```ts
import type { TrajectoryStepRaw } from '../types/rpc';
import type {
  EffortTier,
  ModelTier,
  OrchestratorRole,
  OrchestratorSplitSummary,
  OrchestratorTurnMeta,
  TimelineTurnItem,
  TurnTransitionKind,
} from '../types/telemetry';

export const ORCHESTRATOR_MODEL_ENUMS: ReadonlySet<string> = new Set([
  'MODEL_PLACEHOLDER_M537', // Orchestrator (Neon)
  'MODEL_PLACEHOLDER_M667', // Orchestrator (Carbon)
  'MODEL_PLACEHOLDER_M669', // Orchestrator (Plan-Execute)
  'MODEL_PLACEHOLDER_M681', // Orchestrator (Argon, legacy)
]);

export interface TurnBoundarySignalInput {
  cascadeId: string;
  requestedRaw: string | null;
  requestedDisplayName: string | null;
  servedDisplayName: string;
  responseModel: string;
  tier: ModelTier;
  effortTier: EffortTier;
  retryCount: number;
  routingStatus: 'matched' | 'routed' | 'mismatch_or_fallback' | 'retrying' | 'unknown';
  stepIndices: number[];
  totalMs: number;
  totalTokens: number; // inputTokens + cacheReadTokens + outputTokens
  prevTurnStepNames?: string[];
  currTurnStepNames?: string[];
  currTurnTextHint?: string | null; // e.g. '[plan review due]'
}

export interface TurnAttributionOutput {
  meta: OrchestratorTurnMeta;
  isOrchestratorSession: boolean;
}

export function isOrchestratorRequestedModel(rawOrLabel: string | null | undefined): boolean;

export function extractTurnStepSignals(
  steps: TrajectoryStepRaw[] | undefined,
  stepIndices: number[]
): { toolNames: string[]; hasPlanReviewHint: boolean };

export function detectOrchestratorSessionTurns(
  chronologicalTurns: TurnBoundarySignalInput[]
): {
  perTurn: TurnAttributionOutput[];
  splitSummary: OrchestratorSplitSummary;
};

export function isNormalOrchestratorTransition(kind: TurnTransitionKind | undefined): boolean;
```

**Deterministic Attribution Priority**:
1. **Session Classification**: `isOrchestratorSession` is `true` for a `cascadeId` if any turn references `ORCHESTRATOR_MODEL_ENUMS`, matches `/orchestrator/i` on `requestedRaw` / `requestedDisplayName`, **or** carries an explicit `exit_plan_mode` / `enter_plan_mode` / `[plan review due]` step signal.
2. **Tier 1 — Explicit Tool/Step Boundary (Highest Confidence)**:
   - Previous turn in same `cascadeId` called `exit_plan_mode` → current turn `orchestratorRole = 'executor'`, `transitionKind = 'orchestrator_handoff'` (unless `retryCount > 0` or `routingStatus === 'mismatch_or_fallback'` → `'fallback_downgrade'`).
   - Current turn starts with `enter_plan_mode` or contains `[plan review due]` → `orchestratorRole = 'planner'`, `transitionKind = 'orchestrator_review'` (unless downgrade/retry → `'fallback_downgrade'`).
3. **Tier 2 — Dual-Model Signature Fallback (Active Only When `isOrchestratorSession === true`)**:
   - Rank distinct served models inside the session by `(modelWeight, effortWeight)`: `carbon: 4`, `neon: 3`, `opus: 3`, `argon: 3`, `hydrogen: 2`, `helium: 2`, `sonnet: 2`, `flash: 1`, `haiku: 1` (effort tie-break: `xhigh: 4 > high: 3 > medium: 2 > low: 1 > minimal/flash: 0`).
   - When `>= 2` distinct models exist: highest-ranked → `'planner'`; lower-ranked → `'executor'`.
   - Adjacent turns switching `'planner' -> 'executor'` → `'orchestrator_handoff'`; `'executor' -> 'planner'` → `'orchestrator_review'`; same role / same model → `'none'`.
4. **Tier 3 — Standalone Default**: Non-Orchestrator sessions label every turn `'standalone'`; model changes yield `'manual_or_auto_switch'` (or `'fallback_downgrade'` on `retryCount > 0` / real `mismatch_or_fallback`).
5. **Split Summary**: Aggregates `plannerTurns`, `executorTurns`, `plannerMs`, `executorMs`, `plannerTokens`, `executorTokens`, `handoffCount`, `reviewCount`, `plannerModel`, `executorModel`, and `activeRole` (from latest chronological turn).

#### D. [`src/core/model-catalog.ts`](../../src/core/model-catalog.ts) & [`src/core/timeline-builder.ts`](../../src/core/timeline-builder.ts)

- **`model-catalog.ts`**: For `M537`, `M667`, `M669`, `M681` (or `isOrchestrator === true`), ensure `reconcileRequestedVsServed()` never flags normal Planner/Executor relays as `'mismatch_or_fallback'` — return `'routed'` (or `'matched'` when an explicit orchestrator sub-role is verified), reserving `'retrying'` / `'mismatch_or_fallback'` strictly for retries (`retryCount > 0`) or unexpected downgrades.
- **`timeline-builder.ts`**:
  - **Preserve** `OVERTHINKING_RATIO_THRESHOLD_PCT = 75`, `OVERTHINKING_SHORT_RESPONSE_MAX_TOKENS = 500`, and `isOverthinkingTurn()` verbatim (Track B Wave 3 parity!).
  - Extend `BuildTimelineInput` with optional `stepsByCascade?: Record<string, TrajectoryStepRaw[]>;`.
  - Extend `BuildTimelineResult` with optional `orchestratorSplit?: OrchestratorSplitSummary;`.
  - Group chronological records by `cascadeId`, run `detectOrchestratorSessionTurns()` **before** `.reverse()`, and populate `orchestratorRole`, `transitionKind`, `plannerModelLabel`, `executorModelLabel` on every `TimelineTurnItem`. For `scope === 'conversation'`, set `orchestratorSplit` for the active cascade; for `scope === 'tree'`, prefer the active cascade if it is an orchestrator session else aggregate the root cascade's split summary (or first orchestrator node in the tree).
  - *Wave 3 readiness*: `buildTimelineTurns()` keeps `turnFinOps` absent (optional) so Wave 3 adds it cleanly in `W3-A` without refactoring Wave 2 code.

#### E. [`src/hook/hook-probe.ts`](../../src/hook/hook-probe.ts) (Zero `node:crypto`, Smart Relay Suppression)

- Extend `InternalStampDedupEntry` *(keeping `schemaVersion: 1` backward-compatible)*:
  ```ts
  interface InternalStampDedupEntry extends StampDedupEntry {
    turnEpoch?: number;
    lastOrchestratorCombo?: string;        // e.g. 'Gemini Neon (High)<->Gemini Helium (High)'
    lastOrchestratorRole?: OrchestratorRole;
  }
  ```
- Derive `currentOrchestratorMeta = node?.orchestratorMeta` (and `isOrchestratorCombo` from `node?.requestedModel?.raw` matching `/M537|M667|M669|M681|orchestrator/i`).
- **Suppression Logic in `smart` mode** (inside `evaluatePostInvocationStamp()`):
  - Compute `isNormalRelay = Boolean(currentOrchestratorMeta && isNormalOrchestratorTransition(currentOrchestratorMeta.transitionKind))` (i.e. `'orchestrator_handoff'` or `'orchestrator_review'`).
  - Compute `comboKey` = sorted pair `[plannerLabel, executorLabel].join('<->')` when `plannerModelLabel && executorModelLabel`.
  - Compute `comboChanged = Boolean(comboKey && existing?.lastOrchestratorCombo && comboKey !== existing.lastOrchestratorCombo)`.
  - Compute `isFallbackDowngrade = currentOrchestratorMeta?.transitionKind === 'fallback_downgrade'`.
  - Precedence:
    1. `every-turn` → always stamp (`'every-turn'`).
    2. `isTurn1` → stamp (`'turn_1'`, establishes combo baseline `lastOrchestratorCombo`).
    3. `isFallbackDowngrade || hasRetryOrFallback` → stamp (`'retry_or_fallback'`).
    4. `comboChanged` → stamp (`'orchestrator_combo_changed'`).
    5. `modelChanged && isNormalRelay && !config.stampOnOrchestratorHandoff` → **SUPPRESS** (`stamped: false`, update `lastServedModel`, `lastOrchestratorRole`, `lastOrchestratorCombo` silently!).
    6. `modelChanged && isNormalRelay && config.stampOnOrchestratorHandoff` → stamp (`'orchestrator_handoff'`).
    7. `modelChanged` (non-orchestrator) → stamp (`'model_changed'`).
    8. `contextCrossed` → stamp (`'context_high'`).
    9. `quotaCrossed` → stamp (`'quota_low'`).
- *Stamp text for forced handoff*: `[CONTRACT_CHANGE_REQUEST]`-gated additive fields on `InlineTurnStampInput` in `src/core/formatters.ts` — fallback inline suffix inside `hook-probe.ts` if `formatters.ts` is kept untouched: prefix `🔄` on normal forced handoff, `⚠` on `fallback_downgrade`, always ending with `[Model Pulse](sidecar://antigravity-pulse/pulse_cockpit/hud)` (`D-002`) and `systemMessage: ""` (`D-007`).

#### F. [`src/sidecar/server.ts`](../../src/sidecar/server.ts) (`H-02`, `L-04`)

- **`allowedPostKeys` (`lines 68–74`)**: add `'stampOnOrchestratorHandoff'` so `POST /api/config` accepts the `/hud` handoff-stamp toggle instead of rejecting it with HTTP `400`.
  ```ts
  const allowedPostKeys = new Set([
    'inlineStampMode',
    'hudSortMode',
    'timelineScope',
    'stampOnOrchestratorHandoff', // [NEW W2]
    'smartThresholds',
    'pollIntervalsMs',
  ]);
  ```
- Non-boolean `stampOnOrchestratorHandoff` values MUST still return HTTP `400` wrapped in `sidecar_sdk` `Response` (`make400Json`, `L-007`), validated via `validateConfigPatch()` in `src/state/config-store.ts`.
- **`/api/health` (`line 162`)**: bump `version: '0.1.1'` → `'0.2.0'` in lockstep with `src/cli/main.ts`, `package.json`, and `plugin.json`.

---

### 4.2 Track `W2-B`: `agy-pulse statusline` CLI (`P1.3`) & `v0.2.0` Bump

#### A. `src/cli/statusline.ts` *(NEW zero-network, zero-crypto, fail-open `exit 0`)*

1. **CLI Syntax**:
   ```bash
   agy-pulse statusline [--layout <compact|two-line>] [--no-color] [--show-cost] [--state-dir <path>]
   ```
   - `parseStatuslineArgs(args: string[])`: accepts `--layout compact|two-line` (default `'two-line'`), `--no-color`, `--show-cost`, `--state-dir <path>`, `-h`/`--help`; unknown flags silently fall back to defaults during live invocation (**no non-zero exit** when piped stdin is present — prevents `agy` 30-fail circuit breaker! Only explicit `--help` prints usage and exits `0`).

2. **Defensive `StatuslineStdinPayload` Interface**:
   ```ts
   export interface StatuslineStdinPayload {
     model?: {
       id?: string;
       display_name?: string;
       effort?: string;
     } | string;
     context_window?: {
       used_percentage?: number;
       total_input_tokens?: number;
       context_window_size?: number;
     };
     quota?: {
       five_hour_pct?: number;
       weekly_pct?: number;
       reset_in?: string;
       third_party_weekly_pct?: number;
     };
     subagents?: Array<{
       role?: string;
       name?: string;
       model?: string;
       status?: string;
     }> | number;
     agent_state?: string;
     cycle_mode?: string;
     vcs?: { branch?: string; dirty?: boolean };
     cost?: { total_usd?: number };
     terminal_width?: number;
     conversation_id?: string;
   }
   ```

3. **Timing, Width & Safety Contract**:
   - **Hard `25ms` stdin read ceiling**:
     ```ts
     export async function readStdinBounded(
       stream: NodeJS.ReadableStream,
       timeoutMs = 25,
       maxBytes = 256 * 1024
     ): Promise<string>
     ```
     - Collects UTF-8 chunks up to `maxBytes`; resolves on `'end'` OR `'error'` OR `timeoutMs` timer (calls `timer.unref?.()`, removes listeners cleanly so process exits immediately without dangling handles!).
   - **Bus-First Overlay (`≤ 1ms`, zero network I/O)**: direct `readJsonSafe` of `paths.liveSnapshot` & `paths.configPath` ONLY (does NOT call `loadCliTelemetry` — avoids any LS RPC import/latency!).
   - **Context Metric Precedence**: `stdin.context_window.used_percentage` (finite `0..100`, aligned with `agy` CLI `auto-compaction` & `AGY_CLI_AUTO_COMPACT_OVERRIDE`) **takes strict precedence** over snapshot `contextWindow.pct`.
   - **Cell Width & Truncation (`L-018`)**: import `{ codePointDisplayWidth, displayWidth } from './top-tui';` — compute available columns as `stdin.terminal_width ?? parsePositiveInt(stdout.columns) ?? parsePositiveInt(process.env.COLUMNS) ?? 100`. Truncate ANSI-safely so **every emitted line has `displayWidth(line) <= maxCols`** (verified at `80` and `120` cols with CJK & emoji!).
   - **Color Control**: Honor `--no-color` OR `process.env.NO_COLOR` (`!== undefined && !== ''`); when color enabled, use Flexoki-aligned ANSI (`\x1b[35m` apex/Plan, `\x1b[34m` workhorse, `\x1b[36m` fast/Exec, `\x1b[33m` orchestrator/warn, `\x1b[31m` alert/critical).
   - **Output Layouts**:
     - **`compact` (strictly 1 line)**:
       `[Neon·H ✓] CTX 34% ████░░░░░░ | 5h 86% (3h05m) · 3pWk 12%! | 3 agt | plan`
     - **`two-line` (default, 1 line when 0 subagents, 2 lines when `>= 1` active subagent)**:
       ```text
       [Neon·H ✓] CTX 34% ████░░░░░░ | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · Cache 91% | plan
         ↳ 3 agents: ⚡Research(Helium·H) · 🔧Coder(Helium·M) · 🧠Auditor(Carbon·H)
       ```
       - Includes `$cost` segment only when `--show-cost` is passed AND `cost.total_usd` is finite.
       - Shows `⚠` / `!` on routing `mismatch_or_fallback` or `retryCount > 0` or any quota bucket `< 15%`.
       - When `orchestratorMeta` is active, appends role tag (`PLAN` / `EXEC`) compactly inside the bracket: `[Neon·H PLAN]` or `[Helium·H EXEC]`.
   - **Unconditional Fail-Open `exit 0`**: Outer `try/catch` in `runStatuslineCommand()` catches any exception (corrupt JSON, truncated stdin, unwritable/corrupt state files, huge 1 MB stdin) and writes a safe minimal line (`[Model Pulse]`) or parsed partial stdin, returning **`0` always**.

4. **Exact Exported Signatures (`src/cli/statusline.ts`)**:
   ```ts
   export interface StatuslineOptions {
     layout: 'compact' | 'two-line';
     noColor: boolean;
     showCost: boolean;
     stateDir?: string;
     help?: boolean;
     stdinTimeoutMs?: number;
   }

   export function parseStatuslineArgs(args: string[]): StatuslineOptions;
   export function readStdinBounded(
     stream: NodeJS.ReadableStream,
     timeoutMs?: number,
     maxBytes?: number
   ): Promise<string>;
   export function renderStatusline(
     stdinPayload: StatuslineStdinPayload | null,
     snapshot: LiveSnapshotFile | null,
     options: Pick<StatuslineOptions, 'layout' | 'noColor' | 'showCost'> & {
       columns: number;
       noColorEnv?: string;
     }
   ): string;
   export async function runStatuslineCommand(
     args: string[],
     io?: Pick<CliIoOptions, 'stdin' | 'stdout' | 'stderr' | 'stateDir'> & {
       columns?: number;
       stdinTimeoutMs?: number;
     }
   ): Promise<number>; // Always resolves 0
   ```

#### B. [`src/cli/main.ts`](../../src/cli/main.ts), [`package.json`](../../package.json) & [`plugin.json`](../../plugin.json)

- Bump `CLI_VERSION = '0.2.0'`, `package.json` `"version": "0.2.0"`, `plugin.json` `"version": "0.2.0"`.
- Register `if (command === 'statusline') return runStatuslineCommand(subArgs, { stdin: io.stdin, stdout, stderr, stateDir: io.stateDir });` in `runCli()`.
- Add usage line in `getMainHelpText()`:
  `agy-pulse statusline [--layout <compact|two-line>] [--no-color] [--show-cost] [--state-dir <path>]`.

---

### 4.3 Track `W2-C`: Complete Frontend UI/UX Specification (`/hud` `PLAN ⇄ EXEC` + Wave 1 Badges)

#### A. Exact DOM Structure & Shared Hooks (Aligned w/ Track B Wave 3–4 `[CONTRACT_SYNC]`)

1. **Hero Card Dual-Relay Bar** (`renderHeroHtml()` in [`src/ui/hud-view.ts`](../../src/ui/hud-view.ts)):
   - Shown in place of the single `.pulse-hero-model-row` whenever `activeNode.orchestratorMeta?.plannerModelLabel && activeNode.orchestratorMeta?.executorModelLabel` **or** `uiState.timelineSnapshot?.orchestratorSplit?.isOrchestratorSession === true`:
     ```html
     <div class="pulse-relay-bar" data-testid="hero-relay-bar" aria-label="Orchestrator dual-model relay">
       <span class="pulse-relay-slot" data-role="planner" data-active="true">
         <span class="pulse-relay-dot" aria-hidden="true"></span>
         <span class="pulse-btn-label">🧠 Plan: Gemini Neon (High)</span>
       </span>
       <span class="pulse-relay-arrow" aria-hidden="true">⇄</span>
       <span class="pulse-relay-slot" data-role="executor" data-active="false">
         <span class="pulse-relay-dot" aria-hidden="true"></span>
         <span class="pulse-btn-label">⚡ Exec: Gemini Helium (High)</span>
       </span>
     </div>
     ```
   - Retain `data-testid="hero-nameplate"` on the wrapper (or standalone fallback) so all existing Stage 1/2 E2E selectors keep passing.

2. **Wave 1 Contracted Minor Badges** (from [`WAVE_1_MODEL_QUOTA_PLAN.md`](./WAVE_1_MODEL_QUOTA_PLAN.md) §4.4):
   - `formatEffortTag(effort)`: add `case 'minimal': return 'MINIMAL';`.
   - Render `<span class="pulse-pill pulse-tier-orchestrator pulse-deprecation-badge" data-tier="orchestrator" data-testid="deprecation-badge"><span class="pulse-btn-label">⚠ Argon Sunset</span></span>` inside Hero / node popover when model matches `deprecationInfo` or `gemini-4-argon`.

3. **Timeline Split Ledger Row** (`renderTimelinePanelHtml()`, placed immediately above `<ol class="pulse-timeline-list">`, visible when `timelineSnap?.orchestratorSplit?.isOrchestratorSession === true`):
   ```html
   <div class="pulse-split-ledger tabular-nums" data-testid="timeline-split-ledger">
     <div class="pulse-split-ledger-row" data-slot="orchestrator-split">
       <span class="pulse-split-item" data-role="planner">
         <strong>Plan</strong> 3轮 · 41% · 12.4k tok
         <!-- Wave 3 W3-C inserts: <span data-slot="split-cost-planner"></span> -->
       </span>
       <span class="pulse-split-sep" aria-hidden="true">|</span>
       <span class="pulse-split-item" data-role="executor">
         <strong>Exec</strong> 14轮 · 59% · 48.2k tok
         <!-- Wave 3 W3-C inserts: <span data-slot="split-cost-executor"></span> -->
       </span>
       <span class="pulse-split-meta">⇄ 4 handoffs · 2 reviews</span>
     </div>
   </div>
   ```

4. **Timeline Turn Lane Badges & Transition Noise Suppression** (`renderTimelineTurnCardHtml()`):
   - When `turn.orchestratorRole === 'planner'`:
     `<span class="pulse-pill pulse-role-badge" data-role="planner" data-testid="timeline-role-badge">PLAN</span>`
   - When `turn.orchestratorRole === 'executor'`:
     `<span class="pulse-pill pulse-role-badge" data-role="executor" data-testid="timeline-role-badge">EXEC</span>`
   - When `turn.transitionKind === 'orchestrator_handoff' || turn.transitionKind === 'orchestrator_review'`:
     - **Suppress** noisy `.pulse-timeline-shift-pill`!
     - Render subtle chip: `<span class="pulse-transition-chip" data-transition="handoff">→ Exec</span>` (or `data-transition="review"` `→ Plan`).
   - When `turn.transitionKind === 'fallback_downgrade'` (or `turn.retryCount > 0`):
     - Render alert pill `.pulse-pill.pulse-tier-alert[data-tier="alert"]` (`⚠ Fallback` / `⚠ Retried ×N`).

5. **Quota / Settings Tab — `stampOnOrchestratorHandoff` Toggle** (`renderQuotaPanelHtml()`):
   - Inside `<div class="pulse-quota-card" data-slot="stamp-settings">` (reusing existing stamp card):
     ```html
     <div class="pulse-health-meta">
       <span>正常 Plan ⇄ Exec 接力时输出微章</span>
       <button
         type="button"
         class="pulse-btn-compact"
         data-action="toggle-handoff-stamp"
         data-testid="toggle-handoff-stamp"
         aria-pressed="false"
       ><span class="pulse-btn-label">已屏蔽（推荐）</span></button>
     </div>
     ```
   - `HudRenderBindings` adds `onToggleHandoffStamp(): void;`.
   - [`src/ui/state.ts`](../../src/ui/state.ts) extends `applyConfigPatch()` parameter type to include `'stampOnOrchestratorHandoff'`, sending `POST /api/config` `{ stampOnOrchestratorHandoff: !current }` (with optimistic toggle + error rollback).

#### B. Flexoki Light / Dark CSS Tokens & WCAG `>= 4.5:1` Contrast Matrix

All new styles in [`sidecars/pulse_cockpit/styles.css`](../../sidecars/pulse_cockpit/styles.css) consume existing `D-008` Flexoki tokens — **zero hardcoded raw hexes** outside `:root` / `[data-resolved-theme]` blocks:

| UI Element | Class / Selector | Border / Dot Token | Background Tint | Text Ink Token (Light / Dark) | Contrast Check |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`PLAN` Badge & Relay Slot** | `.pulse-role-badge[data-role="planner"]`, `.pulse-relay-slot[data-role="planner"][data-active="true"]` | `--pulse-tier-apex` (`#5e409d` / `#8b7ec8`) | `--pulse-tier-apex-bg` | `--pulse-tier-apex-ink` (`#4b3182` / `#c2b9ea`) | `>= 4.5:1` (`D-008`) |
| **`EXEC` Badge & Relay Slot** | `.pulse-role-badge[data-role="executor"]`, `.pulse-relay-slot[data-role="executor"][data-active="true"]` | `--pulse-tier-fast` (`#24837b` / `#3aa99f`) | `--pulse-tier-fast-bg` | `--pulse-tier-fast-ink` (`#19635d` / `#76d4cc`) | `>= 4.5:1` (`D-008`) |
| **Inactive Relay Slot** | `.pulse-relay-slot[data-active="false"]` | `--pulse-border` | `--pulse-surface-alt` | `--pulse-muted` (`#6f6e69` / `#878580`) | Subtle muted; active side pops clearly |
| **Transition Chip (`→ Exec` / `→ Plan`)** | `.pulse-transition-chip` | `--pulse-border` (`dashed`) | transparent | `--pulse-muted` | Non-alarming neutral cue |
| **Deprecation Badge (`Argon Sunset`)** | `.pulse-deprecation-badge` | `--pulse-tier-orchestrator` (`#ad8301` / `#d0a215`) | `--pulse-tier-orchestrator-bg` | `--pulse-tier-orchestrator-ink` (`#5c4500` / `#f3da8b`) | `>= 4.5:1` (`D-008`) |
| **Fallback / Retry Alert** | `.pulse-tier-alert` | `--pulse-tier-alert` (`#af3029` / `#d14d41`) | `--pulse-tier-alert-bg` | `--pulse-tier-alert-ink` (`#8f241f` / `#f0958d`) | `>= 4.5:1` (`D-008`) |
| **Split Ledger Container** | `.pulse-split-ledger` | `--pulse-border` | `--pulse-surface` | `--pulse-fg` (`#100f0f` / `#cecdc3`) | High readability `tabular-nums` |

#### C. Breakpoints, Interactive States & Accessibility

- **Narrow Aux Pane (`360×820` & `@media (max-width: 420px)`)**:
  - `.pulse-relay-bar`: `display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-width: 0;`. Each `.pulse-relay-slot` uses `flex: 1 1 130px; min-width: 0;` with inner `<span class="pulse-btn-label">` ellipsis (`L-014`). Never collapses below readable model name; stacks cleanly into 2 balanced rows if model names exceed `160px`.
  - `.pulse-role-badge`: **`flex: 0 0 auto; max-width: none; white-space: nowrap;`** (`L-016`) — `PLAN` and `EXEC` NEVER clip or truncate to `P…`/`E…`.
  - `.pulse-split-ledger-row`: `display: flex; flex-wrap: wrap; gap: 3px 8px; font-size: 10.5px;` — wraps `⇄ N handoffs · M reviews` cleanly to row 2 at `360px` (`scrollWidth === clientWidth`).
  - `.pulse-deprecation-badge`: `max-width: 140px; flex: 0 1 auto;` with `<span class="pulse-btn-label">`.
- **Wide Viewport (`>= 640px` / `1024×820`)**:
  - `.pulse-relay-bar`: single horizontal row (`flex-wrap: nowrap`), `⇄` arrow centered between Plan and Exec slots.
  - `.pulse-split-ledger-row`: single line with `margin-inline-start: auto` on `.pulse-split-meta`.
- **Interactive / Lifecycle States**:
  - *Standalone session* (`!isOrchestratorSession`): Hero keeps classic single nameplate; Split Ledger omitted; `PLAN`/`EXEC` badges omitted — zero clutter.
  - *Active Relay*: Active side dot gently pulses (`@keyframes pulse-phase-breathe`).
  - *Degraded / Error*: Save failure on `toggle-handoff-stamp` rolls back `aria-pressed` optimistically and shows `uiState.statusMessage`.
  - *Loading / Empty*: Existing Timeline loading/empty cards unchanged.
- **Accessibility**:
  - All interactive toggles have `type="button"`, `aria-pressed`, keyboard `Enter`/`Space`, and preserve `:focus-visible` outlines (only scroll containers suppress `:focus` outlines per `L-014`).
  - `@media (prefers-reduced-motion: reduce)`: stops `.pulse-relay-dot` pulse animation.
  - `@media (forced-colors: active)`: `.pulse-relay-slot[data-active="true"]` and `.pulse-role-badge` receive `border: 1px solid Highlight; color: ButtonText; background: Canvas;`.

#### D. [`scripts/preview-ui.mjs`](../../scripts/preview-ui.mjs) `orchestrator` Fixture

- Add `'orchestrator'` to `VALID_SCENARIOS` (`Set(['dense', 'alert', 'idle', 'live', 'orchestrator'])`).
- Fixture data for `?scenario=orchestrator`:
  - Root cascade requesting `MODEL_PLACEHOLDER_M537` (`Orchestrator (Neon)`), active `orchestratorMeta` pairing `Gemini Neon (High)` (`PLAN`, active) ⇄ `Gemini Helium (High)` (`EXEC`).
  - Timeline with `10` turns showing alternating `PLAN` / `EXEC` turns (`exit_plan_mode` handoff + `[plan review due]` review), `1` `fallback_downgrade` turn (`retryCount: 1`), `1` historical deprecated `gemini-4-argon` turn (triggers `.pulse-deprecation-badge`), and `1` `minimal` effort turn (`MINIMAL` pill).
  - Precomputed `orchestratorSplit` summary (`plannerTurns: 3`, `executorTurns: 7`, `handoffCount: 3`, `reviewCount: 2` — 10 turns total; updated per `W2-F04` closeout sync to match rendered UI, `scripts/preview-ui.mjs`, and `tests/e2e/fleet-timeline.test.ts:917-933`).
  - `POST /api/config` handler in `preview-ui.mjs` also accepts boolean `stampOnOrchestratorHandoff` (rejecting non-boolean values with HTTP `400`).
  - Bump `/api/health` `version` (line 1562) from `'0.1.0'` → `'0.2.0'`.

---

## 5. Test Plan, Verification Commands & Pass Criteria

### 5.1 Test Matrix

| Category | Test File | Required Wave 2 Assertions |
| :--- | :--- | :--- |
| **Unit — Orchestrator** | `tests/unit/orchestrator-detector.test.ts` *(NEW)* | Explicit `exit_plan_mode` → `'executor'`/`'orchestrator_handoff'`; `enter_plan_mode` & `[plan review due]` → `'planner'`/`'orchestrator_review'`; dual-model weight fallback (`Carbon > Neon > Helium`); standalone session yields `'standalone'`; retry/mismatch overrides to `'fallback_downgrade'`; exact `OrchestratorSplitSummary` counts/ms/tokens. |
| **Unit — Timeline** | `tests/unit/timeline-fleet.test.ts` | Preserves `OVERTHINKING_RATIO_THRESHOLD_PCT = 75` & `isOverthinkingTurn()`; populates `orchestratorRole`, `transitionKind`, `orchestratorSplit` before `.reverse()`; `scope: 'conversation'` vs `'tree'`. |
| **Unit — Hook Probe** | `tests/unit/hook-probe.test.ts` | `stampOnOrchestratorHandoff: false` suppresses normal `orchestrator_handoff`/`orchestrator_review` spam; still stamps Turn 1 combo establishment, combo change (`Neon⇄Helium` → `Carbon⇄Hydrogen`), `fallback_downgrade`, `retryCount > 0`, `CTX > 75%`, `5h < 20%`; `true` stamps handoffs; `loadConfig()` backfills `false` on `v0.1.x` config; zero `node:crypto`. |
| **Unit — Statusline** | `tests/unit/cli-statusline.test.ts` *(NEW)* | `compact` strictly 1 line, `two-line` 1 or 2 lines; `--no-color` & `NO_COLOR` emit zero `\x1b\[`; `--show-cost`; `stdin.context_window.used_percentage` overrides snapshot `pct`; CJK/emoji titles at `80` and `120` cols assert `displayWidth(line) <= maxCols` (`L-018`); `25ms` slow/hanging stdin timeout resolves cleanly with `exit 0`; corrupt JSON, truncated UTF-8, missing/corrupt state dir, 512 KB oversized stdin all resolve **`exit 0`**; `<= 1ms` Bus overlay latency, zero network calls. |
| **Unit — CLI** | `tests/unit/cli-commands.test.ts` | `CLI_VERSION === '0.2.0'`, `statusline` subcommand dispatch & `--help` text. |
| **E2E & DOM** | `tests/e2e/fleet-timeline.test.ts` | Hero `data-testid="hero-relay-bar"`, `PLAN`/`EXEC` `data-testid="timeline-role-badge"`, `data-testid="timeline-split-ledger"`, normal relay suppresses `.pulse-timeline-shift-pill`, `fallback_downgrade` shows alert, `MINIMAL` & `Argon Sunset` deprecation badge rendered, `toggle-handoff-stamp` persists `stampOnOrchestratorHandoff` via `POST /api/config` (and non-boolean returns HTTP `400`, `L-007`). |
| **Visual & CJK QA** | `W2-QA` (`docs/plans/V2_WAVE_2_AUDIT.md`) | Headless browser screenshots at `360×820` & `1024×820` in Light & Dark for `?scenario=orchestrator` (`scrollWidth === clientWidth`, `0` console/page errors, `>= 4.5:1` contrast, `PLAN`/`EXEC` unclipped) + real `80`/`120`-col CJK `agy-pulse statusline` stdout captures. |

### 5.2 Exact Verification Commands & Pass Criteria

```bash
# 1. Typecheck & build all 5 bundles
npm run typecheck
npm run build

# 2. Verify zero node:crypto in hook hot path
! grep -q "node:crypto" dist/hook-probe.cjs && echo "NO_CRYPTO_IN_HOOK_OK"

# 3. Full parallel test suite + sequential calibrated hook latency benchmarks (D-009/D-010)
npm test

# 4. CJK 80-col & 120-col statusline smoke capture (unconditional exit 0)
printf '%s' '{"model":{"display_name":"Gemini Neon (High)"},"context_window":{"used_percentage":34},"quota":{"five_hour_pct":86,"weekly_pct":41,"reset_in":"3h05m","third_party_weekly_pct":12.5},"subagents":[{"role":"中文调研员","model":"Helium·H","status":"running"}],"cost":{"total_usd":0.42},"cycle_mode":"plan","terminal_width":80}' | node dist/cli.cjs statusline --layout two-line --show-cost --no-color
echo "EXIT=$?"
printf '%s' '{"model":{"display_name":"Gemini Neon (High)"},"context_window":{"used_percentage":34},"quota":{"five_hour_pct":86,"weekly_pct":41,"reset_in":"3h05m","third_party_weekly_pct":12.5},"subagents":[{"role":"中文调研员","model":"Helium·H","status":"running"}],"cost":{"total_usd":0.42},"cycle_mode":"plan","terminal_width":120}' | node dist/cli.cjs statusline --layout two-line --show-cost --no-color
echo "EXIT=$?"

# 5. Context, Mermaid 12.1 & dual validation gates
node scripts/verify-context.mjs --strict-paths
agy-pele check . --strict-mermaid
agy plugin validate . --json
npm run install:global
agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json
agy-pulse doctor
```

---

## 6. Pre-Commit Documentation & Ledger Sync Checklist

- [x] Append `D-013` (`Orchestrator` relay contracts, `stampOnOrchestratorHandoff`, `src/sidecar/server.ts` `allowedPostKeys` & `0.2.0` sync, `agy-pulse statusline`, plus `W2-F03` out-of-plan lock-table addendum) to [`DECISION_LOG.md`](./DECISION_LOG.md).
- [x] Update [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) §6 Wave Commit Ledger rows (`Wave 1` SHA `e144b9a`, `Wave 2` `[x] Done`, verdict, exact test counts, benchmark numbers; commit SHA updated on commit).
- [x] Confirm [`src/types/telemetry.ts`](../../src/types/telemetry.ts) and [`src/core/timeline-builder.ts`](../../src/core/timeline-builder.ts) preserve all Wave 3 `[CONTRACT_SYNC]` hooks (`orchestratorSplit`, `data-slot="orchestrator-split"`, untouched `isOverthinkingTurn()`).
- [x] Append newly discovered Wave 2 CLI/UI/relay pitfalls (`L-029`–`L-033`) to [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md).
- [x] Confirm [`V2_WAVE_2_AUDIT.md`](./V2_WAVE_2_AUDIT.md) contains Light/Dark `360×820` & `1024×820` screenshot evidence (`w2-vis-v3` `PASS`, `0` defects), `80`/`120`-col CJK `statusline` captures, and Round 2 `VERDICT: APPROVED`.

---

## Implementation Results & Audit Sign-off

> *Populated during Wave 2 closeout from Round 2 Re-Audit [`V2_WAVE_2_AUDIT.md`](./V2_WAVE_2_AUDIT.md) §6.*

| Field | Result |
| :--- | :--- |
| **Wave 2 Status** | `[x] Done` *(Round 2 `VERDICT: APPROVED`, pending atomic Wave 2 git commit)* |
| **Commit SHA** | `pending` *(working tree on top of `e144b9a` — Wave 1 `v0.1.1`)* |
| **Functional Test Count** | `132 / 132 pass` (`31` suites, `0` fail, `0` skipped, `7417ms`) |
| **Hook Latency Benchmark (`D-010` / `D-012`)** | Metric 1 JS median: `0.540 ms` (`p95: 1.322 ms`, `max: 4.275 ms`, `<= 8.0 ms`) · Metric 2 (`THROTTLED_REGIME`, `scale=1.87x`): `bare 65.366 / probe 86.183 / raw_delta 22.458 / norm_delta 12.025 ms` (`ratio=1.318x`, `p95=93.469 ms`, `2/2 pass`) |
| **`statusline` Latency & Exit Check** | Default `'two-line'` (`W2-F01` closed) · live `M669` `[Helium·Orch ✓]` `w=78/80` (`Cache 86%` & `plan` preserved, `W2-F02` closed) · `80`/`120` col CJK width ok (`L2 w=34/80`, `34/120`) · Fail-open `exit 0` on empty/malformed stdin · `NO_CRYPTO_OK` |
| **Visual QA (`?scenario=orchestrator`)** | `w2-vis-v3` `PASS` (`0` defects): `360×820` L/D `overflowOk: true` · `1024×820` L/D (`+ /fleet`) `overflowOk: true`, 3-col `@container pulse-node`, popover `hitSelf: true` · `.pulse-relay-slot` WCAG AA `5.47–7.75:1` · console/page/bad-response errors: `0` |
| **`agy plugin validate --strict --json`** | Installed `findings`: `[]` (`0` errors, `0` warnings; `rules=0`, `19` files installed, SHA-256 parity `MATCH`); repo root: `0` errors, 1 expected `AGENTS.md` warning (`L-008`) · `agy-pulse doctor --json`: `ok: true`, `version: "0.2.0"`, `5/5` pass |
| **`W2-QA` Audit Report** | [`V2_WAVE_2_AUDIT.md`](./V2_WAVE_2_AUDIT.md) — Round 2 Verdict: `VERDICT: APPROVED` |
| **Sign-off Date** | `2026-12-19` |
