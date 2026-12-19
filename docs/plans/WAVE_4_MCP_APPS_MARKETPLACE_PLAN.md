# Wave 4 Implementation Plan: Dual-Track SEP-1865 `MCP Apps (ui://)` & Marketplace Release (`WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md`)

> **Wave ID**: `Wave 4` (`v1.0.0` · Proposal `P2.7`)  
> **Goal**: Single-View-Core `PulseTransportAdapter`, SEP-1865 `MCP Apps` (`ui://model-pulse/cockpit.html` & `card.html`), App-Only Zero-Token Polling/Config RPC, Hybrid `Bus-First + On-Demand LS 1.5s`, Dual-Track Track A (`antigravity-pulse`) / Track B (`model-pulse`) Marketplace Packaging, Stitch Visual QA & V2 Release Sign-off  
> **Canonical Blueprint**: [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) (§1.3, §2, §3.4, §4, §5 `RTM-47`–`RTM-56`)  
> **Upstream RFCs**: [`docs/roadmap/architecture-v2-upgrade-design.md`](../roadmap/architecture-v2-upgrade-design.md) (§2, §6) · [`docs/roadmap/ecosystem-analysis-and-proposals.md`](../roadmap/ecosystem-analysis-and-proposals.md) (§2.4, §4, §5 `P2.7`)  
> **Companion Ledgers**: [`DECISION_LOG.md`](./DECISION_LOG.md) (`D-001`–`D-015`) · [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md) (`L-001`–`L-045`)  
> **Status**: `[x] Complete — v1.0.0` *(Wave 4 committed at `cb40370` · [`V2_WAVE_4_AUDIT.md`](./V2_WAVE_4_AUDIT.md) `APPROVED` · `V2-DOC-1` & `V2-FINAL-QA` `[x] Done` · [`V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md`](./V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md) **`VERDICT: APPROVED`**)*

---

## 1. Header, Preconditions, Downstream Consumers & RTM Scope

### 1.1 Wave Metadata

| Field | Value |
| :--- | :--- |
| **Wave ID / Version** | `Wave 4` -> **`v1.0.0`** (`package.json`, `plugin.json`, `.antigravity-plugin/plugin.json`, `src/cli/main.ts`, `src/mcp/server.ts`) |
| **Proposals Absorbed** | `P2.7` (SEP-1865 `MCP Apps (ui://)` + `Sidecar` Dual-Track Architecture, Track B Marketplace Packaging, Brand Disambiguation vs `codavidgarcia/antigravity-pulse`) |
| **Contract Decision** | **`D-015`** (`[CONTRACT_CHANGE_REQUEST]` reserved in [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) §3.4; logged atomically in [`DECISION_LOG.md`](./DECISION_LOG.md) at Wave 4 kickoff) |
| **Upstream Preconditions** | 1. **Wave 1 (`v0.1.1`, `D-012`)** committed & `V2_WAVE_1_AUDIT.md` = `PASS`: `mcp_config.json` server key renamed to `"pulse"` (`L-023`: Track A `28`-char prefix, Track B `22`-char prefix); `ComputeBudgetAdvice` v2 live; `e2e--full-system.test.ts` race resolved.<br>2. **Wave 2 (`v0.2.0`, `D-013`)** committed & `V2_WAVE_2_AUDIT.md` = `PASS`: `Orchestrator` `PLAN ⇄ EXEC` relay bar, Split Ledger, `agy-pulse statusline`, and `stampOnOrchestratorHandoff` live.<br>3. **Wave 3 (`v0.3.0`, `D-014`)** committed & `V2_WAVE_3_AUDIT.md` = `PASS`: 5-state zero-secret `BillingRegimeView`, adaptive Fuel Bar (Workspace redlines), FinOps ledger & `TurnFinOpsMetrics`, Fleet `Shadow USD` sort toggle, and `agy-pulse report` live.<br>4. Node.js `>= 20` (baseline `v24.21.0`), `agy` CLI (`v1.5.15` / live `v1.6.1+`), and npm registry reachability to install `@modelcontextprotocol/ext-apps@2.2.0` as a **`devDependency` ONLY**. |
| **Downstream Consumers** | **`V2-DOC-1` (V2 Docs Sync)**: consumes finalized dual-track manifests, `dist/mcp-app-*.html` sizes, brand disambiguation copy, and Stitch exports to update `README.md`, `DESIGN.md`, `docs/README.md`, `docs/user-guide/getting-started.md`, and `docs/developer-guide/{architecture,contributing}.md` (+ MIT attribution for bundled `@modelcontextprotocol/ext-apps`).<br>**`V2-FINAL-QA` (Release Gate)**: executes full Track A + Track B `--strict` validation, multi-viewport Light/Dark visual QA, regression sweep (`RTM-01`–`RTM-56`), and writes `docs/plans/V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md`. |
| **Target RTM Rows** | `RTM-47`, `RTM-48`, `RTM-49`, `RTM-50`, `RTM-51`, `RTM-52`, `RTM-53`, `RTM-54`, `RTM-55` (post-W4 `V2-DOC-1`), `RTM-56` (regression guard across `RTM-01`–`RTM-28`) |

### 1.2 Mandatory Pre-Read Invariants (`D-001`–`D-015`, `L-001`–`L-024`)

Every Wave 4 implementation and referee subagent (`W4-A`, `W4-B`, `W4-C`, `W4-BUILD`, `W4-QA`, `V2-DOC-1`, `V2-FINAL-QA`) MUST enforce these invariants:

- **`D-002` (Track A Canonical Sidecar URI)**: Track A retains `sidecar://antigravity-pulse/pulse_cockpit/hud` (`/` alias -> `/hud`, `/fleet` sidebar). Track B omits `sidecars/` and mounts SEP-1865 `ui://model-pulse/cockpit.html` on `aux_pane` & `global`.
- **`D-005` / `D-006` (Git-Tracked Prebuilt Bundles & Atomic Install)**: `dist/mcp-app-cockpit.html` and `dist/mcp-app-card.html` MUST remain **git-tracked** with SPDX MIT comment headers. Only `.marketplace-dist/` is added to `.gitignore`. `package.json` `"dependencies"` MUST stay empty (`{}` or omitted); `@modelcontextprotocol/ext-apps@2.2.0` lives strictly in `"devDependencies"` and is statically inlined by `esbuild`.
- **`D-007` (Zero-Token Plugin Hygiene & App-Only RPC)**: Neither Track A nor Track B may ship `rules/`, `AGENTS.md`, or `.agents/`. New polling/config tools `pulse_app_poll_snapshot` and `pulse_app_set_config` MUST declare `_meta.ui.visibility: ["app"]` so they are hidden from LLM tool schemas (**0 prompt token overhead**).
- **`D-008` (Host CSS Variable Mapping & Flexoki Contrast)**: Preserve `background: var(--pulse-bg) !important; color: var(--pulse-fg) !important;` on `body` (overriding `preload.js` `#fafafa`/`#333`), map SEP-1865 `--color-*` host variables cleanly ahead of Sidecar `--background` and Flexoki fallbacks, and maintain `>= 4.5:1` WCAG text contrast on all `*-ink` tokens.
- **`D-004` / `D-009` / `D-010` / `L-020` (OpenSSL-Free Hot Paths)**: `src/state/state-dir.ts` fallback changes and `dist/hook-probe.cjs` MUST contain **zero `node:crypto` imports**; sequential `benchmarks--hook-latency.test.cjs` keeps all unweakened calibrated guards (`JS <= 8.0ms`, `pairedDelta <= 20.0ms`, `probe <= max(50.0ms, bare+20.0ms)`, `<= 100.0ms`).
- **`D-011` / `L-022` (State Directory Compatibility)**: Existing Track A `<appDataDir>/plugin_data/antigravity-pulse` MUST be preferred if present so Track A and Track B never split-brain; fresh Track B installs fall back to `<appDataDir>/plugin_data/model-pulse`.
- **`D-012` / `L-023` (64-Char MCP Tool Prefix Ceiling)**: `mcp_config.json` keeps server key `"pulse"`. Track A prefix `mcp_antigravity-pulse_pulse_` (`28` chars -> `36` chars headroom; longest tool `pulse_get_compute_budget` = `24` chars -> total `52 <= 64`). Track B prefix `mcp_model-pulse_pulse_` (`22` chars -> `42` chars headroom; total `46 <= 64`).
- **`D-014` (Workspace & BYOK Compliance in MCP Apps)**: Both `ui://model-pulse/cockpit.html` and `ui://model-pulse/card.html` inherit Wave 3's adaptive billing rules verbatim — zero consumer `5h/Weekly` countdowns and zero `one.google.com/ai/credits` or `/credits` links for `workspace_shared_team` / `workspace_or_gcp_payg`; zero `readFileSync` on `byok-secrets.json`.
- **`L-004` (Incremental Steps RPC Only)**: On-Demand LS fallback inside `dist/mcp.cjs` calls `GetCascadeTrajectorySteps` ONLY when `status === 'CASCADE_RUN_STATUS_RUNNING'` with `stepOffset: Math.max(0, stepCount - 4)` and `disableRehydration: true`; NEVER calls `GetCascadeTrajectory` or any forbidden write RPC.
- **`L-008` (Strict Validation Target Discipline)**: Run `agy plugin validate . --json` at repo root (`0` errors, `components.rules === 0`, 1 expected `AGENTS.md` warning). Run `--strict --json` on **Track A installed dir** (`findings: []`) AND **Track B `.marketplace-dist/`** (`findings: []`, `components.sidecars === 0`, `components.rules === 0`).
- **`L-011` (Stitch API Rules)**: Always pass `--project 9409889379743133909` (never mutate `~/.stitch.json`); fetch `DESIGN` screens via positional `stitch get screen <id> --project 9409889379743133909 -f json`; decode `v1 :download` JSON `dataString` envelopes locally before `read_file` visual inspection.
- **`L-013` / `L-014` / `L-016` / `L-019` (Entrypoint & Narrow UI Hygiene)**: Preserve `require.main === module` + filename regex guard in `src/mcp/server.ts`; keep ungrouped `::-webkit-progress-value` / `::-moz-progress-bar`, `<span class="pulse-btn-label">` ellipsis, `.pulse-fleet-drawer-item .pulse-node-kind { flex: 0 0 auto; max-width: none }`, and `inline-block` `.pill` + 2-tier flex rows on `card.html`.
- **`L-024` (Mermaid 12.1 Hygiene)**: Never put HTML entities containing `;` (`&amp;`, `&lt;`, `&gt;`) inside `sequenceDiagram` message bodies.

