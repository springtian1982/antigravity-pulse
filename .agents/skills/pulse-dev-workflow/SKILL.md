---
name: pulse-dev-workflow
description: >-
  End-to-end contributor and agent development SOP for antigravity-pulse:
  ledger pre-read, typecheck/build/test, context governance check, strict
  Mermaid validation, dual-track Antigravity plugin validation, and global install smoke test.
---

# Antigravity Pulse — Developer & Agent Workflow SOP (`v1.0.0`)

Follow this 6-step workflow for every implementation, refactoring, or documentation task in `antigravity-pulse` (Display Name: **Model Pulse** · Track A: `antigravity-pulse` · Track B Marketplace: `model-pulse`).

## Step 1: Mandatory Pre-Read & Contract Check

1. Read [00_MASTER_IMPLEMENTATION_BLUEPRINT.md](../../../docs/plans/00_MASTER_IMPLEMENTATION_BLUEPRINT.md), [01_V2_MASTER_UPGRADE_BLUEPRINT.md](../../../docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md), [DECISION_LOG.md](../../../docs/plans/DECISION_LOG.md) (`D-001`–`D-015` active), and [LESSONS_LEARNED.md](../../../docs/plans/LESSONS_LEARNED.md) (`L-001`–`L-045`).
2. Read the relevant stage/wave plan (`docs/plans/STAGE_0_FOUNDATION_PLAN.md`–`docs/plans/STAGE_3_CLI_MCP_GOVERNANCE_PLAN.md` or [WAVE_1_MODEL_QUOTA_PLAN.md](../../../docs/plans/WAVE_1_MODEL_QUOTA_PLAN.md), [WAVE_2_CLI_ORCHESTRATOR_PLAN.md](../../../docs/plans/WAVE_2_CLI_ORCHESTRATOR_PLAN.md), [WAVE_3_BILLING_FINOPS_PLAN.md](../../../docs/plans/WAVE_3_BILLING_FINOPS_PLAN.md), [WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md](../../../docs/plans/WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md)) and audit record (`STAGE_0_AUDIT.md`–`FINAL_ACCEPTANCE_AUDIT_REPORT.md` or `V2_WAVE_1_AUDIT.md`–`V2_WAVE_4_AUDIT.md`), verifying your `OWNED_WRITE_PATHS` in the lock table.
3. Review [architecture-and-guardrails.md](../../rules/architecture-and-guardrails.md) (`D-001`–`D-015`, `L-001`–`L-045`, and all 5 Engineering Guardrails).
4. **Contract Freeze Rule**: Never modify `src/types/telemetry.ts`, `src/types/rpc.ts`, `src/types/mcp-app.ts`, or `$PULSE_STATE_DIR` JSON schemas unilaterally. Send `[CONTRACT_CHANGE_REQUEST]` and log a `D-NNN` entry in [DECISION_LOG.md](../../../docs/plans/DECISION_LOG.md) first.

## Step 2: Implement With Canonical Primitives & Pitfall Guards

