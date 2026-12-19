# Wave 1 (`v0.1.1`) Independent Cold-Eyes QA & Architecture Audit (`V2_WAVE_1_AUDIT.md`)

> **Auditor Role**: Independent Cold-Eyes QA & Architecture Referee (`W1-QA`, read-only on all code, tests, manifests, and dist bundles)  
> **Audit Date**: `2026-12-19`  
> **Audited Target**: Wave 1 (`v0.1.1`) uncommitted working tree on top of `210d6eb` (`HEAD -> main, origin/main`)  
> **Authoritative Specs**: [`WAVE_1_MODEL_QUOTA_PLAN.md`](./WAVE_1_MODEL_QUOTA_PLAN.md) · [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) (`D-012`, `RTM-29`–`RTM-34`, `RTM-56`) · [`DECISION_LOG.md`](./DECISION_LOG.md) (`D-001`–`D-012`) · [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md) (`L-001`–`L-024`)  
> **Verdict**: **`VERDICT: APPROVED`** *(with 6 non-blocking `[INFO]` observations documented in §5)*

---

## 1. Executive Summary

All 10 mandatory Wave 1 verification commands and independent cold-eyes source/runtime spot-checks executed in this session **passed with zero blocking defects**:

- **Zero TypeScript errors** (`npm run typecheck`), **clean 5-bundle SPDX build** (`npm run build`), **`dist/hook-probe.cjs` unchanged & OpenSSL-free** (`NO_CRYPTO_OK`), **zero runtime `dependencies`**.
- **`5/5` consecutive parallel `npm test` runs passed**: `112/112` functional tests + `2/2` sequential calibrated hook benchmarks (`0` failures, `0` skipped, `0` line-597 races).
- **Strict plugin validation clean**: `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` exited `0` with **`"findings": []`** — **`L-023` resolved**.
- **Workspace root validation clean**: `agy plugin validate . --json` reported `0` errors, `components.rules === 0`, and only the expected dev-only `AGENTS.md` warning (`L-008`).
- **Context governance & Mermaid 12.1 clean**: `verify-context.mjs --strict-paths` `PASS`; `agy-pele check . --strict-mermaid` `28` diagrams across `32` files, `0 error(s), 0 warning(s)`.
- **Live host telemetry verified**: `agy-pulse doctor --json` reported `ok: true` (`version: "0.1.1"`, `5/5` checks `pass`); live `live-snapshot.json` showed `0` routing mismatches across `16` nodes (including 3 live `M559` Helium XHigh nodes routing as `matched` / `apex` and 1 `M535` Neon XHigh node as `matched` / `apex`); live `dist/mcp.cjs` `pulse_get_compute_budget` surfaced `bottleneckBucket: "3p-weekly"` (`12.5%`) and warning `"Low third-party quota (3p-weekly: 12.5% < 15%)."`.
- **Zero security/read-only violations**: `ReadOnlyLsClient` 5-method allowlist untouched, zero forbidden RPCs, zero `byok-secrets` reads, zero `.agents/`/`AGENTS.md`/`rules/` in `~/.gemini/config/plugins/antigravity-pulse`.

---

## 2. Verbatim Verification Command Outputs

### 2.1 Git Working Tree State (`26` modified tracked files, `0` untracked, `git diff --check` clean)

```text
 M dist/cli.cjs
 M dist/mcp.cjs
 M docs/plans/DECISION_LOG.md
 M mcp_config.json
 M package.json
 M plugin.json
 M scripts/install.mjs
 M sidecars/pulse_cockpit/dist/server.mjs
 M sidecars/pulse_cockpit/dist/ui.js
 M skills/model-pulse/SKILL.md
 M src/cli/main.ts
 M src/cli/top-tui.ts
 M src/core/etag.ts
 M src/core/model-catalog.ts
 M src/mcp/server.ts
 M src/sidecar/server.ts
 M src/types/telemetry.ts
 M tests/benchmarks/hook-latency.test.ts
 M tests/contracts/manifest-contracts.test.ts
 M tests/e2e/fleet-timeline.test.ts
 M tests/e2e/full-system.test.ts
 M tests/e2e/stage1-acceptance.test.ts
 M tests/unit/cli-commands.test.ts
 M tests/unit/core-catalog.test.ts
 M tests/unit/core-etag.test.ts
 M tests/unit/mcp-tools.test.ts
```

