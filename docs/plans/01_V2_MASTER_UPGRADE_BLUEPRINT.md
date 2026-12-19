# Antigravity Pulse — v2 Master Upgrade Blueprint (`01_V2_MASTER_UPGRADE_BLUEPRINT.md`)

> **Project**: `antigravity-pulse` (Display Name: **Model Pulse** · Marketplace ID: `model-pulse` · CLI: **`agy-pulse`**)  
> **Target Host**: Google Antigravity 2.0 Desktop App (`v2.42.0` line), CLI (`v1.5.15`–`v1.6.1` line, `/statusline` `v1.5.30+`), & Marketplace SEP-1865 `MCP Apps`  
> **Upstream RFCs**: [`docs/roadmap/ecosystem-analysis-and-proposals.md`](../roadmap/ecosystem-analysis-and-proposals.md) · [`docs/roadmap/architecture-v2-upgrade-design.md`](../roadmap/architecture-v2-upgrade-design.md)  
> **Baseline Ledgers**: [`00_MASTER_IMPLEMENTATION_BLUEPRINT.md`](./00_MASTER_IMPLEMENTATION_BLUEPRINT.md) (`RTM-01`–`RTM-28`) · [`DECISION_LOG.md`](./DECISION_LOG.md) (`D-001`–`D-015`) · [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md) (`L-001`–`L-045`)  
> **Verified Baseline**: Commit `0196fe1` (`antigravity-pulse v0.1.0`) · `node v24.21.0` · reported `agy 1.5.15` (live M1.1 check: `agy 1.6.1`, reproduces `L-023` identically) · `@modelcontextprotocol/ext-apps` latest npm `2.2.0`  
> **Blueprint Status**: `[x] Complete — v1.0.0` · Wave 1 `[x]` (`e144b9a`) · Wave 2 `[x]` (`0b34f9c`) · Wave 3 `[x]` (`9c60b97`) · Wave 4 `[x]` (`cb40370`) · `V2-DOC-1` & `V2-FINAL-QA` `[x] Done` ([`V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md`](./V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md) **`VERDICT: APPROVED`**)

---

## 1. Executive v2 Architecture & 4-Wave Dependency DAG

### 1.1 Four-Wave Progressive Delivery DAG

This blueprint translates all 7 evolution proposals (`P0.1`–`P0.2`, `P1.3`–`P1.5`, `P2.6`–`P2.7`) plus two empirical baseline findings (`L-023` MCP 64-char prefix limit & the intermittent parallel-load `e2e--full-system.test.ts` race) into **4 strictly sequential, contract-locked waves** culminating in a Docs Sync & Final Visual/Acceptance Audit:

```mermaid
flowchart LR
    BASE["Baseline v0.1.0 (0196fe1)<br/>Stage 0-3 & RTM-01..RTM-28<br/>node v24.21.0 · agy 1.5.15/1.6.1"]
    W1["Wave 1 (v0.1.1): Catalog & Quota Hotfix<br/>P0.1 Neon/Helium + Deprecation<br/>P0.2 Budget v2 + 4-Bucket (D-012)<br/>L-023 'pulse' Key + E2E Race Fix"]
    W2["Wave 2 (v0.2.0): CLI & Relay<br/>P1.3 agy-pulse statusline (≤1ms Bus)<br/>P1.4 Orchestrator Plan ⇄ Exec<br/>Smart Stamp Noise Fix (D-013)"]
    W3["Wave 3 (v0.3.0): Billing & 2027 FinOps<br/>P1.5 5-State Zero-Secret Billing<br/>P2.6 1.25x/0.05x Cache Ledger<br/>agy-pulse report CLI (D-014)"]
    W4["Wave 4 (v1.0.0): Dual-Track & Marketplace<br/>P2.7 PulseTransportAdapter + ui://<br/>ext-apps 2.2.0 + App-Only Tools<br/>Track B .marketplace-dist (D-015)"]
    SYNC["V2 Docs Sync & Final QA<br/>README/DESIGN/docs Parity<br/>Multi-Viewport Light/Dark QA<br/>Track A + Track B --strict Pass"]

    BASE --> W1
    W1 --> W2
    W2 --> W3
    W3 --> W4
    W4 --> SYNC
```

### 1.2 v2 Dual-Track Runtime Architecture

Model Pulse v2 evolves from a Sidecar-centric plugin into a **shared-view-core, dual-track governance platform** covering 6 surfaces: (1) Zero-Token Inline Turn Stamp, (2) Sidecar Cockpit (`/hud` & `/fleet`, Track A), (3) SEP-1865 `MCP Apps` (`ui://model-pulse/*`, Track B & Track A), (4) `agy-pulse statusline` (Antigravity `claude-hud`), (5) `waybar` / `tmux` / `top` TUI, and (6) `agy-pulse report` (2027 FinOps & cache-bust audit).

```mermaid
flowchart TB
    subgraph Signals["Read-Only Signal Channels (100% Local)"]
        HookIn["hooks.json stdin<br/>(Pre/PostToolUse, Invocation, Stop)"]
        LsRpc["ReadOnlyLsClient (5 Allowlisted RPCs)<br/>127.0.0.1 Connect-RPC"]
        FsMeta["Read-Only FS Metadata<br/>subagents / swarm / annotations<br/>BYOK stat-only (zero readFileSync)"]
        CliIn["agy CLI /statusline stdin<br/>(300ms throttle, auto-compact ctx%)"]
    end

    subgraph Bus["$PULSE_STATE_DIR Atomic Bus (0700/0600, Zero node:crypto)"]
        Ring["events.ring.jsonl (512 KiB rotate)"]
        Snap["live-snapshot.json / model-map.json"]
        QCache["quota-cache.json"]
        Ledger["finops-ledger.jsonl (New W3, 1 MiB rotate)"]
        Cfg["config.json / stamp-dedup.json"]
    end

    subgraph Core["Shared Zero-Dep Domain Engine (src/core/)"]
        Cat["model-catalog v2 (W1)<br/>-4- infix + Neon/Helium + deprecationInfo"]
        Orch["orchestrator-detector (W2)<br/>PLAN ⇄ EXEC + transitionKind"]
        Bill["billing-regime (W3)<br/>5-State Zero-Secret Detector"]
        Fin["finops-calculator (W3)<br/>2027 1.25x/0.05x + Bust Diag"]
        Base["quota / state-machine / topology / timeline / fleet / etag"]
    end

    subgraph Delivery["Dual-Track Delivery Surfaces"]
        S1["1. Inline Turn Stamp<br/>(0-Token, Handoff Dedup)"]
        S2["2. Track A Sidecar<br/>/hud AUX_PANE & /fleet SIDEBAR"]
        S3["3. Track B MCP Apps ui://<br/>cockpit.html (<250KB) & card.html (<120KB)"]
        S4["4. agy-pulse statusline (W2)<br/>compact / two-line ANSI"]
        S5["5. waybar / tmux / top TUI"]
        S6["6. agy-pulse report (W3)<br/>5h/24h/7d/30d FinOps Audit"]
    end

    HookIn -->|"O_APPEND"| Ring
    LsRpc --> Core
    FsMeta --> Core
    Ring --> Core
    CliIn --> S4

    Core -->|"tmp+renameSync"| Snap
    Core -->|"tmp+renameSync"| QCache
    Fin -->|"2048-key dedup O_APPEND"| Ledger
    Cfg <--> Core
    Cat --> Base
    Orch --> Base
    Bill --> Base
    Fin --> Base

    HookIn -.->|"user_markdown"| S1
    Core -->|"HTTP + 34B ETag"| S2
    Snap -->|"Bus-First ≤2.5s / LS 1.5s"| S3
    Snap -->|"≤1ms local read"| S4
    Snap --> S5
    Ledger --> S6
```

### 1.3 Non-Negotiable v2 Architectural Invariants (Extending `D-001`–`D-011`)

1. **Zero-Token Plugin Hygiene & App-Only MCP Tools (`D-007` extended)**:
   - Distributed Track A and Track B bundles MUST NEVER contain a plugin-root `rules/` directory or copy workspace-only `AGENTS.md` / `.agents/`.
   - Wave 4 interactive MCP polling/config tools (`pulse_app_poll_snapshot`, `pulse_app_set_config`) MUST declare `_meta.ui.visibility: ["app"]` so they are completely hidden from LLM tool schemas (0 prompt token overhead).
   - `hooks.json` inline stamps remain strictly `systemMessage: ""` + `metadata.user_markdown`.
2. **OpenSSL-Free Zero-Blocking Hot Paths (`D-004`, `D-009`, `D-010`)**:
   - `dist/hook-probe.cjs` and `src/state/state-dir.ts` (including Wave 3 `finops-ledger.jsonl` append/rotate helpers) MUST contain **zero `node:crypto` imports**, zero network I/O, zero `/proc` scraping, and zero recursive scans.
   - Sequential `benchmarks--hook-latency.test.cjs` keeps all unweakened guards: `in-process JS <= 8.0ms`, `pairedDeltaMedianMs <= 20.0ms`, `probeMedianMs <= Math.max(50.0, bareMedianMs + 20.0)`, and `probeMedianMs <= 100.0ms`.
3. **100% Read-Only Host & Zero-Secret BYOK Boundary**:
   - `ReadOnlyLsClient` remains locked to the 5 allowlisted read-only Connect-RPC methods; SQLite fallbacks remain `file:...?mode=ro`.
   - `src/core/billing-regime.ts` MUST NEVER call `readFileSync` (or parse/cache/log contents) on `~/.config/antigravity/byok-secrets.json`; only file existence/metadata (`existsSync` / `statSync`) and boolean env presence (`Boolean(env.GEMINI_API_KEY?.trim())`) are allowed.
4. **Workspace & Multi-Bucket Honesty**:
   - Budget arbitration checks all 4 buckets (`gemini-5h`, `gemini-weekly`, `3p-5h`, `3p-weekly`) and surfaces `bottleneckBucket` + `crossFamilyFallbackSuggested`.
   - For `workspace_shared_team` and `workspace_or_gcp_payg`, UI and CLI surfaces MUST NEVER render consumer `5h / Weekly` reset countdowns or link to `one.google.com/ai/credits` or `/credits`.
   - For `byok_gemini_api`, surfaces clearly state direct API billing, no automatic fallback to plan quota, and third-party Claude unavailability.
5. **Dual-Track Parity, Single View Kernel & Brand Disambiguation (`D-002`, `D-015`)**:
   - Track A retains canonical `sidecar://antigravity-pulse/pulse_cockpit/hud` (`/` alias → `/hud`, `/fleet` sidebar) plus `MCP Apps`.
   - Track B Marketplace omits `sidecars/` and ships `.antigravity-plugin/plugin.json` (`name: "model-pulse"`, `displayName: "Model Pulse"`) to comply with Marketplace rules and distinguish from `codavidgarcia/antigravity-pulse`.
   - Both tracks share `src/ui/hud-view.ts`, `src/ui/fleet-view.ts`, and `sidecars/pulse_cockpit/styles.css` via `PulseTransportAdapter` (`src/ui/transport.ts`).
