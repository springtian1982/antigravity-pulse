# Wave 3 Independent Cold-Eyes Audit Report (`V2_WAVE_3_AUDIT.md`)

> **Auditor**: `W3-QA` (Independent Cold-Eyes QA & Architecture Referee)  
> **Target Release**: `antigravity-pulse` **`v0.3.0`** (Wave 3: 5-State Zero-Secret Billing Regime & 2027 FinOps Ledger — `D-014`, `RTM-41`–`RTM-46`, `RTM-56`)  
> **Date**: `2026-12-19`  
> **Audit Scope**: Static & security compliance, `OWNED_WRITE_PATHS` diff audit, `typecheck` / `build` / full `node:test` + sequential calibrated hook benchmarks, live global install + SHA-256 parity + `agy plugin validate --strict` + `agy-pulse doctor`, live `agy-pulse report` (empty + temp CJK/2027 fixture), `verify-context` & `agy-pele --strict-mermaid`, and `w3-vis` / `w3-vis-v2` / `w3-vis-v3` Visual QA artifacts + PNG spot-checks.  
> **Write Constraint**: Read-only across entire repository; authored `docs/plans/V2_WAVE_3_AUDIT.md` ONLY.

---

## 1. Executive Verdict

**`VERDICT: APPROVED`**

Every mandatory Wave 3 (`v0.3.0`) functional, security, privacy, billing-honesty, CLI, runtime, plugin-validation, context, Mermaid, and visual gate passed under independent execution in this session with **0 `[CRITICAL]`**, **0 `[HIGH]`**, and **0 `[MEDIUM]`** findings. Two minor **`[LOW]`** preview-fixture label discrepancies in `scripts/preview-ui.mjs` and five **`[INFO]`** observations are documented honestly in §8 for optional cleanup (none impact production correctness, security, or `RTM-41`–`RTM-46`).

| Gate | Independent Result | Status |
| :--- | :--- | :--- |
| Static BYOK zero-read & zero-`node:crypto` | `billing-regime.ts`: 0 forbidden `fs` calls; 0 `node:crypto` / `crypto` refs in 4 targets | `PASS` |
| CSS raw hex & credits URL scan | `styles.css`: raw hexes strictly in token/comment lines; `src/`: 0 `/credits` URLs | `PASS` |
| `timeline-builder.ts` overthinking continuity | `OVERTHINKING_RATIO_THRESHOLD_PCT = 75`, `500`, `isOverthinkingTurn()` untouched | `PASS` |
| `npm run typecheck` | `tsc --noEmit` exited `0` (0 errors) | `PASS` |
| `npm test` (parallel functional) | `155/155` pass (`34` suites, `0` fail, `0` cancelled, `0` skipped, `7778.51ms`) | `PASS` |
| `npm test` (sequential hook benchmarks) | `2/2` pass (`M1 median=0.554ms`, `M2 norm_delta=9.344ms`, `ratio=1.245x`, throttled regime) | `PASS` |
| `readonly-guard.test.ts` non-vacuity | Spy asserts `existsSync >= 1`, `statSync >= 1`, 0 reads, sentinel absent | `PASS` |
| Global install + SHA-256 parity | `19` files installed atomically; `6/6` hashes match workspace verbatim | `PASS` |
| `agy plugin validate . --json` | `0` errors, `components.rules === 0`, 1 expected dev-only `AGENTS.md` warning (`L-008`) | `PASS` |
| `agy plugin validate <installed> --strict --json` | `"findings": []`, `components.rules === 0` | `PASS` |
| `agy-pulse --version` & `doctor --json` | `antigravity-pulse v0.3.0`; `ok: true`, `version: "0.3.0"`, `5/5` pass | `PASS` |
| Live `agy-pulse report` CLI | `--help`, `7d/model/markdown/2027-01-12`, `--format json` exit `0`; bad flags exit `2`; CJK fixture math exact to 8 decimals | `PASS` |
| `verify-context.mjs --strict-paths` | `PASS` (`AGENTS.md=7428B`, `alwaysOn=16161B`, `links=42`, `paths=110 on-disk, 0 planned`) | `PASS` |
| `agy-pele check . --strict-mermaid` | `Checked 28 diagram(s) across 34 file(s): 0 error(s), 0 warning(s).` | `PASS` |
| Visual QA (`w3-vis`, `w3-vis-v2`, `w3-vis-v3`) | `overflowOk: true`, `badAA: 0`, `totalErrors: 0`, `creditsLinks: 0`, 6 PNGs visually inspected | `PASS` |

