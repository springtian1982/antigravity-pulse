# Antigravity Pulse — Wave 2 (`v0.2.0`) Independent Cold-Eyes QA Audit (`V2_WAVE_2_AUDIT.md`)

> **Auditor**: `W2-QA` (Independent Cold-Eyes QA & Architecture Referee)  
> **Audit Date**: 2026-12-19  
> **Scope**: Wave 2 (`v0.2.0`) uncommitted workspace diff vs `HEAD` (`e144b9a` — Wave 1 `v0.1.1`)  
> **Governing Docs**: [`WAVE_2_CLI_ORCHESTRATOR_PLAN.md`](./WAVE_2_CLI_ORCHESTRATOR_PLAN.md) · [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) (`D-013`, `RTM-35`–`RTM-40`, `RTM-56`) · [`DECISION_LOG.md`](./DECISION_LOG.md) (`D-001`–`D-013`) · [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md) (`L-001`–`L-028`)  
> **Write Scope Compliance**: Read-only on ALL code, tests, manifests, and prebuilt bundles. Only this file (`docs/plans/V2_WAVE_2_AUDIT.md`) was created. *(Note: `npm run build` and `npm run install:global` were executed strictly as mandated by the audit prompt; SHA-256 checksums verify all 5 installed bundles match repo `dist/` byte-for-byte.)*

---

## 1. Executive Summary & Findings Ledger

All **9 core automated build/test/governance/validation gates PASS cleanly** (`0` TypeScript errors, `NO_CRYPTO_OK`, `130/130` functional + `2/2` benchmark pass with `0` skips, `verify-context --strict-paths` `PASS`, `strict-mermaid` `0 error(s), 0 warning(s)`, workspace `agy plugin validate . --json` `0` errors / `rules: 0` / expected `AGENTS.md` warn, installed `--strict --json` **`"findings": []`**, `agy-pulse doctor --json` `ok: true` / `5/5` pass / `version: "0.2.0"`). Security, read-only RPC, BYOK zero-secret, Flexoki CSS token hygiene, and `allowedPostKeys` `400` validation all pass cleanly.

However, cold-eyes audit identifies **2 `[MEDIUM]` defects/spec mismatches**, **2 `[LOW]` governance/fixture drifts**, and **1 pending external gate** (headless browser Visual QA for `RTM-40` running separately in the `browser` subagent). Under zero-trust referee rules, Wave 2 is **NOT** approved until the two `[MEDIUM]` items (and `D-013` addendum + browser visual sign-off) are resolved.

| ID | Severity | Area | Finding Summary | Evidence |
| :--- | :---: | :--- | :--- | :--- |
| **`W2-F01`** | **`MEDIUM`** | `src/cli/statusline.ts` L234, L245 (`RTM-35`) | **Default layout contradicts frozen plan**: `parseStatuslineArgs()` and `--help` default to `'compact'`, whereas `WAVE_2_CLI_ORCHESTRATOR_PLAN.md` L334 & L387 explicitly mandate default `'two-line'`, with no override recorded in `DECISION_LOG.md` `D-013`. Locked in `tests/unit/cli-statusline.test.ts` L221–L226. | Verbatim `--help` & live default output (§2.10) |
| **`W2-F02`** | **`MEDIUM`** | `src/cli/statusline.ts` L453–L489 (`RTM-36`) | **Live 80-col truncation UX defect**: `compactModelDisplay()` leaves `(Orchestrator)` verbatim and appends `·F` (`effortTier: 'flash'`) on live `MODEL_PLACEHOLDER_M669` (`Gemini Helium (Orchestrator)`), producing a **27-cell** bracket `[Helium (Orchestrator)·F ✓]`. At `80` cols, the progress bar drops to `0`, `Cache 77%` truncates to `Cach…`, and `\| plan` is completely lost (and default `compact` truncates `\| 1 agt \| plan` to `\| 1 ag…`). | Verbatim live `80`-col capture & `displayWidth` table (§2.10) |
| **`W2-F03`** | **`LOW`** | `OWNED_WRITE_PATHS` Lock Table (§3.1) | **4 modified files outside Wave 2 `OWNED_WRITE_PATHS` without `D-013` addendum**: `src/mcp/server.ts` (`0.1.1` → `0.2.0`), `src/sidecar/telemetry-engine.ts` (passes `stepsByCascade` + includes `orchestratorSplit` in `semanticPayload`), `tests/contracts/manifest-contracts.test.ts` (`0.2.0`), and `tests/e2e/full-system.test.ts` (`0.2.0`). All 4 are clean, minimal, and functionally justified (note: Scope-Lock Note 2 had deferred `telemetry-engine.ts` to Wave 3 `W3-A`). | `git status -s` & `git diff` (§3) |
| **`W2-F04`** | **`LOW`** | `scripts/preview-ui.mjs` & `tests/e2e/fleet-timeline.test.ts` L930–L933 | **Fixture count drift vs plan doc**: Plan §4.3.D (L551) specifies `plannerTurns: 4, executorTurns: 6, handoffCount: 3, reviewCount: 2`. Actual `orchestrator` fixture & test assert `plannerTurns: 3, executorTurns: 7, handoffCount: 3, reviewCount: 2` (total `10` turns). | `tests/e2e/fleet-timeline.test.ts:927-933` (§4) |
| **`W2-F05`** | **`INFO`** | Live `/hud` Overview & `statusline.ts` minor edge cases | (a) Live `live-snapshot.json` has `activeNode.orchestratorMeta: undefined` (expected per Scope-Lock Note 2 deferring `topology-builder.ts` population to Wave 3 `W3-A`), so Hero dual-relay bar on live Sidecar `/hud` activates only after Timeline loads (`timelineSnapshot.orchestratorSplit`). (b) `statusline.ts` L600–L602 has a redundant nested `if (bottleneck.pct < lowTriggerPct)`. (c) `statusline.ts` L635–L669 falls through to snapshot running subagents when `stdin.subagents` is an array of exclusively inactive/done items. (d) `telemetry-engine.ts` L121 (`stripVolatileFleetFields`) still awaits Wave 3 `L-028` cleanup. | Live snapshot inspection & code review (§4) |
| **`W2-F06`** | **`PENDING`** | Visual QA (`RTM-40`) | Headless browser screenshots (`360×820` & `1024×820`, Light & Dark for `?scenario=orchestrator`, `scrollWidth === clientWidth`, `0` console/page errors, `>= 4.5:1` contrast, `PLAN`/`EXEC` unclipped) are executing separately via the `browser` subagent and MUST pass before Wave 2 commit. | Assigned separately per audit prompt |