6. **Git-Tracked Zero-Runtime-Dep Bundles (`D-005`, `D-006`)**:
   - `package.json` `"dependencies"` remains empty (`{}`); `@modelcontextprotocol/ext-apps` (`2.2.0`) lives strictly in `"devDependencies"` and is statically inlined by `esbuild` into `dist/mcp-app-cockpit.html` (`< 250KB`) and `dist/mcp-app-card.html` (`< 120KB`).
   - `dist/` (including `dist/mcp-app-*.html`) and `sidecars/pulse_cockpit/dist/` remain **git-tracked** with SPDX MIT headers.
   - Wave 4 Marketplace staging directory `.marketplace-dist/` MUST be added to `.gitignore` (generated by `scripts/pack-marketplace.mjs`).
7. **64-Char MCP Tool Prefix Headroom (`L-023`, `D-012`)**:
   - `mcp_config.json` server key is shortened from `"antigravity-pulse"` to `"pulse"`:
     - Track A: `mcp_antigravity-pulse_pulse_` (`28` chars → `36` chars headroom).
     - Track B: `mcp_model-pulse_pulse_` (`22` chars → `42` chars headroom).
   - Every tool name across both tracks satisfies `prefix.length + tool.name.length <= 64`, yielding `0` warnings under `--strict`.
8. **Strict CSP & Input Hygiene**:
   - Sidecar HTTP stays bound to `127.0.0.1` with UUID regex validation, `x-sidecar-token` on `POST /api/config`, and existing CSP.
   - SEP-1865 `ui://` HTML bundles run cleanly under default `default-src 'none'` with zero external URLs and full HTML escaping; `pulse_open_cockpit` initial payloads stay strictly `< 1 MiB`.

---

## 2. Complete v2 Target Directory Tree & Dual-Track Matrix

### 2.1 Complete v2 Repository & Distribution Tree

Legend: `[Existing]` = unchanged from `0196fe1` · `[Modified Wave N]` = updated in Wave N · `[New Wave N]` = created in Wave N · `(Track A)` = local git install (`scripts/install.mjs`) · `(Track B)` = Marketplace bundle (`scripts/pack-marketplace.mjs`, omits `sidecars/`, `AGENTS.md`, `.agents/`, `rules/`).

```text
antigravity-pulse/
├── .antigravity-plugin/
│   └── plugin.json                         # [New Wave 4] (Track B ONLY) name: "model-pulse", displayName: "Model Pulse", $schema/license/keywords
├── plugin.json                             # [Modified Wave 1-4] (Track A) name: "antigravity-pulse", version bumps, W4 $schema/license/keywords
├── hooks.json                              # [Existing] (Track A & B) "pulse-telemetry" wrapper, 0-token user_markdown (L-006)
├── mcp_config.json                         # [Modified Wave 1] (Track A & B) server key "pulse" (L-023 / D-012) -> dist/mcp.cjs
├── package.json                            # [Modified Wave 1-4] version bumps; W4 devDep @modelcontextprotocol/ext-apps@2.2.0 & pack:marketplace
├── package-lock.json                       # [Modified Wave 4] locked devDependency graph (dependencies remains empty)
├── tsconfig.json                           # [Existing] strict ES2022, allowJs:true, checkJs:false, noEmit
├── .gitignore                              # [Modified Wave 4] add .marketplace-dist/ (NEVER ignore dist/ or sidecars/pulse_cockpit/dist/, D-005)
├── AGENTS.md                               # [Existing] (Workspace Dev Only — omitted from Track A & Track B)
├── DESIGN.md                               # [Modified V2-Sync] (Workspace Dev Only) Flexoki + v2 PLAN⇄EXEC, 5-state Fuel Bar, FinOps, MCP App
├── LICENSE                                 # [Existing] (Track A & B) MIT License
├── THIRD_PARTY_NOTICES.md                  # [Modified V2-Sync] (Track A & B) notices (+ @modelcontextprotocol/ext-apps MIT; re-run pack:marketplace before publish)
├── README.md                               # [Modified V2-Sync] (Track A & B) v1.0.0 dual-track & brand disambiguation
├── assets/
│   └── logo.svg                            # [Existing] (Track A & B) 128x128 light/dark adaptive icon
├── bin/
│   ├── agy-pulse                           # [Existing] (Track A) POSIX launcher (node -> agy-node fallback)
│   ├── agy-pulse.cmd                       # [Existing] (Track A) Windows Batch launcher
│   └── agy-pulse.ps1                       # [Existing] (Track A) Windows PowerShell helper
├── dist/                                   # [Git-Tracked Prebuilt Bundles — SPDX MIT Header, D-005]
│   ├── hook-probe.cjs                      # [Rebuilt Wave 1-4] (Track A & B) zero node:crypto
│   ├── mcp.cjs                             # [Rebuilt Wave 1-4] (Track A & B) Budget v2 + W4 ui:// & App-Only RPC
│   ├── cli.cjs                             # [Rebuilt Wave 1-4] (Track A) status/top/config/doctor + W2 statusline + W3 report
│   ├── mcp-app-cockpit.html                # [New Wave 4] (Track A & B) self-contained SEP-1865 cockpit (< 250KB, default-src 'none')
│   └── mcp-app-card.html                   # [New Wave 4] (Track A & B) self-contained inline card (< 120KB, scrollable: false)
├── sidecars/                               # [Track A ONLY — strictly EXCLUDED from Track B Marketplace bundle]
│   └── pulse_cockpit/
│       ├── sidecar.json                    # [Existing] /hud (AUX_PANE) & /fleet (SIDEBAR), D-002
│       ├── index.html                      # [Existing] strict-CSP HTML shell
│       ├── styles.css                      # [Modified Wave 2-4] PLAN⇄EXEC badges, FinOps/billing, SEP-1865 host var fallbacks
│       └── dist/
│           ├── server.mjs                  # [Rebuilt Wave 1-4] SidecarApp backend
│           └── ui.js                       # [Rebuilt Wave 1-4] browser UI bundle
├── skills/
│   └── model-pulse/
│       └── SKILL.md                        # [Modified Wave 1 & Wave 4] (Track A & B) on-demand skill (D-007); Budget v2 + pulse_open_cockpit
├── .agents/                                # [Existing] (Workspace Dev Only — omitted from Track A & Track B)
├── .marketplace-dist/                      # [Generated Wave 4 · Gitignored] clean Track B staging dir for pack-marketplace.mjs
├── scripts/
│   ├── build.mjs                           # [Modified Wave 4] add esbuild single-file HTML compilation for dist/mcp-app-*.html
│   ├── build-tests.mjs                     # [Existing] flattens tests/**/*.test.ts -> .test-dist/<subpath>--<name>.test.cjs (L-010)
│   ├── install.mjs                         # [Modified Wave 1] patch mcpServers['pulse'] (L-023); inode-preserving Track A installer (D-006)
│   ├── pack-marketplace.mjs                # [New Wave 4] emits Track B bundle in .marketplace-dist/ (no sidecars/) + runs --strict
│   ├── preview-ui.mjs                      # [Modified Wave 2-3] W2 orchestrator; W3 byok/workspace_team/payg/finops_2027 & POST /api/config preview2027CachePricing
│   └── verify-context.mjs                  # [Existing] zero-dep governance & link verifier
├── src/                                    # [Workspace Source of Truth — NOT shipped in Track A or B]
│   ├── types/
│   │   ├── index.ts                        # [Existing] barrel export (+ mcp-app.ts export in Wave 4 if needed)
│   │   ├── rpc.ts                          # [Existing] raw LS Connect-RPC wire types (+ optional remainingAmount in Wave 3)
│   │   ├── sidecar-sdk.d.ts                # [Existing] ambient SidecarApp declarations
│   │   ├── telemetry.ts                    # [Modified Wave 1-3] D-012, D-013, D-014 frozen contracts
│   │   └── mcp-app.ts                      # [New Wave 4] D-015 SEP-1865 ui://, _meta entrypoints, App-Only RPC types
│   ├── state/
│   │   ├── state-dir.ts                    # [Modified Wave 3-4] W3 finops-ledger.jsonl (1 MiB, 0600, no crypto); W4 model-pulse fallback
│   │   └── config-store.ts                 # [Modified Wave 2-3] W2 stampOnOrchestratorHandoff; W3 preview2027CachePricing & pricingOverrides
│   ├── rpc/
│   │   └── ls-client.ts                    # [Existing] 5-method read-only Connect-RPC allowlist guard
│   ├── core/
│   │   ├── etag.ts                         # [Existing] 34B ETag short-circuit helper
│   │   ├── formatters.ts                   # [Existing] compact formatters, inline stamp markdown, XSS escaping
│   │   ├── state-machine.ts                # [Existing] 7-state LifecyclePhase + Anti-Stale Reconciler
│   │   ├── topology-builder.ts             # [Existing] 3-source cascade tree fusion
│   │   ├── model-catalog.ts                # [Modified Wave 1-2] W1 -4- infix, Neon/Helium, minimal, deprecationInfo; W2 Orchestrator handoff
│   │   ├── quota-calculator.ts             # [Modified Wave 3] integrate BillingRegimeView & count_metered_or_trial remainingAmount
│   │   ├── orchestrator-detector.ts        # [New Wave 2] Planner ⇄ Executor role attribution & split summary
│   │   ├── billing-regime.ts               # [New Wave 3] 5-state zero-secret billing detector (BYOK stat-only)
│   │   ├── finops-calculator.ts            # [New Wave 3] 2027 1.25x/0.05x cache formula, bust diagnostics, Helium savings
│   │   ├── timeline-builder.ts             # [Modified Wave 2-3] W2 orchestratorRole/transitionKind; W3 turnFinOps
│   │   └── fleet-builder.ts                # [Modified Wave 3] project shadowCostUsd, cacheSavedUsd, FinOps aggregation
│   ├── hook/
│   │   └── hook-probe.ts                   # [Modified Wave 2] suppress normal orchestrator handoff/review in smart mode
│   ├── sidecar/
│   │   ├── telemetry-engine.ts             # [Modified Wave 3] deduped 2048-key finops-ledger append + 1 MiB rotation + billing regime
│   │   └── server.ts                       # [Modified Wave 1-4] W1 v0.1.1; W2 stampOnOrchestratorHandoff + v0.2.0; W3 preview2027CachePricing + v0.3.0; W4 v1.0.0
│   ├── ui/
│   │   ├── transport.ts                    # [New Wave 4] PulseTransportAdapter (sidecar-http | mcp-app-bridge)
│   │   ├── hud-view.ts                     # [Modified Wave 2-4] W2 PLAN⇄EXEC; W3 adaptive Fuel Bar & FinOps; W4 [+ 附加诊断]
│   │   ├── fleet-view.ts                   # [Modified Wave 3-4] W3 billing header & Shadow USD sort; W4 transport compatibility
│   │   ├── state.ts                        # [Modified Wave 2-4] W2 handoff config; W3 fleet sort; W4 transport adapter delegation
│   │   └── main.ts                         # [Modified Wave 4] inject SidecarHttpTransport by default
│   ├── apps/
│   │   ├── mcp-cockpit-entry.ts            # [New Wave 4] build entry for ui://model-pulse/cockpit.html (aux_pane + global)
│   │   └── mcp-card-entry.ts               # [New Wave 4] build entry for ui://model-pulse/card.html (inline, scrollable: false)
│   ├── mcp/
│   │   ├── embed-card.ts                   # [Existing] CLI / non-UI client <agent-embed> graceful degradation
│   │   ├── app-resources.ts                # [New Wave 4] resources/list & resources/read serving dist/mcp-app-*.html
│   │   └── server.ts                       # [Modified Wave 1,3,4] W1 Budget v2; W3 billingRegime; W4 ui://, App-Only tools, Bus-First+LS 1.5s
│   └── cli/
│       ├── snapshot-reader.ts              # [Existing] Bus / --live loader
│       ├── status-formatter.ts             # [Existing] waybar / tmux / json / text (--watch)
│       ├── top-tui.ts                      # [Modified Wave 1] W1-B L466 'Argon/Flash' -> 'Helium/Flash'; exports codePointDisplayWidth & displayWidth
│       ├── statusline.ts                   # [New Wave 2] agy CLI v1.5.30 /statusline (25ms stdin, ≤1ms Bus, exit 0)
│       ├── report.ts                       # [New Wave 3] FinOps cache-bust & Shadow USD report CLI
│       └── main.ts                         # [Modified Wave 1-4] version bumps; W2 statusline; W3 report
├── tests/
│   ├── unit/
│   │   ├── core-catalog.test.ts            # [Modified Wave 1] Neon/Helium, -4-, minimal, deprecationInfo
│   │   ├── mcp-tools.test.ts               # [Modified Wave 1,3,4] Budget v2, 4-bucket, cross-family, W3 billingRegime, W4 App-Only tools
│   │   ├── mcp-protocol.test.ts            # [Modified Wave 1,4] version, resources/list, resources/read, capability negotiation
│   │   ├── orchestrator-detector.test.ts   # [New Wave 2] Planner/Executor attribution & split ledger
│   │   ├── timeline-fleet.test.ts          # [Modified Wave 2-3] orchestratorRole & FinOps aggregation
│   │   ├── hook-probe.test.ts              # [Modified Wave 2] smart handoff suppression & fallback alert
│   │   ├── cli-statusline.test.ts          # [New Wave 2] 25ms stdin, compact/two-line, CJK, corrupt fail-open exit 0
│   │   ├── cli-commands.test.ts            # [Modified Wave 1-3] version & new subcommand dispatch
│   │   ├── billing-regime.test.ts          # [New Wave 3] 5 billing regimes + zero-secret assertions
│   │   ├── finops-calculator.test.ts       # [New Wave 3] 2027 1.25x/0.05x, bust kinds, Helium savings, overrides
│   │   ├── cli-report.test.ts              # [New Wave 3] window/group-by/format/cache-policy
│   │   ├── state-dir.test.ts               # [Modified Wave 3-4] finops-ledger 1 MiB rotate; model-pulse fallback
│   │   └── mcp-app-resources.test.ts       # [New Wave 4] HTML size budgets, default-src 'none', zero external URLs
│   ├── contracts/
│   │   ├── manifest-contracts.test.ts      # [Modified Wave 1,4] "pulse" key, <=64-char prefix guard, SKILL v2, mcp-app HTML checks
│   │   ├── readonly-guard.test.ts          # [Modified Wave 3] BYOK zero-readFileSync spy & Workspace zero-countdown/credits guard
│   │   └── marketplace-contracts.test.ts   # [New Wave 4] Track B omits sidecars/rules, --strict clean, 22-char prefix
│   ├── benchmarks/
│   │   └── hook-latency.test.ts            # [Existing] sequential calibrated dual-metric benchmark (D-009/D-010)
│   └── e2e/
│       ├── full-system.test.ts             # [Modified Wave 1,4] W1 L597 hostConnected race + Budget v2; W4 L750-753 3 -> 6 tools
│       └── fleet-timeline.test.ts          # [Modified Wave 2-3] PLAN⇄EXEC split ledger, billing regimes, Shadow USD sort
└── docs/
    ├── README.md                           # [Modified V2-Sync]
    ├── user-guide/getting-started.md       # [Modified V2-Sync]
    ├── developer-guide/architecture.md     # [Modified V2-Sync]
    ├── developer-guide/contributing.md     # [Modified V2-Sync]
    └── plans/
        ├── 01_V2_MASTER_UPGRADE_BLUEPRINT.md  # [New M1.1] this document
        ├── DECISION_LOG.md                 # [Append Wave 1-4] D-012 .. D-015
        ├── LESSONS_LEARNED.md              # [Append M1.1 + Waves] L-023, L-024, ...
        ├── V2_WAVE_1_AUDIT.md              # [New Wave 1]
        ├── V2_WAVE_2_AUDIT.md              # [New Wave 2]
        ├── V2_WAVE_3_AUDIT.md              # [New Wave 3]
        ├── V2_WAVE_4_AUDIT.md              # [New Wave 4]
        └── V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md # [New V2-Final-QA]
```