---

## 2. Static, Security & Contract Compliance Verification

### 2.1 Forbidden `fs` Calls in `src/core/billing-regime.ts`
- Command: `! grep -nE '\b(readFileSync|readFile|openSync|createReadStream|promises\.readFile)\b' src/core/billing-regime.ts`
- Result: **`PASS: zero forbidden fs calls in billing-regime.ts`**
- Manual read of `src/core/billing-regime.ts` (269 lines) confirms the sole `node:fs` import is `import { existsSync, statSync } from 'node:fs';` (line 1). `probeByokSecretsMetadata()` checks `existsSync(secretsPath)` + `statSync(secretsPath)` (`st.isFile()` and `st.size` metadata only).

### 2.2 Zero `node:crypto` / `crypto` Imports
- Checked both `"node:crypto"` and regex `['"](node:)?crypto['"]` across:
  - `dist/hook-probe.cjs` (`44K`) — `PASS`
  - `dist/cli.cjs` (`278K`) — `PASS`
  - `src/state/state-dir.ts` — `PASS`
  - `src/cli/report.ts` — `PASS` (only imports `loadConfig`, `state-dir`, `telemetry` types, and `./top-tui` width helpers; zero network I/O)

### 2.3 Flexoki CSS Hex Discipline & Billing URL Scan
- `grep -nE '#[0-9a-fA-F]{3,8}\b' sidecars/pulse_cockpit/styles.css` returned hex literals **only** inside token definitions (lines `18–38`, `68–86`, `98–116`, `131–149`, `172–190`) and comments (lines `210`, `231`). Zero raw hex literals appear in any Wave 3 or legacy selector rule.
- `grep -rnE 'one\.google\.com/ai/credits|/credits\b' src/` returned **`PASS: zero credits URLs in src/`**.
- Wave 2 `[INFO]` carry-forward verified fixed: `.pulse-node-kind` (line `1068`) now uses `color: var(--pulse-subtle-ink, var(--pulse-fg))`, achieving `5.75:1` Light / `5.70:1` Dark contrast (`w3-vis` JSON).

### 2.4 Overthinking Metric Separation (`src/core/timeline-builder.ts`)
- Verbatim grep confirmation:
  ```text
  18:export const OVERTHINKING_RATIO_THRESHOLD_PCT = 75;
  19:export const OVERTHINKING_SHORT_RESPONSE_MAX_TOKENS = 500;
  42:export function isOverthinkingTurn(
  47:    turn.thinkingRatioPct >= OVERTHINKING_RATIO_THRESHOLD_PCT &&
  48:    (turn.responseOutputTokens <= OVERTHINKING_SHORT_RESPONSE_MAX_TOKENS || turn.tier === 'apex')
  ```
- `git diff src/core/timeline-builder.ts` confirms zero changes to `isOverthinkingTurn()` or its constants; it only adds `turnFinOps` computation and `stepOffset`-adjusted `extractTurnStepSignals()` (`L-030`).