### 1.3 Upstream Wave 1–3 Precondition Interfaces Consumed by Wave 4

- `src/types/telemetry.ts`: full `v0.3.0` domain contracts including `ComputeBudgetAdvice` v2 (with required `billingRegime: BillingRegimeId`), `OrchestratorRole`, `OrchestratorSplitSummary`, `BillingRegimeView`, `TurnFinOpsMetrics`, `FinOpsSummary`, `HudSnapshotResponse`, `TimelineSnapshotResponse`, `FleetSnapshotResponse` (incl. `topCostBurners?` & `finOpsSummary?`), `PulseUserConfig` (incl. `stampOnOrchestratorHandoff`, `preview2027CachePricing`, `pricingOverrides`), and `UnchangedEtagResponse`.
- `src/ui/hud-view.ts`, `src/ui/fleet-view.ts`, `src/ui/state.ts`, `sidecars/pulse_cockpit/styles.css`: complete Flexoki Light/Dark views with Wave 2 `PLAN ⇄ EXEC` relay bar, Split Ledger (`data-slot="orchestrator-split"`), `onToggleHandoffStamp()` (`data-action="toggle-handoff-stamp"`), `formatEffortTag('minimal')`, Wave 3 5-regime Fuel Bar, collapsible FinOps summary, and Fleet Top 5 `Quota` vs `Shadow USD` toggle.
- `src/state/state-dir.ts`: crypto-free `resolveStateDir()`, `getStatePaths()` (including `finopsLedger`/`finopsLedgerPrev`), `readJsonSafe()`, `writeJsonAtomic()`.
- `src/state/config-store.ts`: `validateConfigPatch()`, `loadConfig()`, `updateConfigPartial()`.
- `src/mcp/embed-card.ts`: existing `<agent-embed>` generator retained for non-UI clients (`agy` CLI / third-party MCP hosts without `io.modelcontextprotocol/ui`).
- `src/rpc/ls-client.ts`: 5-method read-only Connect-RPC allowlist guard.

---

## 2. Dual-Track SEP-1865 `MCP Apps` Architecture & Data Flow

### 2.1 Shared View Kernel & Dual-Track Distribution Diagram

```mermaid
flowchart TB
    subgraph Kernel["Single View Kernel (src/ui/ + sidecars/pulse_cockpit/styles.css)"]
        Views["hud-view.ts + fleet-view.ts + state.ts<br/>Flexoki Light/Dark + PLAN/EXEC + 5-State Fuel + FinOps"]
        Adapter["src/ui/transport.ts<br/>PulseTransportAdapter"]
    end

    subgraph Build["scripts/build.mjs (Zero Runtime Dependencies, D-005)"]
        UiJs["sidecars/pulse_cockpit/dist/ui.js<br/>(IIFE browser bundle)"]
        CockpitHtml["dist/mcp-app-cockpit.html (< 250KB)<br/>ext-apps 2.2.0 inlined, default-src 'none'"]
        CardHtml["dist/mcp-app-card.html (< 120KB)<br/>scrollable: false, default-src 'none'"]
        ServerBundles["dist/hook-probe.cjs + dist/mcp.cjs<br/>+ dist/cli.cjs + sidecars/.../server.mjs"]
    end

    subgraph TrackA["Track A: Local Git Install (scripts/install.mjs)"]
        AManifest["plugin.json (name: 'antigravity-pulse')"]
        ASidecar["sidecars/pulse_cockpit/ (/hud + /fleet)<br/>SidecarHttpTransport -> HTTP + 34B ETag"]
        AMcpA["dist/mcp.cjs (prefix 28ch -> 36ch headroom)<br/>+ hooks.json + skills/ + bin/agy-pulse*"]
    end

    subgraph TrackB["Track B: Marketplace (.marketplace-dist/, NO sidecars/)"]
        BManifest[".antigravity-plugin/plugin.json<br/>(name: 'model-pulse', displayName: 'Model Pulse')"]
        BMcp["dist/mcp.cjs (prefix 22ch -> 42ch headroom)<br/>+ hooks.json + skills/ + assets/logo.svg"]
        BApps["ui://model-pulse/cockpit.html (aux_pane + global)<br/>ui://model-pulse/card.html (inline)"]
    end

    subgraph Data["Hybrid Telemetry Resolution (src/mcp/server.ts)"]
        Bus["$PULSE_STATE_DIR/live-snapshot.json<br/>(antigravity-pulse -> model-pulse fallback)"]
        LsFallback["On-Demand ReadOnlyLsClient (1500ms)<br/>ONLY when stale > 2500ms + env present"]
    end

    Views --> Adapter
    Adapter --> UiJs
    Adapter --> CockpitHtml
    Adapter --> CardHtml

    UiJs --> ASidecar
    ServerBundles --> AMcpA
    AManifest --> TrackA

    CockpitHtml --> BApps
    CardHtml --> BApps
    ServerBundles --> BMcp
    BManifest --> TrackB

    AMcpA --> Bus
    BMcp --> Bus
    Bus -->|"miss or age > 2500ms"| LsFallback
```

### 2.2 SEP-1865 Capability Negotiation, App-Only Polling & Diagnostic Injection Sequence

```mermaid
sequenceDiagram
    participant Host as Antigravity 2.0 Host (UI / CLI)
    participant Mcp as dist/mcp.cjs (MCP Server)
    participant Bus as PULSE_STATE_DIR Bus
    participant LS as ReadOnlyLsClient (1500ms)
    participant View as ui://model-pulse/cockpit.html

    Host->>Mcp: initialize (capabilities.extensions["io.modelcontextprotocol/ui"])
    Mcp-->>Host: capabilities (tools, resources, io.modelcontextprotocol/ui mimeTypes)
    Host->>Mcp: resources/list and resources/read (ui://model-pulse/cockpit.html)
    Mcp-->>Host: mcp-app HTML resource (< 250KB, default-src 'none')
    Host->>Mcp: tools/call pulse_open_cockpit {} (from aux_pane or global entrypoint)
    Mcp->>Bus: Read live-snapshot.json (Bus-First <= 2500ms)
    alt Fresh snapshot (age <= 2500ms)
        Bus-->>Mcp: Snapshot (< 1 MiB)
    else Missing or stale > 2500ms and LS env present
        Mcp->>LS: Incremental read-only refresh (1500ms timeout, L-004)
        LS-->>Mcp: Live topology + quota + billingRegime
    end
    Mcp-->>Host: content + structuredContent (< 1 MiB)
    Host->>View: Render iframe + host-context-changed (theme + --color-* vars)
    View->>Host: tools/call pulse_app_poll_snapshot (visibility: ["app"], max 2 concurrent)
    Host->>Mcp: Forward poll with etag
    Mcp-->>View: 34B { unchanged: true, etag } or delta snapshot
    Note over View,Host: User clicks [+ 附加诊断] on ERROR_OR_QUOTA / Fallback / Overthinking node
    View->>Host: app.updateModelContext (compact diagnostic pill, click-only)
    View->>Host: tools/call pulse_app_set_config (immediate persist, no teardown event)
```

---

## 3. Parallel Track Decomposition, Disjoint Ownership & Peer Protocol

### 3.1 Strictly Disjoint `OWNED_WRITE_PATHS` (Matches Blueprint §4.1)

| Track ID | Execution Phase | Role | Owned Write Paths (Strictly Disjoint) | Shared Read-Only Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| **`W4-STITCH`** *(optional pre-flight)* | Phase 0 (before `W4-A` UI polish) | Stitch Design Export Refresh | `.stitch/exports/9409889379743133909/*` *(gitignored scratch, `L-011`)* | `DESIGN.md`, Stitch project `9409889379743133909` |
| **`W4-A`** | Phase 1 (emits `[CONTRACT_SYNC]` for `mcp-app.ts` first; then parallel w/ `W4-B`, `W4-C`) | `mcp-app.ts`, `PulseTransportAdapter`, Shared UI, `styles.css` & `src/apps/*` | `src/types/mcp-app.ts`<br>`src/types/index.ts`<br>`src/ui/transport.ts`<br>`src/ui/main.ts`<br>`src/ui/state.ts`<br>`src/ui/hud-view.ts`<br>`src/ui/fleet-view.ts`<br>`sidecars/pulse_cockpit/styles.css`<br>`src/apps/mcp-cockpit-entry.ts`<br>`src/apps/mcp-card-entry.ts` | `src/types/telemetry.ts`, `DESIGN.md`, `@modelcontextprotocol/ext-apps@2.2.0` `.d.ts` |
| **`W4-B`** | Phase 1 (parallel w/ `W4-A`, `W4-C` after `W4-A` locks `mcp-app.ts`) | `app-resources.ts`, App-Only RPC, Bus-First+LS `1.5s`, `$PULSE_STATE_DIR` Fallback, `server.ts` `v1.0.0` Bump & Tests (`H-03`) | `src/state/state-dir.ts`<br>`src/sidecar/server.ts`<br>`src/mcp/app-resources.ts`<br>`src/mcp/server.ts`<br>`skills/model-pulse/SKILL.md`<br>`tests/unit/mcp-app-resources.test.ts`<br>`tests/unit/mcp-tools.test.ts`<br>`tests/unit/mcp-protocol.test.ts`<br>`tests/unit/state-dir.test.ts`<br>`tests/e2e/full-system.test.ts` | `src/types/mcp-app.ts`, `src/rpc/ls-client.ts`, `src/mcp/embed-card.ts` |
| **`W4-C`** | Phase 1 (parallel w/ `W4-A`, `W4-B`) | Build HTML, `.antigravity-plugin/`, `pack-marketplace.mjs`, `.gitignore`, `v1.0.0` Bump & Contracts | `package.json`<br>`package-lock.json`<br>`plugin.json`<br>`.antigravity-plugin/plugin.json`<br>`.gitignore`<br>`scripts/build.mjs`<br>`scripts/pack-marketplace.mjs`<br>`scripts/install.mjs`<br>`src/cli/main.ts`<br>`tests/contracts/manifest-contracts.test.ts`<br>`tests/contracts/marketplace-contracts.test.ts` | `src/apps/*`, `src/types/mcp-app.ts`, `hooks.json`, `mcp_config.json` |
| **`W4-BUILD`** | Phase 2 (sequential barrier) | Build & Track B Pack Integrator | `dist/hook-probe.cjs`<br>`dist/mcp.cjs`<br>`dist/cli.cjs`<br>`dist/mcp-app-cockpit.html`<br>`dist/mcp-app-card.html`<br>`sidecars/pulse_cockpit/dist/server.mjs`<br>`sidecars/pulse_cockpit/dist/ui.js` *(+ gitignored `.marketplace-dist/`)* | Entire repository |
| **`W4-QA`** | Phase 3 (independent referee) | Wave 4 Referee + Dual-Track `--strict` & Multi-Viewport Visual QA | `docs/plans/V2_WAVE_4_AUDIT.md` | Entire repository (read-only) |
| **`V2-DOC-1`** | Post-Wave 4 (V2 Sync) | Docs Parity, `DESIGN.md`, `THIRD_PARTY_NOTICES.md` & Brand Disambiguation | `README.md`<br>`DESIGN.md`<br>`THIRD_PARTY_NOTICES.md`<br>`docs/README.md`<br>`docs/user-guide/getting-started.md`<br>`docs/developer-guide/architecture.md`<br>`docs/developer-guide/contributing.md` | Entire repository |
| **`V2-FINAL-QA`** | Release Gate (final independent referee) | V2 Final Acceptance Referee (`RTM-01`–`RTM-56`) | `docs/plans/V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md` | Entire repository (read-only) |