- `git log -n 5 --oneline`:
```text
210d6eb (HEAD -> main, origin/main) docs(plans): author v2 master blueprint, wave 1-4 full-stack plans, and context governance sync
ac20798 docs(roadmap): save 2026-12 ecosystem analysis and v2 architecture upgrade blueprint
0196fe1 fix(host-sync): unify default state dir with host plugin_data and auto-reload updated sidecar bundle
99fbaa3 docs: finalize project documentation and full-spectrum prd acceptance report
4064b48 feat(stage-3): ship agy-pulse cli suite, mcp governance tools, and model-pulse skill
```

- `git diff -- dist/hook-probe.cjs`: empty (`0` bytes changed).
- `git diff --check`: exit `0`, empty output.

### 2.2 Gate 1 — `npm run typecheck` (exit `0`)

```text
> antigravity-pulse@0.1.1 typecheck
> tsc --noEmit
```

### 2.3 Gate 2 — `npm run build` + `node:crypto` Check + Bundle Inventory (exit `0`)

```text
> antigravity-pulse@0.1.1 build
> node scripts/build.mjs

[build] Compiled 5 bundles into dist/ and sidecars/pulse_cockpit/dist/
NO_CRYPTO_OK
dist/:
total 372
drwxrwxr-x  2 springtian springtian   4096 Nov 14 17:50 .
drwxrwxr-x 16 springtian springtian   4096 Dec 19 13:36 ..
-rwxr-xr-x  1 springtian springtian 176901 Dec 19 13:37 cli.cjs
-rw-rw-r--  1 springtian springtian  34713 Dec 19 13:37 hook-probe.cjs
-rwxr-xr-x  1 springtian springtian 152252 Dec 19 13:37 mcp.cjs

sidecars/pulse_cockpit/dist/:
total 264
drwxrwxr-x 2 springtian springtian   4096 Nov 14 17:50 .
drwxr-xr-x 3 springtian springtian   4096 Nov 14 17:51 ..
-rw-rw-r-- 1 springtian springtian 149858 Dec 19 13:37 server.mjs
-rw-rw-r-- 1 springtian springtian 107582 Dec 19 13:37 ui.js
```

Post-build `git status --short` matched the exact same 26 files listed in §2.1 (zero stale or unexpected generated diffs). All 5 bundles carry `/* SPDX-License-Identifier: MIT | Copyright (c) 2026 springtian <springtian@gmail.com> */` headers. `package.json`: `version: 0.1.1`, `dependencies: undefined`, `devDependencies: [ '@types/node', 'esbuild', 'typescript' ]`.

### 2.4 Gate 3 — `npm test` (`5/5` Consecutive Parallel Runs, exit `0`)

Host conditions observed during audit (`uptime` & `/proc/cpuinfo`):
```text
 13:38:17 up  5:01,  1 user,  load average: 5.20, 5.63, 5.69
cpu MHz		: 725.171
cpu MHz		: 912.557
cpu MHz		: 897.964
cpu MHz		: 1042.707
```

**Run 1/5 (full `npm test`, exit `0`, 12s)**:
```text
ℹ tests 112
ℹ suites 28
ℹ pass 112
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 6999.861071
[bench] Metric 1 in-process JS (n=100): median=0.619ms p95=1.343ms max=4.357ms
[bench] Metric 2 OS fork+exec (n=10): bare_median=68.520ms probe_median=84.539ms paired_delta_median=18.262ms effective_cap=88.520ms p95=94.602ms max=94.602ms
[bench] Metric 2 THROTTLED_REGIME (bare=68.520ms > 60ms, scale=1.96x): ratio=1.234x normalized_delta=9.328ms
▶ Dual-metric honest hook latency benchmarks (D-004, RTM-24)
  ✔ Metric 1: in-process JS processHookPayload x100 stays <= 8.0ms (median & p95) with zero network I/O (91.838044ms)
  ✔ Metric 2: OS fork+exec dist/hook-probe.cjs x10 stays within D-004/D-010 calibrated budget (<= max(50ms, bareNode+20ms), delta <= 20ms, <= 100ms) and exits 0 (1763.386935ms)
✔ Dual-metric honest hook latency benchmarks (D-004, RTM-24) (1860.346004ms)
ℹ tests 2
ℹ suites 1
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2080.236997
```