### 2.5 Version Lockstep, Zero Runtime Dependencies & Carry-Forwards
- `package.json`: `"version": "0.3.0"`, `"dependencies": {}`
- `plugin.json`: `"version": "0.3.0"`, `"name": "antigravity-pulse"`
- `src/cli/main.ts:20`: `export const CLI_VERSION = '0.3.0';`
- `src/mcp/server.ts:41`: `export const MCP_SERVER_VERSION = '0.3.0';`
- `src/sidecar/server.ts:164`: `version: '0.3.0',` (`allowedPostKeys` line `73` includes `'preview2027CachePricing'`)
- `scripts/preview-ui.mjs:2815`: `version: '0.3.0',` (line `443` updated to `'Helium / Flash'`)
- `src/core/quota-calculator.ts:398`: updated to `'Helium / Flash'`
- `src/core/fleet-builder.ts:65,125`: `minimal: '(Min)'` and `Neon|Helium` added
- `src/sidecar/telemetry-engine.ts:18,157`: reuses `stripQuotaVolatileFields(fleet.quota)` (`L-028`)
- `src/sidecar/telemetry-engine.ts:587–608`: `FinOpsLedgerEntry` stores numeric/ID metadata only (strictly zero prompt text, response text, code snippets, or API keys)
- `src/state/config-store.ts`: `preview2027CachePricing: false`, `pricingOverrides: {}` with `SAFE_MODEL_KEY_RE`, `ALLOWED_PRICING_OVERRIDE_KEYS`, and `PROTO_POLLUTION_KEYS` filtering
- `src/core/finops-calculator.ts`: `CACHE_POLICY_2027_EFFECTIVE_MS = Date.parse('2027-01-12T00:00:00Z')`, `MIN_CACHE_TTL_MS = 300_000`, `1.25x` write multiplier, `interTurnGapMs > ttlMs` (`300_000ms` → `prefix_mutation_bust`, `300_001ms` → `ttl_cold_rewrite`), strict overthinking `tier === 'apex' && thinkingRatioPct >= 80 && responseOutputTokens <= 500 && outputTokens > 0`
- `src/mcp/server.ts`: exposes exact 3 tools (`pulse_get_compute_budget`, `pulse_set_preference`, `pulse_status_card`) — max length `24` chars (`28 + 24 = 52 <= 64` Track A cap, `L-023`).
- `scripts/install.mjs`: zero references to `AGENTS`, `rules`, `.agents`, or `antigravity-plugin`.

---

## 3. `git status --short` & `OWNED_WRITE_PATHS` Audit

Total dirty entries: **`41`** (`35` modified, `6` untracked; `35 files changed, 10372 insertions(+), 1301 deletions(-)`). Zero overlap across `W3-A`, `W3-B`, `W3-C`, and `W3-BUILD`.

| Track / Origin | Count | Files | Ownership Reconciliation |
| :--- | ---: | :--- | :--- |
| **`W3-A`** | 16 | `src/types/telemetry.ts`, `src/types/rpc.ts`, `src/state/state-dir.ts`, `src/state/config-store.ts`, `src/core/billing-regime.ts` *(new)*, `src/core/finops-calculator.ts` *(new)*, `src/core/quota-calculator.ts`, `src/core/timeline-builder.ts`, `src/core/fleet-builder.ts`, `src/sidecar/telemetry-engine.ts`, `src/mcp/server.ts`, `tests/unit/billing-regime.test.ts` *(new)*, `tests/unit/finops-calculator.test.ts` *(new)*, `tests/unit/state-dir.test.ts`, `tests/unit/mcp-tools.test.ts`, `tests/contracts/readonly-guard.test.ts` | Exact match to `WAVE_3_BILLING_FINOPS_PLAN.md` §3.1 |
| **`W3-B`** | 6 | `src/cli/report.ts` *(new)*, `src/cli/main.ts`, `package.json`, `plugin.json`, `tests/unit/cli-report.test.ts` *(new)*, `tests/unit/cli-commands.test.ts` | Exact match to §3.1 |
| **`W3-C`** | 7 | `src/ui/hud-view.ts`, `src/ui/fleet-view.ts`, `src/ui/state.ts`, `src/sidecar/server.ts`, `sidecars/pulse_cockpit/styles.css`, `scripts/preview-ui.mjs`, `tests/e2e/fleet-timeline.test.ts` | Exact match to §3.1 |
| **`W3-BUILD`** | 5 | `dist/hook-probe.cjs` (`44K`), `dist/mcp.cjs` (`187K`), `dist/cli.cjs` (`278K`), `sidecars/pulse_cockpit/dist/server.mjs` (`216K`), `sidecars/pulse_cockpit/dist/ui.js` (`143K`) | Exact match to §3.1 |
| **Governance (`DECISION_LOG.md`)** | 1 | `docs/plans/DECISION_LOG.md` | Planned in §6 (`D-014` + Pre-Build Compliance Addendum) |
| **Out-of-plan (logged in `D-014`)** | 5 | `src/core/topology-builder.ts` (`orchestratorMeta` + `L-030`), `src/mcp/embed-card.ts` (2-cell non-consumer `billing-strip`), `tests/unit/mcp-embed-card.test.ts`, `tests/contracts/manifest-contracts.test.ts` (`v0.3.0` 1-line bump), `tests/e2e/full-system.test.ts` (`v0.3.0` 4-line bump) | Explicitly reconciled in `D-014` & Pre-Build Compliance Addendum |
| **Out-of-plan (unlisted in `D-014`)** | 1 | `tests/unit/timeline-fleet.test.ts` (4-line diff: adds `preview2027CachePricing: false`, `pricingOverrides: {}` to config equality fixture + bumps `/api/health` assertion `'0.2.0'` → `'0.3.0'`) | Flagged as `[INFO]` `W3-F03` below (benign & necessary for `npm test`) |

