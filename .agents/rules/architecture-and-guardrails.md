---
trigger: always_on
description: Antigravity Pulse guardrails, canonical primitives, D-001..D-016 active, L-001..L-046, and v2 security/billing rules.
---

# Architecture Guardrails, Primitives & Pitfall Rules

> [Blueprint v1](../../docs/plans/00_MASTER_IMPLEMENTATION_BLUEPRINT.md) · [Blueprint v2](../../docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md) · [Decisions](../../docs/plans/DECISION_LOG.md) · [Lessons](../../docs/plans/LESSONS_LEARNED.md)

## 1. Non-Negotiable Guardrails

1. **Hook Zero-Blocking (`D-004`/`D-009`/`D-010`)**: `dist/hook-probe.cjs`: zero net I/O, `/proc`, scans, or `node:crypto` (`src/state/state-dir.ts`: `pid+hrtime+atomicTmpSeq`). `O_APPEND` `$PULSE_STATE_DIR/events.ring.jsonl` (no hook rotate). Fail-open: `PreToolUse`->`{"decision":"allow"}`; else `{}`. Seq `tests/benchmarks/hook-latency.test.ts`: `JS<=8ms`, `delta<=20ms`, `<=max(50ms,bare+20ms)`, `<=100ms`.
2. **Incremental RPC & `34B` ETag**: NEVER call `GetCascadeTrajectory`. `GetCascadeTrajectoryGeneratorMetadata` ONLY on `stepCount` growth; `GetCascadeTrajectorySteps` ONLY when `RUNNING` (`stepOffset:max(0,stepCount-4),disableRehydration:true`). `/api/{hud,timeline,fleet}` hit `34B` `{"unchanged":true,"etag":"..."}`.
3. **Read-Only LS & Storage**: `src/rpc/ls-client.ts` allowlists `GetCascadeModelConfigData`, `RetrieveUserQuotaSummary`, `GetAllCascadeTrajectories`, `GetCascadeTrajectoryGeneratorMetadata`, `GetCascadeTrajectorySteps`. Ban `DeleteCascadeTrajectory`, `UpdateConversationAnnotations`, `JetboxWriteState`, `DeletePlugin`, `InstallCustomization`. SQLite `mode=ro`; never mutate `brain/`, `annotations/`, `app.asar`.
4. **CSP, UUID, Token & XSS**: `127.0.0.1`; UUID `/^[0-9a-f-]{36}$/i`; `x-sidecar-token` on `POST /api/config`. CSP: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors *`. Escape via `src/core/formatters.ts`.
5. **Security/Billing (`D-014`)**: **BYOK zero-secret** — NEVER `readFileSync` `~/.config/antigravity/byok-secrets.json` (`existsSync`/`statSync`+bool env only). **Workspace honesty** — NEVER render `5h/Weekly` countdowns or `one.google.com/ai/credits`/`/credits` for Workspace/PAYG.

## 2. Canonical Primitives (Reuse)

| Module | Role |
| :--- | :--- |
| `src/types/{telemetry,rpc}.ts` | Frozen domain/bus/RPC contracts (`[CONTRACT_CHANGE_REQUEST]`) |
| `src/state/{state-dir,config-store}.ts` | `$PULSE_STATE_DIR` (`D-011`), crypto-free `0700`/`0600` atomic write, `512K` ring/`1M` ledger, config |
| `src/rpc/ls-client.ts` | Read-only loopback Connect-RPC (`x-codeium-csrf-token`), 5-method allowlist |
| `src/core/formatters.ts` | Compact formats, inline stamp MD, HTML/MD XSS escape |
| `src/core/{model-catalog,quota-calculator,state-machine}.ts` | Catalog v2 + unmapped `MODEL_PLACEHOLDER_*` trust (`L-021`), `cacheHitPct`, `retryCount`, `ΔQuota%`, 7-state FSM |
| `src/core/{topology-builder,timeline-builder,fleet-builder,etag}.ts` | 3-source tree, TTFT/thinking/FinOps, fleet/Top 5, `34B` ETag |
| `src/core/{orchestrator-detector,billing-regime,finops-calculator}.ts` | `PLAN⇄EXEC` relay, 5-state zero-secret billing, 2027 `1.25x`/`0.05x` FinOps |
| `src/hook/hook-probe.ts`, `src/sidecar/{telemetry-engine,server}.ts` | Fast hook (`smart`+handoff dedup), poller/ledger, `SidecarApp` `Response`+restart |
| `src/ui/{state,hud-view,fleet-view,main,transport-mcp-app}.ts` | UI state, `360px` Flexoki `/hud`+`Timeline`+`/fleet`, SEP-1865 `postMessage` bridge |
| `src/cli/{snapshot-reader,status-formatter,top-tui,statusline,report,main}.ts` | Bus/`--live`, `waybar`/`tmux`/`json`/`text`, CJK `top`, `statusline` (`exit 0`), `report`, `config`/`doctor` |
| `src/mcp/{server,embed-card,app-resources}.ts`, `scripts/pack-marketplace.mjs` | Dual-framing MCP, `<agent-embed>`, `ui://` HTML loader, Track B packager |

## 3. Empirical Pitfall Rules (`L-001`–`L-046`)

