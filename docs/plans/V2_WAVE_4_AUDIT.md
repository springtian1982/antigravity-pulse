# Wave 4 (`v1.0.0`) Independent Cold-Eyes Audit Report (`V2_WAVE_4_AUDIT.md`)

> **Auditor**: `W4-QA` (fresh, strictly independent Cold-Eyes Referee — read-only on source, tests, bundles, scripts, manifests, and ledgers)  
> **Audit Date**: `2026-12-19`  
> **Target Release**: `antigravity-pulse v1.0.0` (Track A) / `model-pulse v1.0.0` (Track B Marketplace · Display Name: **Model Pulse**)  
> **Baseline Commit (`HEAD`)**: `9c60b97` (`feat(wave-3): v0.3.0 5-state zero-secret billing regime, 2027 FinOps ledger, and agy-pulse report`)  
> **Host Toolchain**: `Node.js v24.21.0` · `agy 1.6.1` · `@modelcontextprotocol/ext-apps 2.2.0` (`devDependencies` only)  
> **Reference Contracts**: [`WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md`](./WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md) · [`DECISION_LOG.md`](./DECISION_LOG.md) (`D-015` + Option A Addendum) · [`01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) (`RTM-47`–`RTM-56`)  
> **Final Verdict**: **`VERDICT: APPROVED`** *(0 Critical · 0 High · 0 Medium · 4 Low · 2 Info — see §6 & §7 for required closeout and `V2-DOC-1` follow-ups)*

---

## 1. Executive Summary

All independent Wave 4 (`v1.0.0`) engineering, security, CSP, bundle-size, dual-track packaging, strict plugin validation, context/Mermaid governance, live doctor, and multi-viewport Light/Dark Visual QA checks executed cleanly in this session:

- **Typecheck & Full Test Suite**: `npm run typecheck` exited `0`; `npm test` exited `0` with **`170/170` functional tests passing** across `37` suites (`0` fail, `0` skipped, `0` cancelled, `0` todo) and **`2/2` sequential calibrated hook latency benchmarks passing** (`THROTTLED_REGIME`: `ratio=1.396x`, `normalized_delta=10.315ms`).
- **Zero Runtime Deps & Bundle Budgets**: `package.json` `"version": "1.0.0"`, zero runtime `"dependencies"`, exact `"@modelcontextprotocol/ext-apps": "2.2.0"` in `"devDependencies"`. `dist/mcp-app-cockpit.html` = **`147,898 B`** (`57.8%` of `256,000 B` cap); `dist/mcp-app-card.html` = **`28,072 B`** (`22.8%` of `122,880 B` cap); `0` `fetch(`, `0` `new Function`, `0` `eval(`, `0` `<script src=`, `0` external `http(s)://` URLs, `0` `node:crypto`.
- **OpenSSL-Free Hot Paths (`D-010`/`L-020`)**: `0` `node:crypto` occurrences in `dist/hook-probe.cjs` (`44,708 B`), `dist/cli.cjs` (`284,158 B`), and `src/state/state-dir.ts` (`8,767 B`).
- **Dual-Track Strict Validation (`agy 1.6.1`)**:
  - Track B `.marketplace-dist/` (`12` files, `527,353 B`): **`findings: []`**, `components.sidecars === 0`, `components.rules === 0`, `hooks === 1`, `mcpServers === 1`, `skills === 1`.
  - Track A installed `~/.gemini/config/plugins/antigravity-pulse`: **`findings: []`**, `components.sidecars === 1`, `components.rules === 0`, `hooks === 1`, `mcpServers === 1`, `skills === 1`, **12/12 SHA-256 parity matches** (all `7` bundles + `styles.css` + `4` manifests/skill).
  - Source repo root `.` (`agy plugin validate . --json`): `0` errors, `components.rules === 0`, **`2` warnings** (`AGENTS.md` expected dev-only warning + `plugin.json` ignored because `.antigravity-plugin/plugin.json` takes precedence in `agy 1.6.1` — recorded honestly as **`W4-F01`**, non-blocking).
- **Live CLI & Doctor**: `agy-pulse --version` → `antigravity-pulse v1.0.0`; `agy-pulse doctor --json` → `ok: true`, `version: "1.0.0"`, `5/5` checks `pass`.
- **Governance & Diagrams**: `node scripts/verify-context.mjs --strict-paths` → `PASS`; `agy-pele check . --strict-mermaid` → `28 diagram(s) across 35 file(s): 0 error(s), 0 warning(s)`.
- **Visual QA (`w4-vis` + `w4-vis-v2`)**: `0` console/page/HTTP/CSP errors across all `20` recorded checks; `scrollWidth === clientWidth` everywhere; `allTruncated: []` across all `7` `w4-vis-v2` re-tests; all measured contrasts pass WCAG AA (`5.70:1`–`10.78:1`); `7` key PNGs visually inspected via `read_file`.

---

## 2. Static, Dependency, Security & Workspace Hygiene Evidence

### 2.1 `package.json`, `.gitignore` & Tracked Bundle Status

| Check | Result | Verbatim Evidence |
| :--- | :---: | :--- |
| `package.json` `"version"` | PASS | `1.0.0` |
| Runtime `"dependencies"` | PASS | `null` (absent — zero runtime dependencies) |
| `"devDependencies"` `@modelcontextprotocol/ext-apps` | PASS | `2.2.0` (verified both `package.json` and `node_modules/@modelcontextprotocol/ext-apps/package.json`) |
| `package.json` `"files"` | PASS | `["plugin.json","hooks.json","mcp_config.json","README.md","LICENSE","THIRD_PARTY_NOTICES.md","assets/","bin/","dist/","sidecars/","skills/"]` (excludes `.antigravity-plugin/`, `.agents/`, `rules/`, `AGENTS.md`) |
| `.gitignore` ignores `.marketplace-dist/` | PASS | `.gitignore:18:.marketplace-dist/	.marketplace-dist/` |
| `.gitignore` ignores `.stitch/exports/` | PASS | `.gitignore:10:.stitch/exports/	.stitch/exports/` |
| `.gitignore` preserves `dist/` & `sidecars/pulse_cockpit/dist/` (`D-005`) | PASS | Verified absent from `.gitignore`; comment explicitly guards `D-005` |
| `git status --short` cleanliness | PASS | `32` modified tracked files + `13` untracked Wave 4 entries; zero `.stitch/`, `.marketplace-dist/`, or temp/scratch files listed |

### 2.2 Compiled Bundle Sizes, CSP/Security Hygiene & `node:crypto` Audit

| Bundle / Source | Bytes | Cap / Rule | SPDX MIT | `fetch(` | `new Function` | `eval(` | `<script src=` | Ext `http(s)://` | `node:crypto` |
| :--- | ---: | :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `dist/mcp-app-cockpit.html` | `147,898` | `< 256,000 B` (`57.8%`) | `true` | `0` | `0` | `0` | `0` | `0` (`[]`) | `0` |
| `dist/mcp-app-card.html` | `28,072` | `< 122,880 B` (`22.8%`) | `true` | `0` | `0` | `0` | `0` | `0` (`[]`) | `0` |
| `dist/hook-probe.cjs` | `44,708` | Zero `node:crypto` (`D-010`) | — | — | — | — | — | — | `0` |
| `dist/cli.cjs` | `284,158` | Zero `node:crypto` | — | — | — | — | — | — | `0` |
| `src/state/state-dir.ts` | `8,767` | Zero `node:crypto` | — | — | — | — | — | — | `0` |
| `dist/mcp.cjs` | `272,975` | Informational (`etag.ts`, `embed-card.ts`) | — | — | — | — | — | — | `2` |
| `sidecars/pulse_cockpit/dist/server.mjs` | `221,119` | Sidecar server (`v1.0.0`) | — | — | — | — | — | — | — |
| `sidecars/pulse_cockpit/dist/ui.js` | `158,224` | Sidecar browser IIFE | — | — | — | — | — | — | — |

Additional static security & CSS token checks executed directly against disk:

- `RAW_HEX_OUTSIDE_TOKENS` in `sidecars/pulse_cockpit/styles.css`: **`0`** (`[]`)
- `RAW_HEX_OUTSIDE_TOKENS` in `CARD_CSS` (`src/apps/mcp-card-entry.ts`): **`0`** (`[]`)
- Forbidden tokens across `dist/mcp-app-cockpit.html`, `dist/mcp-app-card.html`, `src/apps/mcp-card-entry.ts`, `src/apps/mcp-cockpit-entry.ts`, `src/ui/transport-mcp-app.ts`, `src/mcp/app-resources.ts`: `creditsUrl: false`, `creditsPath: false`, `byokRead: false`, `forbiddenRpc: false` for all 6 files.
- `scripts/build.mjs`: escapes `</style` and `</script` (`true`, `true`) and throws on `node:crypto` or external `http(s)://` URLs.
- `src/ui/state.ts`: `imports transport-sidecar: false`, `imports transport.ts: false`, `visibilitychange count: 4`, `visibilityState === 'hidden' count: 3`.
- CSS invariants (`sidecars/pulse_cockpit/styles.css`): `hasColorBgPrimary: true`, `hasImportantBg: true`, `hasOverflowClip: true`, `hasDrawerFlexAuto: true`, `hasViewSwitcher: true`, `hasAttachDiagBtn: true`, `hasUngroupedWebkitProgress: true`, `hasUngroupedMozProgress: true`.
- Host CSS variables in both compiled HTML bundles: `--color-background-primary: true`, `background: var(--pulse-bg) !important` (`true`).
- `skills/model-pulse/SKILL.md`: `7,379 B` (`< 18,000 B`), `has pulse_open_cockpit: true`, `has canonical URI: true`.
- `dist/mcp.cjs` `node:crypto` snippets (expected non-hook modules only): `src/core/etag.ts` and `src/mcp/embed-card.ts`.

### 2.3 MCP Tool Prefix Length Audit (`L-023`, 64-Char Ceiling)

| Tool Name | Chars | Track A (`mcp_antigravity-pulse_pulse_`, `28` ch) | Track B (`mcp_model-pulse_pulse_`, `22` ch) | Visibility |
| :--- | ---: | ---: | ---: | :--- |
| `pulse_status_card` | `17` | `45 <= 64` | `39 <= 64` | `["model", "app"]` |
| `pulse_open_cockpit` | `18` | `46 <= 64` | `40 <= 64` | `["model", "app"]` |
| `pulse_get_compute_budget` | `24` | `52 <= 64` | `46 <= 64` | `["model", "app"]` |
| `pulse_set_preference` | `20` | `48 <= 64` | `42 <= 64` | `["model", "app"]` |
| `pulse_app_poll_snapshot` | `23` | `51 <= 64` | `45 <= 64` | `["app"]` |
| `pulse_app_set_config` | `20` | `48 <= 64` | `42 <= 64` | `["app"]` |

### 2.4 `git diff --stat` & Wave 4 Write-Set Check

- Tracked modified files (`32` files, `+6,650 / -1,764`): `.gitignore`, `dist/{cli,hook-probe,mcp}.cjs`, `docs/plans/DECISION_LOG.md`, `package.json`, `package-lock.json`, `plugin.json`, `scripts/{build,install,preview-ui}.mjs`, `sidecars/pulse_cockpit/dist/{server.mjs,ui.js}`, `sidecars/pulse_cockpit/styles.css`, `skills/model-pulse/SKILL.md`, `src/cli/main.ts`, `src/mcp/server.ts`, `src/sidecar/server.ts`, `src/state/state-dir.ts`, `src/types/index.ts`, `src/ui/{fleet-view,hud-view,main,state}.ts`, `tests/contracts/manifest-contracts.test.ts`, `tests/e2e/{fleet-timeline,full-system}.test.ts`, `tests/unit/{cli-commands,mcp-protocol,mcp-tools,state-dir,timeline-fleet}.test.ts`.
- New untracked Wave 4 entries (`13`): `.antigravity-plugin/`, `dist/mcp-app-{card,cockpit}.html`, `scripts/pack-marketplace.mjs`, `src/apps/`, `src/mcp/app-resources.ts`, `src/types/mcp-app.ts`, `src/ui/{transport-mcp-app,transport-sidecar,transport}.ts`, `tests/contracts/marketplace-contracts.test.ts`, `tests/unit/{mcp-app-resources,mcp-app-transport}.test.ts`.
- Note on `.stitch/`: exists on disk strictly under gitignored `.stitch/exports/9409889379743133909/` (baseline + Wave 4 Stitch exports `Pulse_HUD_v2_cbe9096c`, `MCP_Inline_Card_440px_7f161a84`, decoded PNG/HTML envelopes), absent from `git status --short`.
- Note on 4 minimal out-of-plan `v1.0.0` version-lock files: recorded in **`W4-F03`**.

---

## 3. Typecheck, Build, Full Test Suite & Sequential Hook Benchmarks

- **`npm run typecheck`** (`tsc --noEmit`): **exit `0`**, `0` errors.
- **`npm test`** (`npm run build && node scripts/build-tests.mjs && node --test` parallel functional + sequential benchmark): **exit `0`** (`30` compiled test files in `.test-dist/`).
  - **Functional phase**: `tests 170 | suites 37 | pass 170 | fail 0 | cancelled 0 | skipped 0 | todo 0 | duration_ms 9657.79526`.
  - **Sequential calibrated hook benchmark phase**: `tests 2 | suites 1 | pass 2 | fail 0 | cancelled 0 | skipped 0 | todo 0 | duration_ms 2115.744019`.

Verbatim `[bench]` lines captured from this session:

```text
[bench] Metric 1 in-process JS (n=100): median=0.470ms p95=1.240ms max=4.086ms
[bench] Metric 2 OS fork+exec (n=10): bare_median=71.598ms probe_median=99.959ms paired_delta_median=21.101ms effective_cap=91.598ms p95=107.782ms max=107.782ms
[bench] Metric 2 THROTTLED_REGIME (bare=71.598ms > 60ms, scale=2.05x): ratio=1.396x normalized_delta=10.315ms
```

*(Metric 1 `median=0.470ms`, `p95=1.240ms <= 8.0ms`; Metric 2 triggered Wave 1 calibrated `THROTTLED_REGIME` because `bare_median=71.598ms > 60.0ms`, passing `ratio=1.396x <= 1.65`, `normalized_delta=10.315ms <= 20.0ms`, and `probe_median=99.959ms <= 400.0ms` — noted as `W4-F02` Info.)*

---

## 4. Dual-Track Packaging, Global Install, SHA-256 Parity & Governance Gates

### 4.1 Track B Marketplace (`npm run pack:marketplace` & `agy plugin validate .marketplace-dist --strict --json`)

```text
[pack:marketplace] Packed 12 files (527353 B) into .marketplace-dist/ (name=model-pulse, v1.0.0, prefix=mcp_model-pulse_pulse_, tools=6)
  - dist/mcp-app-cockpit.html: 147898 B (< 256000 B)
  - dist/mcp-app-card.html: 28072 B (< 122880 B)
  - agy --strict: 0 findings (sidecars=0, rules=0, hooks=1, mcpServers=1, skills=1)
```

```json
{
  "dir": ".marketplace-dist",
  "manifest": ".antigravity-plugin/plugin.json",
  "name": "model-pulse",
  "agentPluginsSpec": false,
  "components": {
    "agents": 0,
    "hooks": 1,
    "mcpServers": 1,
    "rules": 0,
    "sidecars": 0,
    "skills": 1,
    "themes": 0
  },
  "findings": []
}
```

- **Exact Track B file list (`12` files)**: `[".antigravity-plugin/plugin.json","LICENSE","README.md","THIRD_PARTY_NOTICES.md","assets/logo.svg","dist/hook-probe.cjs","dist/mcp-app-card.html","dist/mcp-app-cockpit.html","dist/mcp.cjs","hooks.json","mcp_config.json","skills/model-pulse/SKILL.md"]`.
- **Hard exclusions**: `sidecars=false`, `rules=false`, `AGENTS.md=false`, `.agents=false`, `plugin.json=false`, `bin=false`, `dist/cli.cjs=false`.
- **Permissions**: `dist/mcp.cjs` (`-rwxr-xr-x`); `hook-probe.cjs`, `mcp-app-card.html`, `mcp-app-cockpit.html` (`-rw-r--r--`).
- **SHA-256 parity**: `8/8` checked files (`dist/hook-probe.cjs`, `dist/mcp.cjs`, `dist/mcp-app-cockpit.html`, `dist/mcp-app-card.html`, `.antigravity-plugin/plugin.json`, `hooks.json`, `mcp_config.json`, `skills/model-pulse/SKILL.md`) = **MATCH**.

### 4.2 Repo Root (`agy plugin validate . --json`)

```json
{
  "dir": ".",
  "manifest": ".antigravity-plugin/plugin.json",
  "name": "model-pulse",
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
    },
    {
      "severity": "warning",
      "file": "plugin.json",
      "message": "ignored: .antigravity-plugin/plugin.json takes precedence"
    }
  ]
}
```

*(Zero errors, `components.rules === 0`, `2` warnings — see **`W4-F01`** in §6.)*

### 4.3 Track A Global Install, Exclusions, SHA-256 Parity, Strict Validation & Doctor

- `npm run install:global`: `[install] Installed 21 file(s) atomically to /home/springtian/.gemini/config/plugins/antigravity-pulse` + `[install] CLI linked at /home/springtian/.local/bin/agy-pulse`.
- **Track A Exclusions**: `.antigravity-plugin=false`, `.agents=false`, `rules=false`, `AGENTS.md=false`.
- **Installed bundle permissions**: `cli.cjs` (`-rwxr-xr-x`, `284,158 B`), `mcp.cjs` (`-rwxr-xr-x`, `272,975 B`), `hook-probe.cjs` (`-rw-r--r--`, `44,708 B`), `mcp-app-card.html` (`-rw-r--r--`, `28,072 B`), `mcp-app-cockpit.html` (`-rw-r--r--`, `147,898 B`).
- **Track A SHA-256 Parity (`0` mismatches across `12` files)**:
  - `dist/hook-probe.cjs` (`e924053deaf42240`) MATCH
  - `dist/mcp.cjs` (`4feae1ff53b2fef5`) MATCH
  - `dist/cli.cjs` (`936df93cb2e7a299`) MATCH
  - `dist/mcp-app-cockpit.html` (`27ffa41734c2e920`) MATCH
  - `dist/mcp-app-card.html` (`b792ed7b30c9036e`) MATCH
  - `sidecars/pulse_cockpit/dist/server.mjs` (`eb319f0e5766dc85`) MATCH
  - `sidecars/pulse_cockpit/dist/ui.js` (`3728ab5b3a001eed`) MATCH
  - `sidecars/pulse_cockpit/styles.css` (`ae92bddcf7840bae`) MATCH
  - `plugin.json` (`aa4cdc63aef6c7da`) MATCH
  - `hooks.json` (`5ce85726b6335f4a`) MATCH
  - `mcp_config.json` (`8df04942555a1dc9`) MATCH
  - `skills/model-pulse/SKILL.md` (`06661656d8067ff2`) MATCH
- **`agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json`**:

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

- **`agy-pulse --version`**: `antigravity-pulse v1.0.0`
- **`agy-pulse doctor --json`**: `ok: true`, `version: "1.0.0"`, `5/5` checks `pass` (`runtime`: `Node.js v24.21.0`, `state_dir`: `/home/springtian/.gemini/antigravity/plugin_data/antigravity-pulse`, `host_ls`: `localhost:39401`, `plugin_install`: `11 core files present, zero rules/`, `launcher_link`: `/home/springtian/.local/bin/agy-pulse`).

### 4.4 Context Governance & Strict Mermaid 12.1

```text
[verify-context] PASS — AGENTS.md=7428B | rules=1 (alwaysOn=14983B) | skills=1 (+1 plugin) | links=42 | paths=73 on-disk, 0 planned
---
Checked 28 diagram(s) across 35 file(s): 0 error(s), 0 warning(s).
```

---

## 5. Multi-Viewport Light/Dark Visual QA Inspection (`w4-vis` & `w4-vis-v2`)

### 5.1 JSON Metrics Summary

Inspected `/home/springtian/.gemini/antigravity/brain/cf2fb9fb-b4bc-4393-b2d7-451d7fdd2c31/scratch/w4-vis/qa-metrics-w4.json` (`20` checks) and `w4-vis-v2/qa-metrics-w4-v2.json` (`7` re-test checks):

- **Errors (`w4-vis` 20/20 & `w4-vis-v2` 7/7)**: `console: []`, `page: []`, `http: []`, `csp: []` on **every** surface/viewport/polarity (`favicon4184: 204`).
- **Overflow & Truncation**: `overflowXOk: true` & `overflowYOk: true` across all checks (`scrollWidth === clientWidth`, `rightOverflows: []` / `rightOvf: 0`). In `w4-vis-v2`, `allTruncated: []` across all `7` re-tested views (fixing the minor hero/badge/title/project truncations seen in `w4-vis` pass 1 via `heroInfo.flexWrap: "wrap"`, `fleetCols: "304px 300px"` at `640px`).
- **Contrast (WCAG AA `>= 4.5:1`)**: `.pulse-node-kind` = `5.75:1` (L) / `5.70:1` (D); `[data-action="attach-diagnostics"]` = `6.37:1`–`7.08:1` (L) / `6.54:1`–`9.39:1` (D); `.pulse-billing-badge` = `6.69:1` (L) / `7.35:1` (D); active sort toggle = `7.40:1` (L) / `8.35:1` (D); `card.html` `.pill` = `6.05:1`–`7.81:1` (L) / `8.35:1`–`10.78:1` (D).
- **SEP-1865 Mock Host Protocol Assertions**:
  - `W4-V3-cockpit-360-light` (`w4-vis` & `w4-vis-v2`): `initialized: true`, `maxInFlight: 1`, `etagHits: 1`, `themeChanges: 2` (`dark -> rgb(16,15,15)`, `light -> rgb(255,252,240)`), click recorded `ui/update-model-context` (`[verifier] Model Pulse 诊断 · verifier (99999999) · 阶段=ERROR_OR_QUOTA · 请求=Gemini 4 Carbon (High) -> 实返=Gemini Helium (Medium) (fallback) · 重试=2 · CTX=15% · Cache=92% · 5h余量=84.3%`).
  - `W4-V4-cockpit-640-light` / `dark` (`w4-vis`): `initialized: true`, `maxInFlight: 1` (L) / `2` (D) (`<= 2`), `etagHits: 3` (L) / `1` (D), `setConfigCalls: [{"inlineStampMode":"every-turn"}]` (immediate persistence, zero teardown reliance).
  - `W4-V5-cockpit-1024-light` / `dark` (`fleet`, `workspace-team`): `creditsLinks: 0`, `hasConsumerCountdown: false`, `Shadow USD` sort active (`ariaPressed: "true"`), view switcher visible (`sw: 79, cw: 79`).
  - `W4-V6-card-360-light-byok` (`w4-vis-v2`): `bodyScrollHeight` / `sizeChanges` height `429` (`scrollHeight: 820`, zero internal scrollbars), `hasByok: true`, `hasNoFallback: true`, `creditsLinks: 0`, `hasConsumerCountdown: false`, click recorded `ui/update-model-context` ending with `计费=BYOK Gemini API Key`.
  - `W4-V7-card-{640,1024}-{light,dark}-ws` (`w4-vis`): `bodyScrollHeight: 387`, `creditsLinks: 0`, `hasConsumerCountdown: false`, `allTruncated: []`.

### 5.2 Visual Spot-Check via `read_file` (7 PNGs Inspected)

| PNG | Direct Visual Assessment |
| :--- | :--- |
| `w4-vis-v2/w4-v2-v1-hud-360-light-dense.png` | Crisp Flexoki Warm Paper Light (`#fffcf0`), hero wraps cleanly (`Auto ➔ Gemini 4 Argon (Medium)` + `MEDIUM` + `⚠ Argon Sunset`), zero horizontal clipping, zero `[+ 附加诊断]` button (Track A Sidecar mode). |
| `w4-vis-v2/w4-v2-v2-fleet-640-light-finops.png` | Clean 2-column grid (`304px 300px`), `antigravity-pulse` / `nebula-compiler` cards unclipped, `ΔQuota%` / `Shadow USD` sort toggle legible, bottom summary strip crisp. |
| `w4-vis-v2/w4-v2-v3-cockpit-360-light-dense.png` | `HUD` / `Fleet` view switcher fits `360px` header cleanly; `[+ 附加诊断]` alert pill renders cleanly on `verifier` (`ERROR_OR_QUOTA` / `Retried ×2`) with zero overlap; Flexoki Light host variables active. |
| `w4-vis-v2/w4-v2-v3-cockpit-360-dark-dense.png` | Identical layout symmetry on Flexoki Obsidian Dark (`#100f0f`); crisp pill borders and readable `*-ink` contrast across all cards and `[+ 附加诊断]`. |
| `w4-vis-v2/w4-v2-v6-card-360-light-byok.png` | Clean non-scrolling inline card (`429px` tall inside `360×820`), `BYOK` badge + full no-fallback/no-Claude notice banner wrapped cleanly, 5 crisp 2-tier rows (`L-019` `.pill` ellipsis), `[+ 附加诊断]` on `verifier`, 2-cell fuel strip (`API Key: 无计划回退` / `Tree Tokens: 902k tok`), zero consumer countdowns. |
| `w4-vis/w4-v5-cockpit-1024-light-fleet-ws.png` | Clean wide 2-column `global` Fleet cockpit; `Teams` badges (`Teams Gemini Teams Quota（共享配额）`), `HUD`/`Fleet` switcher, `Shadow USD` sort active, zero consumer countdowns or credits links. *(Minor fixture note `W4-F05`: `#4` burner label `Argon (Medium)` & estimated-pricing footnote.)* |
| `w4-vis/w4-v7-card-1024-dark-ws.png` | Crisp Dark inline `Teams` card (`387px` tall), 5 full-width 2-tier rows, 2-cell fuel strip (`Teams Pool: 共享配额` / `Tree Tokens: 744k tok`), zero countdowns/credits links, zero clipping. |

---

## 6. `RTM-47`–`RTM-54` Requirements Traceability Checklist

| RTM | Requirement Summary | Status | Verified Evidence |
| :--- | :--- | :---: | :--- |
| **`RTM-47`** | `PulseTransportAdapter` shares single view core across `sidecar-http` & `mcp-app-bridge`; `ext-apps@2.2.0` devDep; SEP-1865 theme vars | **PASS** *(Option A)* | `src/types/mcp-app.ts`, `src/ui/{transport,transport-sidecar,transport-mcp-app}.ts`, `src/ui/state.ts` (zero `transport-sidecar` import); `package.json` zero runtime deps + `ext-apps@2.2.0` exact devDep (Zod wire-conformance tested in `tests/unit/mcp-app-transport.test.ts`); `D-015` Option A Addendum recorded. |
| **`RTM-48`** | Git-tracked `dist/mcp-app-cockpit.html` (`< 250 KiB`) & `dist/mcp-app-card.html` (`< 120 KiB`, `scrollable: false`), `default-src 'none'`, zero external URLs | **PASS** | `147,898 B` & `28,072 B`; SPDX headers, `0` `fetch(`/eval/`new Function`/`<script src=`/external URLs; `src/mcp/app-resources.ts` sets `scrollable: false` + empty `connectDomains`/`resourceDomains`; `tests/unit/mcp-app-resources.test.ts` PASS. |
| **`RTM-49`** | `pulse_open_cockpit` (optional args, `aux_pane` `hideFloatingComposer: true` + `global`, `< 1 MiB` truncation), `pulse_status_card` `<agent-embed>` fallback, click-only `updateModelContext` pill | **PASS** | `src/mcp/server.ts` (`handlePulseOpenCockpit` + `truncateCockpitPayload` `< 1 MiB - 16 KiB`; `handlePulseStatusCard` branches on `resolveClientSupportsUi(context)`); `src/ui/hud-view.ts` & `src/apps/mcp-card-entry.ts` click-only `[+ 附加诊断]` (`<= 580–599` chars); `w4-vis-v2` mock capture PASS. |
| **`RTM-50`** | App-Only `pulse_app_poll_snapshot` (`34B` ETag, concurrency `<= 2`) & `pulse_app_set_config` (immediate persist) declare `_meta.ui.visibility: ["app"]` | **PASS** | `src/mcp/server.ts` lines 300–360 (`visibility: ['app']`), `src/ui/transport-mcp-app.ts` FIFO semaphore capped at `MCP_APP_MAX_CLIENT_CONCURRENCY = 2`, immediate `tools/call`; `tests/unit/mcp-protocol.test.ts`, `tests/unit/mcp-tools.test.ts`, `tests/e2e/full-system.test.ts` PASS. |
| **`RTM-51`** | Hybrid `Bus-First <= 2500ms` + On-Demand `ReadOnlyLsClient` (`1500ms`, `L-004`, `L-035`) + `$PULSE_STATE_DIR` fallback (`antigravity-pulse` → `model-pulse`) | **PASS** | `src/mcp/server.ts` (`BUS_FRESH_MS = 2500`, `LS_RPC_TIMEOUT_MS = 1500`, `isRunningSummary` guard, post-meta `detectBillingRegime` `L-035`); `src/state/state-dir.ts` (`0` `node:crypto`, legacy `antigravity-pulse` precedence before `model-pulse`); `mcp-tools.test.ts` & `state-dir.test.ts` PASS. |
| **`RTM-52`** | `.antigravity-plugin/plugin.json` (`model-pulse` / `Model Pulse`), `scripts/pack-marketplace.mjs`, `.marketplace-dist/` gitignored, Track A `plugin.json` preserved | **PASS** | `.antigravity-plugin/plugin.json` & root `plugin.json` (`$schema`, `MIT`, `keywords`, `v1.0.0`); `scripts/pack-marketplace.mjs` allowlist + hard exclusions; `.gitignore:18:.marketplace-dist/`; `tests/contracts/marketplace-contracts.test.ts` PASS. |
| **`RTM-53`** | Visual QA across Track A Sidecar & Track B MCP Apps (`360×820`, `640×520`, `1024×820`, Light/Dark); `DESIGN.md` synced in `V2-DOC-1` | **PASS** *(QA complete; `DESIGN.md` -> `V2-DOC-1`)* | `w4-vis` (`20` checks) + `w4-vis-v2` (`7` checks) + `7` PNGs visually verified (`0` errors, `>= 5.70:1` contrast, `scrollable: false`). Note: `card.html` `440×520` viewport & `DESIGN.md` sync noted for `V2-DOC-1` / `V2-FINAL-QA` (`W4-F05`). |
| **`RTM-54`** | Dual-track `--strict` pass (`Track A` installed `findings: []`, `Track B` `.marketplace-dist` `findings: []`, repo root `0` errors / `rules === 0`) | **PASS with `W4-F01` Note** | Installed Track A: `findings: []`, `sidecars: 1`, `rules: 0`. `.marketplace-dist`: `findings: []`, `sidecars: 0`, `rules: 0`. Repo root `.`: `0` errors, `rules: 0`, **`2` warnings** (`AGENTS.md` + `plugin.json` shadowed by `.antigravity-plugin/plugin.json`). |

*(Note: `RTM-55` belongs to post-Wave 4 `V2-DOC-1`; `RTM-56` regression guard is satisfied by `170/170` functional + `2/2` benchmark passes including `contracts/readonly-guard` AST + runtime spies.)*

---

## 7. Findings & Remediation / Closeout Actions

**Severity Summary**: `0 Critical` · `0 High` · `0 Medium` · **`4 Low`** · **`2 Info`**

1. **`[LOW] W4-F01` — Repo-root `agy plugin validate . --json` emits `2` warnings instead of `1` (`plugin.json` precedence)**
   - **Observed**: Under `agy 1.6.1`, because both root `plugin.json` (Track A) and `.antigravity-plugin/plugin.json` (Track B) reside in the repo root (per Blueprint §2.1 & Wave 4 Plan §4.4.B), `agy plugin validate . --json` selects `.antigravity-plugin/plugin.json` (`name: "model-pulse"`, `sidecars: 1`) and emits a second warning: `"file": "plugin.json", "message": "ignored: .antigravity-plugin/plugin.json takes precedence"`.
   - **Impact**: Non-blocking for distributed bundles — both installed Track A and `.marketplace-dist/` Track B pass `--strict --json` with **`"findings": []`**. Affects only direct repo-root validation / direct-from-repo loading expectations written in `L-008`, `AGENTS.md`, and `RTM-54`.
   - **Remediation (`V2-DOC-1` / Orchestrator)**: Record this exact `agy 1.6.1` dual-manifest behavior in `LESSONS_LEARNED.md` (and update `AGENTS.md` / `RTM-54` expectation to note 2 warnings on repo root when dual manifests coexist). Optional long-term alternative: relocate the Track B manifest template under `scripts/templates/marketplace-plugin.json` and copy it into `.marketplace-dist/.antigravity-plugin/plugin.json` during `pack-marketplace.mjs` if 1-warning repo-root validation is desired.

2. **`[LOW] W4-F03` — Out-of-plan `v1.0.0` version-lock edits & Option A transport split traceability**
   - **Observed**: `src/ui/transport-mcp-app.ts`, `src/ui/transport-sidecar.ts`, and `tests/unit/mcp-app-transport.test.ts` are authorized by `D-015` Option A Addendum. Additionally, `4` files outside original `WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md` §3.1 were minimally updated to `v1.0.0`: `scripts/preview-ui.mjs` (1 line), `tests/e2e/fleet-timeline.test.ts` (2 assertions), `tests/unit/cli-commands.test.ts` (`REQUIRED_PLUGIN_REL_PATHS` + 1 assertion), and `tests/unit/timeline-fleet.test.ts` (1 assertion).
   - **Remediation (Wave 4 Closeout)**: Append a concise lock-table addendum note (matching Wave 2 `W2-F03`) in `DECISION_LOG.md` or Wave 4 closeout commit message.

3. **`[LOW] W4-F04` — `DECISION_LOG.md` `D-015` bundle size ledger still shows `PENDING` placeholders**
   - **Observed**: Line 284 of `docs/plans/DECISION_LOG.md` still reads `dist/hook-probe.cjs: PENDING` ... `sidecars/pulse_cockpit/dist/ui.js: PENDING`.
   - **Remediation (Wave 4 Closeout, Orchestrator)**: Replace placeholders with the verified byte counts from §2.2 before committing Wave 4 (`44,708 B` / `272,975 B` / `284,158 B` / `147,898 B` / `28,072 B` / `221,119 B` / `158,224 B`), and update `01_V2_MASTER_UPGRADE_BLUEPRINT.md` §6 and `WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md` results ledger.

4. **`[LOW] W4-F05` — Minor preview fixture label & `440×520` `card.html` viewport follow-up**
   - **Observed**: In `w4-v5-cockpit-1024-light-fleet-ws.png`, Top 5 Burner `#4` (`Enterprise Telemetry Pipeline`) retains the Wave 3 `W3-F01` preview fixture string `Argon (Medium)`, and the footnote `* Claude / 3P 按公开列表估算，非实际账单` displays while no Claude burner appears in that card. Also, `card.html` was visually tested at `360×820`, `640×520`, and `1024×820` (`bodyScrollHeight: 387–429px`), not at `440×520` literally named in `RTM-53`.
   - **Remediation (`V2-DOC-1` / `V2-FINAL-QA`)**: Optionally clean up the `scripts/preview-ui.mjs` label (`W3-F01`) and add a `440×520` `card.html` screenshot in `V2-FINAL-QA`.

5. **`[INFO] W4-F02` — Hook benchmark Metric 2 executed in `THROTTLED_REGIME`**
   - **Observed**: `bare_median=71.598ms > 60.0ms` (`scale=2.05x`), `probe_median=99.959ms`, `paired_delta_median=21.101ms`, `ratio=1.396x <= 1.65`, `normalized_delta=10.315ms <= 20.0ms` (`2/2` pass under `D-010` + Wave 1 Benchmark Calibration Addendum; `0` `node:crypto` in `dist/hook-probe.cjs`).

6. **`[INFO] W4-F06` — `THIRD_PARTY_NOTICES.md` re-pack & `transport-mcp-app.ts` font-style injection note**
   - **Observed**: Per Wave 4 Plan §3.1, `V2-DOC-1` must add the `@modelcontextprotocol/ext-apps@2.2.0` license notice to `THIRD_PARTY_NOTICES.md` and re-run `npm run pack:marketplace` before publish. Separately, `src/ui/transport-mcp-app.ts` lines 196–207 assign `ctx.styles?.css?.fonts` to a `<style>` element's `textContent`; this is acceptable under `shouldAcceptEvent` (`ev.source === win.parent`) and `default-src 'none'`.

---

## 8. Final Independent Verdict

Wave 4 (`v1.0.0`) fulfills `RTM-47`–`RTM-54` with zero Critical/High/Medium defects, zero runtime dependencies, lean `default-src 'none'` MCP App bundles (`147,898 B` & `28,072 B`), zero `node:crypto` on hot paths, `170/170` functional tests + `2/2` calibrated benchmarks passing, clean Track A & Track B `--strict` validations (`"findings": []`), `12/12` Track A SHA-256 parity, passing `verify-context` and Mermaid 12.1 gates, healthy `agy-pulse doctor --json` (`5/5` pass), and verified Light/Dark visual captures across all surfaces.

**`VERDICT: APPROVED`**
