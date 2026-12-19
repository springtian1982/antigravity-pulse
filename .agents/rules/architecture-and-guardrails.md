---
trigger: always_on
description: Antigravity Pulse guardrails, canonical primitives, D-001..D-013 (planned D-014..D-015), L-001..L-033, and v2 security/billing rules.
---

# Architecture Guardrails, Primitives & Pitfall Rules

> [Blueprint v1](../../docs/plans/00_MASTER_IMPLEMENTATION_BLUEPRINT.md) · [Blueprint v2](../../docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md) · [Decisions](../../docs/plans/DECISION_LOG.md) · [Lessons](../../docs/plans/LESSONS_LEARNED.md)

## 1. Non-Negotiable Guardrails

1. **Hook Zero-Blocking (`D-004`/`D-009`/`D-010`)**: `dist/hook-probe.cjs` has zero network I/O, `/proc`, scans, or `node:crypto` (`src/state/state-dir.ts`: `pid+hrtime+atomicTmpSeq`). Single-line `O_APPEND` to `$PULSE_STATE_DIR/events.ring.jsonl` (no hook rotate). Fail-open: `PreToolUse`->`{"decision":"allow"}`; `PostToolUse`/`Stop`->`{}`. Seq `tests/benchmarks/hook-latency.test.ts`: `JS<=8ms`, `delta<=20ms`, `<=max(50ms,bare+20ms)`, `<=100ms`.
2. **Incremental RPC & `34B` ETag**: NEVER call `GetCascadeTrajectory`. Call `GetCascadeTrajectoryGeneratorMetadata` ONLY on `stepCount` growth; `GetCascadeTrajectorySteps` ONLY when `RUNNING` (`stepOffset:max(0,stepCount-4),disableRehydration:true`). `/api/hud`, `/api/timeline`, `/api/fleet` hit `34B` `{"unchanged":true,"etag":"..."}`.
3. **Read-Only LS & Storage**: `src/rpc/ls-client.ts` allowlists `GetCascadeModelConfigData`, `RetrieveUserQuotaSummary`, `GetAllCascadeTrajectories`, `GetCascadeTrajectoryGeneratorMetadata`, `GetCascadeTrajectorySteps`. NEVER call `DeleteCascadeTrajectory`, `UpdateConversationAnnotations`, `JetboxWriteState`, `DeletePlugin`, `InstallCustomization`. SQLite `mode=ro`; never mutate `brain/`, `annotations/`, `app.asar`.
4. **CSP, UUID, Token & XSS**: Bind `127.0.0.1`; UUID `/^[0-9a-f-]{36}$/i`; `x-sidecar-token` on `POST /api/config`. CSP: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors *`. Escape via `src/core/formatters.ts`.
5. **v2 Security/Billing (`D-014`)**: **BYOK zero-secret** — NEVER `readFileSync` `~/.config/antigravity/byok-secrets.json` (`existsSync`/`statSync` + bool env only). **Workspace honesty** — NEVER render `5h/Weekly` countdowns or `one.google.com/ai/credits`/`/credits` for Workspace/PAYG.

## 2. Canonical Primitives (Reuse)

| Module | Role |
| :--- | :--- |
| `src/types/telemetry.ts`, `src/types/rpc.ts` | Frozen domain/bus/RPC types (`[CONTRACT_CHANGE_REQUEST]`) |
| `src/state/state-dir.ts`, `src/state/config-store.ts` | `$PULSE_STATE_DIR` (`<appDataDir>/plugin_data/antigravity-pulse`, `D-011`), crypto-free `0700`/`0600` atomic write, `512 KiB` ring rotate, config |
| `src/rpc/ls-client.ts` | Read-only loopback Connect-RPC (`x-codeium-csrf-token`), 5-method allowlist |
| `src/core/formatters.ts` | Compact formats, inline stamp MD, HTML/MD XSS escape |
| `src/core/model-catalog.ts`, `src/core/quota-calculator.ts`, `src/core/state-machine.ts` | Placeholder catalog + unmapped `MODEL_PLACEHOLDER_*` trust (`L-021`), `cacheHitPct`, `retryCount`, 8-dec `ΔQuota%`, 7-state FSM + Anti-Stale |
| `src/core/topology-builder.ts`, `src/core/timeline-builder.ts`, `src/core/fleet-builder.ts`, `src/core/etag.ts`, `src/core/orchestrator-detector.ts` | 3-source tree, TTFT/streaming/thinking, fleet/Top 5, `34B` ETag, `PLAN⇄EXEC` relay |
| `src/hook/hook-probe.ts`, `src/sidecar/telemetry-engine.ts`, `src/sidecar/server.ts` | Fast hook (`smart`+handoff dedup), incremental poller, `SidecarApp` `Response`+restart |
| `src/ui/state.ts`, `src/ui/hud-view.ts`, `src/ui/fleet-view.ts`, `src/ui/main.ts` | UI state, `360px` Flexoki `/hud`+`Timeline` & `/fleet`, theme sync |
| `src/cli/snapshot-reader.ts`, `src/cli/status-formatter.ts`, `src/cli/top-tui.ts`, `src/cli/statusline.ts`, `src/cli/main.ts` | Bus/`--live`, `waybar`/`tmux`/`json`/`text`, CJK `top` (`L-018`), `statusline` (`exit 0`), `config`/`doctor` |
| `src/mcp/server.ts`, `src/mcp/embed-card.ts` | Dual-framing (`NDJSON`+UTF-8 `Content-Length`) MCP & XSS-safe `<agent-embed>` card |

## 3. Empirical Pitfall Rules (`L-001`–`L-033`)

- **`L-001`–`L-003` RPC**: Int64 `usage.*` strings->`toIntToken` (`L-001`); `cacheHitPct=cacheReadTokens/(inputTokens+cacheReadTokens)*100` (`L-002`); `retryCount=max(0,retryInfos.length-1)` (`L-003`).
- **`L-004`–`L-005` Steps/Swarm**: `stepOffset:max(0,stepCount-4), disableRehydration:true` ONLY when `RUNNING` (`L-004`); `Object.entries(data?.members??{})` on `swarm/members.json` (`L-005`).
- **`L-006`–`L-007` Host**: Wrap `hooks.json` in `"pulse-telemetry"` (grouped `PreToolUse`/`PostToolUse`, flat `PreInvocation`/`PostInvocation`/`Stop`), stdout `{"decision":"allow"}` on `PreToolUse` (`L-006`). Wrap Sidecar CSS/JS/HTML & HTTP `400` in `sidecar_sdk` `Response` (`L-007`).
- **`L-008`–`L-010` Tooling**: `agy plugin validate . --json` expects 1 dev-only `AGENTS.md` warn (`0` errs, `rules===0`); run `--strict` on installed bundle (`L-008`). Keep `tsconfig.json` clean (`L-009`); flatten tests to `.test-dist/<subpath>--<name>.test.cjs` in `scripts/build-tests.mjs` (`L-010`).
- **`L-011`–`L-013` Stitch/Port/Entry**: Decode Stitch `dataString` + `--project 9409889379743133909` (`L-011`); validate port `0` with `Number.isInteger`, guard `"${HOME:-}"` in `bin/agy-pulse`, `overflow:clip` on `.pulse-progress` (`L-012`); gate `src/hook/hook-probe.ts`, `src/cli/main.ts`, `src/mcp/server.ts` on `require.main===module` + `require.main?.filename` regex (`L-013`).
- **`L-014`, `L-016` `360px` CSS**: Bind `[data-tier]`/`[data-level]`/`[data-phase]`, separate `-webkit`/`-moz` `<progress>` blocks, wrap ellipsis labels in `<span class="pulse-btn-label">` (`L-014`); `.pulse-fleet-drawer-item .pulse-node-kind{flex:0 0 auto;max-width:none}` + 2-row drawer wrap (`L-016`).
- **`L-015`, `L-017` Isolation**: Run `benchmarks--*.test.cjs` sequentially (`D-009`), support `?theme=`/`?scenario=` in `scripts/preview-ui.mjs` (`L-015`); scrub `ANTIGRAVITY_*`/`PLUGIN_DATA`/`PULSE_*`/`CLAUDE_PLUGIN_DATA` and stop Sidecar before `--watch` edits (`L-017`).
- **`L-018`–`L-022` Stage 3/Sync**: `codePointDisplayWidth` + `stdout.columns??COLUMNS??100` in `src/cli/top-tui.ts` (`L-018`); `inline-block` `.pill` ellipsis + 2-tier rows in `src/mcp/embed-card.ts` (`L-019`); ban `node:crypto` in `dist/hook-probe.cjs` (`L-020`); lock `skills/model-pulse/SKILL.md` keys in `tests/contracts/manifest-contracts.test.ts` + treat unmapped `^MODEL_PLACEHOLDER_` as `'matched'`/`'routed'` (`L-021`); default `$PULSE_STATE_DIR` to `<appDataDir>/plugin_data/antigravity-pulse` + `watchBundleForRestart` (`L-022`).
- **`L-023`–`L-024`**: `agy 1.5.15`/`1.6.1` caps MCP tool names at `64`ch; `mcp_config.json` uses `"pulse"` (`D-012`: `28`ch Track A / `22`ch Track B, `0` `--strict` warns) (`L-023`). Mermaid 12.1 `;` ends `sequenceDiagram` lines — never use `&amp;`/`&lt;`/`&gt;`; use Unicode `≤`/`≥`/`→`/`⇄`/`与` (`L-024`).
- **`L-025`–`L-028` (W1)**: Async `spawn` (no `execFileSync`) around mock HTTP & pin timestamps (`L-025`); don't select turns solely by `tier==='apex'` (`L-026`); throttled `bare>60ms`: `delta/scale<=20ms`, `ratio<=1.65`, `<=400ms` (`L-027`); `stripQuotaVolatileFields` in `src/core/etag.ts` (`L-028`; W3 Fleet reuse).
- **`L-029`–`L-033` (W2)**: Coerce booleans in `buildConfigPatch` (`L-029`); adjust `stepOffset` before indexing `extractTurnStepSignals` (`L-030`); default `statusline` `'two-line'` & strip `(Orchestrator)`/`·F` on `M669` (`L-031`); name smoke bundles `cli.cjs` for `L-013` regex (`L-032`); use `@container pulse-node (max-width:440px)`, `--pulse-subtle-ink` (`>=5.7:1`), & term `微章` (`L-033`).

## 4. Decisions (`D-001`–`D-013` Active; `D-014`–`D-015` Planned)

- **`D-001`–`D-003`, `D-011`**: 4-stage pipeline, `sidecar://antigravity-pulse/pulse_cockpit/hud` (`/`->`/hud`), `$PULSE_STATE_DIR` + `watchBundleForRestart`.
- **`D-004`, `D-009`, `D-010`**: Crypto-free hook + seq bench (`JS<=8ms`, `delta<=20ms`, `<=max(50ms,bare+20ms)`, `<=100ms`; throttled `D-012`).
- **`D-005`–`D-008`**: Git-tracked SPDX `dist/` & `sidecars/pulse_cockpit/dist/`, inode-safe `scripts/install.mjs`, NO `rules/` (`skills/model-pulse/SKILL.md`), host vars + `!important` + `>=4.5:1` `*-ink`.
- **`D-012` (W1 `v0.1.1`)**: Catalog v2 (`Neon`/`Helium`/`minimal`/Argon sunset), Budget v2 (`inherit|pro|flash|flash_lite`, 4-bucket, Claude fallback), `"pulse"` key (`L-023`).
- **`D-013` (W2 `v0.2.0`)**: `Orchestrator` `PLAN⇄EXEC` meta, `stampOnOrchestratorHandoff` (default `false`), `allowedPostKeys`, `agy-pulse statusline` (`two-line`, `25ms` stdin, `exit 0`).
- **Planned `D-014`–`D-015`**: `D-014` 5-state billing & FinOps (W3); `D-015` `MCP Apps` & Track B (W4).