---

## 2. Verbatim Verification Command Outputs

### 2.1 TypeScript Strict Check (`npm run typecheck`) — PASS (`0` errors)

```text
> antigravity-pulse@0.2.0 typecheck
> tsc --noEmit
```
Exit code: `0`.

### 2.2 Bundle Build & Zero `node:crypto` Check — PASS (`NO_CRYPTO_OK`)

```text
> antigravity-pulse@0.2.0 build
> node scripts/build.mjs

[build] Compiled 5 bundles into dist/ and sidecars/pulse_cockpit/dist/
NO_CRYPTO_OK
```
Exit code: `0`. Command: `npm run typecheck && npm run build && ! grep -q "node:crypto" dist/hook-probe.cjs && ! grep -q "node:crypto" dist/cli.cjs && echo "NO_CRYPTO_OK"`.

### 2.3 Full Test Suite & Calibrated Sequential Hook Benchmarks (`npm test`) — PASS

Host conditions sampled immediately after `npm test`: `cpu MHz: 900.000 / 932.914 / 886.356`, `load average: 3.45, 3.55, 3.89`.

```text
[build] Compiled 5 bundles into dist/ and sidecars/pulse_cockpit/dist/
[build-tests] Compiled 24 test file(s) into .test-dist/
...
ℹ tests 130
ℹ suites 31
ℹ pass 130
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 7227.204942
[bench] Metric 1 in-process JS (n=100): median=0.494ms p95=1.196ms max=4.850ms
[bench] Metric 2 OS fork+exec (n=10): bare_median=67.967ms probe_median=88.258ms paired_delta_median=20.960ms effective_cap=87.967ms p95=147.288ms max=147.288ms
[bench] Metric 2 THROTTLED_REGIME (bare=67.967ms > 60ms, scale=1.94x): ratio=1.299x normalized_delta=10.793ms
▶ Dual-metric honest hook latency benchmarks (D-004, RTM-24)
  ✔ Metric 1: in-process JS processHookPayload x100 stays <= 8.0ms (median & p95) with zero network I/O (74.201894ms)
  ✔ Metric 2: OS fork+exec dist/hook-probe.cjs x10 stays within D-004/D-010 calibrated budget (<= max(50ms, bareNode+20ms), delta <= 20ms, <= 100ms) and exits 0 (1882.753998ms)
✔ Dual-metric honest hook latency benchmarks (D-004, RTM-24) (1961.266379ms)
ℹ tests 2
ℹ suites 1
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2122.738712
```
- Functional: **`130/130` pass**, `0` fail, `0` skipped.
- Benchmark: **`2/2` pass**, `0` fail, `0` skipped. Note: `dist/hook-probe.cjs` WAS modified in Wave 2 (`+102` lines for smart handoff suppression), and Metric 1 (`0.494ms <= 8.0ms`) plus throttled-regime Metric 2 (`ratio=1.299x <= 1.65x`, `normalized_delta=10.793ms <= 20.0ms`, `probe_median=88.258ms <= 400.0ms`, lower ratio than Wave 1's `1.344x` baseline!) confirm zero hot-path regression.

### 2.4 Context Governance (`node scripts/verify-context.mjs --strict-paths`) — PASS

```text
[verify-context] PASS — AGENTS.md=7428B | rules=1 (alwaysOn=15925B) | skills=1 (+1 plugin) | links=42 | paths=108 on-disk, 0 planned
```
Exit code: `0`.

### 2.5 Mermaid 12.1 Strict Check (`agy-pele check . --strict-mermaid`) — PASS

```text
Checked 28 diagram(s) across 33 file(s): 0 error(s), 0 warning(s).
```
Exit code: `0`.

### 2.6 Workspace Plugin Validation (`agy plugin validate . --json`) — PASS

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
    }
  ]
}
```
Exit code: `0`. `0` errors, `components.rules === 0`, only the single expected dev-only `AGENTS.md` warning (`L-008`).

### 2.7 Global Atomic Install (`npm run install:global`) — PASS

```text
> antigravity-pulse@0.2.0 install:global
> node scripts/install.mjs