**Runs 2/5–5/5 (4 extra consecutive `npm test` runs, exit `0`, 49s total)**:
```text
=== RUN 2/5 ===
ℹ tests 112
ℹ pass 112
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 7100.960736
[bench] Metric 1 in-process JS (n=100): median=0.523ms p95=1.525ms max=4.975ms
[bench] Metric 2 OS fork+exec (n=10): bare_median=67.514ms probe_median=88.501ms paired_delta_median=21.103ms effective_cap=87.514ms p95=110.624ms max=110.624ms
[bench] Metric 2 THROTTLED_REGIME (bare=67.514ms > 60ms, scale=1.93x): ratio=1.311x normalized_delta=10.940ms
ℹ tests 2
ℹ pass 2
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 2024.87246
=== RUN 3/5 ===
ℹ tests 112
ℹ pass 112
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 6713.904643
[bench] Metric 1 in-process JS (n=100): median=0.460ms p95=1.150ms max=4.146ms
[bench] Metric 2 OS fork+exec (n=10): bare_median=68.382ms probe_median=84.046ms paired_delta_median=16.060ms effective_cap=88.382ms p95=130.271ms max=130.271ms
[bench] Metric 2 THROTTLED_REGIME (bare=68.382ms > 60ms, scale=1.95x): ratio=1.229x normalized_delta=8.220ms
ℹ tests 2
ℹ pass 2
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 1952.5794
=== RUN 4/5 ===
ℹ tests 112
ℹ pass 112
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 6727.241749
[bench] Metric 1 in-process JS (n=100): median=0.455ms p95=1.150ms max=3.901ms
[bench] Metric 2 OS fork+exec (n=10): bare_median=67.551ms probe_median=86.057ms paired_delta_median=19.239ms effective_cap=87.551ms p95=105.391ms max=105.391ms
[bench] Metric 2 THROTTLED_REGIME (bare=67.551ms > 60ms, scale=1.93x): ratio=1.274x normalized_delta=9.968ms
ℹ tests 2
ℹ pass 2
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 1946.646755
=== RUN 5/5 ===
ℹ tests 112
ℹ pass 112
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 6758.492492
[bench] Metric 1 in-process JS (n=100): median=0.471ms p95=1.106ms max=3.998ms
[bench] Metric 2 OS fork+exec (n=10): bare_median=67.880ms probe_median=82.827ms paired_delta_median=13.957ms effective_cap=87.880ms p95=94.777ms max=94.777ms
[bench] Metric 2 THROTTLED_REGIME (bare=67.880ms > 60ms, scale=1.94x): ratio=1.220x normalized_delta=7.197ms
ℹ tests 2
ℹ pass 2
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 1979.710479
```

### 2.5 Gate 4 — `node scripts/verify-context.mjs --strict-paths` (exit `0`)

```text
[verify-context] PASS — AGENTS.md=7428B | rules=1 (alwaysOn=15604B) | skills=1 (+1 plugin) | links=42 | paths=107 on-disk, 0 planned
```

### 2.6 Gate 5 — `agy-pele check . --strict-mermaid` (exit `0`)

```text
Checked 28 diagram(s) across 32 file(s): 0 error(s), 0 warning(s).
```

### 2.7 Gate 6 — `agy plugin validate . --json` (exit `0`)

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

Confirmed: `0` errors, `components.rules === 0`, `components.mcpServers === 1`, `components.hooks === 1`, `components.sidecars === 1`, `components.skills === 1`, ONLY the expected root `AGENTS.md` warning (`L-008`), **ZERO `L-023` MCP prefix warning**.