### 2.2 Track A (Local Git Install) vs Track B (Marketplace Bundle) Matrix

| Dimension | Track A: Local Git Install (`scripts/install.mjs`) | Track B: Marketplace Bundle (`scripts/pack-marketplace.mjs`) |
| :--- | :--- | :--- |
| **Authoritative Manifest** | Root `plugin.json` (`name: "antigravity-pulse"`, `displayName: "Model Pulse"`) | `.antigravity-plugin/plugin.json` (`name: "model-pulse"`, `displayName: "Model Pulse"`) |
| **Included Components** | `hooks.json`, `mcp_config.json`, `sidecars/pulse_cockpit/`, `skills/model-pulse/`, `bin/agy-pulse*`, `dist/*.cjs`, `dist/mcp-app-*.html` | `.antigravity-plugin/plugin.json`, `hooks.json`, `mcp_config.json`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `README.md`, `skills/model-pulse/`, `assets/`, `dist/hook-probe.cjs`, `dist/mcp.cjs`, `dist/mcp-app-*.html` (**NO `sidecars/`**, **NO `AGENTS.md`**, **NO `.agents/`**) |
| **Primary Interactive UI** | Sidecar (`/hud` + `/fleet`, `sidecar://antigravity-pulse/pulse_cockpit/hud`) **preferred**; `MCP Apps` also available | SEP-1865 `MCP Apps` (`ui://model-pulse/cockpit.html` on `aux_pane` & `global`; `ui://model-pulse/card.html` inline) |
| **Telemetry Path** | Sidecar daemon polls LS and writes `$PULSE_STATE_DIR`; MCP/CLI read Bus-First | `dist/mcp.cjs` reads Bus-First (`<= 2500ms`), then falls back to On-Demand `ReadOnlyLsClient` (`1500ms` timeout) |
| **MCP Tool Prefix (`L-023`)** | `mcp_antigravity-pulse_pulse_` (`28` chars → `36` chars headroom) | `mcp_model-pulse_pulse_` (`22` chars → `42` chars headroom) |
| **Plugin `rules/` Count (`D-007`)** | `0` | `0` |
| **Strict Validation Gate** | `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` (`findings: []`) | `agy plugin validate .marketplace-dist --strict --json` (`findings: []`, `components.sidecars === 0`, `components.rules === 0`) |

---

## 3. Frozen Cross-Wave TypeScript Contract Evolution Matrix (`D-012`–`D-015`)

> All modifications below are formally reserved as `[CONTRACT_CHANGE_REQUEST]` entries `D-012` through `D-015`, to be appended to [`DECISION_LOG.md`](./DECISION_LOG.md) atomically when each wave starts. No worker may deviate from these shapes without escalating a new `[CONTRACT_CHANGE_REQUEST]`.

### 3.1 `D-012` (Wave 1, `v0.1.1`) — Model Catalog v2, `ComputeBudgetAdvice` v2 & `mcp_config.json` `"pulse"` Key

Target files: [`src/types/telemetry.ts`](../../src/types/telemetry.ts), [`mcp_config.json`](../../mcp_config.json), [`src/core/model-catalog.ts`](../../src/core/model-catalog.ts), [`src/mcp/server.ts`](../../src/mcp/server.ts).

```ts
// diff vs 0196fe1 src/types/telemetry.ts

export type EffortTier =
  | 'xhigh'
  | 'high'
  | 'medium'
  | 'low'
  | 'minimal'   // [NEW W1] Gemini Helium near-zero thinking tier
  | 'flash'
  | 'auto'
  | 'unknown';

export interface ModelDeprecationInfo {
  deprecated: true;
  sunsetDate: string;   // e.g. '2026-12-15'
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
  deprecationInfo?: ModelDeprecationInfo; // [NEW W1] e.g. gemini-4-argon sunset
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

/** [MODIFIED W1] ComputeBudgetAdvice v2 — eliminates illegal 'argon' enum. */
export interface ComputeBudgetAdvice {
  generatedAt: string;
  conversationId: string | null;
  /** Optional string in Wave 1; narrowed to required BillingRegimeId once Wave 3 (D-014) lands. */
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
  /** [NEW W1] true when active model is 3P/Claude, 3p bucket is low, and Gemini >= 40%. */
  crossFamilyFallbackSuggested: boolean;
  /** [MODIFIED W1] Strictly matches host invoke_subagent / run_workflow enum. */
  recommendedSubagentModel: 'inherit' | 'pro' | 'flash' | 'flash_lite';
  /** [NEW W1] Human-readable / explicit subagent display model (e.g. 'Gemini Helium (High)'). */
  recommendedDisplayModel: string | null;
  reason: string;
  warnings: string[];
}
```