[install] Installed 19 file(s) atomically to /home/springtian/.gemini/config/plugins/antigravity-pulse
[install] CLI linked at /home/springtian/.local/bin/agy-pulse
```
Exit code: `0`. SHA-256 parity verified across all 5 bundles (repo vs `~/.gemini/config/plugins/antigravity-pulse/`):
- `dist/cli.cjs`: `b85eddc8739a4d57b7c345694ef3cbfec5522669a05c6e6aa9b76d277b92f30d` (MATCH)
- `dist/hook-probe.cjs`: `02f63e3fcd271f3877963dd357ef8d733bfef911455a80e6f3346957a2cf57c6` (MATCH)
- `dist/mcp.cjs`: `b62153ba866c771c254ba39745aae573267ffeced8cce453d1c8fc06fd38b5ec` (MATCH)
- `sidecars/pulse_cockpit/dist/server.mjs`: `b9fc63ddcd7a3c61f76272c0f2a63c52369d1ae80ef9c0b34e3f9f2dd414763b` (MATCH)
- `sidecars/pulse_cockpit/dist/ui.js`: `ecbe9d46e8c16b6295c0828a6d9387775840bcd6904b3bab215f085647bed269` (MATCH)

### 2.8 Installed Strict Plugin Validation (`agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json`) — PASS

```json
{
  "dir": "/home/springtian/.gemini/config/plugins/antigravity-pulse",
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
  "findings": []
}
```
Exit code: `0`. `"findings": []` confirmed.

### 2.9 Live CLI Doctor (`agy-pulse doctor --json`) — PASS (`5/5`, `version: "0.2.0"`)

```json
{
  "schemaVersion": 1,
  "version": "0.2.0",
  "generatedAt": "2026-12-19T05:57:56.939Z",
  "ok": true,
  "checks": [
    { "id": "runtime", "status": "pass", "message": "Node.js v24.21.0 (/home/springtian/.nvm/versions/node/v24.21.0/bin/node)" },
    { "id": "state_dir", "status": "pass", "message": "Writable state directory: /home/springtian/.gemini/antigravity/plugin_data/antigravity-pulse" },
    { "id": "host_ls", "status": "pass", "message": "Connected read-only to Language Server at localhost:39401" },
    { "id": "plugin_install", "status": "pass", "message": "Plugin directory valid (9 core files present, zero rules/)" },
    { "id": "launcher_link", "status": "pass", "message": "Launcher available on PATH: /home/springtian/.local/bin/agy-pulse" }
  ]
}
```
All 5 checks pass (`ok: true`, `version: "0.2.0"`, zero `rules/`). Version lockstep verified across `package.json`, `plugin.json`, `src/cli/main.ts`, `src/mcp/server.ts`, `src/sidecar/server.ts`, and `scripts/preview-ui.mjs` (all `'0.2.0'`).

### 2.10 Piped `agy-pulse statusline` Live & CJK Smoke Checks + Exact `displayWidth`

#### Verbatim Shell Outputs

```text
--- EMPTY ---
[Helium (Orchestrator)·F ✓] CTX 34% ██░░░ | 5h 99% (4h 49m) · 3pWk 12%! | 1 agt
EXIT=0
--- MALFORMED ---
[Helium (Orchestrator)·F ✓] CTX 34% ██░░░ | 5h 99% (4h 49m) · 3pWk 12%! | 1 agt
EXIT=0
--- DEFAULT (no --layout) with subagent ---
[Helium (Orchestrator)·F ✓] CTX 34% | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · 1 ag…
EXIT=0
--- TWO-LINE 80 ---
[Helium (Orchestrator)·F ✓] CTX 34% | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · Cach…
  ↳ 1 agent: ⚡中文调研员(Helium·H)
EXIT=0
--- TWO-LINE 120 ---
[Helium (Orchestrator)·F ✓] CTX 34% ███░░░░░░░ | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · Cache 77% | plan
  ↳ 1 agent: ⚡中文调研员(Helium·H)
EXIT=0
--- LIVE STATE (no stdin) ---
[Helium (Orchestrator)·F ✓] CTX 34% | 5h 99% (4h 49m) · 3pWk 12%! | Cache 77%
  ↳ 1 agent: 🧠Wave 2 Headless Visual QA(Helium (Orchestrator))
EXIT=0
--- HELP ---
Usage: agy-pulse statusline [options]

Options:
  --layout <compact|two-line>  Output layout (default: compact)
  --no-color                   Disable ANSI color codes
  --show-cost                  Show cost.total_usd when available
  --state-dir <path>           Override $PULSE_STATE_DIR
  -h, --help                   Show this help message
EXIT=0
```

#### Exact `displayWidth` Cell Measurements (via exported `src/cli/top-tui.ts` `displayWidth`)

```text
[two-line-80] lines=2 maxCols=80
  L1 (w=80/80, ok=true): [Helium (Orchestrator)·F ✓] CTX 34% | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · Cach…
  L2 (w=34/80, ok=true):   ↳ 1 agent: ⚡中文调研员(Helium·H)

[two-line-120] lines=2 maxCols=120
  L1 (w=102/120, ok=true): [Helium (Orchestrator)·F ✓] CTX 34% ███░░░░░░░ | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · Cache 77% | plan
  L2 (w=34/120, ok=true):   ↳ 1 agent: ⚡中文调研员(Helium·H)

[two-line-80-isolated] lines=2 maxCols=80
  L1 (w=71/80, ok=true): [Neon·H] CTX 34% ███░░░░░░░ | 5h 86% (3h05m) · 3pWk 12%! | $0.42 | plan
  L2 (w=34/80, ok=true):   ↳ 1 agent: ⚡中文调研员(Helium·H)

[compact-80-isolated] lines=1 maxCols=80
  L1 (w=79/80, ok=true): [Neon·H] CTX 34% ███░░░░░░░ | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · 1 agt | plan

