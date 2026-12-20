# AGENTS.md — Antigravity Pulse Workspace Control Tower

> **Project**: `antigravity-pulse` (Display Name: **Model Pulse** · Marketplace ID: `model-pulse` · CLI: **`agy-pulse`** · **`v1.0.0`**)  
> **Scope**: Repository contributor & agent governance ONLY (never shipped in Track A or Track B bundles; see `D-007`).

## 1. Mission & Product Scope (`v1.0.0`)

`antigravity-pulse` is a **100% local (`127.0.0.1`), zero-`app.asar`-tampering, read-only** active model indicator, multi-agent topology HUD, billing/FinOps observer, and quota telemetry plugin + CLI for **Google Antigravity 2.0** (Linux & Windows). Six surfaces share a `$PULSE_STATE_DIR` atomic state bus (`D-003`/`D-011`):
1. **Inline Turn Stamp** (`hooks.json` -> `dist/hook-probe.cjs`): OpenSSL-free (`D-010`) zero-token `metadata.user_markdown` (`systemMessage: ""`, `smart` + handoff dedup per `D-013`).
2. **Pulse HUD (`/hud`)**: Track A `AUX_PANE` sidecar view with 7-state phase attribution, `Requested -> Served` trust, `PLAN⇄EXEC` relay, 5-state adaptive billing, FinOps summary, and `Timeline` flame axis.
3. **Pulse Fleet (`/fleet`)**: Track A `SIDEBAR` view in the same single-process sidecar (`D-002`) for cross-project cascades and Top 5 burners (`ΔQuota%` / `Shadow USD`).
4. **SEP-1865 MCP Apps (`ui://`)**: Single-file HTML bundles `dist/mcp-app-cockpit.html` (`< 256 KB`) and `dist/mcp-app-card.html` (`< 122.88 KB`, `scrollable: false`) shared across Track A & Track B (`D-015`).
5. **MCP Server (`dist/mcp.cjs`)**: Dual-framing server exposing **6 tools** via `"pulse"` key (`L-023`/`D-012`) — 4 `["model","app"]` (`pulse_status_card`, `pulse_open_cockpit` [omits dup entrypoints on Track A, `D-016`], `pulse_get_compute_budget`, `pulse_set_preference`) + 2 app-only `["app"]` (`pulse_app_poll_snapshot`, `pulse_app_set_config`).
6. **CLI (`dist/cli.cjs`)**: `agy-pulse status | top | statusline | report | config | doctor` (`D-013`/`D-014`).

## 2. Canonical Single-Source Documents (Read Before Coding)

| Document | Role |
| :--- | :--- |
| [PRODUCT_DESIGN.md](docs/PRODUCT_DESIGN.md) & [DESIGN.md](DESIGN.md) | Canonical PRD, JTBD, UX specs, Flexoki Light/Dark tokens (`D-008`), host boundaries |
| [00_MASTER_IMPLEMENTATION_BLUEPRINT.md](docs/plans/00_MASTER_IMPLEMENTATION_BLUEPRINT.md) | Stage 0–3 DAG, directory tree (§2), `src/types/telemetry.ts` & bus schemas (§3), RTM-01–28 (§5), ledger (§6) |
| [01_V2_MASTER_UPGRADE_BLUEPRINT.md](docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md) | `v0.1.1`–`v1.0.0` 4-wave DAG, dual-track matrix, `D-012`–`D-015`, `RTM-29`–`RTM-56` & lock table |
| [DECISION_LOG.md](docs/plans/DECISION_LOG.md) | Append-only decisions (`D-001`–`D-016` active); log `[CONTRACT_CHANGE_REQUEST]` trade-offs here |
| [LESSONS_LEARNED.md](docs/plans/LESSONS_LEARNED.md) | Mandatory pre-read empirical pitfall ledger (`L-001`–`L-046`) |
| [WAVE_1_MODEL_QUOTA_PLAN.md](docs/plans/WAVE_1_MODEL_QUOTA_PLAN.md), [WAVE_2_CLI_ORCHESTRATOR_PLAN.md](docs/plans/WAVE_2_CLI_ORCHESTRATOR_PLAN.md), [WAVE_3_BILLING_FINOPS_PLAN.md](docs/plans/WAVE_3_BILLING_FINOPS_PLAN.md), [WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md](docs/plans/WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md) | Wave 1–4 specs: Model/Quota & `L-023` (W1), CLI/Orchestrator (W2), Billing/FinOps (W3), MCP Apps/Marketplace (W4) |
| [ecosystem-analysis-and-proposals.md](docs/roadmap/ecosystem-analysis-and-proposals.md) & [architecture-v2-upgrade-design.md](docs/roadmap/architecture-v2-upgrade-design.md) | Upstream `docs/roadmap/` RFCs: 2026-12 ecosystem drift, `P0.1`–`P2.7` & v2 architecture design |
| [STAGE_0_AUDIT.md](docs/plans/STAGE_0_AUDIT.md) – [FINAL_ACCEPTANCE_AUDIT_REPORT.md](docs/plans/FINAL_ACCEPTANCE_AUDIT_REPORT.md) | Stage 0–3 & v0.1.0 final audits (`5ca47d4`, `bbf1a68`, `71a621f`, `4064b48`, `99fbaa3`) |
| [V2_WAVE_1_AUDIT.md](docs/plans/V2_WAVE_1_AUDIT.md) – [V2_WAVE_4_AUDIT.md](docs/plans/V2_WAVE_4_AUDIT.md) | Wave 1–4 independent audits (`e144b9a`, `0b34f9c`, `9c60b97`, `cb40370` — all `APPROVED`) |
| [architecture.md](docs/developer-guide/architecture.md) & [contributing.md](docs/developer-guide/contributing.md) | Shipped `src/` architecture, dual-track pipeline, build/test/Mermaid/PR gates |