- **`mcp_config.json` diff (`L-023`)**: Rename server key `"antigravity-pulse"` → `"pulse"` (keeping `"command": "node"`, `"args": ["dist/mcp.cjs"]`); update `scripts/install.mjs` lines 192–194 accordingly.
- **Wave 1 `model-catalog.ts` behavioral lock**:
  - `canonicalBaseModel()`: strip `(xhigh|high|medium|med|low|minimal|extra)`, normalize separators, strip `^gemini-4-(neon|carbon|helium|hydrogen|argon)(?=-|$)` → `gemini-$1`, strip trailing `-(xhigh|high|medium|med|low|minimal|extra)$`.
  - `normalizeEffortTier()`: map `minimal` → `'minimal'`, `Extra` → `'xhigh'`.
  - `classifyModelTier()`: `neon|carbon|opus` at `high` (or any `xhigh`, or legacy `argon` redirect) → `'apex'`; `minimal`/`flash`/`haiku`/`flash_lite` (or `helium|hydrogen` at `low`) → `'fast'`; `helium|hydrogen` at `high`/`medium` → `'workhorse'`.
  - `deprecationInfo`: attach `sunsetDate: '2026-12-15'`, `redirectTo: 'gemini-4-carbon'` on `gemini-4-argon` entries.
  - Note: in Wave 1 `billingRegime?: string;` stays an optional string placeholder (narrowed to required `BillingRegimeId` in Wave 3 `D-014`) to avoid premature dead-code coupling.
- **Wave 1 `evaluateComputeBudget()` short-circuit priority** (strictly aligned with `WAVE_1_MODEL_QUOTA_PLAN.md` §4.2 lines 346–354):
  1. `(g5h !== null && g5h < 15) || (gWk !== null && gWk < 10)` → `'flash_lite'` / `'Gemini Helium (Low)'` (`CRITICAL` warning).
  2. `(g5h !== null && g5h < 25) || (gWk !== null && gWk < 20) || (runningApexNodes >= 3 && (g5h ?? 100) < 40)` → `'flash'` / `'Gemini Helium (Medium)'`.
  3. `taskKind === 'exploration' && ((g5h !== null && g5h < 50) || planned >= 3)` → `'flash'` / `'Gemini Helium (Medium)'`.
  4. `(planned >= 4 && (g5h ?? 100) < 55) || (projectedHeavyCount >= 5 && (g5h ?? 100) < 50)` *(preserves `v0.1.0` fan-out guard)* → `'flash'` / `'Gemini Helium (Medium)'`.
  5. `activeIsClaude && ((p3_5h !== null && p3_5h < 20) || (p3_wk !== null && p3_wk < 15)) && (g5h ?? 0) >= 40` → `'flash'` / `'Gemini Helium (High)'`, `crossFamilyFallbackSuggested: true`.
  6. `g5h !== null && g5h >= 25 && g5h < 45` *(replaces illegal `'argon'`)* → `'pro'` / `'Gemini Helium (High)'`.
  7. `g5h === null` or healthy (`>= 45%`) → `'inherit'` / `activeModel?.displayName ?? null`.

### 3.2 `D-013` (Wave 2, `v0.2.0`) — `Orchestrator` Relay Meta & `agy-pulse statusline` Contract

Target files: [`src/types/telemetry.ts`](../../src/types/telemetry.ts), [`src/state/config-store.ts`](../../src/state/config-store.ts), `src/core/orchestrator-detector.ts`, `src/cli/statusline.ts`, [`src/cli/main.ts`](../../src/cli/main.ts).

```ts
// [NEW W2] Orchestrator dual-model relay types in src/types/telemetry.ts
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

// [MODIFIED W2] Additive fields on PulseUserConfig
export interface PulseUserConfig {
  // ...existing v1 fields unchanged...
  /** Default false: suppress normal PLAN⇄EXEC relay noise in smart inline stamp mode. */
  stampOnOrchestratorHandoff: boolean;
}

// [MODIFIED W2] Additive fields on TimelineTurnItem
export interface TimelineTurnItem {
  // ...existing fields unchanged...
  orchestratorRole?: OrchestratorRole;
  transitionKind?: TurnTransitionKind;
  plannerModelLabel?: string | null;
  executorModelLabel?: string | null;
}

// [MODIFIED W2] Additive optional summary on TimelineSnapshotResponse & CascadeNodeView
// TimelineSnapshotResponse.orchestratorSplit?: OrchestratorSplitSummary;
// CascadeNodeView.orchestratorMeta?: OrchestratorTurnMeta;
```

- **`agy-pulse statusline` CLI Contract**:
  - Invocation: `agy-pulse statusline [--layout <compact|two-line>] [--no-color] [--show-cost] [--state-dir <path>]`
  - Input: `stdin` JSON from `agy` CLI `/statusline` (`300ms` interval, `5s` host timeout, `30` consecutive failure auto-disable).
  - Timing & Safety: hard `25ms` stdin read ceiling, Bus-First read of `live-snapshot.json` & `config.json` (`<= 1ms`, zero network I/O), global `try/catch` Fail-Open returning valid single/two-line stdout and **unconditional `exit 0`**.
  - Width & Metric Precedence: prefer `context_window.used_percentage` from `stdin` (aligned with `auto-compaction`); measure/truncate via `codePointDisplayWidth` & `displayWidth` exported from [`src/cli/top-tui.ts`](../../src/cli/top-tui.ts) (`L-018`) bounded by `terminal_width ?? stdout.columns ?? COLUMNS ?? 100`.
  - `PulseUserConfig` compatibility: `loadConfig()` backfills `stampOnOrchestratorHandoff: false` when reading existing `v0.1.x` `config.json` files (keep `version: 1` non-breaking, validate boolean strictly in `config-store.ts`).

### 3.3 `D-014` (Wave 3, `v0.3.0`) — 5-State Billing Regime, 2027 FinOps Ledger & `agy-pulse report`

Target files: [`src/types/telemetry.ts`](../../src/types/telemetry.ts), [`src/state/state-dir.ts`](../../src/state/state-dir.ts), [`src/state/config-store.ts`](../../src/state/config-store.ts), `src/core/billing-regime.ts`, `src/core/finops-calculator.ts`, `src/cli/report.ts`.

```ts
// [NEW W3] Billing regime & FinOps contracts in src/types/telemetry.ts
export type BillingRegimeId =
  | 'consumer_metered'
  | 'byok_gemini_api'
  | 'workspace_shared_team'
  | 'workspace_or_gcp_payg'
  | 'count_metered_or_trial';

export interface BillingRegimeView {
  regime: BillingRegimeId;
  label: string;                       // e.g. 'Gemini Teams Quota（共享配额）'
  showConsumerCountdowns: boolean;     // MUST be false for team/payg/byok
  showCreditsUpsell: boolean;          // MUST be false for workspace/payg/byok
  thirdPartyAvailable: boolean;        // false for byok_gemini_api
  noQuotaFallbackWarning: boolean;     // true for byok_gemini_api
  reason: string;
}

export interface ModelPricingEntry {
  modelKey: string;                    // normalized base key, e.g. 'gemini-4-carbon'
  inputUsdPer1M: number;
  outputUsdPer1M: number;              // includes thinkingOutputTokens
  cacheReadMultiplier: number;         // 0.05 for Gemini 4 (95% discount); 0.10 for Claude
  cacheWriteMultiplier: number;        // 1.0 pre-2027-01-12; 1.25 from 2027-01-12 UTC
  minCacheTtlMs: number;               // 300_000 (5 min guaranteed TTL)
  pricingEstimated?: boolean;          // true for 3P public list estimates
}

export type CacheBustKind = 'none' | 'ttl_cold_rewrite' | 'prefix_mutation_bust';

export interface TurnFinOpsMetrics {
  modelKey: string;
  cachePolicyApplied: 'legacy' | '2027-01-12';
  writeCostUsd: number;
  readCostUsd: number;
  outputCostUsd: number;
  shadowCostUsd: number;
  cacheSavedUsd: number;               // may be negative under 1.25x cold-write premium
  interTurnGapMs: number | null;
  cacheBustKind: CacheBustKind;
  isStrictApexOverthinking: boolean;   // tier==='apex' && thinkingRatio>=80 && responseOutput<=500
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
  turnKey: string;                     // '<cascadeId>:<firstStepIndex>' dedup key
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

// [MODIFIED W3] PulseUserConfig additive fields
// preview2027CachePricing: boolean;                        // default false
// pricingOverrides: Record<string, Partial<ModelPricingEntry>>; // default {}

// [MODIFIED W3] ComputeBudgetAdvice.billingRegime narrowed to required BillingRegimeId
// [MODIFIED W3] Additive optional fields (synced with WAVE_3_BILLING_FINOPS_PLAN.md):
// QuotaBucketView.remainingAmount?: number;
// QuotaSummaryView.billingRegime?: BillingRegimeView;
// TimelineTurnItem.turnFinOps?: TurnFinOpsMetrics;
// FleetTreeSummary.shadowCostUsd?: number;
// FleetTreeSummary.cacheSavedUsd?: number;
// FleetProjectGroup.shadowCostUsd?: number;
// FleetProjectGroup.cacheSavedUsd?: number;
// QuotaBurnerEntry.shadowCostUsd?: number;
// QuotaBurnerEntry.cacheSavedUsd?: number;
// FleetSnapshotResponse.finOpsSummary?: FinOpsSummary;
// FleetSnapshotResponse.topCostBurners?: QuotaBurnerEntry[];
// [MODIFIED W3] POST /api/config allowlist & UI patch:
// src/sidecar/server.ts allowedPostKeys += 'preview2027CachePricing' (+ W2 'stampOnOrchestratorHandoff');
// src/ui/state.ts applyConfigPatch Pick<...> accepts 'stampOnOrchestratorHandoff' (W2) & 'preview2027CachePricing' (W3);
// scripts/preview-ui.mjs POST /api/config accepts 'preview2027CachePricing'.
```

- **Overthinking Threshold Reconciliation (Empirical Note)**: Existing [`src/core/timeline-builder.ts`](../../src/core/timeline-builder.ts) `isOverthinkingTurn()` uses `OVERTHINKING_RATIO_THRESHOLD_PCT = 75` and `(responseOutputTokens <= 500 || tier === 'apex')`. Wave 3 preserves existing UI badge behavior untouched and computes FinOps `isStrictApexOverthinking` / `estimatedHeliumSavingsUsd` strictly per RFC §5.2 (`tier === 'apex' && thinkingRatioPct >= 80 && responseOutputTokens <= 500`), eliminating silent regression or hidden metric drift.
- **`$PULSE_STATE_DIR/finops-ledger.jsonl` Contract**: Mode `0o600`, single-line JSONL, `1 MiB` (`1024 * 1024` bytes) rotation to `finops-ledger.prev.jsonl` inside Sidecar (`appendFinopsLedgerLine` / `rotateFinopsLedgerIfNeeded` in `src/state/state-dir.ts`, zero `node:crypto`), 2048-key in-memory LRU dedup keyed by `<cascadeId>:<firstStepIndex>`, **zero prompt/response/code bodies stored**.
- **Built-in Pricing Baselines (USD / 1M tok)**: `gemini-4-carbon` & deprecated `gemini-4-argon` (`$4.00` / `$20.00` / `$0.20` read), `gemini-4-neon` (`$3.00` / `$15.00` / `$0.15` read), `gemini-helium` & `gemini-4-hydrogen` (`$1.50` / `$7.50` / `$0.075` read), `gemini-3.5-flash-lite` / `gemini-3.1-flash-lite` low-cost baseline, `claude-opus-5-5` / `claude-sonnet-5-5` marked `pricingEstimated: true`. Effective `cacheWriteMultiplier`: `1.25` when `ts >= 2027-01-12T00:00:00Z` or `preview2027CachePricing === true` (or `--cache-policy 2027-01-12`), else `1.0`.
- **`agy-pulse report` CLI Contract**:
  - `agy-pulse report [--window <5h|24h|7d|30d>] [--group-by <project|model|cascade|day>] [--format <text|json|markdown>] [--cache-policy <auto|legacy|2027-01-12>] [--state-dir <path>]`
  - Reads `finops-ledger.prev.jsonl` + `finops-ledger.jsonl` strictly locally; outputs Shadow USD, cache hit % & net savings (including negative cold-write premium), `ttl_cold_rewrite` vs `prefix_mutation_bust` counts, Top 5 Overthinking sessions + `estimatedHeliumSavingsUsd`, and `Planner vs Executor` cost split.