- Reuse shared primitives (`src/types/telemetry.ts`, `src/types/mcp-app.ts`, `src/state/state-dir.ts`, `src/state/config-store.ts`, `src/rpc/ls-client.ts`, `src/core/formatters.ts`, `src/core/model-catalog.ts`, `src/core/orchestrator-detector.ts`, `src/core/billing-regime.ts`, `src/core/finops-calculator.ts`, `src/cli/snapshot-reader.ts`, `src/mcp/embed-card.ts`, `src/mcp/app-resources.ts`, `src/ui/transport-mcp-app.ts`) instead of inline duplicates.
- Maintain 100% read-only Language Server RPCs (`ReadOnlyLsClient` 5-method allowlist, `stepCount`-gated `GetCascadeTrajectoryGeneratorMetadata`, `RUNNING`-only `stepOffset` per `L-004`) and read-only SQLite access (`file:...?mode=ro`).
- Enforce hot-path, billing, bundler & `v1.0.0` MCP Apps hygiene:
  - Keep `src/state/state-dir.ts`, `dist/hook-probe.cjs`, and `dist/cli.cjs` free of `node:crypto` (`D-010` / `L-020`).
  - Gate CLI/hook/MCP entrypoints (`src/hook/hook-probe.ts`, `src/cli/main.ts`, `src/mcp/server.ts`) on both `require.main === module` and `require.main?.filename` regex (`L-013`).
  - Scrub ambient `ANTIGRAVITY_APP_DATA_DIR` / `ANTIGRAVITY_*` / `PLUGIN_DATA` / `PULSE_*` / `CLAUDE_PLUGIN_DATA` env vars in isolated child-process tests (`L-017` / `L-022`), use `codePointDisplayWidth` for CJK terminal alignment (`L-018`), and keep `skills/model-pulse/SKILL.md` locked to `ComputeBudgetAdvice` / `pulse_status_card` / `pulse_open_cockpit` keys (`L-021`).
  - Keep every `mcp_<plugin>_<server>_<tool>` name `<= 64` chars via the `"pulse"` server key (`L-023` / `D-012`: `28`ch Track A / `22`ch Track B), and NEVER put semicolon HTML entities (`&amp;`, `&lt;`, `&gt;`) inside Mermaid 12.1 `sequenceDiagram` messages — use plain text or Unicode (`L-024`).
  - Enforce `D-014` security/billing boundaries: never `readFileSync` `~/.config/antigravity/byok-secrets.json` (`existsSync`/`statSync` + boolean env only), and never render consumer `5h/Weekly` countdowns or `one.google.com/ai/credits` / `/credits` links for Workspace/PAYG regimes.
  - **`L-041` Zero-Dep Option A Bridge**: Keep `package.json` `"dependencies"` empty (`@modelcontextprotocol/ext-apps` `2.2.0` stays in `"devDependencies"` for type/Zod wire tests only) and maintain the dual MIT/Apache-2.0 attribution in [THIRD_PARTY_NOTICES.md](../../../THIRD_PARTY_NOTICES.md).
  - **`L-042` Sandboxed Iframe Visual QA**: Run Playwright checks on opaque-origin `<iframe sandbox>` views (`dist/mcp-app-cockpit.html`, `dist/mcp-app-card.html`) at `deviceScaleFactor: 1` and assert `window.innerWidth` / `window.innerHeight` explicitly.
  - **`L-044` Bus-First Fallback & Fixture Guards**: Backdate `live-snapshot.json` `updatedAt` by `> 2500ms` when testing On-Demand LS `1500ms` fallback, keep new `LoadedMcpTelemetry` fields optional, and compute/guard `etag` outside `buildFleetSnapshot()`.
  - **`L-045` Zero-Fetch HTML & Comment Hygiene**: Audit `dist/mcp-app-cockpit.html` (`< 256,000 B`) and `dist/mcp-app-card.html` (`< 122,880 B`) for zero external `http(s)://` URLs, zero `<script src=`, zero dynamic-code or network-fetch calls — and never embed literal forbidden token strings inside JSDoc comments of zero-dep/MCP-app files.
- Keep `AGENTS.md` and `.agents/` workspace-only (`D-007`); never create a plugin-root `rules/` folder.

## Step 3: Typecheck, Compile 7 Prebuilt Bundles & Run Sequential Benchmark Gate

Run from the repository root:

```bash
npm run typecheck && npm run build && npm test
! grep -q "node:crypto" dist/hook-probe.cjs
! grep -q "node:crypto" dist/cli.cjs
```

Verify that:
- Zero TypeScript errors exist (`tsc --noEmit`).
- `scripts/build.mjs` cleanly emits all **7 zero-dep bundles** with SPDX MIT headers:
  - `dist/hook-probe.cjs`, `dist/mcp.cjs`, `dist/cli.cjs`
  - `dist/mcp-app-cockpit.html` (`< 256,000 B`, `default-src 'none'`), `dist/mcp-app-card.html` (`< 122,880 B`, `scrollable: false`, `default-src 'none'`)
  - `sidecars/pulse_cockpit/dist/server.mjs` (`external: ['sidecar_sdk']`), `sidecars/pulse_cockpit/dist/ui.js`