## 3. Repository & Dual-Track Distribution Boundary Map

- **Workspace-Only Governance (NEVER shipped in Track A or B)**:
  - `AGENTS.md` — L1 repo router (this file, `< 9,000 B`, no YAML frontmatter).
  - [architecture-and-guardrails.md](.agents/rules/architecture-and-guardrails.md) — L2 `always_on` guardrails, primitives map, `D-001`–`D-016` & `L-001`–`L-046` (`< 9,000 B`).
  - [SKILL.md](.agents/skills/pulse-dev-workflow/SKILL.md) — L3 contributor build/test/release SOP (`pulse-dev-workflow`, `< 18,000 B`).
  - [verify-context.mjs](scripts/verify-context.mjs) — Zero-dep ESM budget, frontmatter, `.gitignore` & strict path/link verifier.
- **Track A — Full Git Sidecar Edition (`antigravity-pulse`, [package.json](package.json) `"files"` & `scripts/install.mjs`)**:
  - Manifests & launchers: [plugin.json](plugin.json), `hooks.json`, `mcp_config.json`, `sidecars/pulse_cockpit/sidecar.json`, `assets/logo.svg`, `bin/agy-pulse`, `bin/agy-pulse.cmd`, `bin/agy-pulse.ps1`, `LICENSE`, `THIRD_PARTY_NOTICES.md`.
  - **7 git-tracked bundles (`D-005`)**: `dist/hook-probe.cjs`, `dist/mcp.cjs`, `dist/cli.cjs`, `dist/mcp-app-cockpit.html`, `dist/mcp-app-card.html`, `sidecars/pulse_cockpit/dist/server.mjs`, `sidecars/pulse_cockpit/dist/ui.js`.
  - On-demand user skill ONLY (`D-007`): `skills/model-pulse/SKILL.md`.
- **Track B — Marketplace MCP Apps Edition (`model-pulse`, `scripts/pack-marketplace.mjs` -> `.marketplace-dist/`, gitignored)**:
  - Manifest: `.antigravity-plugin/plugin.json` (`name: "model-pulse"`); ships `hooks.json`, `mcp_config.json`, `skills/model-pulse/SKILL.md`, `assets/logo.svg`, `dist/hook-probe.cjs`, `dist/mcp.cjs`, `dist/mcp-app-cockpit.html`, `dist/mcp-app-card.html`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `README.md` (**NO** `sidecars/`, `AGENTS.md`, `.agents/`, or `rules/`).
- **Source & Test Truth**: `src/` and `tests/` (`unit/`, `contracts/`, `benchmarks/`, `e2e/` via `node:test`). Never create `.agent/`, `CLAUDE.md`, or a plugin-root `rules/` directory.

## 4. Executable Commands & Verification Gates

```bash
npm run typecheck                                                   # tsc --noEmit (0 errors)
npm run build                                                       # 7 zero-dep SPDX MIT bundles (dist/* + sidecars/*/dist/*)
npm test                                                            # 170 functional (parallel) + 2 sequential benchmarks (D-009/D-010)
node scripts/verify-context.mjs --strict-paths                      # Budgets, frontmatter, D-005/D-007, links, 0 planned paths
agy-pele check . --strict-mermaid                                   # Mermaid 12.1 strict check (0 errors, 0 warnings)
agy plugin validate . --json                                        # 0 errors, rules=0; 2 expected warns on agy 1.6.1 (L-008/L-043)
npm run pack:marketplace                                            # Stage Track B .marketplace-dist/ (12 files) + --strict
agy plugin validate .marketplace-dist --strict --json               # Track B: findings: [], sidecars: 0, rules: 0
npm run install:global                                              # Inode-safe Track A install (D-006)
agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json  # Track A: findings: [], sidecars: 1, rules: 0
agy-pulse doctor                                                    # Live CLI diagnostics on PATH (v1.0.0)
```

## 5. Non-Negotiable Architectural Invariants

1. **Zero-Token Plugin Hygiene (`D-007`/`D-015`)**: NEVER add a root `rules/` directory or ship `AGENTS.md` / `.agents/`. Keep `pulse_app_poll_snapshot` & `pulse_app_set_config` on `_meta.ui.visibility: ["app"]`.
2. **Git-Tracked Zero-Dep Bundles (`D-005`)**: NEVER add `dist/` or `sidecars/pulse_cockpit/dist/` to [.gitignore](.gitignore). Keep `package.json` `"dependencies"` empty (`@modelcontextprotocol/ext-apps` `2.2.0` stays devDep-only, `L-041`).
3. **Canonical Sidecar URI (`D-002`)**: Always link to `sidecar://antigravity-pulse/pulse_cockpit/hud` (never `pulse_hud`).
4. **Frozen Cross-Module Contracts**: Never unilaterally edit `src/types/telemetry.ts`, `src/types/mcp-app.ts`, `$PULSE_STATE_DIR` schemas, or wire contracts without `[CONTRACT_CHANGE_REQUEST]` in [DECISION_LOG.md](docs/plans/DECISION_LOG.md).
5. **Anti-Bloat Rules**: Keep `AGENTS.md` and every `.agents/rules/*.md` strictly `< 9,000 B` (`always_on` combined `< 18,000 B`). Never use `@[label](path)` inlining syntax.