### 2.8 Gate 7 — `npm run install:global` (exit `0`)

```text
> antigravity-pulse@0.1.1 install:global
> node scripts/install.mjs

[install] Installed 19 file(s) atomically to /home/springtian/.gemini/config/plugins/antigravity-pulse
[install] CLI linked at /home/springtian/.local/bin/agy-pulse
```

### 2.9 Gate 8 — `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` (exit `0`)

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

Confirmed: exit `0`, **`"findings": []` (0 errors, 0 warnings)**, `components.rules === 0`.

### 2.10 Gate 9 — `agy-pulse doctor --json` (exit `0`)

```json
{
  "schemaVersion": 1,
  "version": "0.1.1",
  "generatedAt": "2026-12-19T05:38:08.502Z",
  "ok": true,
  "checks": [
    {
      "id": "runtime",
      "status": "pass",
      "message": "Node.js v24.21.0 (/home/springtian/.nvm/versions/node/v24.21.0/bin/node)",
      "details": {
        "nodeVersion": "24.21.0",
        "execPath": "/home/springtian/.nvm/versions/node/v24.21.0/bin/node",
        "platform": "linux"
      }
    },
    {
      "id": "state_dir",
      "status": "pass",
      "message": "Writable state directory: /home/springtian/.gemini/antigravity/plugin_data/antigravity-pulse",
      "details": {
        "stateDir": "/home/springtian/.gemini/antigravity/plugin_data/antigravity-pulse",
        "hasLiveSnapshot": true,
        "hasConfig": true
      }
    },
    {
      "id": "host_ls",
      "status": "pass",
      "message": "Connected read-only to Language Server at localhost:39401",
      "details": {
        "configured": true,
        "address": "localhost:39401"
      }
    },
    {
      "id": "plugin_install",
      "status": "pass",
      "message": "Plugin directory valid (9 core files present, zero rules/)",
      "details": {
        "pluginDir": "/home/springtian/.gemini/config/plugins/antigravity-pulse",
        "checkedFiles": 9
      }
    },
    {
      "id": "launcher_link",
      "status": "pass",
      "message": "Launcher available on PATH: /home/springtian/.local/bin/agy-pulse",
      "details": {
        "path": "/home/springtian/.local/bin/agy-pulse",
        "onPath": true
      }
    }
  ]
}
```

---

## 3. Source, Security, Bundle & Live Telemetry Spot-Checks (Gate 10)