> **Sequential Bootstrap Note**: `W4-C` installs `"@modelcontextprotocol/ext-apps": "2.2.0"` into `"devDependencies"` (`npm install --save-dev --save-exact @modelcontextprotocol/ext-apps@2.2.0`) and confirms `"dependencies"` remains empty **before** `W4-A` runs its final `tsc --noEmit` check against `@modelcontextprotocol/ext-apps` types. `W4-A` writes `src/types/mcp-app.ts` + `src/types/index.ts` as Step 1 and broadcasts `[CONTRACT_SYNC]` immediately so `W4-B` and `W4-C` consume exact frozen constants/types.
>
> **Note on `THIRD_PARTY_NOTICES.md` & Re-Pack (`M-03`, `L-03`)**: `scripts/pack-marketplace.mjs` copies `LICENSE`, `THIRD_PARTY_NOTICES.md`, and `README.md` into `.marketplace-dist/`. `V2-DOC-1` adds the `@modelcontextprotocol/ext-apps@2.2.0` MIT/Apache license notice to `THIRD_PARTY_NOTICES.md` (documenting the bundled protocol bridge in `dist/mcp-app-*.html`) and re-runs `npm run pack:marketplace` after `V2-DOC-1` completes so the final Track B Marketplace bundle ships the updated notices. Confirm `W4-B`'s `src/sidecar/server.ts` & `tests/e2e/full-system.test.ts` ownership is strictly disjoint from `W4-A` and `W4-C` (verified: zero overlap).

### 3.2 Peer Sync Checkpoints (`[CONTRACT_SYNC]`)

1. **`CP-4.0` (`ext-apps` API & Manifest Pre-Flight)**:
   - `W4-C` installs `@modelcontextprotocol/ext-apps@2.2.0` as exact `devDependency`, verifies `package.json` `"dependencies"` is absent/`{}`, and broadcasts `[CONTRACT_SYNC]` listing `node_modules/@modelcontextprotocol/ext-apps/package.json` `"exports"` and exported helper names (`App`, `applyDocumentTheme`, `applyHostStyleVariables`, `updateModelContext`, etc.) so `W4-A` imports verified symbols only.
2. **`CP-4.1` (`W4-A` `src/types/mcp-app.ts` Freeze)**:
   - `W4-A` emits `[CONTRACT_SYNC]` with exact constants (`MCP_APP_MIME_TYPE`, `MCP_APP_COCKPIT_URI`, `MCP_APP_CARD_URI`, byte caps), `PulseTransportAdapter`, `McpAppPollParams`, `McpAppSetConfigParams`, `McpAppCardPayload`, and `McpAppCockpitPayload`. Unblocks `W4-B` and `W4-C`.
3. **`CP-4.2` (Stitch `L-011` Export & Design Token Confirmation)**:
   - If `W4-STITCH` runs updated screens on Stitch project `9409889379743133909`, decoded `screenshot_decoded.png` and `index_decoded.html` paths under `.stitch/exports/9409889379743133909/` are broadcast to `W4-A` and `V2-DOC-1` (without modifying `~/.stitch.json`).
4. **`CP-4.3` (Build, Bundle Budget & Pack Barrier — `W4-BUILD`)**:
   - Orchestrator runs `npm run typecheck && npm run build && npm run pack:marketplace && npm test` (functional parallel + benchmarks sequential). Confirms `dist/mcp-app-cockpit.html < 250KB`, `dist/mcp-app-card.html < 120KB`, zero `node:crypto` in `dist/hook-probe.cjs`, and Track B `.marketplace-dist/` clean.
5. **`CP-4.4` (`W4-QA` Audit -> `V2-DOC-1` -> `V2-FINAL-QA`)**:
   - `W4-QA` writes `docs/plans/V2_WAVE_4_AUDIT.md` (`[AUDIT_PASS]`), unlocks `V2-DOC-1`, then `V2-FINAL-QA` independently re-runs all 8 gates + multi-viewport visual matrix and signs `docs/plans/V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md`.

---

## 4. Detailed Engineering Specifications

### 4.1 Stitch UI/UX Refinement Workflow (`W4-STITCH` / `L-011` / `D-008`)

1. **Isolated Project Execution (`D-008`, `L-011`)**:
   - **NEVER** call `stitch config set project` (prevents mutating global `~/.stitch.json`).
   - Pass explicit `--project 9409889379743133909` on every Stitch CLI call.
   - Verify existing `DESIGN` screens via positional `stitch get screen <screenId> --project 9409889379743133909 -f json` (baseline screens: `af32887f71e7494e9e38e4ae4ef39b52` and `630bde1beb414834bcefe327fcf73551`), NOT solely `stitch find screens` / `export-project` (which returns only mounted `DOCUMENT` artifacts such as `16500565309143592318` `DESIGN.md`).
2. **Optional v2 Screen Generation / Variant Refinement**:
   - When generating or editing v2 mockups (`Pulse HUD v2 — PLAN/EXEC + 5-State Fuel Bar + FinOps Fold`, `Pulse Fleet v2 — Shadow USD Toggle`, `MCP Inline Card — scrollable: false 440px`), anchor prompts to `DESIGN.md` Flexoki palette (`#fffcf0`/`#f2f0e5`/`#100f0f` Light; `#100f0f`/`#1c1b1a`/`#cecdc3` Dark; 5 semantic tiers + WCAG `*-ink` tokens).
3. **Mandatory `:download` `dataString` Decoding (`L-011`)**:
   - Save raw API download JSON envelopes under gitignored `.stitch/exports/9409889379743133909/`.
   - Decode locally via a quick Node one-liner (never commit `.stitch/exports/`):
     - PNG envelope: `Buffer.from(JSON.parse(raw).dataString, 'base64')` -> `screenshot_decoded.png`
     - HTML envelope: `JSON.parse(raw).dataString` -> `index_decoded.html`
   - Visually inspect `screenshot_decoded.png` via `read_file` for narrow-width truncation before coding CSS adjustments.
4. **`DESIGN.md` Sync (executed in `V2-DOC-1` to respect Blueprint §4.1 lock table)**:
   - Document Wave 2 `PLAN ⇄ EXEC` relay bar + Split Ledger, Wave 3 5-state adaptive Fuel Bar (including Workspace/BYOK notices) + collapsible FinOps summary + Fleet `Quota / Shadow USD` sort toggle, Wave 4 SEP-1865 `--color-*` -> `--pulse-*` mapping + `[+ 附加诊断]` pill + `card.html` (`scrollable: false`, 2-tier flex rows), and `640×520` / `1024×820` responsive rules.

### 4.2 Track `W4-A`: `src/types/mcp-app.ts`, `PulseTransportAdapter`, Shared UI & `src/apps/*`

#### A. `src/types/mcp-app.ts` (re-exported by `src/types/index.ts`)