---

## 4. Build, Typecheck, Full Test Suite & Non-Vacuous Guard Inspection

- **`npm run typecheck`**: `tsc --noEmit` — exit `0`, `0` errors.
- **`npm test`** (`npm run build && node scripts/build-tests.mjs && node --test <parallel> && node --test <benchmarks>`):
  - `[build] Compiled 5 bundles into dist/ and sidecars/pulse_cockpit/dist/`
  - `[build-tests] Compiled 27 test file(s) into .test-dist/`
  - Parallel functional suite: `tests 155 | suites 34 | pass 155 | fail 0 | cancelled 0 | skipped 0 | todo 0 | duration_ms 7778.507686`
  - Sequential hook benchmark suite (`tests 2 | suites 1 | pass 2 | fail 0 | cancelled 0 | skipped 0 | todo 0 | duration_ms 1981.925767`):
    ```text
    [bench] Metric 1 in-process JS (n=100): median=0.554ms p95=1.569ms max=4.960ms
    [bench] Metric 2 OS fork+exec (n=10): bare_median=67.488ms probe_median=84.052ms paired_delta_median=18.018ms effective_cap=87.488ms p95=106.972ms max=106.972ms
    [bench] Metric 2 THROTTLED_REGIME (bare=67.488ms > 60ms, scale=1.93x): ratio=1.245x normalized_delta=9.344ms
    ```
  - All thresholds satisfied: `M1 median 0.554ms <= 8.0ms`, `M2 normalized_delta 9.344ms <= 20.0ms`, `ratio 1.245x <= 1.65x`, `probe_median 84.052ms <= 400.0ms` (also `<= effective_cap 87.488ms` and `paired_delta_median 18.018ms <= 20.0ms`).
- **`tests/contracts/readonly-guard.test.ts` inspection**:
  - Lines `529–620` (`BYOK zero-secret guard`): static TypeScript AST bans `readFileSync`, `readFile`, `openSync`, `createReadStream`, and `node:fs/promises` / `fs/promises`; runtime `mock.method(require('node:fs'), ...)` spy against a real temp `byok-secrets.json` containing sentinel `AIzaSy-SENTINEL-SECRET-NEVER-READ-987654` asserts **`existsSyncSpy.mock.callCount() >= 1`**, **`statSyncSpy.mock.callCount() >= 1`**, `readFileSyncSpy === 0`, `openSyncSpy === 0`, `createReadStreamSpy === 0`, `readFileSpy === 0`, and sentinel absence in `JSON.stringify(view)`. Non-vacuous and genuine.
  - Lines `622–741` (`Workspace/PAYG honesty guard`): tests `workspace_shared_team`, `workspace_or_gcp_payg`, and `byok_gemini_api` through `detectBillingRegime()` + `evaluateComputeBudget()`, asserting `showConsumerCountdowns === false`, `showCreditsUpsell === false`, `advice.quota.resetInLabel === null`, and zero matches for `/one\.google\.com\/ai\/credits|\/credits\b/i` or `/\d+[hm]\s+\d*m?|Reset:/i` across `JSON.stringify({ billingRegime, advice })` (see `[INFO]` `W3-F04` regarding HTML coverage residing in `fleet-timeline.test.ts` and `mcp-embed-card.test.ts`).

---

## 5. Global Install, Validation, Live Runtime & `agy-pulse report` CLI