- **`L-001`–`L-005` RPC/FS**: Int64 strings->`toIntToken` (`L-001`); `cacheRead/(in+cacheRead)` (`L-002`); `retry=max(0,len-1)` (`L-003`); `stepOffset:max(0,n-4)` ONLY `RUNNING` (`L-004`); `Object.entries(members)` (`L-005`).
- **`L-006`–`L-010` Host/Tool**: `"pulse-telemetry"` `hooks.json` + `{"decision":"allow"}` (`L-006`); `sidecar_sdk` `Response` for MIME/`400` (`L-007`); `validate . --json` expects 1 `AGENTS.md` warn, `--strict` installed (`L-008`); clean `tsconfig.json` (`L-009`); flatten `.test-dist/*.test.cjs` (`L-010`).
- **`L-011`–`L-017` UI/Env**: Stitch `dataString`+`--project 9409889379743133909` (`L-011`); port `0` `Number.isInteger`, `"${HOME:-}"`, `overflow:clip` (`L-012`); `require.main?.filename` regex (`L-013`); `data-*` CSS, split `<progress>`, `.pulse-btn-label` (`L-014`); seq benches + `?theme=`/`?scenario=` (`L-015`); drawer `flex:0 0 auto`+wrap (`L-016`); scrub `ANTIGRAVITY_*`/`PLUGIN_DATA`/`PULSE_*`/`CLAUDE_PLUGIN_DATA`, stop Sidecar pre-`--watch` (`L-017`).
- **`L-018`–`L-022` S3/Sync**: `codePointDisplayWidth`+`COLUMNS??100` (`L-018`); `inline-block` `.pill` (`L-019`); no `node:crypto` in hook (`L-020`); lock `SKILL.md` keys + unmapped `^MODEL_PLACEHOLDER_` (`L-021`); `plugin_data/antigravity-pulse` + `watchBundleForRestart` (`L-022`).
- **`L-023`–`L-024`**: `64`ch MCP name cap -> `"pulse"` key (`28`ch A / `22`ch B, `L-023`). Mermaid 12.1 `sequenceDiagram`: no `&amp;`/`&lt;`/`&gt;`; use `≤`/`≥`/`→`/`⇄`/`与` (`L-024`).
- **`L-025`–`L-028` (W1)**: Async `spawn` around mock HTTP + pin timestamps (`L-025`); don't select turns solely by `tier==='apex'` (`L-026`); throttled `bare>60ms`: `delta/scale<=20ms`, `ratio<=1.65`, `<=400ms` (`L-027`); `stripQuotaVolatileFields` (`src/core/etag.ts`, `L-028`).
- **`L-029`–`L-033` (W2)**: Bool coercion `buildConfigPatch` (`L-029`); `stepOffset` adj in `extractTurnStepSignals` (`L-030`); `statusline` `'two-line'`+strip `(Orchestrator)`/`·F` (`L-031`); name smoke bundle `cli.cjs` (`L-032`); `@container pulse-node (max-width:440px)`, `--pulse-subtle-ink`, term `微章` (`L-033`).
- **`L-034`–`L-040` (W3)**: Spy `require('node:fs')` not `esbuild` ns (`L-034`); eval `billingRegime` post-meta (`L-035`); scope 2048-LRU ledger to `updatedMetaCids` (`L-036`); re-price `tier` via `isStrictApexOverthinking` & no future window cap (`L-037`); avoid forbidden tokens in disclaimers & slice `<body>` (`L-038`); scope `fleet-burner-list` & reset `timelineLoading=false` (`L-039`); default `.pulse-billing-clause-list` `flex:0 0 auto` (`L-040`).
- **`L-041`–`L-046` (W4+)**: `ext-apps@2.2.0` devDep-only + dual MIT/Apache notice (`L-041`); sandbox iframe QA at `deviceScaleFactor:1` (`L-042`); `agy 1.6.1` repo-root warns on shadowed `plugin.json` (`L-043`); backdate `>2500ms` for LS fallback & `LoadedMcpTelemetry` opt fields (`L-044`); avoid forbidden tokens in JSDoc & trailing `/` in `check-ignore` (`L-045`); omit dup `pulse_open_cockpit` entrypoints on Track A & scrub `PLUGIN_ROOT` in Track B tests (`L-046`).

## 4. Decisions (`D-001`–`D-016` Active)

- **`D-001`–`D-003`, `D-011`**: 4-stage pipeline, `sidecar://antigravity-pulse/pulse_cockpit/hud` (`/`->`/hud`), `$PULSE_STATE_DIR` + `watchBundleForRestart`.
- **`D-004`, `D-009`, `D-010`**: Crypto-free hook + seq bench (`JS<=8ms`, `delta<=20ms`, `<=max(50ms,bare+20ms)`, `<=100ms`; throttled `D-012`).
- **`D-005`–`D-008`**: Git-tracked SPDX `dist/`/`sidecars/pulse_cockpit/dist/`, inode-safe `scripts/install.mjs`, NO `rules/` (`skills/model-pulse/SKILL.md`), host vars+`!important`+`>=4.5:1` `*-ink`.
- **`D-012` (W1 `v0.1.1`)**: Catalog v2 (`Neon`/`Helium`/`minimal`/Argon sunset), Budget v2 (`inherit|pro|flash|flash_lite`, 4-bucket, Claude fallback), `"pulse"` key (`L-023`).
- **`D-013` (W2 `v0.2.0`)**: `PLAN⇄EXEC` meta, `stampOnOrchestratorHandoff` (`false`), `allowedPostKeys`, `agy-pulse statusline` (`two-line`, `25ms`, `exit 0`).
- **`D-014` (W3 `v0.3.0`)**: 5-state zero-secret billing, 2027 `1.25x`/`0.05x` FinOps, `1 MiB` crypto-free `finops-ledger.jsonl`, `agy-pulse report`.
- **`D-015`–`D-016` (`v1.0.0`)**: Option A zero-dep SEP-1865 `MCP Apps` (`ui://`), App-Only `visibility:["app"]`, `Bus-First<=2.5s`+LS `1.5s`, Track B `.marketplace-dist/`; Track A omits dup `pulse_open_cockpit` `entrypoints` when `sidecar.json` exists (`ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS` override, `D-016`).