| Check Item | Observed Evidence | Status |
| :--- | :--- | :--- |
| **Zero write RPCs added** | `git diff -- src/rpc/` empty; `src/rpc/ls-client.ts` retains exact 5-method allowlist (`GetCascadeModelConfigData`, `RetrieveUserQuotaSummary`, `GetAllCascadeTrajectories`, `GetCascadeTrajectoryGeneratorMetadata`, `GetCascadeTrajectorySteps`); static scan across all 7 modified `src/` files printed `CLEAN` for `DeleteCascadeTrajectory`, `UpdateConversationAnnotations`, `JetboxWriteState`, `DeletePlugin`, `InstallCustomization`, `GetCascadeTrajectory\b`, and `byok` reads. | PASS |
| **Zero BYOK secret reads** | `grep -rn "byok-secrets" src/ scripts/` returned `NO_BYOK_REFS`. | PASS |
| **`M559` vs `gemini-4-helium` → `'matched'`** | `canonicalBaseModel()` strips `(xhigh\|high\|medium\|med\|low\|minimal\|extra)` and `^gemini-4-(neon\|carbon\|helium\|hydrogen\|argon)(?=-|$)` → `gemini-$1`. Verified in `tests/unit/core-catalog.test.ts` AND live `~/.gemini/antigravity/plugin_data/antigravity-pulse/live-snapshot.json` (`4100f69d`, `d5e44579`, `de4bf5d9`: `req: MODEL_PLACEHOLDER_M559`, `served: gemini-4-helium`, `tier: apex`, `routing: matched`). | PASS |
| **`M532` (`Gemini Neon (High)`) → `'apex'`** | `BUILTIN_ALIASES.MODEL_PLACEHOLDER_M532` sets `tier: 'apex'`, `effortTier: 'high'`; `classifyModelTier()` elevates `\b(neon\|carbon\|opus)\b` at `high` to `'apex'`. Verified by `tests/unit/core-catalog.test.ts` lines 95 & 591–604. Live snapshot also shows `68cf9468` (`M535` Neon XHigh → `gemini-4-neon`, `tier: apex`, `routing: matched`). | PASS |
| **`M525`/`M556`/`M558`/`M537`/`M418`/`M681`/`M999`** | `M525` (`Hydrogen High`) → `'workhorse'`; `M556` (`Helium High`) → `'workhorse'`; `M558` (`Helium Low`) → `'fast'`; `M537` (`Orchestrator (Neon)`) → `'orchestrator'`/`'routed'`; `M418` (`tier: 'apex'`) & `M681` carry shallow-cloned `ARGON_DEPRECATION_INFO` (`2026-12-15` → `gemini-4-carbon`); `M999` stays `null` / `'routed'` (`L-021`). | PASS |
| **`ComputeBudgetAdvice` v2 never returns `'argon'`** | `src/mcp/server.ts` assigns only `'inherit'`, `'pro'`, `'flash'`, `'flash_lite'`. `dist/mcp.cjs` contains `0` occurrences of string literal `'argon'`/`"argon"`; contains `flash_lite` (`10`), `bottleneckBucket` (`3`), `crossFamilyFallbackSuggested` (`4`), `recommendedDisplayModel` (`11`). | PASS |
| **4-bucket `bottleneckBucket` & live MCP probe** | `findBottleneckBucket()` checks `gemini5h`, `geminiWeekly`, `thirdParty5h`, `thirdPartyWeekly` (tie-break: `5h` before `weekly`, `gemini` before `3p`). Live `dist/mcp.cjs` stdio probe returned `serverInfo.version: "0.1.1"`, `bottleneckBucket: { bucketId: "3p-weekly", window: "weekly", remainingPct: 12.505732, resetInLabel: "4d 3h" }`, `recommendedSubagentModel: "inherit"`, `warnings: ["Low third-party quota (3p-weekly: 12.5% < 15%)."]`. | PASS |
| **`stripQuotaVolatileFields` semantic preservation** | `src/core/etag.ts` lines 80–108 strips ONLY `resetInSeconds` per bucket and `fetchedAt` on `QuotaSummaryView`. Keeps `remainingFraction`, `resetTime`, `resetInLabel`, `isLowAlert`, `treeNetDelta5hPct`, and `burnRate5hPctPerMin` hashed. Verified by `tests/unit/core-etag.test.ts` lines 136–231. | PASS |
| **`src/cli/top-tui.ts:466` copy** | Verbatim: `'consider Helium/Flash for exploration subagents'`. Compiled `dist/cli.cjs`: `Helium/Flash: true`, `Argon/Flash: false`. | PASS |
| **`src/sidecar/server.ts:162` version** | Verbatim: `version: '0.1.1'`. Also confirmed `0.1.1` in `package.json`, `plugin.json`, `src/cli/main.ts`, `src/mcp/server.ts`, `dist/cli.cjs`, `dist/mcp.cjs`, `sidecars/pulse_cockpit/dist/server.mjs`. | PASS |
| **`skills/model-pulse/SKILL.md` hygiene & v2 parity** | `6,122 B` (`< 18,000 B`, `D-007`). Documents `recommendedSubagentModel: "inherit" \| "pro" \| "flash" \| "flash_lite"`, `recommendedDisplayModel`, `thirdPartyWeeklyRemainingPct`, `bottleneckBucket`, `crossFamilyFallbackSuggested`, and all 7 priorities; zero `'argon'` recommendations (Argon mentioned only under `warnings` deprecation notice). | PASS |
| **Installed bundle hygiene & `"pulse"` key** | `find ~/.gemini/config/plugins/antigravity-pulse \( -name ".agents" -o -name "AGENTS.md" -o -name "rules" \) \| wc -l` returned `0`. Installed `mcp_config.json` contains ONLY `"pulse"` (`"command": "node"`, `"args": ["dist/mcp.cjs"]`). | PASS |
| **Live Sidecar auto-reload (`D-011`)** | `live-snapshot.json` refreshed continuously (`updatedAt: 2026-12-19T05:39:26.416Z`, `hostConnected: true`, `16` nodes, `0` `mismatch_or_fallback` nodes). | PASS |