### 5.1 Atomic Install & SHA-256 Parity
- `npm run install:global`: `[install] Installed 19 file(s) atomically to /home/springtian/.gemini/config/plugins/antigravity-pulse` and linked `/home/springtian/.local/bin/agy-pulse`.
- Exact SHA-256 parity (`workspace === installed`):
  - `dist/hook-probe.cjs`: `cdc906949a48cda9385417f7a550238fd2cbb907493f7dd38e8110340848ad14` (`MATCH`)
  - `dist/mcp.cjs`: `3d2e3b03bf2a53193ffcf1015632636754b26b693e39596db9e0f0ff7ee4c15e` (`MATCH`)
  - `dist/cli.cjs`: `d7733cb7fe4795191fad65b3cf9d2f64dfcf6f0e84633decaa973026229c9620` (`MATCH`)
  - `sidecars/pulse_cockpit/dist/server.mjs`: `39fd7347d21e6b83e1b5c6f432cf83b7abb698298280d951dad5020f87b1846b` (`MATCH`)
  - `sidecars/pulse_cockpit/dist/ui.js`: `6083fe349f6dcc2dccdf4f3b300af4a305d13d41f930bff05be943da848ad8da` (`MATCH`)
  - `sidecars/pulse_cockpit/styles.css`: `4cd3b473d8d9763c325e5e70758fa8622557ebb2cf7de524ac6a44731a54e17a` (`MATCH`)

### 5.2 Plugin Validation & Doctor
- `agy plugin validate . --json`: exit `0`, `components: { agents: 0, hooks: 1, mcpServers: 1, rules: 0, sidecars: 1, skills: 1, themes: 0 }`, 1 expected warning (`AGENTS.md`: `never loaded: plugins load rules only from rules/`).
- `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json`: exit `0`, `components.rules: 0`, **`"findings": []`**.
- `agy-pulse --version`: **`antigravity-pulse v0.3.0`**.
- `agy-pulse doctor --json`: **`ok: true`**, **`version: "0.3.0"`**, **`5/5`** checks pass (`runtime` Node `v24.21.0`, `state_dir`, `host_ls` `localhost:39401`, `plugin_install` 9 core files / zero `rules/`, `launcher_link`).

### 5.3 Live `agy-pulse report` CLI Checks
- `agy-pulse report --help` → exit `0`.
- `agy-pulse report --window 7d --group-by model --format markdown --cache-policy 2027-01-12` → exit `0` (clean empty-ledger message against live state dir).
- `agy-pulse report --format json` → exit `0` (`schemaVersion: 1`, `empty: true`, `turnCount: 0`).
- `agy-pulse report --window 99d` → exit `2` (`Invalid --window "99d"`).
- `agy-pulse report --bogus-flag` → exit `2` (`Unknown report option: --bogus-flag`).
- Temp fixture ledger (`/tmp/pulse-w3qa-TIeZom`, cleaned up and verified deleted afterward) containing CJK project name `星河编译器`, `2027-01-12` cold-write negative saving, `ttl_cold_rewrite` (`420000ms` gap), `prefix_mutation_bust` (`60000ms` gap), 2 strict apex overthinking turns (`gemini-4-carbon` & `claude-opus-5-5` `pricingEstimated: true`), and `planner`/`executor`/`standalone` roles:
  - `text` (`24h`, `project`, `2027-01-12`, exit `0`): exact 21-column CJK display-width alignment (`星河编译器` + 11 spaces vs `payments-ledger` + 6 spaces, `L-018`), `Net Cache Saved : -$0.10 (cold-write premium)`, disclaimer present.
  - `markdown` (`24h`, `model`, `2027-01-12`, exit `0`): all 5 sections rendered cleanly, `claude-opus-5-5*` marked estimated.
  - `json` (`24h`, `cascade`, `2027-01-12`, exit `0`): independently hand-verified exact arithmetic:
    - `totalShadowCostUsd`: `0.62 + 0.04725 + 0.34875 = 1.016` (exact match)
    - `totalCacheSavedUsd`: `-0.12 + 0.00675 + 0.01125 = -0.102` (exact match)
    - `estimatedHeliumSavingsUsd`: `0.3875 + 0.31425 = 0.70175` (exact match)
    - `orchestratorSplit`: `planner 0.62 (92.92%)`, `executor 0.04725 (7.08%)`, `standalone 0.34875` (exact match)
    - `ttlColdRewriteCount: 1`, `prefixMutationBustCount: 1`, `overthinkingTurnCount: 2`, `negativeColdWritePremium: true`.
  - `text` (`30d`, `day`, `legacy`, exit `0`): `Total Shadow USD : $0.83`, `Net Cache Saved : $0.08`, `Planner : $0.50 (92.6%)`, `Executor : $0.04 (7.4%)` (matches `1.0x` write math).