```ts
import type {
  CascadeNodeView,
  FleetSnapshotResponse,
  HudSnapshotResponse,
  PulseUserConfig,
  QuotaSummaryView,
  SmartGovernanceBanner,
  TimelineSnapshotResponse,
  UnchangedEtagResponse,
} from './telemetry';

export const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';
export const MCP_APP_EXTENSION_KEY = 'io.modelcontextprotocol/ui';
export const MCP_APP_AGY_UI_META_KEY = 'com.google.antigravity/ui';

export const MCP_APP_COCKPIT_URI = 'ui://model-pulse/cockpit.html';
export const MCP_APP_CARD_URI = 'ui://model-pulse/card.html';

export const MCP_APP_COCKPIT_MAX_BYTES = 250 * 1024;
export const MCP_APP_CARD_MAX_BYTES = 120 * 1024;
export const MCP_APP_INIT_PAYLOAD_MAX_BYTES = 1024 * 1024;
export const MCP_APP_MAX_CLIENT_CONCURRENCY = 2;

export interface McpAppEntrypoint {
  type: 'aux_pane' | 'global';
  title: string;
  hideFloatingComposer?: boolean;
}

export interface McpAppToolMeta {
  ui: {
    resourceUri?: string;
    visibility?: Array<'model' | 'app'>;
  };
  'com.google.antigravity/ui'?: {
    entrypoints?: McpAppEntrypoint[];
  };
}

export interface McpAppResourceMeta {
  ui: {
    prefersBorder: boolean;
    csp?: {
      connectDomains: string[];
      resourceDomains: string[];
    };
  };
  'com.google.antigravity/ui'?: {
    scrollable?: boolean;
  };
}

export interface McpAppPollParams {
  view: 'hud' | 'timeline' | 'fleet';
  conversationId?: string | null;
  scope?: 'conversation' | 'tree';
  etag?: string | null;
}

export interface McpAppSetConfigParams {
  inlineStampMode?: PulseUserConfig['inlineStampMode'];
  hudSortMode?: PulseUserConfig['hudSortMode'];
  timelineScope?: PulseUserConfig['timelineScope'];
  stampOnOrchestratorHandoff?: boolean;
  preview2027CachePricing?: boolean;
  smartThresholds?: Partial<PulseUserConfig['smartThresholds']>;
}

export interface McpAppCardPayload {
  kind: 'pulse_status_card';
  generatedAt: string;
  hostConnected: boolean;
  stale: boolean;
  staleAgeMs: number | null;
  conversationId: string | null;
  theme: 'auto' | 'light' | 'dark';
  includeTree: boolean;
  activeNode: CascadeNodeView | null;
  treeNodes: CascadeNodeView[]; // capped so serialized payload < 1 MiB
  quota: QuotaSummaryView | null;
  smartGovernanceBanner: SmartGovernanceBanner | null;
  summary: string;
  sidecarPill: string;
  warnings: string[];
}

export interface McpAppCockpitPayload {
  kind: 'pulse_open_cockpit';
  initialView: 'hud' | 'fleet';
  theme: 'auto' | 'light' | 'dark';
  hud: HudSnapshotResponse | null;
  fleet: FleetSnapshotResponse | null;
  truncated?: boolean;
  sidecarPill: string;
}

export interface PulseTransportAdapter {
  readonly mode: 'sidecar-http' | 'mcp-app-bridge';
  fetchHud(params: {
    conversationId?: string | null;
    etag?: string | null;
  }): Promise<HudSnapshotResponse | UnchangedEtagResponse>;
  fetchTimeline(params: {
    conversationId?: string | null;
    scope: 'conversation' | 'tree';
    etag?: string | null;
  }): Promise<TimelineSnapshotResponse | UnchangedEtagResponse>;
  fetchFleet(params: {
    etag?: string | null;
  }): Promise<FleetSnapshotResponse | UnchangedEtagResponse>;
  updateConfig(patch: Partial<PulseUserConfig>): Promise<PulseUserConfig>;
  openConversation(cascadeId: string): Promise<boolean>;
  attachNodeDiagnostics?(summaryText: string, label: string): Promise<void>;
  onThemeChange(cb: (theme: 'light' | 'dark', vars?: Record<string, string>) => void): () => void;
}
```

#### B. `src/ui/transport.ts`

1. **`createSidecarHttpTransport(options?: { baseUrl?: string }): PulseTransportAdapter`**:
   - `mode: 'sidecar-http'`
   - Delegates HTTP calls to `window.sidecar?.fetch ?? window.fetch` (preserving `x-sidecar-token` injection on `POST /api/config` and `AbortController` support).
   - `openConversation(cid)`: validates UUID regex, invokes `window.sidecar?.focusConversation?.(cid)` else `window.sidecar?.ui?.toggleConversation?.(cid)`, returns `true` if bridge method existed else `false`.
   - `attachNodeDiagnostics`: intentionally **omitted** (`undefined`) so Sidecar UI stays unchanged without dead buttons.
   - `onThemeChange`: listens to `window` `'message'` (`type: 'theme-change'`) and `matchMedia('(prefers-color-scheme: dark)')`, honoring `?theme=dark|light` query override (`L-015`).