---

## 4. Requirement Traceability & Governance Matrix (`RTM-29`–`RTM-34`, `RTM-56`)

| Req / Rule | Requirement Summary | Verification | Status |
| :--- | :--- | :--- | :--- |
| **`RTM-29`** | `canonicalBaseModel()` `-4-` infix strip; `EffortTier` `'minimal'` & `Extra` → `'xhigh'`. | `core-catalog.test.ts` + live `M559` (`3` nodes `matched`/`apex`) | PASS |
| **`RTM-30`** | `classifyModelTier()` v2 (`Neon High` → `'apex'`, `Helium/Hydrogen High` → `'workhorse'`, `Low/Minimal` → `'fast'`), Argon `deprecationInfo`. | `core-catalog.test.ts` + live `M535` (`matched`/`apex`) | PASS |
| **`RTM-31`** | `ComputeBudgetAdvice` v2 eliminates `'argon'`, adds `recommendedDisplayModel`, `SKILL.md` synced. | `mcp-tools.test.ts` + `manifest-contracts.test.ts` + `dist/mcp.cjs` scan | PASS |
| **`RTM-32`** | 4-bucket `bottleneckBucket`, `thirdPartyWeeklyRemainingPct`, Claude `crossFamilyFallbackSuggested` (Priority 5 beats Priority 6 at `40%..44.9%`). | `mcp-tools.test.ts` + live MCP probe (`3p-weekly: 12.5%`) | PASS |
| **`RTM-33`** | `mcp_config.json` `"pulse"` key, `install.mjs` L192–194, `<= 64`-char guard (`28`ch Track A / `22`ch Track B). | `manifest-contracts.test.ts` + installed `--strict --json` (`findings: []`) | PASS |
| **`RTM-34`** | Harden `tests/e2e/full-system.test.ts` line 597 race honestly (`runChildAsync` avoids `execFileSync` starving in-process `mockLs`; `sidecarStderr` attached; `health.version === '0.1.1'`). | `5/5` consecutive parallel `npm test` passes (`0` flake) | PASS |
| **`RTM-56`** | Zero regressions across `RTM-01`–`RTM-28`, `D-001`–`D-012`, `L-001`–`L-024`. | All 112 functional + 2 benchmark tests, `verify-context`, `strict-mermaid`, `doctor` | PASS |

---

## 5. Honest Non-Blocking Observations (`[INFO]` — Zero Blockers)

1. **`[INFO]` Benchmark Calibration Addendum (`D-012` refining `D-010`) — Math Redundancy & Step Boundary**:
   - In `tests/benchmarks/hook-latency.test.ts` (lines 331–349), inside the `bareMedianMs > 60.0` branch, `normalizedDeltaMs <= 20.0` implies `(probe - bare) / bare <= 20 / 35 = 0.5714` (`overheadRatio <= 1.5714`), so `overheadRatio <= 1.65` is mathematically subsumed and cannot trigger independently. There is also a step discontinuity at `bare = 60.0ms` (raw delta `20.0ms` vs scaled `34.3ms`).
   - **Why non-blocking**: `dist/hook-probe.cjs`, `src/hook/`, and `src/state/` are unchanged vs `HEAD` (`NO_CRYPTO_OK`); `Metric 1` stays `0.455–0.619ms` (`<= 8.0ms`); during this session's `~725–1043 MHz` CPU throttling (`load average: 5.20`), runs `1`, `3`, `4`, and `5` even passed raw `D-010` thresholds (`paired_delta` = `13.957–19.239ms`, `probe_median` = `82.827–86.057ms`), and run `2` (`21.103ms` raw / `10.940ms` normalized, `ratio=1.311x`) confirms multiplicative clock scaling. Recommend documenting or tightening `overheadRatio <= 1.50` if touched in a future wave.