---

## 6. Context Governance & Strict Mermaid Checks

- `node scripts/verify-context.mjs --strict-paths`:
  ```text
  [verify-context] PASS — AGENTS.md=7428B | rules=1 (alwaysOn=16161B) | skills=1 (+1 plugin) | links=42 | paths=110 on-disk, 0 planned
  ```
- `agy-pele check . --strict-mermaid`:
  ```text
  Checked 28 diagram(s) across 34 file(s): 0 error(s), 0 warning(s).
  ```

---

## 7. Independent Visual QA Verification (`w3-vis`, `w3-vis-v2`, `w3-vis-v3`)

### 7.1 Metrics JSON Audit
- **`w3-vis/qa-metrics-w3.json`** (`24` checks): `totalErrors: 0` (console/page/http), `badAA: 0` across all checks (min contrast `5.47:1` in `W3-V6`, `5.70:1` Dark / `5.75:1` Light `.pulse-node-kind`), `overflowOk: true` on every viewport check, `creditsLinks: 0` everywhere, `hasCountdown: false` across all `BYOK` / `Teams` / `Trial` checks, `zeroRed: 0` on all non-consumer regimes. Noted v1 truncation on `W3-V4-finops-hud-quota-{light,dark}` (`FinOps 精算 · Shadow $1.38 · Cache -$0.06 (冷写溢价)`, `307 > 233`) — resolved in `w3-vis-v2`. Also noted v1 `W3-V4-finops-hud-timeline-light` recorded `splitCostPlanner: null` and `W3-V5` JSON recorded `ariaPressed: "true"` on `ΔQuota%` (see `[INFO]` `W3-F05`; live `data-slot="split-cost-planner"` / `split-cost-executor` & Top 5 reorder are verified in `src/ui/hud-view.ts:1169–1173`, `tests/e2e/fleet-timeline.test.ts:1065–1068,1654–1656`, and the actual `W3-V5` PNG).
- **`w3-vis-v2/qa-metrics-w3-v2.json`** (`9` checks): `overflowOk: true` (`360 === 360` / `1024 === 1024`), **`allTruncated: []`** across all 9 checks, `creditsLinks: []`, `hasCountdown: false` on all `BYOK` / `Teams` checks, `minContrast: 5.70:1` (Dark `.pulse-billing-clause-list li`), `console/page/http` errors all `[]`.
- **`w3-vis-v3/qa-metrics-w3-v3.json`** (`4` checks): `overflowOk: true`, `allTruncated: []`, `creditsLinks: 0`, `hasCountdown: false`, `BYOK` 4 clauses cleanly laid out as discrete wrapped chips (`ulRect.h = 40.7`), `W3-V3` cluster totals reconcile (`$0.42 + $2.18 + $1.84 + $0.65 = $5.09`, `rowTokSum = 1,218,000 ≈ 1.22M tok`), `0` errors.