### 3.4 `D-015` (Wave 4, `v1.0.0`) — SEP-1865 `MCP Apps (ui://)`, Dual-Track & State Fallback

Target files: `src/types/mcp-app.ts`, `src/ui/transport.ts`, `src/mcp/app-resources.ts`, [`src/mcp/server.ts`](../../src/mcp/server.ts), `.antigravity-plugin/plugin.json`, [`src/state/state-dir.ts`](../../src/state/state-dir.ts).

```ts
// [NEW W4] src/types/mcp-app.ts
export const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';
export const MCP_APP_COCKPIT_URI = 'ui://model-pulse/cockpit.html';
export const MCP_APP_CARD_URI = 'ui://model-pulse/card.html';
export const MCP_APP_COCKPIT_MAX_BYTES = 250 * 1024;
export const MCP_APP_CARD_MAX_BYTES = 120 * 1024;
export const MCP_APP_INIT_PAYLOAD_MAX_BYTES = 1024 * 1024;

export interface PulseTransportAdapter {
  readonly mode: 'sidecar-http' | 'mcp-app-bridge';
  fetchHud(params: { conversationId?: string | null; etag?: string | null }): Promise<HudSnapshotResponse | UnchangedEtagResponse>;
  fetchTimeline(params: { conversationId?: string | null; scope: 'conversation' | 'tree'; etag?: string | null }): Promise<TimelineSnapshotResponse | UnchangedEtagResponse>;
  fetchFleet(params: { etag?: string | null }): Promise<FleetSnapshotResponse | UnchangedEtagResponse>;
  updateConfig(patch: Partial<PulseUserConfig>): Promise<PulseUserConfig>;
  openConversation(cascadeId: string): Promise<boolean>;
  attachNodeDiagnostics?(summaryText: string, label: string): Promise<void>;
  onThemeChange(cb: (theme: 'light' | 'dark', vars?: Record<string, string>) => void): () => void;
}

export interface McpAppPollParams {
  view: 'hud' | 'timeline' | 'fleet';
  conversationId?: string | null;
  scope?: 'conversation' | 'tree';
  etag?: string | null;
}
```

- **SEP-1865 `ui://` Resource Definitions**:
  - `ui://model-pulse/cockpit.html` → `dist/mcp-app-cockpit.html` (`< 250KB`), MIME `text/html;profile=mcp-app`, `_meta: { ui: { prefersBorder: false } }`, default CSP `default-src 'none'`.
  - `ui://model-pulse/card.html` → `dist/mcp-app-card.html` (`< 120KB`), MIME `text/html;profile=mcp-app`, `_meta: { ui: { prefersBorder: false }, "com.google.antigravity/ui": { scrollable: false } }`, default CSP `default-src 'none'`.
- **MCP Tool Surface & Visibility Matrix (`D-007` compliant)**:
  - `pulse_status_card` (`["model", "app"]`, `ui://model-pulse/card.html`): negotiates `io.modelcontextprotocol/ui`; returns `content` + `structuredContent` when supported, else degrades cleanly to `<agent-embed>` + Markdown summary.
  - `pulse_open_cockpit` (`["model", "app"]`, `ui://model-pulse/cockpit.html`): all input args optional (supports host `{}` invocation); `_meta["com.google.antigravity/ui"].entrypoints`: `aux_pane` (`title: "Model Pulse"`, `hideFloatingComposer: true`) + `global` (`title: "Pulse Fleet"`); initial payload `< 1 MiB`.
  - `pulse_get_compute_budget` (`["model", "app"]`): no UI; Wave 1 v2 + Wave 3 required `billingRegime`.
  - `pulse_set_preference` (`["model", "app"]`): no UI; atomic `config.json` update.
  - `pulse_app_poll_snapshot` (**`_meta.ui.visibility: ["app"]`**): hidden from LLM; `34B` ETag hit; client concurrency `<= 2` (well below host 24 limit).
  - `pulse_app_set_config` (**`_meta.ui.visibility: ["app"]`**): hidden from LLM; persists immediately (host does not emit `ui/resource-teardown`).
- **Hybrid Telemetry Resolution (Track A + Track B)**:
  - `Bus-First`: read `$PULSE_STATE_DIR/live-snapshot.json`; if fresh (`<= 2500ms`), return immediately.
  - `On-Demand LS Fallback`: only when missing/stale `> 2500ms` AND `ANTIGRAVITY_LS_ADDRESS` + `ANTIGRAVITY_CSRF_TOKEN` exist, perform one read-only `ReadOnlyLsClient` incremental refresh (`1500ms` timeout).
- **Manifest & `$PULSE_STATE_DIR` Migration**:
  - `.antigravity-plugin/plugin.json`: `name: "model-pulse"`, `displayName: "Model Pulse"`, `version: "1.0.0"`, `$schema`, `license: "MIT"`, `keywords`, omitting `sidecars/`.
  - `resolveStateDir()` fallback order (preserving `D-011`): (1) explicit override → (2) `ANTIGRAVITY_PULSE_STATE_DIR` → (3) `PLUGIN_DATA` → (4) existing `<appDataDir>/plugin_data/antigravity-pulse` → (5) `<appDataDir>/plugin_data/model-pulse`.

---

## 4. Parallel Track File-Lock Ownership Table & Peer Protocol

### 4.1 Disjoint `OWNED_WRITE_PATHS` per Wave and Subagent Track

> **Zero-Overlap Guarantee**: Within every wave, concurrent implementation tracks own strictly disjoint file sets. Compiled bundles (`dist/*` and `sidecars/pulse_cockpit/dist/*`) are rebuilt **solely** during each wave's sequential **Build Gate** after all parallel tracks finish. Independent `W*-QA` referees are strictly read-only on production and test source files.