2. **`createMcpAppBridgeTransport(options: McpAppBridgeOptions): PulseTransportAdapter`**:
   - `mode: 'mcp-app-bridge'`
   - Instantiates `App` from `@modelcontextprotocol/ext-apps` (verified at `CP-4.0` against `node_modules/@modelcontextprotocol/ext-apps/package.json` `"exports"` and `.d.ts`; zero runtime external loads).
   - Connects via `await app.connect()`, registers `app.onhostcontextchanged` and `app.ontoolresult`, calls `applyDocumentTheme` & `applyHostStyleVariables` when present on host context.
   - **Concurrency Semaphore (`<= 2`)**: internal FIFO async queue enforcing at most `MCP_APP_MAX_CLIENT_CONCURRENCY` (`2`) simultaneous `app.callServerTool()` invocations (well below Antigravity host's 24-request ceiling).
   - **`fetchHud` / `fetchTimeline` / `fetchFleet`**: call `app.callServerTool({ name: 'pulse_app_poll_snapshot', arguments: { view, conversationId, scope, etag } })`, parse `structuredContent` (or JSON text fallback), handle `{ unchanged: true, etag }` cleanly.
   - **`updateConfig(patch)`**: immediately calls `app.callServerTool({ name: 'pulse_app_set_config', arguments: patch })` — **no reliance on `ui/resource-teardown`**, since Antigravity host does not emit teardown events. Handles `stampOnOrchestratorHandoff` (W2 `onToggleHandoffStamp()`) and `preview2027CachePricing` (W3); `pricingOverrides` stays CLI/`config.json`-only to keep interactive MCP App schemas minimal.
   - **`openConversation(cid)`**: copies UUID via `navigator.clipboard?.writeText(cid)` (graceful no-op if blocked by sandbox) and returns `false` so UI surfaces a concise `"已复制会话 ID — 请在侧边栏切换"` status note.
   - **`attachNodeDiagnostics(summaryText, label)`**: invoked **strictly on user button click** (`[+ 附加诊断]`). Calls `app.updateModelContext({ content: [{ type: 'text', text: '[' + label + '] ' + summaryText }] })` (verified signature in `CP-4.0` `.d.ts`). Never auto-injects!
   - **Visibility Pause**: stops polling whenever `document.visibilityState === 'hidden'`, resuming immediately on visible (same discipline as existing `src/ui/state.ts`).
   - **Tree-Shaking Note (`L-02`)**: Because `src/ui/transport.ts` exports both `createSidecarHttpTransport` (which references `window.fetch`) and `createMcpAppBridgeTransport`, `esbuild --bundle` in `scripts/build.mjs` MUST tree-shake the unused Sidecar transport out of `dist/mcp-app-*.html`. Static `fetch(` checks run strictly against the **compiled `dist/mcp-app-*.html` bundles** (not `src/ui/transport.ts` source); if `esbuild` ever retains dead `window.fetch` code, split into `src/ui/transport-sidecar.ts` and `src/ui/transport-mcp-app.ts` cleanly.

#### C. Shared UI Updates (`src/ui/main.ts`, `src/ui/state.ts`, `src/ui/hud-view.ts`, `src/ui/fleet-view.ts`, `sidecars/pulse_cockpit/styles.css`)

- **`src/ui/state.ts`**:
  - Extend `mountPulseUi(root: HTMLElement, options?: MountPulseUiOptions): () => void` where:
    ```ts
    export interface MountPulseUiOptions {
      transport?: PulseTransportAdapter;
      initialView?: PulseViewMode;
      initialHudSnapshot?: HudSnapshotResponse | null;
      initialFleetSnapshot?: FleetSnapshotResponse | null;
      allowViewSwitch?: boolean; // true inside MCP App cockpit so aux_pane & global can switch /hud <-> /fleet
      onDiagnosticAttached?: (label: string) => void;
    }
    ```
  - Default when `options.transport` is omitted: `createSidecarHttpTransport()`, preserving 100% backward compatibility with `sidecars/pulse_cockpit/dist/ui.js`.
  - When `options.allowViewSwitch` is `true` (`mcp-app-cockpit.html`), render a compact view switch pill (`HUD` / `Fleet`) in the top bar without breaking `360px` single-row tab overflow.
  - Wire `onAttachDiagnostics` in `HudRenderBindings` **only** when `transport.attachNodeDiagnostics` is defined.
- **`src/ui/hud-view.ts`**:
  - Add optional `onAttachDiagnostics?(node: CascadeNodeView): void` to `HudRenderBindings`.
  - On abnormal node cards (`node.phase === 'ERROR_OR_QUOTA' || node.routingStatus === 'mismatch_or_fallback' || node.retryCount > 0 || node.contextWindow.level === 'critical_85'`), when `bindings.onAttachDiagnostics` is present, render compact button:
    ```html
    <button type="button" class="pulse-btn-compact pulse-attach-diag-btn" data-action="attach-diagnostics" data-node-id="..." title="附加节点诊断到下一条消息">
      <span class="pulse-btn-label">+ 附加诊断</span>
    </button>
    ```
  - Diagnostic text template (zero prompt bodies, zero secrets, escaped/bounded `< 600` chars):
    ```text
    Model Pulse 诊断 · <role|title> (<cid.slice(0,8)>) · 阶段=<phase> · 请求=<req> -> 实返=<served> (<routingStatus>) · 重试=<retryCount> · CTX=<pct>% · Cache=<cacheHitPct>% · 5h余量=<pct|regime>
    ```
  - Also attach `[+ 附加诊断]` inside Timeline cards flagged `isStrictApexOverthinking` (or `isOverthinkingTurn`) when inside MCP App Cockpit.
- **`src/ui/fleet-view.ts`**:
  - Accept optional `transport` / `onSwitchToHud` callback cleanly; preserve all Wave 3 billing regime headers, Workspace redlines, and `Quota` vs `Shadow USD` sort toggle.
- **`src/ui/main.ts`**:
  - Explicitly pass `transport: createSidecarHttpTransport()` into `mountPulseUi(mountRoot, { transport })`; retain `?theme=dark|light` override (`L-015`).
- **`sidecars/pulse_cockpit/styles.css`** (SEP-1865 theme mapping + `D-008` guard):
  - Upgrade the host-variable mapping block in `:root` and inside BOTH `[data-resolved-theme="light"]` and `[data-resolved-theme="dark"]`:
    ```css
    --pulse-bg: var(--color-background-primary, var(--background, var(--pulse-paper)));
    --pulse-surface: var(--color-background-secondary, var(--card, var(--secondary, var(--pulse-surface-base))));
    --pulse-surface-alt: var(--color-background-tertiary, var(--muted, var(--pulse-surface-raised)));
    --pulse-fg: var(--color-text-primary, var(--foreground, var(--pulse-ink)));
    --pulse-muted: var(--color-text-secondary, var(--muted-foreground, var(--muted, var(--pulse-ink-muted))));
    --pulse-border: var(--color-border-primary, var(--border, var(--pulse-line)));
    --pulse-accent: var(--color-text-info, var(--primary, var(--pulse-tier-workhorse)));
    --pulse-critical: var(--color-text-danger, var(--destructive, var(--pulse-tier-alert)));
    ```
  - Add `.pulse-attach-diag-btn` (compact `24px` height on `<= 420px`, crisp `1px solid var(--pulse-tier-alert)` border when error/fallback or `--pulse-tier-orchestrator` when overthinking, `>= 4.5:1` `*-ink` text).
  - Add `.pulse-view-switcher` pill styling for `mcp-app-cockpit.html` (`flex: 0 0 auto`, fits `360px` topbar with `scrollWidth <= clientWidth`).
  - Keep **ALL** `L-012` (`overflow: clip` on `.pulse-progress`), `L-014` (ungrouped vendor `<progress>` selectors + `<span class="pulse-btn-label">`), `L-016` (`.pulse-fleet-drawer-item .pulse-node-kind { flex: 0 0 auto; max-width: none }`), and `D-008` (`body !important`) invariants intact.

#### D. `src/apps/mcp-cockpit-entry.ts` & `src/apps/mcp-card-entry.ts`

1. **`src/apps/mcp-cockpit-entry.ts`** (`dist/mcp-app-cockpit.html`, budget `< 250KB`):
   - Creates `McpAppBridgeTransport`, waits for initial `toolResult.structuredContent` (`McpAppCockpitPayload`) or performs first `fetchHud`/`fetchFleet` poll (handles `{}` launch from `aux_pane` or `global` cleanly!).
   - Mounts `mountPulseUi(root, { transport, initialView, initialHudSnapshot, initialFleetSnapshot, allowViewSwitch: true })`.
   - Applies host theme variables & `data-resolved-theme` dynamically on `onhostcontextchanged` (`light` / `dark` luminance detection).
   - Zero external URLs, zero `fetch()` network calls outside `app.callServerTool()`, zero `eval()` / `new Function()`, clean under `default-src 'none'`.
2. **`src/apps/mcp-card-entry.ts`** (`dist/mcp-app-card.html`, budget `< 120KB`, `scrollable: false`):
   - Lightweight dedicated renderer (does NOT pull in full Timeline/Fleet view controllers to stay well under `120KB`!).
   - Imports pure helpers (`escapeHtml`, `formatDurationCompact`, `formatPct`, `formatTokensCompact`, `formatDeltaQuotaPct`) + `App` bridge from `@modelcontextprotocol/ext-apps` (single-shot `ontoolresult` render + theme sync + optional `[+ 附加诊断]` pill on abnormal nodes).
   - Follows `L-019` strictly: `display: inline-block` `.pill` ellipsis (`.pill-model { max-width: 165px }`), 2-tier flex topology rows (max 5 visible nodes + `"+N more"` footer summary to honor `scrollable: false` without vertical scrollbars!), `2×2` `@media (max-width: 460px)` fuel strip (honoring Wave 3 Billing Regime: Workspace zero countdowns & zero credits links; BYOK no-fallback badge).
   - All text escaped with `escapeHtml()`; zero external URLs; zero `<script src=...>`.

---

### 4.3 Track `W4-B`: `app-resources.ts`, `src/mcp/server.ts`, `$PULSE_STATE_DIR` Fallback & `SKILL.md`

#### A. `src/state/state-dir.ts` (`D-011` + Track B Fallback, Zero `node:crypto`)

Update `resolveStateDir()` ONLY (leaving `finopsLedger`/`finopsLedgerPrev` and crypto-free `writeJsonAtomic` untouched):

```ts
export function resolveStateDir(overrideDir?: string): string {
  const trimmedOverride = overrideDir?.trim();
  const envStateDir = process.env.ANTIGRAVITY_PULSE_STATE_DIR?.trim();
  const pluginData = process.env.PLUGIN_DATA?.trim();
  const appDataDir =
    process.env.ANTIGRAVITY_APP_DATA_DIR?.trim() ||
    process.env.ANTIGRAVITY_DATA_DIR?.trim() ||
    path.join(os.homedir(), '.gemini', 'antigravity');

  if (trimmedOverride) return path.resolve(trimmedOverride);
  if (envStateDir) return path.resolve(envStateDir);
  if (pluginData) return path.resolve(pluginData);

  const legacyDir = path.join(appDataDir, 'plugin_data', 'antigravity-pulse');
  if (existsSync(legacyDir)) {
    return path.resolve(legacyDir);
  }
  return path.resolve(path.join(appDataDir, 'plugin_data', 'model-pulse'));
}
```

> **Test Migration Note**: Update `tests/unit/state-dir.test.ts` lines 59–74 to assert both cases: (a) non-existent `ANTIGRAVITY_DATA_DIR` resolves to `.../plugin_data/model-pulse`, and (b) when `.../plugin_data/antigravity-pulse` already exists on disk, it takes precedence over `model-pulse` (zero split-brain!).

#### B. `src/mcp/app-resources.ts`

```ts
export interface McpResourceDescriptor {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: typeof MCP_APP_MIME_TYPE;
  _meta: McpAppResourceMeta;
}

export interface McpResourceReadResult {
  contents: Array<{
    uri: string;
    mimeType: typeof MCP_APP_MIME_TYPE;
    text: string;
    _meta: McpAppResourceMeta;
  }>;
}

export function listMcpAppResources(): McpResourceDescriptor[];
export function readMcpAppResource(uri: string, options?: { distDir?: string }): McpResourceReadResult;
```

- Resolves HTML path from `options?.distDir`, else `path.resolve(__dirname)` (`dist/` when bundled as `dist/mcp.cjs`), else fallback `path.resolve(process.cwd(), 'dist')` for `.test-dist/` unit tests.
- Enforces byte caps strictly before returning (`cockpit <= 250 * 1024`, `card <= 120 * 1024`); throws `Error` mapped to JSON-RPC `-32002` / `-32602` on unknown URI.
- Metadata:
  - `ui://model-pulse/cockpit.html`: `{ ui: { prefersBorder: false, csp: { connectDomains: [], resourceDomains: [] } } }`
  - `ui://model-pulse/card.html`: `{ ui: { prefersBorder: false, csp: { connectDomains: [], resourceDomains: [] } }, 'com.google.antigravity/ui': { scrollable: false } }`

#### C. `src/mcp/server.ts` (`io.modelcontextprotocol/ui`, App-Only RPC & Hybrid `Bus-First`)

1. **Version & Capability Negotiation**:
   - Bump `MCP_SERVER_VERSION = '1.0.0'` (keep `MCP_SERVER_NAME = 'antigravity-pulse'` for backward compatibility unless superseded by a future CCR).
   - Track `clientSupportsUi: boolean` per stdio session inside `startMcpServer()` (and accept optional `clientSupportsUi?: boolean` override inside `McpServerContext` for stateless unit tests).
   - Detection logic during `initialize`:
     ```ts
     const uiExt = isPlainRecord(params.capabilities) &&
       isPlainRecord(params.capabilities.extensions)
         ? params.capabilities.extensions[MCP_APP_EXTENSION_KEY]
         : undefined;
     const clientSupportsUi = Boolean(uiExt);
     ```
   - `initialize` response:
     ```json
     {
       "protocolVersion": "<reqVersion>",
       "capabilities": {
         "tools": { "listChanged": false },
         "resources": { "listChanged": false },
         "extensions": {
           "io.modelcontextprotocol/ui": {
             "mimeTypes": ["text/html;profile=mcp-app"]
           }
         }
       },
       "serverInfo": { "name": "antigravity-pulse", "version": "1.0.0" }
     }
     ```
   - Add `resources/list` -> `{ resources: listMcpAppResources() }` and `resources/read` -> `readMcpAppResource(uri)` (returning `-32002 Resource not found` for unknown URIs).

2. **Full Tool Surface (6 Tools — Strictly `<= 64` Chars on Both Tracks, `L-023`)**:

   | Tool Name | Chars | Track A Full (`+28`) | Track B Full (`+22`) | `_meta.ui.visibility` | UI Resource & Entrypoints |
   | :--- | ---: | ---: | ---: | :--- | :--- |
   | `pulse_status_card` | 17 | 45 <= 64 | 39 <= 64 | `["model", "app"]` | `ui://model-pulse/card.html` (inline; `<agent-embed>` fallback if host lacks `io.modelcontextprotocol/ui`) |
   | `pulse_open_cockpit` | 18 | 46 <= 64 | 40 <= 64 | `["model", "app"]` | `ui://model-pulse/cockpit.html`; `entrypoints`: `[{ type: "aux_pane", title: "Model Pulse", hideFloatingComposer: true }, { type: "global", title: "Pulse Fleet" }]` |
   | `pulse_get_compute_budget` | 24 | 52 <= 64 | 46 <= 64 | `["model", "app"]` | None (Wave 1 v2 + Wave 3 required `billingRegime`) |
   | `pulse_set_preference` | 20 | 48 <= 64 | 42 <= 64 | `["model", "app"]` | None (atomic `config.json` patch) |
   | **`pulse_app_poll_snapshot`** | 23 | 51 <= 64 | 45 <= 64 | **`["app"]`** *(0 LLM tokens)* | App-Only: `view: 'hud' \| 'timeline' \| 'fleet'`, `conversationId?`, `scope?`, `etag?` (`34B` hit) |
   | **`pulse_app_set_config`** | 20 | 48 <= 64 | 42 <= 64 | **`["app"]`** *(0 LLM tokens)* | App-Only: immediate atomic persistence via `updateConfigPartial` (no teardown event) |

   > **Note on `tools/list` & `visibility: ["app"]`**: Per SEP-1865, MCP servers declare all tools in `tools/list` with `_meta.ui.visibility: ["app"]` on app-only tools so the host filters them out of the LLM prompt schema while routing `app.callServerTool()` calls from `ui://` iframes. Unit tests verify both `_meta.ui.visibility` equality `['app']` and that `tools/call` executes cleanly.

3. **Hybrid `Bus-First <= 2500ms` + `On-Demand LS 1500ms` Fallback (`loadMcpTelemetry`)**:
   - **Invert** the existing v0.1.0 ordering (which queried LS unconditionally whenever env vars existed):
     1. Always read `$PULSE_STATE_DIR/live-snapshot.json` + `quota-cache.json` + `model-map.json` + `config.json`.
     2. Compute `busAgeMs = nowMs - Date.parse(snapshot.updatedAt)`.
     3. If `snapshot !== null && snapshot.hostConnected && Number.isFinite(busAgeMs) && busAgeMs <= 2500` **and** `!options.forceLsRefresh`: return immediately from Bus (**0 RPC calls** — fast path for Track A with running Sidecar!).
     4. Otherwise (Bus missing, offline, or stale `> 2500ms`, e.g., **Track B Marketplace without Sidecar**), if `ANTIGRAVITY_LS_ADDRESS` & `ANTIGRAVITY_CSRF_TOKEN` are present, execute ONE read-only `ReadOnlyLsClient` incremental refresh (`timeoutMs: 1500`, `L-004` `stepOffset` only on `RUNNING`, max 12 cascades). Also call `detectBillingRegime()` (zero-secret) and `buildTimelineTurns()` / `buildFleetSnapshot()` on demand when `pulse_app_poll_snapshot` asks for `timeline` or `fleet` without a fresh Bus snapshot!
     5. Keep `stale` flag threshold (`> 30_000ms` for warning banners) distinct from the `2500ms` Bus-First refresh trigger.
     6. `pulse_open_cockpit`: all input args optional (handles host `{}` entrypoint launch). Truncate oldest idle `treeNodes` / `projects[].trees` iteratively if `Buffer.byteLength(JSON.stringify(payload), 'utf8') > MCP_APP_INIT_PAYLOAD_MAX_BYTES - 16384` (strictly `< 1 MiB`, setting `truncated: true`).

4. **`skills/model-pulse/SKILL.md` Update (`D-007` + `L-021`)**:
   - Document `pulse_open_cockpit` (for `aux_pane` / `global` interactive cockpit) and note `pulse_status_card`'s SEP-1865 `ui://` upgrade with `<agent-embed>` CLI fallback.
   - Keep **all** locked keys required by `tests/contracts/manifest-contracts.test.ts` (`recommendedSubagentModel`, `reason`, `warnings`, `embedTag`, `sidecarPill`, `sidecar://antigravity-pulse/pulse_cockpit/hud`, `< 18,000 B`, zero deprecated keys `recommendedTier` / `quotaPressure` / `swarmDensity` / `'argon'` advice).

---

### 4.4 Track `W4-C`: `scripts/build.mjs`, Manifests, `scripts/pack-marketplace.mjs`, `.gitignore` & Contracts

#### A. `scripts/build.mjs` (Single-File HTML Inline Bundling)

Extend `scripts/build.mjs` (keeping the 5 existing bundles unchanged) with a `buildMcpAppHtml()` step:
1. Run `esbuild.build({ entryPoints: [entry], bundle: true, write: false, platform: 'browser', target: 'es2022', format: 'iife', minify: true, sourcemap: false, legalComments: 'none' })` for:
   - `src/apps/mcp-cockpit-entry.ts` -> inline into `dist/mcp-app-cockpit.html`
   - `src/apps/mcp-card-entry.ts` -> inline into `dist/mcp-app-card.html`
2. Read `sidecars/pulse_cockpit/styles.css` (full stylesheet for cockpit; compact card-only inline CSS module or trimmed CSS for `card.html` so `card.html` easily clears `< 120KB`).
3. Safely escape inline closures (`js.replace(/<\/script/gi, '<\\/script')`, `css.replace(/<\/style/gi, '<\\/style')`).
4. Emit strict self-contained HTML5 shell with zero external links:
   ```html
   <!-- SPDX-License-Identifier: MIT | Copyright (c) 2026 springtian <springtian@gmail.com> -->
   <!doctype html>
   <html lang="zh-CN">
     <head>
       <meta charset="utf-8" />
       <meta name="viewport" content="width=device-width, initial-scale=1.0" />
       <meta name="color-scheme" content="light dark" />
       <title>Model Pulse</title>
       <style>/* inlined CSS */</style>
     </head>
     <body>
       <div id="pulse-app" class="pulse-app" data-view="hud" data-theme-mode="auto">
         <main id="app" class="pulse-main" aria-live="polite"></main>
       </div>
       <script>/* inlined IIFE */</script>
     </body>
   </html>
   ```
5. Hard build-time guards inside `scripts/build.mjs`:
   - `cockpitBytes < 250 * 1024` (else `process.exit(1)`)
   - `cardBytes < 120 * 1024` (else `process.exit(1)`)
   - Assert zero `node:crypto` in `dist/hook-probe.cjs` (optional fast check, also enforced in contract tests)
   - Log exact byte sizes for all 7 bundles (`5` JS/MJS/CJS + `2` HTML).

#### B. Manifests, `package.json` & `.gitignore`

- **`package.json`**:
  - `"version": "1.0.0"`
  - `"dependencies"`: **MUST remain absent or `{}`** (zero runtime deps!).
  - `"devDependencies"`: add `"@modelcontextprotocol/ext-apps": "2.2.0"` (exact pin).
  - `"scripts"`: add `"pack:marketplace": "node scripts/pack-marketplace.mjs"`.
  - `"files"`: unchanged (keeps `"dist/"`, `"sidecars/"`, `"skills/"`, `"bin/"`; NEVER adds `.antigravity-plugin/`, `.agents/`, `rules/`, `AGENTS.md`).
- **`.gitignore`**:
  - Append `.marketplace-dist/` (NEVER add `dist/` or `sidecars/pulse_cockpit/dist/`, `D-005`).
- **Root `plugin.json` (Track A)**:
  - Keep `"name": "antigravity-pulse"`, `"displayName": "Model Pulse"`, set `"version": "1.0.0"`.
  - Add `"$schema"` *(verify exact URI accepted by `agy plugin validate --strict --json` during `W4-C`; e.g., check Antigravity plugin schema — if `agy` rejects unknown remote `$schema`, verify against installed reference plugins in `~/.gemini/config/plugins/` before finalizing)*, `"license": "MIT"`, `"keywords": ["model-pulse", "observability", "telemetry", "multi-agent", "subagent", "swarm", "finops", "mcp-apps", "flexoki"]`.
  - Update `suggestedPrompts` to cover `pulse_status_card`, `pulse_get_compute_budget`, and `pulse_open_cockpit`.
- **`.antigravity-plugin/plugin.json` (Track B Marketplace)**:
  ```json
  {
    "$schema": "<verified-in-W4-C-via-agy-plugin-validate>",
    "name": "model-pulse",
    "displayName": "Model Pulse",
    "version": "1.0.0",
    "description": "Multi-agent topology, routing trust, and FinOps cockpit for Google Antigravity 2.0 — real-time model verification, Subagent/Swarm trees, 2027 cache-bust ledger, and SEP-1865 MCP Apps (zero idle tokens).",
    "author": {
      "name": "springtian",
      "url": "https://github.com/springtian1982"
    },
    "homepage": "https://github.com/springtian1982/antigravity-pulse",
    "repository": "https://github.com/springtian1982/antigravity-pulse",
    "license": "MIT",
    "keywords": [
      "model-pulse",
      "observability",
      "telemetry",
      "multi-agent",
      "subagent",
      "swarm",
      "finops",
      "mcp-apps",
      "flexoki"
    ],
    "logo": "assets/logo.svg",
    "suggestedPrompts": [
      "Open the Model Pulse cockpit to inspect active subagents and routing trust",
      "Show a live Model Pulse status card for this conversation",
      "Check my 4-bucket quota budget before spawning parallel subagents"
    ]
  }
  ```
  - Note: `displayName` `"Model Pulse"` satisfies Marketplace rule prohibiting `Antigravity` / `Gemini` / `Claude` / `Cursor` prefixes; brand copy clearly differentiates from `codavidgarcia/antigravity-pulse`.
- **`scripts/install.mjs` (Track A)**:
  - Ensure `.antigravity-plugin/` is never copied into Track A install target (`~/.gemini/config/plugins/antigravity-pulse/`); Track A continues shipping root `plugin.json` (`antigravity-pulse`) + `sidecars/pulse_cockpit/` + `dist/*.cjs` + `dist/mcp-app-*.html`.
- **`src/sidecar/server.ts` (`W4-B` locked)**:
  - Bump `/api/health` `version` (line 162) to `'1.0.0'` (disjoint from `W4-A` and `W4-C`).
- **`src/cli/main.ts`**:
  - Bump `CLI_VERSION = '1.0.0'`.
  - Keep `REQUIRED_PLUGIN_FILES` accurate (optionally check `dist/mcp-app-cockpit.html` & `dist/mcp-app-card.html` in `doctor`).

#### C. `scripts/pack-marketplace.mjs` (Track B Builder & Strict Gate)

1. Removes and recreates `.marketplace-dist/` strictly inside `REPO_ROOT` (asserts resolved path ends with `/.marketplace-dist` before `rmSync` for safety).
2. Copies **explicit allowlist ONLY**:
   - `.antigravity-plugin/plugin.json` -> `.marketplace-dist/.antigravity-plugin/plugin.json`
   - `hooks.json`
   - `mcp_config.json`
   - `skills/model-pulse/SKILL.md`
   - `assets/logo.svg`
   - `LICENSE`, `THIRD_PARTY_NOTICES.md`, `README.md`
   - `dist/hook-probe.cjs`, `dist/mcp.cjs`, `dist/mcp-app-cockpit.html`, `dist/mcp-app-card.html`
3. Asserts **hard exclusions**:
   - `!existsSync(dir + '/sidecars')`
   - `!existsSync(dir + '/rules')`
   - `!existsSync(dir + '/AGENTS.md')`
   - `!existsSync(dir + '/.agents')`
   - `!existsSync(dir + '/plugin.json')` (`.antigravity-plugin/plugin.json` is sole manifest in Track B!)
   - `!existsSync(dir + '/dist/cli.cjs')` & `!existsSync(dir + '/bin')` (no Track A Sidecar/CLI artifacts in Marketplace zip dir).
4. Checks `("mcp_model-pulse_pulse_" + tool.name).length <= 64` for every tool registered by `dist/mcp.cjs`.
5. Invokes `agy plugin validate .marketplace-dist --strict --json` (via `--skip-validate` opt-out ONLY for isolated unit tests lacking `agy` on `PATH`); parses JSON and asserts `findings.length === 0`, `components.sidecars === 0`, `components.rules === 0`, `components.hooks === 1`, `components.mcpServers === 1`, `components.skills === 1`.
6. Prints crisp JSON/text summary with total bundle byte count and individual `mcp-app-*.html` byte counts.

---

## 5. Multi-Viewport Light/Dark Visual QA Matrix & Mock `postMessage` Harness

Before `W4-QA` / `V2-FINAL-QA` sign-off, inspect all **4 UI surfaces** across **3 viewports × 2 polarities** using headless Chromium/Playwright against:
- Track A Sidecar: `node scripts/preview-ui.mjs --port 0` (`?theme=light|dark`, `?scenario=dense|orchestrator|byok|workspace-team|finops-cache-bust`)
- Track B MCP Apps: ephemeral in-process mock host harness (served on `127.0.0.1:0` during QA — **no polluted repo files!**) hosting `dist/mcp-app-cockpit.html` and `dist/mcp-app-card.html` inside `<iframe sandbox="allow-scripts">` with real CSP `default-src 'none'` meta/header simulation and full SEP-1865 `postMessage` host stub (`ui/initialize`, `ui/notifications/host-context-changed` pushing Flexoki + `--color-*` tokens, `ui/notifications/tool-result`, `tools/call` routing `pulse_app_poll_snapshot` w/ `34B` ETag & `pulse_app_set_config`, and `ui/update-model-context` capture array `window.__mcpMock.contextAttachments`).

| Check ID | Surface | Viewport | Polarity | Scenario / Mode | Mandatory Visual & DOM Assertions |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **W4-V1** | `/hud` (Track A) | `360×820` | Light & Dark | `dense` / `orchestrator` | Zero regression vs W2/W3; `scrollWidth === clientWidth`; no `[+ 附加诊断]` button (Sidecar mode). |
| **W4-V2** | `/fleet` (Track A) | `640×520` & `1024×820` | Light & Dark | `finops-cache-bust` | Multi-column grid at `>= 640px`; Top 5 `Quota`/`Shadow USD` toggle legible; zero clipping; `>= 4.5:1` contrast. |
| **W4-V3** | `mcp-app-cockpit.html` | `360×820` | Light & Dark | `aux_pane` (`hud`), `alert` | `default-src 'none'` **0 CSP/console errors**; SEP-1865 `--color-*` host theme sync works; `[+ 附加诊断]` pill visible on `ERROR_OR_QUOTA` / `Fallback` node and clicking records `updateModelContext` payload; view switcher fits `360px`. |
| **W4-V4** | `mcp-app-cockpit.html` | `640×520` | Light & Dark | `aux_pane` (`hud` -> `timeline` -> `quota`) | `pulse_app_poll_snapshot` concurrency never exceeds `2`; `34B` ETag hits confirmed; toggling `inlineStampMode` emits immediate `pulse_app_set_config`. |
| **W4-V5** | `mcp-app-cockpit.html` | `1024×820` | Light & Dark | `global` (`fleet`), `workspace-team` | Zero consumer `5h/Weekly` countdowns & zero `one.google.com/ai/credits`; `Shadow USD` sort works; `scrollWidth === clientWidth`. |
| **W4-V6** | `mcp-app-card.html` | `360×820` | Light & Dark | Inline narrow (`dense` / `byok`) | **`scrollable: false` contract**: `scrollWidth <= clientWidth` AND zero internal scrollbar; `L-019` `inline-block` `.pill` ellipsis; `2×2` fuel strip; BYOK no-fallback badge crisp. |
| **W4-V7** | `mcp-app-card.html` | `640×520` & `1024×820` | Light & Dark | Inline standard (`workspace-team`) | 2-tier flex topology rows crisp; zero consumer countdowns/credits links; `>= 4.5:1` contrast; **0 console/network errors**. |

---

## 6. Test Plan & Verification Commands

### 6.1 New & Updated Automated Tests

1. **`tests/unit/mcp-app-resources.test.ts` (New — `W4-B`, `L-02`)**:
   - Reads **compiled** `dist/mcp-app-cockpit.html` & `dist/mcp-app-card.html` (never false-positiving on shared `src/ui/transport.ts` source); asserts `< 250 * 1024` (`256,000 B`) & `< 120 * 1024` (`122,880 B`) byte budgets, SPDX MIT header, MIME `text/html;profile=mcp-app`, `card` `_meta['com.google.antigravity/ui'].scrollable === false`, zero external URLs (`http://`, `https://` in `src=`/`href=`/`url(`/`@import`), zero `fetch(` surviving in compiled `dist/mcp-app-*.html` (verifying `esbuild` tree-shook `createSidecarHttpTransport` cleanly under `default-src 'none'`), and zero `node:crypto`.
   - Unknown URI throws / returns `-32002`.
2. **`tests/unit/mcp-protocol.test.ts` (Updated — `W4-B`)**:
   - `initialize` capability negotiation WITH `extensions["io.modelcontextprotocol/ui"]` vs WITHOUT.
   - `resources/list` & `resources/read` over both NDJSON and UTF-8 `Content-Length` framing.
   - `tools/list` returns all 6 tools; asserts `pulse_app_poll_snapshot` & `pulse_app_set_config` declare `_meta.ui.visibility: ["app"]`; asserts `pulse_open_cockpit` defines `aux_pane` (`hideFloatingComposer: true`) + `global` entrypoints with zero required args.
3. **`tests/unit/mcp-tools.test.ts` (Updated — `W4-B`)**:
   - `pulse_status_card` returns `structuredContent` when `clientSupportsUi: true`, vs `<agent-embed>` + `sidecarPill` fallback when `false`.
   - `pulse_open_cockpit` accepts `{}` empty args and enforces `< 1 MiB` payload cap with synthetic giant trajectory tree (`truncated: true`).
   - `pulse_app_poll_snapshot` returns `34B` `{ unchanged: true, etag }` on cache hit for `hud`/`timeline`/`fleet`.
   - `pulse_app_set_config` validates & persists immediately to `config.json`.
   - Hybrid `Bus-First <= 2500ms` (asserts 0 mock LS RPC hits when fresh) vs `On-Demand LS 1500ms` fallback (asserts LS queried once when snapshot age `2501ms` or missing; asserts `L-004` `stepOffset` only for `RUNNING` & zero `GetCascadeTrajectory`).
4. **`tests/unit/state-dir.test.ts` (Updated — `W4-B`)**:
   - Verifies fallback order: explicit override > `ANTIGRAVITY_PULSE_STATE_DIR` > `PLUGIN_DATA` > existing `<appDataDir>/plugin_data/antigravity-pulse` > `<appDataDir>/plugin_data/model-pulse`.
5. **`tests/contracts/manifest-contracts.test.ts` (Updated — `W4-C`, `H-03`)**:
   - Update hardcoded 3-tool array at **line 288** to assert all **6** SEP-1865 `tools/list` tools (`pulse_status_card`, `pulse_open_cockpit`, `pulse_get_compute_budget`, `pulse_set_preference`, `pulse_app_poll_snapshot`, `pulse_app_set_config`), verifying the **4** model-visible tools (`visibility` omitted or `['model', 'app']`) vs the **2** app-only tools (`_meta.ui.visibility: ['app']` stripped from LLM schemas by the host per SEP-1865).
   - `package.json`: `version === '1.0.0'`, zero runtime `dependencies`, `@modelcontextprotocol/ext-apps === '2.2.0'` in `devDependencies`.
   - Root `plugin.json`: `name: 'antigravity-pulse'`, `displayName: 'Model Pulse'`, `version: '1.0.0'`, `license: 'MIT'`, `keywords` non-empty.
   - `mcp_config.json` `"pulse"` prefix length `<= 64` for every tool (`mcp_antigravity-pulse_pulse_`, `28` chars) and `SKILL.md` v2 keys preserved (`L-021`).
   - `.gitignore` contains `.marketplace-dist/` and does NOT ignore `dist/` or `sidecars/pulse_cockpit/dist/` (`D-005`).
   - `dist/mcp-app-*.html` tracked & within byte budgets; zero `node:crypto` in `dist/hook-probe.cjs`.
6. **`tests/contracts/marketplace-contracts.test.ts` (New — `W4-C`)**:
   - Runs `scripts/pack-marketplace.mjs` and inspects `.marketplace-dist/`:
     - `.antigravity-plugin/plugin.json` exists (`name: 'model-pulse'`, `displayName: 'Model Pulse'`, `version: '1.0.0'`, `license: 'MIT'`, `keywords` non-empty, `displayName` does NOT start with `Antigravity|Gemini|Claude|Cursor`).
     - Includes `LICENSE`, `THIRD_PARTY_NOTICES.md`, `README.md`, `hooks.json`, `mcp_config.json`, `skills/model-pulse/SKILL.md`, `assets/logo.svg`, `dist/hook-probe.cjs`, `dist/mcp.cjs`, `dist/mcp-app-cockpit.html`, `dist/mcp-app-card.html`.
     - ZERO `sidecars/`, ZERO `rules/`, ZERO `AGENTS.md`, ZERO `.agents/`, ZERO root `plugin.json`, ZERO `bin/`, ZERO `dist/cli.cjs`.
     - `mcp_model-pulse_pulse_<tool>.length <= 64` (`22` chars prefix) for every MCP tool.
     - `agy plugin validate .marketplace-dist --strict --json` exits `0` with `findings: []`, `components.sidecars === 0`, `components.rules === 0` (when `agy` CLI is available on host).
7. **`tests/e2e/full-system.test.ts` (Updated — `W4-B`, `H-03`)**:
   - Update hardcoded 3-tool assertion at **lines 750–753** to match SEP-1865 `tools/list` semantics: all **6** tools declared (`pulse_status_card`, `pulse_open_cockpit`, `pulse_get_compute_budget`, `pulse_set_preference`, `pulse_app_poll_snapshot`, `pulse_app_set_config`), asserting the **4** model-visible tools exclude `['app']`-only tools while `pulse_app_poll_snapshot` & `pulse_app_set_config` carry `_meta.ui.visibility: ['app']` (hidden from LLM tool schemas by the host, callable via `app.callServerTool()`). Also verify `/api/health` version `'1.0.0'`.

### 6.2 Executable Verification Commands & Pass Criteria

```bash
# 1. Strict TypeScript typecheck (0 errors)
npm run typecheck

# 2. Build all 7 git-tracked bundles (5 JS/MJS/CJS + 2 single-file ui:// HTML) & enforce byte caps
npm run build
ls -lh dist/mcp-app-cockpit.html dist/mcp-app-card.html dist/hook-probe.cjs

# 3. Verify zero runtime dependencies & zero node:crypto in hook probe (D-005, L-020)
node -e "const p=require('./package.json'); if(Object.keys(p.dependencies||{}).length) process.exit(1); console.log('ZERO_RUNTIME_DEPS_OK')"
! grep -q "node:crypto" dist/hook-probe.cjs

# 4. Pack Track B Marketplace bundle & run --strict validation (findings: [], sidecars: 0, rules: 0)
npm run pack:marketplace
agy plugin validate .marketplace-dist --strict --json

# 5. Full test suite (parallel functional + sequential calibrated hook benchmark, D-009/D-010)
npm test

# 6. Context governance & Mermaid 12.1 strict syntax checks
node scripts/verify-context.mjs --strict-paths
agy-pele check . --strict-mermaid

# 7. Track A repo-root validate (only expected AGENTS.md warning, L-008) & installed --strict (findings: [])
agy plugin validate . --json
npm run install:global
agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json
agy-pulse doctor --json
```

**Pass Criteria (`W4-QA` & `V2-FINAL-QA`)**:
- `npm run typecheck`, `npm run build`, `npm run pack:marketplace`, and `npm test` all exit `0` (`0` failures, `0` skips).
- `dist/mcp-app-cockpit.html < 256,000 B`; `dist/mcp-app-card.html < 122,880 B` (`120 * 1024`); `package.json` `"dependencies"` empty; zero `node:crypto` in `dist/hook-probe.cjs`.
- Sequential `benchmarks--hook-latency.test.cjs`: `in-process JS <= 8.0ms`, `pairedDeltaMedianMs <= 20.0ms`, `probeMedianMs <= max(50.0, bareMedianMs + 20.0)`, `probeMedianMs <= 100.0ms`.
- Track A installed `--strict --json` -> `findings: []`, `components.rules === 0`, `components.sidecars === 1`.
- Track B `.marketplace-dist` `--strict --json` -> `findings: []`, `components.rules === 0`, `components.sidecars === 0`.
- All 7 visual QA checks (`W4-V1`–`W4-V7`) pass across Light/Dark with `0` console/CSP errors, `scrollWidth <= clientWidth`, `>= 4.5:1` contrast, and `scrollable: false` verified on `mcp-app-card.html`.
- `V2-DOC-1` completes docs parity sync, then `V2-FINAL-QA` signs `docs/plans/V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md` covering `RTM-01`–`RTM-56`.

---

## 7. Pre-Commit Documentation & Ledger Sync Checklist

Before committing Wave 4 (`v1.0.0`) and closing V2 Docs Sync:

- [x] Append approved **`D-015`** record (exact shipped `ui://` URIs, `ext-apps@2.2.0` Option A, Track A/B manifest split, `resolveStateDir()` fallback, actual bundle sizes, `W4-F01`/`W4-F03` addendum) to [`DECISION_LOG.md`](./DECISION_LOG.md).
- [x] Append newly discovered SEP-1865 / `ext-apps` / Marketplace / Chromium quirks (`L-041`–`L-045`) to [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md).
- [x] Update [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) §6 commit ledger (`Wave 3` SHA `9c60b97`, `Wave 4` `[x] Done` / SHA `cb40370`, `V2 Docs Sync & Final QA` `[x] Done`, test counts, bundle sizes, and `V2_WAVE_4_AUDIT.md` / `V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md` verdicts).
- [x] Run `V2-DOC-1`: sync `README.md` (brand disambiguation vs `codavidgarcia/antigravity-pulse`, Track A vs Track B install matrix), `DESIGN.md` (Wave 2–4 visual specs + Stitch exports), `THIRD_PARTY_NOTICES.md` (`@modelcontextprotocol/ext-apps@2.2.0` dual Apache-2.0/MIT license notice), `docs/README.md`, `docs/user-guide/getting-started.md`, `docs/developer-guide/architecture.md`, and `docs/developer-guide/contributing.md`; re-run `npm run pack:marketplace` (`.marketplace-dist/`: `12` files, `529,544 B`, `findings: []`).
- [x] Verify `.marketplace-dist/` is gitignored while `dist/mcp-app-cockpit.html` & `dist/mcp-app-card.html` are git-tracked (`git status --short`).
- [x] Run `node scripts/verify-context.mjs --strict-paths` and `agy-pele check . --strict-mermaid` (`0` errors, `0` warnings).
- [x] Complete `V2-FINAL-QA` and record [`V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md`](./V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md) (**`VERDICT: APPROVED`**, `RTM-01`–`RTM-56` sign-off, incl. `card-440x520-{light,dark}.png` `PASS` per `W4-F05`; commit pending final docs commit).

---

## Implementation Results & Audit Sign-off

> *Wave 4 populated from independent referee [`V2_WAVE_4_AUDIT.md`](./V2_WAVE_4_AUDIT.md); final acceptance populated from [`V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md`](./V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md).*

- **Wave 4 Audit Verdict ([`V2_WAVE_4_AUDIT.md`](./V2_WAVE_4_AUDIT.md))**: **`VERDICT: APPROVED`** (`0` C / `0` H / `0` M / `4` Low / `2` Info)
- **V2 Final Acceptance Verdict ([`V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md`](./V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md))**: **`VERDICT: APPROVED`** (`0` C / `0` H / `0` M / `3` Low / `3` Info — all `8/8` final release gates PASS, `RTM-01`–`RTM-56` verified)
- **Commit SHA (`v1.0.0` Wave 4 / Final Docs Sync)**: **`cb40370`** *(on top of `9c60b97`)* / `pending final docs commit`
- **Track Completion**: `W4-STITCH [x]` · `W4-A [x]` · `W4-B [x]` · `W4-C [x]` · `W4-BUILD [x]` · `W4-QA [x]` · `V2-DOC-1 [x]` · `V2-FINAL-QA [x]`
- **Bundle Size Ledger**: `dist/hook-probe.cjs: 44,708 B` (`0` `node:crypto`) · `dist/mcp.cjs: 272,975 B` · `dist/cli.cjs: 284,158 B` (`0` `node:crypto`) · `dist/mcp-app-cockpit.html: 147,898 B (57.8% of 256,000 B)` · `dist/mcp-app-card.html: 28,072 B (22.8% of 122,880 B)` · `server.mjs: 221,119 B` · `ui.js: 158,224 B` · Track B `.marketplace-dist/: 12 files, 527,353 B` *(Wave 4 pre-`V2-DOC-1`)* → **`529,544 B`** *(post-`V2-DOC-1` re-pack)*
- **Dual-Track `--strict` Outputs (`agy 1.6.1`)**: Track A installed `~/.gemini/config/plugins/antigravity-pulse`: **`findings: []`** (`sidecars=1, rules=0, hooks=1, mcpServers=1, skills=1`, `18/18` SHA-256 `MATCH` in Final QA, `doctor` `ok: true` `5/5`) · Track B `.marketplace-dist/`: **`findings: []`** (`sidecars=0, rules=0, hooks=1, mcpServers=1, skills=1`, `12/12` SHA-256 `MATCH` in Final QA) · Repo root `.`: `0` errors / `rules=0` / `2` expected warnings (`AGENTS.md` + shadowed `plugin.json`, `W4-F01`/`L-043`)
- **Test & Benchmark Counts**: Functional **`170/170`** (`37` suites, `0` fail, `0` skipped, `9657.80ms` W4 / `13884.29ms` Final QA) · Sequential Hook Benchmark **`2/2`** (`M1 JS median=0.470ms` W4 / `0.599ms` Final QA | throttled `scale=2.05x`/`2.25x`: `norm_delta=10.315ms, ratio=1.396x` W4 / `norm_delta=12.232ms, ratio=1.361x` Final QA)
- **Visual QA (`w4-vis` 20 checks, `w4-vis-v2` 7 re-tests & `card-440x520-{light,dark}.png`)**: **`PASS`** — `0` console/page/HTTP/CSP errors, `overflowXOk/overflowYOk: true`, `allTruncated: []` (`v2`), WCAG AA `5.70:1–10.78:1`, `7` W4 PNGs + `4` Final QA spot-check PNGs (`card-440x520-{light,dark}.png` & `w4-v2-v3-cockpit-360-{light,dark}-dense.png`) visually inspected (`card.html` `scrollable: false`, `387–429px` tall; click-only `ui/update-model-context` & `maxInFlight <= 2` verified)
- **Non-Blocking Findings (`W4-F01`–`W4-F06`)**: `W4-F01` (`agy 1.6.1` dual-manifest repo-root precedence, `L-043`); `W4-F02` (Info: `THROTTLED_REGIME`); `W4-F03` (`4` `v1.0.0` version-lock files + Option A split logged in `D-015`); `W4-F04` (`D-015` bundle sizes closed); `W4-F05` (`440×520` `card.html` capture **`PASS`** closed in `V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md` §6; `W3-F01` preview fixture label carried as Info); `W4-F06` (closed — `.marketplace-dist/` re-packed to `529,544 B` after `V2-DOC-1` `THIRD_PARTY_NOTICES.md` & `README.md` update).