### 7.2 Direct PNG Spot-Checks (`read_file`)
1. `w3-vis-v2/w3-v2-finops-light-quota-collapsed.png` (`360×820` Light): Clean collapsed FinOps card (`FinOps 精算 · Shadow $1.38`, `2027 1.25x` amber pill, `Cache -$0.06 (冷写溢价)` red ink `7.53:1`), `Plan: Neon (H) ⇄ Exec: Helium (H)` intact, zero truncation or overflow.
2. `w3-vis-v2/w3-v2-finops-light-quota-expanded.png` (`360×820` Light): Crisp 2×2 grid (`$1.38 est.`, `-$0.06 (冷写溢价)`, `⏱ TTL 冷重写 1 次`, `⚠ 前缀失效 1 次`), `Apex 过度思考 (≥80%) 1 次 · Helium 预计省 $0.19`, estimated-pricing footnote, `已开启 1.25x` toggle button aligned cleanly.
3. `w3-vis-v3/w3-v3-byok-light-hud-quota.png` & `w3-vis-v3/w3-v3-byok-dark-hud-quota.png` (`360×820` Light & Dark): 4 discrete BYOK policy chips legible with strong contrast, `本树 Token 总量 429k tok`, `Shadow USD 估算 $0.48 est.`, footer `BYOK API Key · 本树 $0.48 | Cache 91.2% · ⚠ 无计划回退`, zero consumer countdowns or credits links.
4. `w3-vis-v3/w3-v3-workspace-light-fleet-1024.png` (`1024×820` Light): Clean 2-col layout, `Teams` badge in header/status card/footer, `Shadow USD` auto-selected (`aria-pressed="true"`), zero countdowns/credits, exact `$5.09` / `1.22M tok` reconciliation. *(Minor fixture label drift noted in `W3-F01`.)*
5. `w3-vis/w3-v5-finops-light-fleet-1024-shadow-sorted.png` (`1024×820` Light): `Shadow USD` active (blue border), genuine reordered Top 5 (`#1 $3.86 → #2 $1.96 → #3 $1.52 → #4 $1.44 → #5 $0.22`), `* Claude / 3P 按公开列表价估算，非实际账单` footnote visible. *(Minor fixture model-label mismatch & cosmetic wrap noted in `W3-F02` / `W3-F06`.)*
6. `w3-vis/w3-v6-trial-light-hud-quota.png` (`360×820` Light): `Trial` teal badge, `42 remaining`, `计数型/试用配额 — 按剩余次数独立追踪，不视作配额耗尽`, zero red `0.0%` alarm.

---

## 8. Requirement Traceability Matrix (`RTM-41`–`RTM-46` & `RTM-56`)

| Req ID | Summary | Verification Evidence | Verdict |
| :--- | :--- | :--- | :--- |
| **`RTM-41`** | 5-state zero-secret `billing-regime.ts` (BYOK `existsSync`/`statSync` + boolean env only, zero `readFileSync`) | `billing-regime.test.ts` + `readonly-guard.test.ts` AST & `require('node:fs')` spy + static grep | `PASS` |
| **`RTM-42`** | Adaptive Fuel Bar & `/fleet` Workspace/PAYG redlines, BYOK no-fallback notice, `remainingAmount` trial formatting | `readonly-guard.test.ts` + `fleet-timeline.test.ts` + `mcp-embed-card.test.ts` + `w3-vis-v3`/`W3-V6` PNGs | `PASS` |
| **`RTM-43`** | `finops-calculator.ts` versioned pricing, `pricingOverrides`, `2027-01-12` `1.25x`/`0.05x`, negative `cacheSavedUsd` | `finops-calculator.test.ts` + live `agy-pulse report` `2027-01-12` vs `legacy` exact 8-dec math check | `PASS` |
| **`RTM-44`** | Cache bust diagnostics (`> 300_000ms` vs `<= 300_000ms`) + strict apex Overthinking (`>= 80%`, `<= 500`, Helium savings); `75%` UI badge untouched | `finops-calculator.test.ts` + `timeline-builder.ts` diff check + `w3-v2-finops-light-quota-expanded.png` | `PASS` |
| **`RTM-45`** | Crypto-free `1 MiB` `finops-ledger.jsonl` (`0600`, 2048-key dedup, zero prompt body) + `agy-pulse report` CLI | `state-dir.test.ts` + `cli-report.test.ts` + `cli-commands.test.ts` + `telemetry-engine.ts:587–608` + live CLI checks | `PASS` |
| **`RTM-46`** | `/hud` collapsible FinOps fold & `/fleet` Top 5 `ΔQuota%` vs `Shadow USD` toggle; Light/Dark `360×820` & `1024×820` QA | `fleet-timeline.test.ts` + `w3-vis` / `w3-vis-v2` / `w3-vis-v3` metrics & 6 inspected PNGs | `PASS` |
| **`RTM-56`** | Regression guard (`RTM-01`–`RTM-40`): read-only RPCs, `mode=ro`, `D-002` URI, `D-005` git-tracked bundles, `D-006` inode-safe, `D-007` zero `rules/`, `D-009`/`D-010` hook bench & zero `node:crypto` | `155/155` + `2/2` benchmarks + `agy plugin validate --strict` `findings: []` + `doctor 5/5` + SHA-256 `6/6` | `PASS` |