| Wave | Track ID | Execution Order | Role | Owned Write Paths (Strictly Disjoint) | Shared Read-Only Deps |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Wave 1 (`v0.1.1`)** | `W1-A` | Phase 1 (first, emits `[CONTRACT_SYNC]`) | Types & Model Catalog v2 (`P0.1`) | `src/types/telemetry.ts`, `src/core/model-catalog.ts`, `tests/unit/core-catalog.test.ts` | `docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md`, `DECISION_LOG.md` |
| **Wave 1 (`v0.1.1`)** | `W1-B` | Phase 2 (after `W1-A` sync; parallel w/ `W1-C`) | Budget v2 (`P0.2`), `L-023` `"pulse"` Key, `SKILL.md`, `top-tui.ts` L466 & Version | `src/mcp/server.ts`, `mcp_config.json`, `scripts/install.mjs`, `skills/model-pulse/SKILL.md`, `package.json`, `plugin.json`, `src/cli/main.ts`, `src/cli/top-tui.ts` *(line 466 `'Argon/Flash'` → `'Helium/Flash'`)*, `tests/unit/mcp-tools.test.ts`, `tests/unit/cli-commands.test.ts`, `tests/contracts/manifest-contracts.test.ts` | `src/types/telemetry.ts`, `src/core/model-catalog.ts` |
| **Wave 1 (`v0.1.1`)** | `W1-C` | Phase 2 (parallel w/ `W1-B`) | E2E Line 597 Race Fix, Budget v2 E2E & Sidecar Health Version | `tests/e2e/full-system.test.ts`, `src/sidecar/server.ts` *(line 162 version `'0.1.1'`)* *(if line 597 root cause is in `src/sidecar/telemetry-engine.ts`, escalate via `[BLOCKER]` first)* | `src/sidecar/*`, `src/mcp/server.ts` |
| **Wave 1 (`v0.1.1`)** | `W1-BUILD` | Phase 3 (sequential barrier) | Build Integrator | `dist/{hook-probe,mcp,cli}.cjs`, `sidecars/pulse_cockpit/dist/{server.mjs,ui.js}` | Whole repo |
| **Wave 1 (`v0.1.1`)** | `W1-QA` | Phase 4 (independent referee) | Wave 1 Referee | `docs/plans/V2_WAVE_1_AUDIT.md` | Whole repo (read-only) |
| **Wave 2 (`v0.2.0`)** | `W2-A` | Phase 1 (first, emits `[CONTRACT_SYNC]`) | `D-013` Types, `orchestrator-detector`, `timeline`, `hook-probe`, `server.ts` (`P1.4`) | `src/types/telemetry.ts`, `src/state/config-store.ts`, `src/sidecar/server.ts` *(`allowedPostKeys` += `'stampOnOrchestratorHandoff'`, line 162 version `'0.2.0'`)*, `src/core/orchestrator-detector.ts`, `src/core/timeline-builder.ts`, `src/core/model-catalog.ts`, `src/hook/hook-probe.ts`, `tests/unit/orchestrator-detector.test.ts`, `tests/unit/timeline-fleet.test.ts`, `tests/unit/hook-probe.test.ts` | `src/state/state-dir.ts` |
| **Wave 2 (`v0.2.0`)** | `W2-B` | Phase 2 (parallel w/ `W2-C`) | `agy-pulse statusline` CLI (`P1.3`) & `v0.2.0` Bump | `src/cli/statusline.ts`, `src/cli/main.ts`, `package.json`, `plugin.json`, `tests/unit/cli-statusline.test.ts`, `tests/unit/cli-commands.test.ts` | `src/cli/top-tui.ts` (imports `codePointDisplayWidth`, `displayWidth`), `src/types/telemetry.ts` |
| **Wave 2 (`v0.2.0`)** | `W2-C` | Phase 2 (parallel w/ `W2-B`) | `/hud` `PLAN ⇄ EXEC` Relay Bar & Split Ledger | `src/ui/hud-view.ts`, `src/ui/state.ts`, `sidecars/pulse_cockpit/styles.css`, `scripts/preview-ui.mjs`, `tests/e2e/fleet-timeline.test.ts` | `src/types/telemetry.ts`, `DESIGN.md` |
| **Wave 2 (`v0.2.0`)** | `W2-BUILD` | Phase 3 (sequential barrier) | Build Integrator | `dist/{hook-probe,mcp,cli}.cjs`, `sidecars/pulse_cockpit/dist/{server.mjs,ui.js}` | Whole repo |
| **Wave 2 (`v0.2.0`)** | `W2-QA` | Phase 4 (independent referee) | Wave 2 Referee + Visual & CJK QA | `docs/plans/V2_WAVE_2_AUDIT.md` | Whole repo (read-only) |
| **Wave 3 (`v0.3.0`)** | `W3-A` | Phase 1 (first, emits `[CONTRACT_SYNC]`) | `D-014` Types, `state-dir` Ledger, `billing-regime`, `finops-calculator`, `engine`, `mcp` (`P1.5`+`P2.6`) | `src/types/telemetry.ts`, `src/types/rpc.ts`, `src/state/state-dir.ts`, `src/state/config-store.ts`, `src/core/billing-regime.ts`, `src/core/finops-calculator.ts`, `src/core/quota-calculator.ts`, `src/core/timeline-builder.ts`, `src/core/fleet-builder.ts`, `src/sidecar/telemetry-engine.ts`, `src/mcp/server.ts`, `tests/unit/billing-regime.test.ts`, `tests/unit/finops-calculator.test.ts`, `tests/unit/mcp-tools.test.ts`, `tests/unit/state-dir.test.ts`, `tests/contracts/readonly-guard.test.ts` | `src/rpc/ls-client.ts` |
| **Wave 3 (`v0.3.0`)** | `W3-B` | Phase 2 (parallel w/ `W3-C`) | `agy-pulse report` CLI (`P2.6`) & `v0.3.0` Bump | `src/cli/report.ts`, `src/cli/main.ts`, `package.json`, `plugin.json`, `tests/unit/cli-report.test.ts`, `tests/unit/cli-commands.test.ts` | `src/core/finops-calculator.ts`, `src/state/state-dir.ts` |
| **Wave 3 (`v0.3.0`)** | `W3-C` | Phase 2 (parallel w/ `W3-B`) | Adaptive Fuel Bar, FinOps Summary, `/fleet` Shadow USD & `POST /api/config` | `src/ui/hud-view.ts`, `src/ui/fleet-view.ts`, `src/ui/state.ts` *(`applyConfigPatch` `Pick<...>`)*, `src/sidecar/server.ts` *(`allowedPostKeys` += `'preview2027CachePricing'`, line 162 version `'0.3.0'`)*, `sidecars/pulse_cockpit/styles.css`, `scripts/preview-ui.mjs` *(`POST /api/config` allowlist + W3 fixtures)*, `tests/e2e/fleet-timeline.test.ts` | `src/types/telemetry.ts`, `DESIGN.md` |
| **Wave 3 (`v0.3.0`)** | `W3-BUILD` | Phase 3 (sequential barrier) | Build Integrator | `dist/{hook-probe,mcp,cli}.cjs`, `sidecars/pulse_cockpit/dist/{server.mjs,ui.js}` | Whole repo |
| **Wave 3 (`v0.3.0`)** | `W3-QA` | Phase 4 (independent referee) | Wave 3 Referee + 5-State Visual QA | `docs/plans/V2_WAVE_3_AUDIT.md` | Whole repo (read-only) |
| **Wave 4 (`v1.0.0`)** | `W4-STITCH` | Phase 0 (pre-`W4-A`, scratch only) | Stitch UI/UX Refresh (`--project 9409889379743133909`, `L-011`) | `.stitch/exports/9409889379743133909/*` *(gitignored scratch only; zero tracked repo edits)* | `DESIGN.md`, `docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md` |
| **Wave 4 (`v1.0.0`)** | `W4-A` | Phase 1 (parallel w/ `W4-B`, `W4-C`) | `mcp-app.ts`, `PulseTransportAdapter`, Shared UI & `src/apps/` (`P2.7`) | `src/types/mcp-app.ts`, `src/types/index.ts`, `src/ui/transport.ts`, `src/ui/main.ts`, `src/ui/state.ts`, `src/ui/hud-view.ts`, `src/ui/fleet-view.ts`, `sidecars/pulse_cockpit/styles.css`, `src/apps/mcp-cockpit-entry.ts`, `src/apps/mcp-card-entry.ts` | `src/types/telemetry.ts`, `DESIGN.md` |
| **Wave 4 (`v1.0.0`)** | `W4-B` | Phase 1 (parallel w/ `W4-A`, `W4-C`) | `app-resources.ts`, App-Only RPC, Bus-First+LS `1.5s`, `$PULSE_STATE_DIR` fallback, `server.ts` & E2E 6-Tool Parity | `src/state/state-dir.ts`, `src/sidecar/server.ts` *(line 162 version `'1.0.0'`)*, `src/mcp/app-resources.ts`, `src/mcp/server.ts`, `skills/model-pulse/SKILL.md`, `tests/unit/mcp-app-resources.test.ts`, `tests/unit/mcp-tools.test.ts`, `tests/unit/mcp-protocol.test.ts`, `tests/unit/state-dir.test.ts`, `tests/e2e/full-system.test.ts` *(lines 750–753 hardcoded 3 tools → 6 tools)* | `src/types/mcp-app.ts` (lock interface first) |
| **Wave 4 (`v1.0.0`)** | `W4-C` | Phase 1 (parallel w/ `W4-A`, `W4-B`) | Build HTML, `.antigravity-plugin/`, `pack-marketplace.mjs`, `.gitignore`, Contracts | `package.json`, `package-lock.json`, `plugin.json`, `.antigravity-plugin/plugin.json`, `.gitignore`, `scripts/build.mjs`, `scripts/pack-marketplace.mjs`, `scripts/install.mjs`, `src/cli/main.ts`, `tests/contracts/manifest-contracts.test.ts`, `tests/contracts/marketplace-contracts.test.ts` | `src/apps/*`, `src/types/mcp-app.ts` |
| **Wave 4 (`v1.0.0`)** | `W4-BUILD` | Phase 2 (sequential barrier) | Build & Track B Pack Integrator | `dist/{hook-probe,mcp,cli}.cjs`, `dist/mcp-app-{cockpit,card}.html`, `sidecars/pulse_cockpit/dist/{server.mjs,ui.js}` | Whole repo |
| **Wave 4 (`v1.0.0`)** | `W4-QA` | Phase 3 (independent referee) | Wave 4 Referee + Dual-Track `--strict` & Visual QA | `docs/plans/V2_WAVE_4_AUDIT.md` | Whole repo (read-only) |
| **V2 Sync** | `V2-DOC-1` | Post-W4 | Docs Parity, `THIRD_PARTY_NOTICES.md` & Brand Disambiguation | `README.md`, `THIRD_PARTY_NOTICES.md` *(`@modelcontextprotocol/ext-apps` MIT notice; re-run `npm run pack:marketplace` before publish)*, `DESIGN.md`, `docs/README.md`, `docs/user-guide/getting-started.md`, `docs/developer-guide/architecture.md`, `docs/developer-guide/contributing.md` | Whole repo |
| **V2 Final** | `V2-FINAL-QA` | Release Gate | Final Independent Acceptance Referee | `docs/plans/V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md` | Whole repo (read-only) |

> **Wave 4 Note**: `W4-A` defines `src/types/mcp-app.ts` as its first commit-step and broadcasts `[CONTRACT_SYNC]` before `W4-B` and `W4-C` typecheck against it. `scripts/install.mjs` intentionally excludes `.antigravity-plugin/` from Track A (Track A uses root `plugin.json` `antigravity-pulse`), while `scripts/pack-marketplace.mjs` explicitly copies `.antigravity-plugin/plugin.json` (`model-pulse`) into `.marketplace-dist/` and omits `sidecars/`.

### 4.2 Subagent Peer Communication Protocol

All tracks MUST use these 4 structured message tags via `send_message`:

1. **`[CONTRACT_SYNC]`**: Sent by the contract-owning track (`W1-A`, `W2-A`, `W3-A`, `W4-A`) immediately after freezing/updating `src/types/*` or `$PULSE_STATE_DIR` schemas; lists exact file paths, exported symbol names, and breaking/additive deltas before downstream tracks compile.
2. **`[CONTRACT_CHANGE_REQUEST]`**: Sent by any worker encountering an unexpected host/SDK constraint requiring a change outside its owned types or wire contract. Worker MUST pause editing shared interfaces until the Architect logs `D-NNN` in [`DECISION_LOG.md`](./DECISION_LOG.md) and broadcasts `[CONTRACT_SYNC]`.
3. **`[BLOCKER]`**: Sent immediately when a prerequisite fails (e.g., `W1-C` discovering the line 597 race originates in `src/sidecar/telemetry-engine.ts`, missing dependency, or failing `--strict` check), stating verbatim error output and owning path needed.
4. **`[AUDIT_PASS]`**: Sent by `W*-QA` (or `V2-FINAL-QA`) only after independently executing all wave gates (typecheck, build, tests, sequential hook benchmark, `verify-context`, `agy-pele --strict-mermaid`, `agy plugin validate --strict`, and required visual screenshots), attaching exact command counts and verdict before the wave commit proceeds.

---

## 5. Complete Requirement Traceability Matrix (`RTM-29`–`RTM-56`)

All 28 v2 requirements extend [`00_MASTER_IMPLEMENTATION_BLUEPRINT.md`](./00_MASTER_IMPLEMENTATION_BLUEPRINT.md) §5 (`RTM-01`–`RTM-28`):