- `npm test` passes all functional `node:test` suites (`unit/`, `contracts/`, `e2e/` — `170` tests across `37` suites) in parallel AND passes the isolated sequential benchmark phase (`tests/benchmarks/hook-latency.test.ts` — `2` tests per `D-009` & `D-010`: `in-process JS <= 8.0ms`, paired bare-V8 calibrated `pairedDelta <= 20.0ms`, `<= max(50ms, bareNode+20ms)`, `<= 100ms`, or `THROTTLED_REGIME` `bare > 60ms`: `ratio <= 1.65`, `normalized_delta <= 20ms`, `<= 400ms`) with zero skipped or weakened assertions.

## Step 4: Strict Context Governance, Mermaid 12.1 & Repo Plugin Validation

Run all three verification gates:

```bash
# 1. Context budgets (< 9,000 B L1/L2, < 18,000 B combined always-on), frontmatter, .gitignore (D-005),
#    zero legacy .agent/ or rules/ (D-007), 0 broken links, and 100% on-disk paths (0 planned)
node scripts/verify-context.mjs --strict-paths

# 2. Strict Mermaid 12.1 compatibility across all repository Markdown files (0 errors, 0 warnings)
agy-pele check . --strict-mermaid

# 3. Validate workspace root plugin layout (0 errors, components.rules === 0)
#    On agy 1.6.1, 2 expected warnings appear under dual-manifest coexistence:
#      (a) AGENTS.md "never loaded" (L-008/D-007)
#      (b) plugin.json ignored because .antigravity-plugin/plugin.json takes precedence (L-043)
agy plugin validate . --json
```

Confirm `0` errors and `components.rules === 0` (`D-007` zero-token plugin guarantee). Step 5 runs `--strict` against BOTH clean distributed outputs to assert `"findings": []`.

## Step 5: Dual-Track Packaging, Atomic Global Install & Strict Validation

Verify Track B Marketplace staging (`model-pulse`), Track A inode-preserving global install (`antigravity-pulse`, `D-006`), strict zero-finding validation on both tracks, and live CLI diagnostics:

```bash
# Track B — Marketplace MCP Apps edition (12 files -> gitignored .marketplace-dist/)
npm run pack:marketplace
agy plugin validate .marketplace-dist --strict --json

# Track A — Local Git Sidecar + MCP Apps edition
npm run install:global
agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json
agy-pulse doctor
```

Confirm:
- `.marketplace-dist/` passes `--strict --json` with `findings: []`, `components.sidecars === 0`, `components.rules === 0`, and excludes `sidecars/`, `AGENTS.md`, `.agents/`, and `rules/`.
- `~/.gemini/config/plugins/antigravity-pulse/` passes `--strict --json` with `findings: []`, `components.sidecars === 1`, `components.rules === 0`, and contains only distributed Track A artifacts (no `.antigravity-plugin/`, `.agents/`, `AGENTS.md`, or `rules/`).
- `agy-pulse doctor` reports `v1.0.0` healthy on `PATH`.
- **Re-pack Reminder (`L-041` / `W4-F06`)**: Whenever [THIRD_PARTY_NOTICES.md](../../../THIRD_PARTY_NOTICES.md), `README.md`, `LICENSE`, `skills/model-pulse/SKILL.md`, `mcp_config.json`, `hooks.json`, or any `dist/*` artifact changes, re-run `npm run pack:marketplace` before publishing Track B so `.marketplace-dist/` stays byte-for-byte fresh.

## Step 6: Ledger Closeout & Atomic Commit

1. Record any newly resolved architectural trade-offs in [DECISION_LOG.md](../../../docs/plans/DECISION_LOG.md) and any new host/SDK pitfalls in [LESSONS_LEARNED.md](../../../docs/plans/LESSONS_LEARNED.md).
2. Confirm [.gitignore](../../../.gitignore) ignores `.marketplace-dist/` (check with trailing slash `git check-ignore .marketplace-dist/` per `L-045`) and has NOT excluded `dist/` or `sidecars/pulse_cockpit/dist/` (`D-005`). Commit all 7 updated prebuilt bundles alongside source edits so fresh git clones remain ready to install immediately.
3. Re-read [contributing.md](../../../docs/developer-guide/contributing.md) when updating user-facing docs or PR artifacts.