---

## 9. Severity-Tagged Findings & Optional Follow-Ups

| ID | Severity | Location | Finding | Remediation (Optional / Non-Blocking) |
| :--- | :--- | :--- | :--- | :--- |
| `W3-F01` | `[LOW]` | `scripts/preview-ui.mjs:2487` | In `W3-V3` (`w3-v3-workspace-light-fleet-1024.png`), Top 5 Burner `#4 Enterprise Telemetry Pipeline` renders `Argon (Medium)` while the paired left-hand project card displays `Gemini Helium (High) ×2` / `Gemini 3.5 Flash ×1`. | Align the preview fixture `dominantModel` to `'Gemini Helium (High)'` in Wave 4 / V2 Docs Sync. |
| `W3-F02` | `[LOW]` | `scripts/preview-ui.mjs:1963` vs `2500` | In `W3-V5` (`w3-v5-finops-light-fleet-1024-shadow-sorted.png`), Top 5 Burner `#1 Ledger Reconciliation Audit` renders `Claude Opus 5.5` while the left-hand `payments-ledger` card shows `Gemini 4 Carbon (High) ×1`. | Sync `tree5` model label with the burner fixture row in `scripts/preview-ui.mjs`. |
| `W3-F03` | `[INFO]` | `tests/unit/timeline-fleet.test.ts` | Benign 4-line update (new config defaults + `'0.3.0'` health version assertion) is outside both `WAVE_3_BILLING_FINOPS_PLAN.md` §3.1 and `D-014`'s carry-forward list. | Note `tests/unit/timeline-fleet.test.ts` in the `D-014` lock-table addendum at Wave 3 closeout. |
| `W3-F04` | `[INFO]` | `tests/contracts/readonly-guard.test.ts:737` | Workspace/PAYG honesty test checks `JSON.stringify({ billingRegime, advice })` rather than rendered `hud-view.ts` / `fleet-view.ts` HTML (which are covered separately in `fleet-timeline.test.ts` and `mcp-embed-card.test.ts`). | Optionally import and assert rendered HTML strings inside `readonly-guard.test.ts` in Wave 4. |
| `W3-F05` | `[INFO]` | `w3-vis/qa-metrics-w3.json` | v1 QA script recorded `splitCostPlanner: null` on `W3-V4-finops-hud-timeline-light` and `ariaPressed: "true"` on `ΔQuota%` in `W3-V5-*-usd` despite the actual `W3-V5` PNG showing `Shadow USD` active and reordered. | Keep `w3-vis-v2`/`w3-vis-v3` as canonical metrics; if re-running Playwright QA scripts in Wave 4, wait for DOM state stabilization before sampling `aria-pressed`. |
| `W3-F06` | `[INFO]` | `w3-vis/w3-v5-finops-light-fleet-1024-shadow-sorted.png` | In Top 5 Burner `#3 Unassigned Scratchpad Refactor`, `312k tok` wraps onto a lone second line (no clipping/overflow). | Optional CSS `flex-wrap` tuning if tightening row density in Wave 4. |
| `W3-F07` | `[INFO]` | `src/core/billing-regime.ts:144–148` | When normalized `quotaBuckets` (without `quotaRaw`) contain an object with both a valid `remainingFraction` and an explicit `remainingAmount: null`, `hasRemainingAmount` becomes `true` and masks `hasNumericFraction`. Safe today because `quota-calculator.ts:268` omits `remainingAmount` unless raw input defined it. | Consider checking `b.remainingAmount !== undefined && b.remainingAmount !== null` in future refactors. |

---

## 10. Final Sign-Off

All automated verification commands, static security scans, live `agy-pulse report` CLI checks, global installation SHA-256 checks, strict plugin validations, context/Mermaid checks, and multi-viewport visual QA artifacts passed independently.

**`VERDICT: APPROVED`**