| Req ID | Proposal / Source | Requirement & Acceptance Criteria | Wave | Owning Files | Concrete Verification Test / Gate |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `RTM-29` | `P0.1` (Defect A) | `canonicalBaseModel()` strips `-4-` generation infix (`gemini-helium-xhigh` vs `gemini-4-helium` → `'matched'`); `EffortTier` adds `'minimal'` & maps `Extra` → `'xhigh'`. | W1 `[x]` | `src/types/telemetry.ts`, `src/core/model-catalog.ts` | `tests/unit/core-catalog.test.ts` (`M559` Helium XHigh + minimal cases) |
| `RTM-30` | `P0.1` (Defect B) | `classifyModelTier()` v2 marks `Neon (High/XHigh)` `'apex'`, `Helium/Hydrogen (Low/Minimal)` `'fast'`, `Helium/Hydrogen (High/Med)` `'workhorse'`; `deprecationInfo` marks `gemini-4-argon` (`2026-12-15` → `gemini-4-carbon`). | W1 `[x]` | `src/types/telemetry.ts`, `src/core/model-catalog.ts` | `tests/unit/core-catalog.test.ts` (`M532`, `M525`, `M556..M559`, Argon sunset) |
| `RTM-31` | `P0.2` (`D-012`, Defect C) | `ComputeBudgetAdvice` v2 replaces illegal `'argon'` with `'inherit' \| 'pro' \| 'flash' \| 'flash_lite'` + `recommendedDisplayModel`; `SKILL.md` synced & bans `'argon'` advice. | W1 `[x]` | `src/types/telemetry.ts`, `src/mcp/server.ts`, `skills/model-pulse/SKILL.md` | `tests/unit/mcp-tools.test.ts` + `tests/contracts/manifest-contracts.test.ts` |
| `RTM-32` | `P0.2` (`D-012`, Defect D) | 4-bucket quota arbitration (`gemini-5h`, `gemini-weekly`, `3p-5h`, `3p-weekly`), `bottleneckBucket`, and `crossFamilyFallbackSuggested` (`3p-weekly 12.5%` + Claude → Gemini Helium). | W1 `[x]` | `src/types/telemetry.ts`, `src/mcp/server.ts` | `tests/unit/mcp-tools.test.ts` 4-bucket & cross-family truth table |
| `RTM-33` | `L-023` (`D-012`) | Shorten `mcp_config.json` server key `"antigravity-pulse"` → `"pulse"`; sync `scripts/install.mjs` lines 192–194; enforce `<= 64`-char full MCP prefix length across Track A (`28`ch) & Track B (`22`ch). | W1 `[x]` | `mcp_config.json`, `scripts/install.mjs`, `tests/contracts/manifest-contracts.test.ts` | `tests/contracts/manifest-contracts.test.ts` + installed `agy plugin validate --strict --json` (`findings: []`) |
| `RTM-34` | Baseline Reliability | Diagnose and harden intermittent parallel-load `e2e--full-system.test.ts` line 597 race (`hostConnected === false`) honestly with zero skipped/disabled tests. | W1 `[x]` | `tests/e2e/full-system.test.ts`, `src/core/etag.ts` *(volatile quota fields, `L-028`)* | `5/5` consecutive parallel `npm test` runs (`112/112` + `2/2`, `0` flake) |
| `RTM-35` | `P1.3` (`D-013`) | `agy-pulse statusline` subcommand (`--layout compact\|two-line`, `--no-color`, `--show-cost`, `--state-dir`), `25ms` stdin read cap, prioritizes CLI `context_window.used_percentage`. | W2 `[x]` | `src/cli/statusline.ts`, `src/cli/main.ts` | `tests/unit/cli-statusline.test.ts` + `tests/unit/cli-commands.test.ts` |
| `RTM-36` | `P1.3` (`D-013`) | `statusline` Bus-First overlay (`<= 1ms`, zero network I/O), reuses `codePointDisplayWidth` / `displayWidth` (`L-018`), unconditional Fail-Open `exit 0` (30-fail circuit-breaker safe). | W2 `[x]` | `src/cli/statusline.ts` | `tests/unit/cli-statusline.test.ts` (truncated JSON, corrupt snapshot, CJK width, latency) |
| `RTM-37` | `P1.4` (`D-013`) | Pure `src/core/orchestrator-detector.ts` classifies `OrchestratorRole` & `TurnTransitionKind` via tool boundaries (`exit_plan_mode`, `enter_plan_mode`, `[plan review due]`) and dual-model signature fallback + `OrchestratorSplitSummary`. | W2 `[x]` | `src/core/orchestrator-detector.ts`, `src/types/telemetry.ts` | `tests/unit/orchestrator-detector.test.ts` |
| `RTM-38` | `P1.4` (`D-013`) | `TimelineTurnItem` additive orchestrator fields; `PulseUserConfig.stampOnOrchestratorHandoff` (default `false`) suppresses normal `PLAN ⇄ EXEC` spam in `smart` mode while alerting fallback/combo change; zero `node:crypto`. | W2 `[x]` | `src/types/telemetry.ts`, `src/state/config-store.ts`, `src/core/timeline-builder.ts`, `src/hook/hook-probe.ts` | `tests/unit/timeline-fleet.test.ts` + `tests/unit/hook-probe.test.ts` + `! grep -q "node:crypto" dist/hook-probe.cjs` |
| `RTM-39` | `P1.4` (HUD UI) | `/hud` Hero dual-role relay bar (`Plan: Neon ⇄ Exec: Helium`), Timeline `PLAN`/`EXEC` Flexoki badges + Split Ledger row, `stampOnOrchestratorHandoff` toggle. | W2 `[x]` | `src/ui/hud-view.ts`, `src/ui/state.ts`, `sidecars/pulse_cockpit/styles.css`, `scripts/preview-ui.mjs` | `tests/e2e/fleet-timeline.test.ts` (`?scenario=orchestrator`) |
| `RTM-40` | Wave 2 Visual QA | Multi-viewport Light/Dark QA (`360×820` & `1024×820`) for `PLAN ⇄ EXEC` badges/ledger (`scrollWidth === clientWidth`, `>= 4.5:1` contrast) + `statusline` `80`/`120`-col CJK alignment. | W2 `[x]` | [`V2_WAVE_2_AUDIT.md`](./V2_WAVE_2_AUDIT.md) | `w2-vis-v3` Visual QA `PASS` (`0` defects) + `statusline` `80`/`120` col captures |
| `RTM-41` | `P1.5` (`D-014`) | `src/core/billing-regime.ts` detects all 5 billing regimes (`consumer_metered`, `byok_gemini_api`, `workspace_shared_team`, `workspace_or_gcp_payg`, `count_metered_or_trial`); BYOK uses `existsSync`/`statSync` + boolean env ONLY (zero `readFileSync`). | W3 `[x]` | `src/core/billing-regime.ts`, `src/core/quota-calculator.ts`, `src/types/telemetry.ts` | `tests/unit/billing-regime.test.ts` + `tests/contracts/readonly-guard.test.ts` (`readFileSync` spy) |
| `RTM-42` | `P1.5` (`D-014`) | Adaptive Fuel Bar & `/fleet` header enforce Workspace/PAYG redlines (zero consumer `5h/Weekly` countdowns, zero `one.google.com/ai/credits` or `/credits`), honest BYOK no-fallback notice, and `remainingAmount` trial formatting. | W3 `[x]` | `src/ui/hud-view.ts`, `src/ui/fleet-view.ts`, `src/core/quota-calculator.ts`, `src/mcp/embed-card.ts` | `tests/contracts/readonly-guard.test.ts` + `tests/e2e/fleet-timeline.test.ts` + `tests/unit/mcp-embed-card.test.ts` |
| `RTM-43` | `P2.6` (`D-014`) | `src/core/finops-calculator.ts` versioned pricing (Gemini 4, Helium, Hydrogen, Argon→Carbon, Claude estimated + `pricingOverrides`) & `2027-01-12` `1.25x` write / `0.05x` read formula (`preview2027CachePricing`), honest negative `cacheSavedUsd` on cold write. | W3 `[x]` | `src/core/finops-calculator.ts`, `src/state/config-store.ts`, `src/types/telemetry.ts` | `tests/unit/finops-calculator.test.ts` (pre/post `2027-01-12`, override, negative save) |
| `RTM-44` | `P2.6` (`D-014`) | Cache bust diagnostics (`ttl_cold_rewrite` `> 300_000ms` vs `prefix_mutation_bust` `<= 300_000ms` on `> 50%` read drop & `inputTokens > 8_000`) + strict apex Overthinking audit (`>= 80%` & `<= 500`, `estimatedHeliumSavingsUsd`). | W3 `[x]` | `src/core/finops-calculator.ts`, `src/core/timeline-builder.ts` | `tests/unit/finops-calculator.test.ts` boundary tests (`300000ms` vs `300001ms`, `79.9%` vs `80%`) |
| `RTM-45` | `P2.6` (`D-014`) | `$PULSE_STATE_DIR/finops-ledger.jsonl` (`0600`, `1 MiB` rotate to `.prev.jsonl`, 2048-key dedup, zero prompt body, zero `node:crypto`) + `agy-pulse report` (`--window`, `--group-by`, `--format`, `--cache-policy`). | W3 `[x]` | `src/state/state-dir.ts`, `src/sidecar/telemetry-engine.ts`, `src/cli/report.ts`, `src/cli/main.ts` | `tests/unit/state-dir.test.ts` + `tests/unit/cli-report.test.ts` + `tests/unit/cli-commands.test.ts` |
| `RTM-46` | Wave 3 UI & QA | `/hud` collapsible FinOps summary & `/fleet` Top 5 `ΔQuota%` vs `Shadow USD` toggle; Light/Dark `360×820` & `1024×820` QA across all billing & `finops_2027` preview fixtures. | W3 `[x]` | `src/ui/hud-view.ts`, `src/ui/fleet-view.ts`, `sidecars/pulse_cockpit/styles.css`, `scripts/preview-ui.mjs` | `tests/e2e/fleet-timeline.test.ts` + [`V2_WAVE_3_AUDIT.md`](./V2_WAVE_3_AUDIT.md) (`w3-vis-v3` `PASS`) |
| `RTM-47` | `P2.7` (`D-015`) | `PulseTransportAdapter` (`src/ui/transport.ts`) shares single view core across `sidecar-http` and `mcp-app-bridge` (`ext-apps@2.2.0` devDep; Option A zero-dep SEP-1865 `2026-01-26` client in `transport-mcp-app.ts` / `transport-sidecar.ts`, `L-041`). | W4 `[x]` | `src/types/mcp-app.ts`, `src/ui/{transport,transport-sidecar,transport-mcp-app,main,state}.ts`, `sidecars/pulse_cockpit/styles.css`, `package.json` | `npm run typecheck` + zero runtime `dependencies` + `tests/unit/mcp-app-transport.test.ts` |
| `RTM-48` | `P2.7` (`D-015`) | Single-file git-tracked `dist/mcp-app-cockpit.html` (`147,898 B < 256,000 B`) & `dist/mcp-app-card.html` (`28,072 B < 122,880 B`, `scrollable: false`), `default-src 'none'`, zero external URLs. | W4 `[x]` | `src/apps/*`, `src/mcp/app-resources.ts`, `scripts/build.mjs`, `dist/mcp-app-*.html` | `tests/unit/mcp-app-resources.test.ts` + `tests/contracts/manifest-contracts.test.ts` |
| `RTM-49` | `P2.7` (`D-015`) | `pulse_open_cockpit` (all args optional, `aux_pane` `hideFloatingComposer: true` + `global`, `< 1 MiB` initial payload), `pulse_status_card` capability negotiation (`<agent-embed>` CLI fallback), click-only `app.updateModelContext()` node diagnostic pill. | W4 `[x]` | `src/mcp/server.ts`, `src/ui/hud-view.ts`, `skills/model-pulse/SKILL.md` | `tests/unit/mcp-protocol.test.ts` + `tests/unit/mcp-tools.test.ts` |
| `RTM-50` | `P2.7` / `D-007` (`D-015`) | App-Only MCP tools `pulse_app_poll_snapshot` (`34B` ETag, concurrency `<= 2`) & `pulse_app_set_config` (immediate persist, no teardown reliance) declare `_meta.ui.visibility: ["app"]` (0 LLM tokens). | W4 `[x]` | `src/mcp/server.ts`, `src/ui/transport-mcp-app.ts`, `tests/e2e/full-system.test.ts` | `tests/unit/mcp-protocol.test.ts`, `tests/unit/mcp-tools.test.ts` & `tests/e2e/full-system.test.ts` (L750–753 6-tool parity) |
| `RTM-51` | `P2.7` (`D-015`) | Hybrid `Bus-First` (`<= 2500ms`) + On-Demand `ReadOnlyLsClient` (`1500ms` timeout) fallback in `dist/mcp.cjs` (Sidecar-less Track B) + `$PULSE_STATE_DIR` fallback (`antigravity-pulse` → `model-pulse`). | W4 `[x]` | `src/mcp/server.ts`, `src/state/state-dir.ts` | `tests/unit/mcp-tools.test.ts` + `tests/unit/state-dir.test.ts` |
| `RTM-52` | `P2.7` (`D-015`) | `.antigravity-plugin/plugin.json` (`name: "model-pulse"`, `displayName: "Model Pulse"`, `$schema`, `license`, `keywords`), `scripts/pack-marketplace.mjs`, `.marketplace-dist/` in `.gitignore`, Track A `plugin.json` preserved. | W4 `[x]` | `.antigravity-plugin/plugin.json`, `plugin.json`, `scripts/pack-marketplace.mjs`, `.gitignore` | `tests/contracts/marketplace-contracts.test.ts` |
| `RTM-53` | Stitch & Visual QA | `DESIGN.md` synced in `V2-DOC-1` via Stitch `--project 9409889379743133909` (`D-008`, `L-011`); Light/Dark QA (`w4-vis` 20 + `w4-vis-v2` 7, `360×820`/`640×520`/`1024×820`, `0` errors, `>= 5.70:1`) + `card-440x520-{light,dark}.png` verified in [`V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md`](./V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md) §6. | W4 + V2 Sync `[x]` | `docs/plans/V2_WAVE_4_AUDIT.md`, `DESIGN.md`, `docs/plans/V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md` | `7` PNGs in `V2_WAVE_4_AUDIT.md` + `card-440x520-{light,dark}.png` `PASS` |
| `RTM-54` | Dual-Track `--strict` | Track A installed `--strict --json` (`findings: []`, `sidecars === 1`, `rules === 0`); Track B `.marketplace-dist` `--strict --json` (`findings: []`, `sidecars === 0`, `rules === 0`); repo root `agy plugin validate . --json` (`0` errors, `rules === 0`, **`2` expected warnings** under `agy 1.6.1`: `AGENTS.md` + shadowed `plugin.json`, `W4-F01`/`L-043`). | W4 `[x]` | `plugin.json`, `.antigravity-plugin/plugin.json`, `mcp_config.json`, `scripts/pack-marketplace.mjs` | Live `agy plugin validate` outputs recorded in [`V2_WAVE_4_AUDIT.md`](./V2_WAVE_4_AUDIT.md) §4 |
| `RTM-55` | V2 Docs Sync | `README.md`, `THIRD_PARTY_NOTICES.md`, `DESIGN.md`, `docs/README.md`, `docs/user-guide/getting-started.md`, `docs/developer-guide/{architecture,contributing}.md` synced to `v1.0.0` (incl. `Model Pulse` vs `codavidgarcia/antigravity-pulse` disambiguation & Track B `529,544 B` parity). | V2 Sync `[x]` | `README.md`, `THIRD_PARTY_NOTICES.md`, `DESIGN.md`, `docs/**` | `node scripts/verify-context.mjs --strict-paths` + `agy-pele check . --strict-mermaid` (`0/0`) |
| `RTM-56` | Regression Guard (`RTM-01`–`RTM-28`) | Zero regressions across all `v0.1.0` capabilities: 5-method read-only RPC, `file:...?mode=ro` SQLite, `D-002` canonical URI, `D-005` git-tracked `dist/`, `D-006` inode-safe install, `D-007` zero `rules/`, `D-009`/`D-010` sequential hook benchmark & zero `node:crypto`. | All Waves `[x]` | Whole repo | All `8` final release gates PASS (`170/170` + `2/2`) in [`V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md`](./V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md) |