[two-line-80-live-state-check-truncation] lines=2 maxCols=80
  L1 (w=80/80, ok=true): [Helium (Orchestrator)·F ✓] CTX 34% | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · Cach…
  L2 (w=80/80, ok=true):   ↳ 3 agents: ⚡中文调研员(Helium·H) · 🔧代码实现员(Helium·M) · 🧠冷眼审计员(Car…
```

- **Fail-open & cell-width math**: `100%` pass (`exit 0` on empty, malformed, closed stdin; every single line obeys `displayWidth(line) <= maxCols` with clean `…` truncation).
- **`W2-F01` (`MEDIUM`)**: `--help` & `parseStatuslineArgs()` default to `'compact'` instead of plan-mandated `'two-line'` (`WAVE_2_CLI_ORCHESTRATOR_PLAN.md` L334 & L387).
- **`W2-F02` (`MEDIUM`)**: Live snapshot `activeNode.servedModel` is `{"displayName":"Gemini Helium (Orchestrator)","modelEnum":"MODEL_PLACEHOLDER_M669","effortTier":"flash","tier":"orchestrator"}`. Because `compactModelDisplay()` strips `(pending|thinking)` and `(xhigh|extra|high|medium|med|low|minimal|flash)` and `^Gemini `, it leaves `(Orchestrator)` verbatim and appends `·F`, inflating the bracket to 27 cells (`[Helium (Orchestrator)·F ✓]`). At `80` cols this drops the CTX bar completely, cuts `Cache 77%` to `Cach…`, and cuts `| plan` off entirely (and in `compact` cuts `| 1 agt | plan` to `| 1 ag…`). Isolated `80`-col `[Neon·H]` fits everything in `71/80` cols.

---

## 3. `OWNED_WRITE_PATHS` Disjointness & Diff Audit

`git status -s` shows 27 modified files + 4 new files (`src/cli/statusline.ts`, `src/core/orchestrator-detector.ts`, `tests/unit/cli-statusline.test.ts`, `tests/unit/orchestrator-detector.test.ts`): `27 files changed, 3650 insertions(+), 84 deletions(-)`.

- All Wave 2 planned files stay strictly disjoint between `W2-A`, `W2-B`, `W2-C`, and `W2-BUILD`.
- **`W2-F03` (`LOW`) — 4 Modified Files Outside `WAVE_2_CLI_ORCHESTRATOR_PLAN.md` §3.1 Lock Table**:
  1. `src/mcp/server.ts` (`MCP_SERVER_VERSION`: `'0.1.1'` → `'0.2.0'`, 1 line)
  2. `src/sidecar/telemetry-engine.ts` (passes `stepsByCascade: this.stepsByCascade` into `buildTimelineTurns()` and adds optional `orchestratorSplit` into `semanticPayload`, +3/−1 lines; Note: Scope-Lock Note 2 originally assigned `telemetry-engine.ts` to Wave 3 `W3-A`)
  3. `tests/contracts/manifest-contracts.test.ts` (`antigravity-pulse v0.1.1` → `v0.2.0`, 1 line)
  4. `tests/e2e/full-system.test.ts` (4 version assertions `'0.1.1'` → `'0.2.0'`)
  All 4 changes are minimal, clean, and required for Wave 2 correctness/lockstep, but were not noted as a lock-table amendment in `DECISION_LOG.md` `D-013`.

---

## 4. Deep Static Security, Contract & Code Audit

### 4.1 Automated Static Scan Output

```text
Total lines with hex in styles.css: 82
OUTSIDE_TOKEN_BLOCK: L202: Base Reset & Scrollbars (preload.js inline #fafafa fallback override)
OUTSIDE_TOKEN_BLOCK: L223: /* Override sidecar_sdk preload.js inline #fafafa/#333 fallback while honoring --background/--foreground */
Checking L>200 done.
src/core/orchestrator-detector.ts {"crypto":false,"writeRpc":false,"byokRead":false,"rawHexInTs":0}
src/hook/hook-probe.ts {"crypto":false,"writeRpc":false,"byokRead":false,"rawHexInTs":0}
src/sidecar/server.ts {"crypto":false,"writeRpc":false,"byokRead":false,"rawHexInTs":0}
src/ui/hud-view.ts {"crypto":false,"writeRpc":false,"byokRead":false,"rawHexInTs":0}
src/cli/statusline.ts {"crypto":false,"writeRpc":false,"byokRead":false,"rawHexInTs":0}
dist/hook-probe.cjs {"crypto":false,"writeRpc":false,"byokRead":false,"rawHexInTs":0}
dist/cli.cjs {"crypto":false,"writeRpc":true,"byokRead":false,"rawHexInTs":0}
sidecars/pulse_cockpit/dist/server.mjs {"crypto":true,"writeRpc":true,"byokRead":false,"rawHexInTs":0}
sidecars/pulse_cockpit/dist/ui.js {"crypto":false,"writeRpc":false,"byokRead":false,"rawHexInTs":0}
```

Verification of `writeRpc` / `crypto` hits via `grep`:
```text
src/rpc/ls-client.ts:27:  'DeleteCascadeTrajectory',
src/rpc/ls-client.ts:28:  'UpdateConversationAnnotations',
src/rpc/ls-client.ts:29:  'JetboxWriteState',
src/rpc/ls-client.ts:30:  'DeletePlugin',
src/rpc/ls-client.ts:31:  'InstallCustomization',
src/core/etag.ts:1:import { createHash } from 'node:crypto';
```
- **Zero write RPC invocations** (only the explicit forbidden-method deny-list in `src/rpc/ls-client.ts:27-31`).
- **Zero `node:crypto`** in `dist/hook-probe.cjs`, `dist/cli.cjs`, `src/core/orchestrator-detector.ts`, `src/hook/hook-probe.ts`, `src/sidecar/server.ts`, `src/ui/hud-view.ts`, `src/cli/statusline.ts`, and `sidecars/pulse_cockpit/dist/ui.js`. (`node:crypto` exists strictly in `src/core/etag.ts:1` bundled into `server.mjs`.)
- **Zero BYOK secret reads** anywhere.
- **Zero raw hex colors** in `sidecars/pulse_cockpit/styles.css` outside `:root` / `@media (prefers-color-scheme: dark)` / `@supports (color: light-dark(...))` / `[data-resolved-theme]` blocks (`L1`–`L200`); `L202` and `L223` are comments only. Zero raw 6-digit hexes in inspected `.ts` files.

### 4.2 Per-Module Contract Checklist vs `D-013` / `RTM-35`–`RTM-40` / `RTM-56`

| File | Audit Result | Notes |
| :--- | :---: | :--- |
| `src/types/telemetry.ts` | PASS | Additive `OrchestratorRole`, `TurnTransitionKind`, `OrchestratorTurnMeta`, `OrchestratorSplitSummary`, `PulseUserConfig.stampOnOrchestratorHandoff`, `CascadeNodeView.orchestratorMeta?`, `TimelineTurnItem.{orchestratorRole,transitionKind,plannerModelLabel,executorModelLabel}?`, `TimelineSnapshotResponse.orchestratorSplit?`. `version: 1` preserved. |
| `src/state/config-store.ts` | PASS | Defaults `stampOnOrchestratorHandoff: false`, backfills `false` on `v0.1.x` configs, throws `ConfigValidationError` on non-boolean patch. |
| `src/core/orchestrator-detector.ts` | PASS | Pure zero-I/O, zero-crypto. Tier 1 (`enter_plan_mode`/`[plan review due]`/`exit_plan_mode`), Tier 2 dual-model weight/effort ranking (`carbon:4 > neon/opus/argon:3 > hydrogen/helium/sonnet:2 > haiku/flash:1`), Tier 3 `'standalone'`, per-cascade isolated `splitSummary`. |
| `src/core/model-catalog.ts` | PASS | Orchestrator requests (`M537`/`M667`/`M669`/`M681`, `/orchestrator/i`, `requestedSource === 'orchestrator'`) resolve to `'matched'` (exact enum) or `'routed'`, never false `'mismatch_or_fallback'`. |
| `src/core/timeline-builder.ts` | PASS | `OVERTHINKING_RATIO_THRESHOLD_PCT = 75`, `OVERTHINKING_SHORT_RESPONSE_MAX_TOKENS = 500`, and `isOverthinkingTurn()` preserved untouched for Wave 3. Runs `detectOrchestratorSessionTurns()` per cascade chronologically **before** `.reverse()`. Optional `stepsByCascade` wired. |
| `src/hook/hook-probe.ts` | PASS | Zero `node:crypto`. Suppresses normal `orchestrator_handoff`/`orchestrator_review` `modelChanged` stamps when `stampOnOrchestratorHandoff === false` while updating `lastServedModel`/`lastOrchestratorRole`/`lastOrchestratorCombo` silently. Still stamps Turn 1, `orchestrator_combo_changed`, `retry_or_fallback`, `context_high`, `quota_low`, and forced `orchestrator_handoff` (`🔄 ... · PLAN → EXEC` / `EXEC → PLAN`). Preserves `systemMessage: ""` and canonical `sidecar://antigravity-pulse/pulse_cockpit/hud` URI. |
| `src/sidecar/server.ts` | PASS | `allowedPostKeys` (L68–L75) includes `'stampOnOrchestratorHandoff'`. Non-boolean values rejected via `validateConfigPatch()` → `make400Json()` (HTTP `400` `Response`, `application/json`, `L-007`), covered by `tests/unit/timeline-fleet.test.ts:1611-1632` and `tests/e2e/fleet-timeline.test.ts:748-769`. `/api/health` reports `version: '0.2.0'`. |
| `src/ui/hud-view.ts` & `src/ui/state.ts` | PASS | Hero dual-relay bar (`data-testid="hero-relay-bar"`), `MINIMAL` effort pill, `Argon Sunset` deprecation badge (`data-testid="deprecation-badge"`), Split Ledger (`data-testid="timeline-split-ledger"`, `data-slot="orchestrator-split"`), `PLAN`/`EXEC` role badges, normal relay suppresses `.pulse-timeline-shift-pill`, `toggle-handoff-stamp` persisted via `applyConfigPatch()` with optimistic update + rollback. Wave 3 `split-cost-*` slot position preserved cleanly. |
| `sidecars/pulse_cockpit/styles.css` | PASS | Uses only `D-008` Flexoki tokens outside `L1`–`L200`. `.pulse-role-badge` sets `flex: 0 0 auto; max-width: none; white-space: nowrap;` (`L-016`). Includes `@media (min-width: 640px)`, `@media (prefers-reduced-motion: reduce)`, and `@media (forced-colors: active)`. |
| `scripts/preview-ui.mjs` | PASS (minor `W2-F04`) | Adds `'orchestrator'` scenario, validates boolean `stampOnOrchestratorHandoff` (HTTP `400` on non-boolean), bumps `/api/health` `version: '0.2.0'`. Minor count drift (`Plan 3 / Exec 7` vs plan doc `4 / 6`). |
| `src/cli/statusline.ts` | **FAIL (`W2-F01`, `W2-F02`)** | Fail-open `exit 0`, `25ms` stdin cap (`timer.unref?.()` + listener cleanup + `pause()`), Bus-First read (`<= 1ms`), `stdin.context_window.used_percentage` precedence, `sanitizeText` ANSI stripping, `codePointDisplayWidth`/`displayWidth` imported from `./top-tui`, zero crypto/network. Fails plan parity on default layout (`compact` vs `two-line`) and live 80-col truncation (`[Helium (Orchestrator)·F ✓]`). |

---

## 5. Required Remediation Steps Before Wave 2 Commit

1. **Fix `W2-F01` (`src/cli/statusline.ts`, `tests/unit/cli-statusline.test.ts` — or update `D-013` & plan)**:
   - Preferred (match frozen plan `WAVE_2_CLI_ORCHESTRATOR_PLAN.md` L334 & L387): change default `layout: 'two-line'` in `parseStatuslineArgs()` (L245), update `getStatuslineHelpText()` (L234), and update `tests/unit/cli-statusline.test.ts` L221–L226.
   - Alternative (if `'compact'` default is intentionally preferred): record explicit rationale in `DECISION_LOG.md` `D-013` and sync `WAVE_2_CLI_ORCHESTRATOR_PLAN.md` L334 & L387.
2. **Fix `W2-F02` (`src/cli/statusline.ts` `compactModelDisplay()` L453–L489)**:
   - Strip `\s*\(Orchestrator\)\s*` cleanly (optionally show compact `·Orch` only when no `PLAN`/`EXEC` role tag is present, and avoid appending redundant `·F` when `effortTier === 'flash'` on an orchestrator model).
   - Add a unit test asserting that live-shaped `{ displayName: 'Gemini Helium (Orchestrator)', effortTier: 'flash', tier: 'orchestrator' }` at `80` cols preserves `Cache 77%` and `plan` without mid-word truncation (`[Helium·Orch ✓]` or `[Helium ✓]`).
3. **Close `W2-F03` & `W2-F04` (Documentation Hygiene)**:
   - Add a 1-paragraph lock-table addendum in `DECISION_LOG.md` `D-013` explicitly recording the 4 clean out-of-plan edits (`src/mcp/server.ts`, `src/sidecar/telemetry-engine.ts`, `tests/contracts/manifest-contracts.test.ts`, `tests/e2e/full-system.test.ts`).
   - Either align `scripts/preview-ui.mjs` or note `Plan 3 / Exec 7` in `WAVE_2_CLI_ORCHESTRATOR_PLAN.md` §4.3.D closeout results.
4. **Rebuild, Reinstall & Re-run Affected Gates + Append `browser` Visual QA (`W2-F06`)**:
   - Re-run `npm run typecheck && npm run build && ! grep -q "node:crypto" dist/hook-probe.cjs && ! grep -q "node:crypto" dist/cli.cjs && echo "NO_CRYPTO_OK"`, `npm test`, `npm run install:global`, `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json`, live `80`/`120`-col `statusline` capture, and attach the `browser` subagent `360×820` & `1024×820` Light/Dark `?scenario=orchestrator` evidence before Wave 2 commit.

---

`ROUND 1 VERDICT: REJECTED` *(superseded by Round 2 Re-Audit below — all Round 1 blockers closed and independently verified)*

**Exact Round 1 Failing / Blocking Items (Historical)**:
1. **`W2-F01` (`MEDIUM`)**: `agy-pulse statusline` defaults to `'compact'` instead of plan-mandated `'two-line'` (`WAVE_2_CLI_ORCHESTRATOR_PLAN.md` L334 & L387) without a `D-013` override.
2. **`W2-F02` (`MEDIUM`)**: Live `compactModelDisplay()` emits 27-cell `[Helium (Orchestrator)·F ✓]`, dropping the progress bar and truncating `Cache 77%` → `Cach…` and chopping `| plan` at `80` cols (and chopping `| 1 agt | plan` → `| 1 ag…` in default `compact`).
3. **`W2-F06` (`PENDING`)**: `RTM-40` headless browser Visual QA evidence (`360×820` & `1024×820`, Light/Dark, `?scenario=orchestrator`) has not yet been attached/verified.

---

## 6. Round 2 Independent Re-Audit (`W2-QA` — Final Gate Verification)

> **Re-Audit Date**: 2026-12-19  
> **Scope**: Independent re-verification of all Round 1 blockers (`W2-F01`–`W2-F06`), remediated files, rebuilt bundles, global install, visual QA JSON evidence (`w2-vis-v3` & `w2-vis-v2`), and full test/governance gates. Zero code or bundle files were edited during re-audit.

### 6.1 Round 1 Finding Closure Ledger

| ID | Round 1 Status | Round 2 Status | Direct Verification Evidence |
| :--- | :---: | :---: | :--- |
| **`W2-F01`** | `MEDIUM` (Open) | **CLOSED** | `src/cli/statusline.ts` L234 (`default: two-line`) & L245 (`layout: 'two-line'`); `tests/unit/cli-statusline.test.ts` L221–L226 & L647 assert `'two-line'`; live `agy-pulse statusline` without `--layout` emits `two-line` layout. |
| **`W2-F02`** | `MEDIUM` (Open) | **CLOSED** | `src/cli/statusline.ts` L453–L508 (`compactModelDisplay()`) strips `(orchestrator)`, skips redundant `·F` when `isOrchestrator && normalizedHint === 'flash'`, and emits `·Orch` only when `!effortSuffix && !options?.suppressOrchTag`. Unit test `tests/unit/cli-statusline.test.ts:657-743` verifies live M669 and role-tagged variants. Live `80`-col output prints `[Helium·Orch ✓] CTX 48% ██░░░ \| 5h 97% (4h 35m) · 3pWk 12%! \| Cache 86% \| plan` (`w=78/80`, zero truncation!). |
| **`W2-F03`** | `LOW` (Open) | **CLOSED** | `docs/plans/DECISION_LOG.md` L226–L232 appends `### Lock-Table Addendum (W2-F03 — Out-of-Plan Files)` documenting `src/mcp/server.ts`, `src/sidecar/telemetry-engine.ts`, `tests/contracts/manifest-contracts.test.ts`, and `tests/e2e/full-system.test.ts`. |
| **`W2-F04`** | `LOW` (Open) | **ACCEPTED (`DOC-SYNC`)** | `scripts/preview-ui.mjs` & `tests/e2e/fleet-timeline.test.ts:917-933` intentionally use `Plan 3 / Exec 7` (10 turns total, `handoffCount: 3`, `reviewCount: 2`); note for closeout sync in `WAVE_2_CLI_ORCHESTRATOR_PLAN.md` §4.3.D. Non-blocking. |
| **`W2-F05`** | `INFO` | **PARTIAL / TRACKED** | (b) Redundant `if` simplified at `src/cli/statusline.ts:619`. (c) All-done `stdin.subagents` fallthrough fixed at `src/cli/statusline.ts:661` (`entries.length > 0 \|\| stdinPayload.subagents.length > 0`) and tested at `tests/unit/cli-statusline.test.ts:744`. (a) Live `activeNode.orchestratorMeta` and (d) `telemetry-engine.ts:121` (`L-028`) remain expected Wave 3 deferrals. Also verified `微章` = `32` occurrences vs `徽章` = `9` across `docs/` and `src/` (canonical term). |
| **`W2-F06`** | `PENDING` | **CLOSED (`PASS`)** | Independently inspected `w2-vis-v3/qa-metrics-v3.json` and `w2-vis-v2/qa-metrics-v2.json` (§6.3). |

### 6.2 Verbatim Round 2 Gate Outputs

1. **TypeScript, Zero-Crypto, Context & Mermaid 12.1**:
   ```text
   > antigravity-pulse@0.2.0 typecheck
   > tsc --noEmit

   NO_CRYPTO_OK
   [verify-context] PASS — AGENTS.md=7428B | rules=1 (alwaysOn=15925B) | skills=1 (+1 plugin) | links=42 | paths=108 on-disk, 0 planned
   Checked 28 diagram(s) across 34 file(s): 0 error(s), 0 warning(s).
   ```
   Exit code: `0`.

2. **Global Atomic Install + SHA-256 Parity (5 Bundles + `styles.css`, Post-`npm test` Re-Verified)**:
   ```text
   [install] Installed 19 file(s) atomically to /home/springtian/.gemini/config/plugins/antigravity-pulse
   [install] CLI linked at /home/springtian/.local/bin/agy-pulse
   fb6bc74cfc7290bf79273b56851f497c33d477a86a0f87767c4170264f2d705c  dist/cli.cjs (MATCH)
   02f63e3fcd271f3877963dd357ef8d733bfef911455a80e6f3346957a2cf57c6  dist/hook-probe.cjs (MATCH)
   b62153ba866c771c254ba39745aae573267ffeced8cce453d1c8fc06fd38b5ec  dist/mcp.cjs (MATCH)
   b9fc63ddcd7a3c61f76272c0f2a63c52369d1ae80ef9c0b34e3f9f2dd414763b  sidecars/pulse_cockpit/dist/server.mjs (MATCH)
   9ed216c88834b6bbad5944252744d7b685a2e78aa220df5535e8e3bdecffb220  sidecars/pulse_cockpit/dist/ui.js (MATCH)
   9c574236d8ede84b726bf0d13078aa78d11aaa3244278546b4c74fa90cefee99  sidecars/pulse_cockpit/styles.css (MATCH)
   ```

3. **Workspace & Installed Strict Plugin Validation + Live Doctor**:
   - `agy plugin validate . --json`: `0` errors, `components.rules === 0`, only expected root `AGENTS.md` warning (`L-008`).
   - `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json`: **`"findings": []`**, `components.rules === 0`.
   - `agy-pulse doctor --json`: `ok: true`, `version: "0.2.0"`, `5/5` pass (`runtime`, `state_dir`, `host_ls`, `plugin_install`, `launcher_link`).

4. **Full Test Suite & Calibrated Sequential Hook Benchmarks (`npm test`)**:
   ```text
   ℹ tests 132
   ℹ suites 31
   ℹ pass 132
   ℹ fail 0
   ℹ cancelled 0
   ℹ skipped 0
   ℹ todo 0
   ℹ duration_ms 7417.019661
   [bench] Metric 1 in-process JS (n=100): median=0.540ms p95=1.322ms max=4.275ms
   [bench] Metric 2 OS fork+exec (n=10): bare_median=65.366ms probe_median=86.183ms paired_delta_median=22.458ms effective_cap=85.366ms p95=93.469ms max=93.469ms
   [bench] Metric 2 THROTTLED_REGIME (bare=65.366ms > 60ms, scale=1.87x): ratio=1.318x normalized_delta=12.025ms
   ℹ tests 2
   ℹ suites 1
   ℹ pass 2
   ℹ fail 0
   ℹ cancelled 0
   ℹ skipped 0
   ℹ todo 0
   ℹ duration_ms 1946.517488
   ```

5. **Live `agy-pulse statusline` & CJK `displayWidth` Verification (All `exit=0`)**:
   ```text
   [default(two-line)-80-plan] lines=1 maxCols=80 exit=0
     L1 (w=78/80, ok=true): [Helium·Orch ✓] CTX 48% ██░░░ | 5h 97% (4h 35m) · 3pWk 12%! | Cache 86% | plan

   [compact-80-plan] lines=1 maxCols=80 exit=0
     L1 (w=71/80, ok=true): [Helium·Orch ✓] CTX 48% █████░░░░░ | 5h 97% (4h 35m) · 3pWk 12%! | plan

   [default(two-line)-120-plan] lines=1 maxCols=120 exit=0
     L1 (w=83/120, ok=true): [Helium·Orch ✓] CTX 48% █████░░░░░ | 5h 97% (4h 35m) · 3pWk 12%! | Cache 86% | plan

   [two-line-80-cjk-subagent] lines=2 maxCols=80 exit=0
     L1 (w=79/80, ok=true): [Helium·Orch ✓] CTX 34% | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · Cache 86% | plan
     L2 (w=34/80, ok=true):   ↳ 1 agent: ⚡中文调研员(Helium·H)

   [two-line-120-cjk-subagent] lines=2 maxCols=120 exit=0
     L1 (w=90/120, ok=true): [Helium·Orch ✓] CTX 34% ███░░░░░░░ | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · Cache 86% | plan
     L2 (w=34/120, ok=true):   ↳ 1 agent: ⚡中文调研员(Helium·H)

   [empty-stdin] lines=1 maxCols=100 exit=0
     L1 (w=76/100, ok=true): [Helium·Orch ✓] CTX 48% █████░░░░░ | 5h 97% (4h 35m) · 3pWk 12%! | Cache 86%

   [malformed-stdin] lines=1 maxCols=100 exit=0
     L1 (w=76/100, ok=true): [Helium·Orch ✓] CTX 48% █████░░░░░ | 5h 97% (4h 35m) · 3pWk 12%! | Cache 86%
   ```

6. **CSS Raw-Hex Audit (`sidecars/pulse_cockpit/styles.css`)**:
   - `--pulse-subtle-ink: var(--pulse-ink-subtle)` defined inside token blocks (`L52`, `L162`, `L203`); `@container pulse-node (max-width: 440px)` at `L2128`.
   - Zero raw hex colors outside token blocks (`L210` & `L231` are comments mentioning `#fafafa`/`#333`).

### 6.3 Independent Visual QA Evidence Check (`w2-vis-v3` & `w2-vis-v2`)

- **`w2-vis-v3/qa-metrics-v3.json`**:
  - `cssCheck`: `status: 200`, `hasContainerRule: true`; `faviconStatus: 204`.
  - All 6 contexts (`360-light-hud`, `360-dark-hud`, `1024-light-hud`, `1024-dark-hud`, `1024-light-fleet`, `1024-dark-fleet`): `consoleErrors: []`, `pageErrors: []`, `badResponses: []`, `overflowOk: true` (`scrollWidth === clientWidth`), `rightOverflows: []`, `allTruncated: []`.
  - `nodeCards`: `containerType: "inline-size"`, `containerName: "pulse-node"` (`w=344` at `360px`; `w=328` 3-col grid at `1024px`).
  - `popoverTest`: `found: true`, `popoverState: true`, `display: "block"`, `visibility: "visible"`, `inViewport: true`, `clippedByAncestor: false`, `hitSelf: true` (`rect: 692.8,235.2 278.3×127.1` in `1024×820`).
- **`w2-vis-v2/qa-metrics-v2.json`**:
  - `.pulse-relay-slot` WCAG AA matrix:
    - Light (`360-light-overview`): `planner:true = 7.67`, `planner:false = 5.75`, `executor:true = 5.47`, `executor:false = 5.75` (all `wcagAA: true`).
    - Dark (`360-dark-overview`): `planner:true = 7.56`, `planner:false = 5.7`, `executor:true = 7.75`, `executor:false = 5.7` (all `wcagAA: true`).
  - `.pulse-split-sep`: `display: "none"` (`0×0`) at `360px` (`360-light-timeline`, `360-dark-timeline`, `360-light-quota`, `360-dark-quota`); `display: "block"` (`2.8×14.2`) at `1024px` (`1024-dark-hud-timeline`).
  - *Minor pre-existing Stage 1 note (`[INFO]`, non-blocking for Wave 2)*: `.pulse-node-kind` on light Overview measured `contrast: 4.01` (`rgb(111, 110, 105)` on `rgb(230, 228, 217)`); consider switching `.pulse-node-kind` to `--pulse-subtle-ink` during Wave 3 polish.

---

`VERDICT: APPROVED`

*Non-blocking closeout sync reminders before commit*: update `01_V2_MASTER_UPGRADE_BLUEPRINT.md` §6 Wave 2 ledger row and `WAVE_2_CLI_ORCHESTRATOR_PLAN.md` §4.3.D (`Plan 3 / Exec 7` fixture note, `W2-F04`) & Implementation Results table (`132/132` functional, `2/2` benchmark, `M1=0.540ms`, `M2 norm=12.025ms ratio=1.318x`).