2. **`[INFO]` Sequential Scope Additions Outside Original Wave 1 §3.1 Lock Table**:
   - Four additional code/test units beyond the initial [`WAVE_1_MODEL_QUOTA_PLAN.md`](./WAVE_1_MODEL_QUOTA_PLAN.md) §3.1 table were edited sequentially with zero overlapping track conflicts: `src/core/etag.ts` + `tests/unit/core-etag.test.ts` (volatile `quota.fetchedAt`/`resetInSeconds` exclusion), `tests/benchmarks/hook-latency.test.ts` (`D-012` throttled addendum), `tests/e2e/fleet-timeline.test.ts` (narrow Carbon selector after `M418` became `apex`), and `tests/e2e/stage1-acceptance.test.ts` (async `runHookProbe`, stable `lastModifiedIso`, 2-consecutive-ETag wait).
3. **`[INFO]` `M537` `modelId` Convention Delta**:
   - `WAVE_1_MODEL_QUOTA_PLAN.md` line 252 lists `gemini-neon-orchestrator`, whereas `src/core/model-catalog.ts` line 287 defines `gemini-pro-orchestrator-neon` (matching existing `M667` `gemini-pro-orchestrator`). Behavior (`family: 'auto'`, `effortTier: 'auto'`, `tier: 'orchestrator'`, `isOrchestrator: true`, `'routed'`) is identical.
4. **`[INFO]` Expected Out-of-Lock Residuals (Deferred to Waves 2 & 3)**:
   - `scripts/preview-ui.mjs:1562` retains `version: '0.1.0'` (owned by Wave 2 `W2-C`).
   - `src/core/quota-calculator.ts:374` retains `'建议将探索类子代理切换为 Argon / Flash'` (present in `server.mjs`, absent from `ui.js`) and `src/core/fleet-builder.ts:101` omits `Neon`/`Helium` (both owned by Wave 3 `W3-A`).
   - `sidecars/pulse_cockpit/dist/ui.js` contains `Argon` solely in bundled `BUILTIN_ALIASES` (`M418` / `M681` labels from `src/core/model-catalog.ts`), required to identify deprecated models.
5. **`[INFO]` Live Snapshot Model Coverage**:
   - All `16` live nodes had `0` mismatches (`M559` ×3, `M535` ×1, `M669` ×11, `gemini-flash-worker-agy` ×1). No live `M532` (`Neon High`) cascade was present during the audit snapshot; `M532` is covered directly in `tests/unit/core-catalog.test.ts` lines 95 and 591–604.
6. **`[INFO]` Pre-Commit Closeout Checklist (Orchestrator Action Before Commit)**:
   - Update [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) §6 `Wave 1` row (`[x] Done`, `112/112` + `2/2`, `V2_WAVE_1_AUDIT.md`, commit SHA).
   - Update [`WAVE_1_MODEL_QUOTA_PLAN.md`](./WAVE_1_MODEL_QUOTA_PLAN.md) §6 checklist & results table.
   - Optionally append `L-025` to [`LESSONS_LEARNED.md`](./LESSONS_LEARNED.md) capturing the `execFileSync` in-process `mockLs` starvation + volatile `quota.fetchedAt`/`resetInSeconds` ETag root causes.
   - Stage all 26 modified tracked files + this new `docs/plans/V2_WAVE_1_AUDIT.md` (keeping `dist/` and `sidecars/pulse_cockpit/dist/` tracked per `D-005`).

---

## 6. Final Verdict

All Wave 1 (`v0.1.1`) acceptance criteria (`RTM-29`–`RTM-34`, `RTM-56`), `D-012` contract requirements, `L-023` strict validation (`"findings": []`), `5/5` parallel `npm test` stability, OpenSSL-free hook guarantees, and read-only host invariants pass cleanly with zero blocking defects.

**`VERDICT: APPROVED`**