---

## 6. Wave Commit & Audit Ledger

> Update each row atomically with exact test counts, benchmark numbers, audit verdict, and commit SHA **before** committing each wave.

| Phase / Wave | Target Version | Scope & Decisions | Status | Audit Verdict | Commit SHA | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Baseline** | `v0.1.0` | `Stage 0–3` + `RTM-01`–`RTM-28` + Host-Sync (`D-001`–`D-011`, `L-001`–`L-022`) | `[x] Done` | `VERIFIED` | `0196fe1` | `109/109` functional + `2/2` calibrated benchmarks; live `L-023` warning identified. |
| **MISSION I — M1.1** | — | `01_V2_MASTER_UPGRADE_BLUEPRINT.md`, `LESSONS_LEARNED.md` (`L-023`, `L-024`) | `[x] Done` | `APPROVED` (M1.4) | `210d6eb` | Remediated per audit & committed on `main`. |
| **MISSION I — M1.2 (Roadmap)** | — | `docs/roadmap/ecosystem-analysis-and-proposals.md`, `docs/roadmap/architecture-v2-upgrade-design.md`, `docs/README.md` | `[x] Done` | `APPROVED` (M1.4) | `ac20798` | 2026-12 ecosystem analysis & v2 architecture RFC archived on `main`. |
| **MISSION I — M1.2 (Plans & Ctx)** | — | `WAVE_1`–`WAVE_4` full-stack plans, `AGENTS.md`, `.agents/` governance sync | `[x] Done` | `APPROVED` (M1.4) | `210d6eb` | Full 4-wave specs synced with `verify-context.mjs --strict-paths` PASS. |
| **MISSION I — M1.3 / M1.4** | — | `MISSION_1_V2_PLAN_AUDIT.md` (initial `REJECTED` → remediation → re-audit `APPROVED`) | `[x] Done` | `VERDICT: APPROVED` | `210d6eb` | All `H-01`–`H-03`, `M-01`–`M-03`, `L-01`–`L-04` resolved before Wave 1 start. |
| **Wave 1** | `v0.1.1` | `P0.1` + `P0.2` + `L-023` (`"pulse"`) + E2E line 597 race fix + ETag volatile strip (`D-012`, `L-025`–`L-028`, `RTM-29`–`RTM-34`) | `[x] Done` | `VERDICT: APPROVED` ([`V2_WAVE_1_AUDIT.md`](./V2_WAVE_1_AUDIT.md)) | `e144b9a` | `112/112` + `2/2` (`5/5` consecutive runs); `findings: []` `--strict`; `doctor` `5/5`; `0` mismatches across `16` live nodes; `NO_CRYPTO_OK`. |
| **Wave 2** | `v0.2.0` | `P1.3` `statusline` + `P1.4` `Orchestrator` `PLAN ⇄ EXEC` (`D-013` + `W2-F03`, `L-029`–`L-033`, `RTM-35`–`RTM-40`) | `[x] Done` | `VERDICT: APPROVED` ([`V2_WAVE_2_AUDIT.md`](./V2_WAVE_2_AUDIT.md) R2) | `0b34f9c` | `132/132` + `2/2` (`M1=0.540ms`, `M2 norm=12.025ms ratio=1.318x`); `w2-vis-v3` Visual QA `PASS` (`0` defects); `--strict` `findings: []`; `doctor` `5/5`; SHA-256 parity (`19` files). |
| **Wave 3** | `v0.3.0` | `P1.5` 5-state billing + `P2.6` 2027 FinOps ledger & `report` (`D-014`, `L-034`–`L-040`, `RTM-41`–`RTM-46`) | `[x] Done` | `VERDICT: APPROVED` ([`V2_WAVE_3_AUDIT.md`](./V2_WAVE_3_AUDIT.md)) | `9c60b97` | `155/155` + `2/2` (`M1=0.554ms`, `M2 norm=9.344ms ratio=1.245x`); `w3-vis-v3` Visual QA `PASS`; `--strict` `findings: []`; `doctor` `5/5`; `6/6` SHA-256 parity; `NO_CRYPTO_OK`; `0` C/H/M. |
| **Wave 4** | `v1.0.0` | `P2.7` SEP-1865 `MCP Apps (ui://)` + Dual-Track & Marketplace (`D-015` Option A + `W4-F01`/`W4-F03`, `L-041`–`L-045`, `RTM-47`–`RTM-54`) | `[x] Done` | `VERDICT: APPROVED` ([`V2_WAVE_4_AUDIT.md`](./V2_WAVE_4_AUDIT.md)) | `cb40370` | `170/170` + `2/2` (`M1=0.470ms`, `M2 norm=10.315ms ratio=1.396x`); `cockpit 147,898 B` / `card 28,072 B` / `.marketplace-dist 527,353 B` *(Wave 4 snapshot)*; `w4-vis-v2` `PASS`; Track A & B `--strict` `findings: []`; `12/12` SHA-256; `doctor 5/5`; `0` C/H/M. |
| **V2 Docs Sync & Final QA** | `v1.0.0` | `README`/`THIRD_PARTY_NOTICES`/`DESIGN`/`docs` sync, visual QA (`card-440x520`), dual-track `--strict`, `RTM-01`–`RTM-56` (`RTM-55`–`RTM-56`) | `[x] Done` | **`VERDICT: APPROVED`** ([`V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md`](./V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md)) | `pending final docs commit` | All `8/8` final release gates PASS; `170/170` + `2/2` (`M1=0.599ms`, `M2 norm=12.232ms ratio=1.361x`); Track A `18/18` & Track B `12/12` (`529,544 B`) SHA-256 parity; both `--strict` `findings: []`; `doctor 5/5`; `0` C/H/M (`3` L / `3` I). |

> **Wave 2 Carry-Forwards Closed in Wave 3 & Optional Wave 4 Notes ([`V2_WAVE_3_AUDIT.md`](./V2_WAVE_3_AUDIT.md))**:
> - **Closed**: `.pulse-node-kind` switched to `--pulse-subtle-ink` (`5.75:1` L / `5.70:1` D); `topology-builder.ts` populates `orchestratorMeta` w/ `L-030` `stepOffset`; `telemetry-engine.ts:157` reuses `stripQuotaVolatileFields()` (`L-028`); `embed-card.ts` compliance patch closed.
> - **Optional Wave 4 polish (`W3-F01`–`W3-F07`)**: align 2 `scripts/preview-ui.mjs` model labels (`W3-V3` `#4`, `W3-V5` `#1`), optionally assert rendered HTML inside `readonly-guard.test.ts` (`W3-F04`), and tighten `remainingAmount !== null` guard in `billing-regime.ts:144-148` (`W3-F07`).
