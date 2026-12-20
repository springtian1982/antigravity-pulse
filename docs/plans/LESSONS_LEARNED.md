# Antigravity Pulse — Engineering Lessons Learned (`LESSONS_LEARNED.md`)

> **Mandatory Pre-Read Protocol**: Every planning, implementation, and referee subagent working on `antigravity-pulse` MUST read this entire file **before** designing or editing code. Each lesson records a real empirically observed host or SDK pitfall using the format: **Symptom -> Root Cause -> Actionable Prevention Rule -> Verified By**.
> Append new entries (`L-011`, ...) immediately whenever any test failure, protocol quirk, or integration trap is discovered.

---

## `L-001`: Connect-RPC `usage.*` Int64 Token Fields Arrive as JSON Strings

- **Symptom**: Summing `usage.inputTokens + usage.outputTokens` or computing token ratios produces string concatenation (e.g., `"19353421"` instead of `19774`) or `NaN` in TypeScript/JavaScript arithmetic.
- **Root Cause**: Protobuf-to-JSON serialization in Antigravity `LanguageServerService` encodes 64-bit integer (`int64`) fields inside `GetCascadeTrajectoryGeneratorMetadata` (`usage.inputTokens`, `usage.outputTokens`, `usage.thinkingOutputTokens`, `usage.responseOutputTokens`, `usage.cacheReadTokens`) as **JSON strings** (e.g. `"19353"`), not JSON numbers, even if TypeScript callers type them loosely.
- **Actionable Prevention Rule**:
  1. Model raw wire `usage.*` fields in `src/types/rpc.ts` as `string | number | undefined`.
  2. Always coerce through a single helper `toIntToken(v: unknown): number => { const n = Number(v ?? 0); return Number.isFinite(n) && n >= 0 ? n : 0; }` immediately at the RPC normalization boundary.
- **Verified By**: Empirically verified host fact (`GetCascadeTrajectoryGeneratorMetadata` contract); Stage 1 unit tests (`tests/unit/core-metrics.test.ts`).

---

## `L-002`: Prompt Cache Hit Denominator Must Sum `inputTokens + cacheReadTokens`

- **Symptom**: Cache hit percentage exceeds `100%` (e.g., `850%`) or evaluates to `Infinity` / `NaN` on heavily cached turns.
- **Root Cause**: In `GetCascadeTrajectoryGeneratorMetadata.chatModel.usage`, `inputTokens` represents **uncached** prompt tokens ONLY, while `cacheReadTokens` represents **cached prefix** tokens. Dividing `cacheReadTokens / inputTokens` uses the wrong denominator and blows up whenever cached tokens exceed uncached tokens or `inputTokens === 0`.
- **Actionable Prevention Rule**:
  1. Compute total input prompt tokens as `totalIn = inputTokens + cacheReadTokens`.
  2. Compute `cacheHitPct = totalIn > 0 ? (cacheReadTokens / totalIn) * 100 : 0` via a single shared core helper. NEVER divide by `inputTokens` alone.
- **Verified By**: Empirically verified host fact (`GetCascadeTrajectoryGeneratorMetadata` cache semantics); Stage 1 unit tests (`inputTokens = 1000, cacheReadTokens = 9000 -> 90.0%`; `inputTokens = 0, cacheReadTokens = 5000 -> 100.0%`; `totalIn = 0 -> 0%`).

---

## `L-003`: `retryInfos.length === 1` Is the Normal Non-Retried Baseline

- **Symptom**: Every normal healthy LLM turn shows a false-positive `⚠ Retried ×1` warning badge and floods `smart` inline turn stamps on every turn.
- **Root Cause**: In `GetCascadeTrajectoryGeneratorMetadata.chatModel`, a standard single-attempt invocation without any backoff or retry already contains **1 entry** in `retryInfos` (`retryInfos.length === 1`). Only when `retryInfos.length > 1` did an actual retry occur.
- **Actionable Prevention Rule**:
  1. Always calculate actual retry count as `const retryCount = Math.max(0, (retryInfos?.length ?? 0) - 1)`.
  2. Detect whether a retry occurred strictly with `(retryInfos?.length ?? 0) > 1` (`retryCount > 0`), never `retryInfos.length > 0`.
- **Verified By**: Empirically verified host fact (`retryInfos` baseline); Stage 1 retry unit tests (`length = 0 -> 0`, `length = 1 -> 0 / no alert`, `length = 3 -> 2 retries / alert`).

---

## `L-004`: `GetCascadeTrajectorySteps` Ignores `startIndex`/`endIndex` — Must Use `stepOffset`

- **Symptom**: Calling `GetCascadeTrajectorySteps` with `{ cascadeId, startIndex, endIndex }` unexpectedly dumps the entire conversation step history (`500KB+`), spiking memory and Sidecar latency.
- **Root Cause**: The `LanguageServerService.GetCascadeTrajectorySteps` protobuf request defines `stepOffset` and `disableRehydration`, NOT `startIndex`/`endIndex`; unknown JSON fields are silently ignored by protobuf JSON decoding, defaulting `stepOffset` to `0`.
- **Actionable Prevention Rule**:
  1. Call `GetCascadeTrajectorySteps` **only** for cascades whose current `status === "CASCADE_RUN_STATUS_RUNNING"`.
  2. Always pass `{ cascadeId: cid, stepOffset: Math.max(0, stepCount - 4), disableRehydration: true }` to inspect only the tail 3–4 steps (`CORTEX_STEP_STATUS_GENERATING`, `CORTEX_STEP_STATUS_RUNNING`, `viewableAt`, `finishedGeneratingAt`, `toolCall`).
- **Verified By**: Empirically verified host fact (`GetCascadeTrajectorySteps` contract); Stage 1 RPC contract tests asserting `stepOffset` presence, absence of `startIndex`/`endIndex`, and zero step calls for `IDLE` cascades.

---

## `L-005`: `swarm/members.json` Stores `members` as an Object Map, Not an Array

- **Symptom**: Calling `data.members.map(...)` or `for (const m of data.members)` crashes topology construction with `TypeError: data.members.map is not a function` whenever a native Swarm is active.
- **Root Cause**: `~/.gemini/antigravity/brain/<cid>/.system_generated/swarm/members.json` has schema `{ title?: string, members: Record<memberName, { conversation_id, role, desired_state, desired_model, applied_model, workspace_mode, phase, wake_mode, killed, model }> }` — `members` is a keyed object map whose keys are worker member names, NOT a JSON array.
- **Actionable Prevention Rule**:
  1. Type `SwarmMembersFile.members` strictly as `Record<string, SwarmMemberRaw>` in `src/types/rpc.ts`.
  2. Always iterate with `Object.entries(data?.members ?? {})`, preserving `memberName` alongside `conversation_id`, `role`, `phase`, `applied_model` / `desired_model` / `model`, and `killed`.
- **Verified By**: Empirically verified host fact (`swarm/members.json` schema); Stage 1 topology unit tests covering object-map `members` parsing.

---

## `L-006`: `hooks.json` `map[string]JSONHookSpec` Wrapper, Asymmetric Grouping & `PreToolUse` `{"decision":"allow"}` Contract

- **Symptom**: Tool hooks fail validation or silently fail to register when event names sit at the top level of `hooks.json` without a named hook-group key, OR `PreToolUse` blocks/stalls tool execution when returning `{}` instead of `{"decision":"allow"}`.
- **Root Cause**:
  1. Direct inspection of the `agy` binary (`jsonhook.JSONHookSpec` / `map[string]...JSONHookSpec`) and reference plugin `/home/springtian/.gemini/config/plugins/data-agent-kit-plugin/hooks.json` (`"dak-setup-sync"`, `"dak-telemetry"`) confirms `hooks.json` unmarshals into a **top-level `map[string]JSONHookSpec` named hook-group wrapper** (`{ "pulse-telemetry": { "PreToolUse": [...], ... } }`), NOT bare event keys at JSON root.
  2. Antigravity's `JSONHookSpec` schema is intentionally asymmetric across hook categories, and `PreToolUse` checks a decision field on stdout:
     - `PreToolUse` and `PostToolUse` require **grouped** entries: `[{ matcher: "*", hooks: [{ type: "command", command: "node ./dist/hook-probe.cjs", timeout: 5 }] }]`.
     - `PreInvocation`, `PostInvocation`, and `Stop` require **flat** arrays: `[{ type: "command", command: "node ./dist/hook-probe.cjs", timeout: 5 }]`.
     - `PreToolUse` expects stdout `{"decision":"allow"}`; `PostToolUse` and `Stop` expect `{}`; `PreInvocation` and `PostInvocation` expect `{}` or `{"injectSteps":[{"systemMessage":{"systemMessage":"","metadata":{"user_markdown":"..."}}}]}`.
- **Actionable Prevention Rule**:
  1. Wrap all hook event keys under `"pulse-telemetry"` (`map[string]JSONHookSpec`), lock the exact asymmetric structure in `hooks.json`, and enforce it via `tests/contracts/manifest-contracts.test.ts` + `agy plugin validate . --json` (`"hooks": 1`, zero `hooks.json` findings) and `agy plugin validate <installed-dir> --strict --json`.
  2. Dispatch stdout responses by `hookEventName` in `src/hook/hook-probe.ts` so `PreToolUse` **always** emits `{"decision":"allow"}` even in error-recovery fallback paths, while `PostToolUse`/`Stop` emit `{}`.
  3. Keep `hooks.json` pointing to `"node ./dist/hook-probe.cjs"` in git, and have `scripts/install.mjs` patch the installed copy only if `node` is missing from `PATH` (falling back to `agy-node`).
- **Verified By**: Empirically verified against `/home/springtian/.local/bin/agy` (`1.5.8` `jsonhook.JSONHookSpec` symbols) and `/home/springtian/.gemini/config/plugins/data-agent-kit-plugin/hooks.json`; Stage 0 manifest contract test & Stage 1 hook stdout matrix tests.

---

## `L-007`: `SidecarApp.page()` Defaults Non-`.js` Routes to `text/html` & `SidecarApp.api()` Maps Thrown Errors to HTTP `500` (Use `Response`)

- **Symptom**: Registering `app.page('/styles.css', () => cssText)` causes `SidecarApp` to serve `/styles.css` with `Content-Type: text/html` (rejected by Chromium under strict stylesheet MIME rules), AND throwing validation errors inside `app.api(...)` handlers returns HTTP `500` instead of HTTP `400`.
- **Root Cause**: Direct inspection of `/home/springtian/.gemini/antigravity/lib/node_modules/sidecar_sdk/index.mjs`:
  1. `SidecarApp.page()` (lines 145–158) honors `content instanceof Response`, otherwise checks only `url.pathname.endsWith('.js')` to return `application/javascript` and defaults every other plain-string handler to `text/html` without custom headers.
  2. `SidecarApp.api()` (lines 180–192) honors `Response` (or `{ contentType, body, status }`) to emit custom status codes such as `400`, whereas any exception thrown inside an `api()` handler falls into `catch (err)` at lines 189–192 and unconditionally writes HTTP `500` with `{"error": err.message}`.
- **Actionable Prevention Rule**:
  1. Always import `Response` from `sidecar_sdk` in `src/sidecar/server.ts` and wrap `/styles.css` (`text/css; charset=utf-8`), `/dist/ui.js` (`application/javascript; charset=utf-8`), and HTML pages (`text/html; charset=utf-8` + strict CSP headers) in `new Response(body, { contentType, headers })`.
  2. Inside `SidecarApp.api()` handlers, **NEVER** `throw` for client validation failures (invalid `conversationId` UUID, invalid `scope`, malformed `POST /api/config` patch); explicitly return `new Response(JSON.stringify({ error }), { status: 400, contentType: 'application/json' })`.
- **Verified By**: Direct source inspection of `/home/springtian/.gemini/antigravity/lib/node_modules/sidecar_sdk/index.mjs` lines 145–192; Stage 0/1/2 Sidecar HTTP MIME, CSP, and `400` validation E2E tests.

---

## `L-008`: `agy plugin validate . --strict` Flags Contributor `AGENTS.md` at Repo Root (`D-007`)

- **Symptom**: Running `agy plugin validate . --strict --json` in the source repository root exits non-zero (`Error: validation failed in strict mode: 1 warning`) reporting `AGENTS.md`: `"never loaded: plugins load rules only from rules/. Move it to rules/AGENTS.md"`, even when all plugin manifests are valid.
- **Root Cause**: Per Decision `D-007`, repository contributor guidance `AGENTS.md` stays at the repo root and MUST NOT be placed in a plugin `rules/` folder (otherwise Antigravity would inject `always_on` tokens into every user session). Because `agy plugin validate .` treats the working directory as a plugin root, it emits a single warning on the unshipped root `AGENTS.md`, which `--strict` promotes to failure.
- **Actionable Prevention Rule**:
  1. NEVER move contributor `AGENTS.md` into `rules/` or add a plugin-root `rules/` folder (`D-007` non-negotiable invariant).
  2. Validate the **source repository root** using `agy plugin validate . --json` and assert `0` errors, `components.rules === 0`, and that only the expected `AGENTS.md` warning appears.
  3. Run `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` against the **staged or globally installed** plugin bundle (where `scripts/install.mjs` omits `AGENTS.md` and `.agents/`), requiring exit `0` with `"findings": []`.
- **Verified By**: Direct execution of `agy plugin validate . --json` and `agy plugin validate . --strict --json` with `/home/springtian/.local/bin/agy` (`1.5.8`); `STAGE_0_FOUNDATION_PLAN.md` §5.2 & `STAGE_3_CLI_MCP_GOVERNANCE_PLAN.md` §8.3.

---

## `L-009`: `tsconfig.json` Including `"scripts/**/*.mjs"` Requires `"allowJs": true, "checkJs": false` (or Exclusion)

- **Symptom**: `tsconfig.json` includes `"scripts/**/*.mjs"` alongside `"src/**/*.ts"` and `"tests/**/*.ts"` without `"allowJs": true`, which can cause `tsc --noEmit` to reject or skip `.mjs` inputs in the program graph.
- **Root Cause**: Baseline `tsconfig.json` sets `strict: true` and `noEmit: true` with `"include": ["src/**/*.ts", "tests/**/*.ts", "scripts/**/*.mjs"]`, omitting `"allowJs"` and `"checkJs"`. TypeScript does not include `.mjs`/`.js` files smoothly unless `"allowJs": true` is configured (with `"checkJs": false` to avoid noisy JS diagnostics on zero-dep Node build/install scripts), or `.mjs` scripts are excluded from `"include"`.
- **Actionable Prevention Rule**:
  1. In `Stage 0` (`S0-A`), update `tsconfig.json` cleanly (add `"allowJs": true, "checkJs": false` or exclude `"scripts/**/*.mjs"` if strictly checking `.ts` sources only) and verify `npm run typecheck` (`tsc --noEmit`) exits `0` cleanly.
- **Verified By**: Inspection of repo `tsconfig.json` lines 1–15 and `STAGE_0_FOUNDATION_PLAN.md` §3.1 (`3. tsconfig.json`); verified during `Stage 0` `S0-A` / `S0-QA`.

---

## `L-010`: `scripts/build-tests.mjs` Must Flatten `tests/<subpath>/<name>.test.ts` to `.test-dist/<subpath>--<name>.test.cjs`

- **Symptom**: Keeping compiled test bundles in nested `.test-dist/unit/`, `.test-dist/contracts/`, `.test-dist/benchmarks/`, and `.test-dist/e2e/` subdirectories causes `package.json`'s `"test"` command (`node --test .test-dist/*.test.cjs`) to skip every test file.
- **Root Cause**: `package.json` executes `npm run build && node scripts/build-tests.mjs && node --test .test-dist/*.test.cjs`, whose single-level `*` wildcard only matches direct children of `.test-dist/`.
- **Actionable Prevention Rule**:
  1. `scripts/build-tests.mjs` MUST recursively discover all `tests/**/*.test.ts` files and flatten each relative path into `.test-dist/<subpath>--<name>.test.cjs` (e.g., `unit--state-dir.test.cjs`, `contracts--manifest-contracts.test.cjs`, `benchmarks--hook-latency.test.cjs`, `e2e--hud-loop.test.cjs`).
  2. Preserve `package.json`'s `.test-dist/*.test.cjs` glob unchanged so `npm test` discovers all four test categories consistently across Linux and Windows.
- **Verified By**: Repo `package.json` line 49 (`"test"` script) & `STAGE_0_FOUNDATION_PLAN.md` §3.5(3).

---

## `L-011`: Stitch API `v1 :download` JSON `dataString` Wrapping, `find screens` `DOCUMENT`-Only Filtering & `360px` HUD Truncation Risks

- **Symptom**: Running `stitch_ops.py export-project` returns only `DESIGN.md` (`returnedCount=1`) and overwrites `export_manifest.json`, hiding generated `DESIGN` screens (`af32887f71e7494e9e38e4ae4ef39b52`, `630bde1beb414834bcefe327fcf73551`); meanwhile files saved from Stitch `v1 :download` endpoints contain JSON text (`{"dataString": "..."}`) rather than raw PNG/HTML bytes, failing `read_file` image inspection. In addition, visual inspection of the generated `360px` HUD screenshot shows right-edge clipping in three high-density horizontal rows.
- **Root Cause**:
  1. Stitch `v1` `:download` endpoints wrap PNG screenshots (`base64`) and HTML payloads (stringified) inside JSON `dataString` envelopes that must be decoded locally (`screenshot_decoded.png`, `index_decoded.html`) before visual/DOM inspection.
  2. `stitch find screens --project <pid>` (called internally by `stitch_ops.py export-project`) only returns mounted `screenType: "DOCUMENT"` artifacts (`16500565309143592318` `DESIGN.md`), overwriting `export_manifest.json` even when live `screenType: "DESIGN"` screens exist and resolve via positional `stitch get screen <id> --project <pid> -f json` (or MCP `stitch_get`).
  3. In narrow `360px` `AUX_PANE` viewports (`Model Pulse HUD - Aux Pane`), unguarded flex rows risk truncation at (a) the top tabbar (`Quota 配额`) next to right-side icon buttons, (b) the sticky hero `Requested ➔ Served` nameplate (`Auto ➔ Gemini...` vs `✓ gemini-4-argon`), and (c) the bottom `36px` fuel bar (`Wk: 96.5%` adjacent to tree delta and stamp mode pill).
- **Actionable Prevention Rule**:
  1. Decode Stitch `v1 :download` JSON `dataString` wrappers locally (`base64` -> PNG, string -> HTML) before visual inspection via `read_file`.
  2. Pass explicit `--project <pid>` flags (`--project 9409889379743133909`) and verify `DESIGN` screens via positional `stitch get screen <id> --project <pid> -f json` (or MCP `stitch_get`) rather than relying solely on `find screens` / `export-project`.
  3. Enforce `min-width: 0`, scrollable single-row tabbars, compact label truncation guards, and visual QA verification across all 3 `360px` HUD rows during Stage 1 (`S1-C`) and Stage 2 (`S2-B`).
- **Verified By**: Live MCP `stitch_get` responses for screens `af32887f71e7494e9e38e4ae4ef39b52` and `630bde1beb414834bcefe327fcf73551` (`2560x2048` `DESKTOP` `DESIGN`); `.stitch/exports/9409889379743133909/export_manifest.json`; visual inspection of `screenshot_decoded.png` for both screens.

---

## `L-012`: Ephemeral Port `0` Falsy Coercion (`Number(raw) || 4173`), POSIX `set -eu` `"${HOME:-}"` Guard & `<progress>` / `#pulse-app` Overflow Containment

- **Symptom**: (a) Passing `--port 0`, `--port=0`, or `PORT=0` to `scripts/preview-ui.mjs` falls back to port `4173` instead of binding an ephemeral OS port; (b) POSIX launcher `bin/agy-pulse` under `set -eu` crashes with `HOME: unbound variable` when `HOME` is unset; (c) uncontained `<progress>` and outer `100dvh` flex shells leak fill past rounded borders or spawn double scrollbars.
- **Root Cause**:
  1. `Number('0') || 4173` evaluates `0` as falsy in JS, discarding valid port `0` before `server.listen(0, '127.0.0.1')` and skipping `server.address().port`.
  2. Under `set -eu`, guarding `[ -x "${HOME:-}/..." ]` without also writing `"${HOME:-}"` on the `exec` line still raises an unbound variable error if `HOME` is unset (or vice versa).
  3. Native `<progress>` requires `overflow: clip;` to contain track border-radius across engines, and a fixed-viewport sidecar requires `height: 100dvh; max-height: 100dvh; overflow: hidden;` on `#pulse-app` (`.pulse-app`) paired with `min-height: 0; overflow-y: auto;` on `.pulse-main`.
- **Actionable Prevention Rule**:
  1. Parse port arguments and `PORT` env using strict integer validation (`Number.isInteger(n) && n >= 0 && n <= 65535`) and resolve the bound port via `server.address().port`.
  2. Guard `"${HOME:-}"` consistently across both condition checks and `exec` statements in POSIX `set -eu` scripts.
  3. Keep `overflow: clip;` on `.pulse-progress` and `height: 100dvh; max-height: 100dvh; overflow: hidden;` on `.pulse-app` (`#pulse-app`).
- **Verified By**: [`scripts/preview-ui.mjs`](../../scripts/preview-ui.mjs) lines 15–39 & 196–200; [`bin/agy-pulse`](../../bin/agy-pulse) lines 21–23; [`sidecars/pulse_cockpit/styles.css`](../../sidecars/pulse_cockpit/styles.css) lines 264–290 & 471–482; `tests/contracts/manifest-contracts.test.ts` ephemeral `--port 0` / `--port=0` / `PORT=0` subprocess assertions.

---

## `L-013`: `esbuild` CJS Test-Bundle Hoisting of `require.main === module`

- **Symptom**: Running `node --test` on `esbuild`-compiled `.test-dist/*.test.cjs` bundles hangs waiting on `stdin` (`readFileSync(0, 'utf8')`) or executes CLI startup side effects whenever a test file imports a CLI/hook entrypoint module (such as `src/hook/hook-probe.ts`, and prospectively Stage 3 `src/cli/main.ts` and `src/mcp/server.ts`) guarded solely by `if (require.main === module)`.
- **Root Cause**: [`scripts/build-tests.mjs`](../../scripts/build-tests.mjs) bundles each `tests/**/*.test.ts` together with all imported `src/**` files into a single self-contained `.cjs` bundle (`format: 'cjs'`). When `node --test` executes `.test-dist/<subpath>--<name>.test.cjs`, that single test bundle *is* `require.main === module`, so `require.main === module` evaluates `true` for every source module inlined inside it—triggering `runHookCli()` inside unit tests. Adding `process.env` opt-out flags to tests would be fragile and risk mutating or breaking spawned child binary smoke/benchmark tests.
- **Actionable Prevention Rule**:
  1. Gate every CLI, hook, and MCP entrypoint (`src/hook/hook-probe.ts`, Stage 3 `src/cli/main.ts`, `src/mcp/server.ts`) on BOTH `require.main === module` AND `require.main?.filename` matching the dedicated entrypoint filename: `typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module && typeof require.main?.filename === 'string' && /(?:^|[\\/])<entrypoint>\.(?:c?js|mjs|ts)$/i.test(require.main.filename)`.
  2. Never rely on test-only environment variable skips that could mask real subprocess execution paths.
- **Verified By**: [`src/hook/hook-probe.ts`](../../src/hook/hook-probe.ts) lines 725–734 (`/(?:^|[\\/])hook-probe\.(?:c?js|mjs|ts)$/i`); [`tests/unit/hook-probe.test.ts`](../../tests/unit/hook-probe.test.ts) & [`tests/benchmarks/hook-latency.test.ts`](../../tests/benchmarks/hook-latency.test.ts) (both in-process imports and real spawned `dist/hook-probe.cjs` runs passing cleanly).

---

## `L-014`: Cross-Stage CSS/DOM Selector Contract Parity & `inline-flex` Ellipsis (`V1`–`V5` Visual QA)

- **Symptom**: Initial Stage 1 headless browser visual QA (`V1`–`V5` at `360×820` and `420×820`) surfaced four layout/styling defects: (1) phase dots and model tier badges fell back to neutral colors instead of distinct Flexoki Light/Dark tiers, and `<progress data-level="critical_85">` (`88.4%` CTX) remained blue instead of coral red; (2) `.pulse-main` / `.pulse-hud-scroll` scroll containers displayed unwanted focus outline rings; (3) narrow `360px` agent cards crushed `.pulse-node-title` down to a single character; and (4) `inline-flex` `.pulse-node-model-btn` pills clipped overflowing model names abruptly instead of rendering a clean `…` ellipsis.
- **Root Cause**:
  1. Stage 0 CSS authored `.pulse-tier-*` class rules before Stage 1 `hud-view.ts` rendered `data-tier`, `data-level`, and `data-phase` attribute hooks; meanwhile native `<progress>` shadow pseudo-elements (`::-webkit-progress-value` and `::-moz-progress-bar`) require strictly separate vendor blocks routed via `--pulse-progress-fill` per `[data-level]`.
  2. Unbudgeted `360px` card row flex widths let `.pulse-node-actions` starve `.pulse-node-title`, and `text-overflow: ellipsis` does not reliably render directly on a `display: inline-flex` `<button>` element unless the text lives inside an inner block child (`<span class="pulse-btn-label">`).
  3. `scrollbar-gutter: stable` wasted horizontal space on `360px` sidecars and default browser `:focus` outlines on `.pulse-main` / `.pulse-hud-scroll` highlighted non-button scroll regions.
- **Actionable Prevention Rule**:
  1. Bind semantic CSS rules explicitly to both classes and `data-*` attributes (`[data-tier]`, `[data-level]`, `[data-phase]`), drive `<progress>` colors via `--pulse-progress-fill` in strictly ungrouped `::-webkit-progress-value` / `::-moz-progress-bar` blocks, and assert computed Flexoki RGB values and `<progress>` threshold fills during visual QA.
  2. Suppress focus outlines on scroll containers (`.pulse-main:focus`, `.pulse-hud-scroll:focus`) without suppressing interactive `:focus-visible` rings, omit `scrollbar-gutter: stable`, enforce `@media (max-width: 420px)` / `(max-width: 390px)` row budgets so `360px` card titles never collapse, and wrap truncated pill text inside `<span class="pulse-btn-label">` (`display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0`).
- **Verified By**: [`sidecars/pulse_cockpit/styles.css`](../../sidecars/pulse_cockpit/styles.css) lines 450–544, 612–685, 851–856, 1030–1085, 1234–1262; [`src/ui/hud-view.ts`](../../src/ui/hud-view.ts) lines 469–495; `S1-QA` (`48de57b4`) `V1`–`V5` browser screenshots (`0` console/page errors, `scrollWidth === clientWidth`, crisp `…` ellipsis).

---

## `L-015`: Sequential Benchmark Isolation (`D-009`) & Deterministic Headless Preview Theme/Scenario Hooks

- **Symptom**: (1) Running child-spawning `contracts/` and `e2e/` test suites in parallel with `tests/benchmarks/hook-latency.test.ts` injected `~30ms` CPU scheduler jitter, pushing `OS fork+exec` hook startup from `~38–44ms` to `~72ms`; (2) restricted headless browser sandboxes that disallow `page.emulateMedia()` could not toggle Dark Mode via OS `(prefers-color-scheme: dark)` media queries alone, and multi-scenario browser requests without explicit per-request `?scenario=` routing collided on shared preview state or threw in `computePreviewEtag()` when non-HUD responses lacked `treeNodes`.
- **Root Cause**: Concurrent `node --test` workers saturating CPU cores distort wall-clock OS `fork+exec` microbenchmarks; meanwhile `src/ui/main.ts` previously ignored URL `?theme=` parameters and `scripts/preview-ui.mjs` lacked per-request `?scenario=` + `Referer` fallback resolution and array-guarded ETag normalization.
- **Actionable Prevention Rule**:
  1. Run functional test suites (`unit`, `contracts`, `e2e`) in parallel and `benchmarks--*.test.cjs` sequentially afterward (`D-009`) while keeping `D-004` thresholds (`<= 8.0ms` JS / `<= 50.0ms` OS) untouched.
  2. Support `?theme=dark|light` query override in [`src/ui/main.ts`](../../src/ui/main.ts) (`getThemeQueryOverride`) and per-request `?scenario=` + `Referer` scenario resolution plus `Array.isArray(semantic.treeNodes)` guards in [`scripts/preview-ui.mjs`](../../scripts/preview-ui.mjs) so headless cross-theme/cross-scenario QA remains deterministic across sandboxes.
- **Verified By**: [`package.json`](../../package.json) line 49 (`D-009`); [`src/ui/main.ts`](../../src/ui/main.ts) lines 32–59; [`scripts/preview-ui.mjs`](../../scripts/preview-ui.mjs) lines 621–685; [`tests/e2e/stage1-acceptance.test.ts`](../../tests/e2e/stage1-acceptance.test.ts) & [`tests/benchmarks/hook-latency.test.ts`](../../tests/benchmarks/hook-latency.test.ts).

---

## `L-016`: Dense Flex Drawer Wrapping, Badge `flex: 0 0 auto` & Hidden `@media` Width Overrides

- **Symptom**: During initial Stage 2 visual QA (`vis04`, `vis05`, `vis06`), (1) expanded `360×820` `/fleet` drawer rows crushed `.pulse-node-kind` badges (`Root` -> `R…`, `Subagent` -> `S…`, `Swarm` -> `Sw…`) and clipped model pills (`Gemini 4 Carbon (…`, `Orchestrator (Ca…`), and (2) Top 5 Quota Burners model pills clipped prematurely (`Gemini 4 Carbon (Hi…`) in both `1024×820` and `420×820` views despite having sufficient vertical room to wrap cleanly.
- **Root Cause**:
  1. `.pulse-node-kind` carried base `flex: 0 1 auto` and a Stage 1 `@media (max-width: 420px)` rule setting `max-width: 72px; overflow: hidden; text-overflow: ellipsis;`. Inside dense single-line drawer flex items (`.pulse-fleet-drawer-item`), flex shrinking plus the hidden `@media (max-width: 420px)` `max-width` override compressed short kind badges (`Root`/`Subagent`/`Swarm`) down to 1–2 characters.
  2. Forcing `[dot + kind + title]` and `[model pill + ↗]` onto a single rigid line at `360px` starved both sides, while `.pulse-burner-meta .pulse-pill` had an overly tight `140px` `max-width` cap that clipped long model display names such as `Gemini 4 Carbon (High)`.
- **Actionable Prevention Rule**:
  1. Prevent categorical kind badges inside dense drawers from shrinking or inheriting narrow-pane truncation: set `flex: 0 0 auto; max-width: none;` on `.pulse-fleet-drawer-item .pulse-node-kind` **and** explicitly override it inside `@media (max-width: 420px)`.
  2. Give narrow (`360px`) drawer items explicit 2-row flex wrapping (`flex-wrap: wrap` on `.pulse-fleet-drawer-item`, `flex: 1 1 180px` on `.pulse-fleet-drawer-left`, `flex: 0 0 auto; margin-inline-start: auto` on `.pulse-fleet-drawer-right`, and `max-width: min(210px, 100%)` on `.pulse-fleet-drawer-right .pulse-pill`) so titles, kind badges, model pills, and `[↗]` jump buttons stay legible with zero horizontal overflow.
  3. Audit `.pulse-pill` `max-width` caps in wrapping metadata rows (e.g. `.pulse-burner-meta .pulse-pill { max-width: min(220px, 100%); }` and `.pulse-burner-meta .pulse-node-kind { max-width: min(160px, 100%); }`) across both `< 640px` and `>= 640px` breakpoints so full model names display without premature `…` clipping.
- **Verified By**: [`sidecars/pulse_cockpit/styles.css`](../../sidecars/pulse_cockpit/styles.css) lines 1051–1060, 1254–1264, 1731–1785, 1845–1857; [`src/ui/fleet-view.ts`](../../src/ui/fleet-view.ts) lines 163–199, 314–345; `VIS-04-R`, `VIS-05-R`, and `VIS-06-R` post-fix browser recheck screenshots (`0` console/page errors, `scrollWidth === clientWidth`).

---

## `L-017`: E2E `--watch` Race Against Live Sidecar Polling & Ambient `ANTIGRAVITY_*` Env Isolation

- **Symptom**: In full-system E2E runs inside an active Antigravity IDE agent shell, leaving a spawned background `pulse_cockpit` Sidecar polling concurrently while mutating `live-snapshot.json` for `--watch` assertions created file-write overwrite races; meanwhile inherited `ANTIGRAVITY_LS_ADDRESS`, `ANTIGRAVITY_CSRF_TOKEN`, `ANTIGRAVITY_CONVERSATION_ID`, and `CLAUDE_PLUGIN_DATA` env vars leaked live host state into isolated CLI/MCP tests.
- **Root Cause**: `fs.watch` in `agy-pulse status --watch` reacts to any rewrite of `live-snapshot.json`, so an active Sidecar poll loop running against a mock LS immediately overwrote manual `writeJsonAtomic` test mutations; simultaneously, `execFileSync`/`spawn` inherit parent `process.env` unless Antigravity host variables are scrubbed explicitly.
- **Actionable Prevention Rule**:
  1. Scrub `ANTIGRAVITY_*`, `PULSE_*`, and `CLAUDE_PLUGIN_DATA` via a shared `isolatedEnv()` helper (or `beforeEach`/`afterEach` env restoration) in all CLI, MCP, and E2E child-process tests.
  2. Stop background Sidecar child processes cleanly (`await stopChild(sidecarChild)`) before performing deterministic `--watch` disk-mutation steps, and wrap spawned child processes in `try/finally` cleanup blocks.
- **Verified By**: [`tests/e2e/full-system.test.ts`](../../tests/e2e/full-system.test.ts) lines 339–347, 611, 678–680, 855–858; [`tests/unit/cli-top.test.ts`](../../tests/unit/cli-top.test.ts) lines 27–55; [`tests/contracts/manifest-contracts.test.ts`](../../tests/contracts/manifest-contracts.test.ts) lines 240–246.

---

## `L-018`: East Asian/CJK Wide Glyph Terminal Display Width & Non-TTY `COLUMNS`/`LINES` Fallback

- **Symptom**: Rendering `agy-pulse top --once` with Chinese cascade titles (e.g., `产品设计分阶段实施规划`) or emojis caused table columns and separator rules to overflow or drift horizontally when measured via `String.length`, and piped/non-TTY execution where `stdout.columns` is `undefined` ignored caller `COLUMNS`/`LINES` dimensions.
- **Root Cause**: CJK ideographs and wide emojis occupy 2 terminal display cells while JavaScript `string.length` counts UTF-16 code units (1 per CJK char, 2 per astral surrogate), and `process.stdout.columns` is `undefined` outside interactive PTYs.
- **Actionable Prevention Rule**:
  1. Compute padding and ANSI-aware truncation exclusively using East Asian/emoji `codePointDisplayWidth` / `displayWidth` cell widths (`0` for combining/control/ZWJ, `2` for CJK/fullwidth/emoji ranges, `1` otherwise) inside [`src/cli/top-tui.ts`](../../src/cli/top-tui.ts).
  2. Resolve terminal dimensions via `stdout.columns ?? parsePositiveEnvInt(process.env.COLUMNS) ?? 100` and `stdout.rows ?? parsePositiveEnvInt(process.env.LINES) ?? 24`, keeping POSIX PTY precedence while supporting deterministic non-TTY rendering.
- **Verified By**: [`src/cli/top-tui.ts`](../../src/cli/top-tui.ts) lines 75–224, 703–704, 726–727; [`tests/unit/cli-top.test.ts`](../../tests/unit/cli-top.test.ts) lines 456–642; live `top --once --no-color` captures (`SEP_WIDTHS=[80,80]` and `[120,120]`).

---

## `L-019`: `<agent-embed>` `.pill` `inline-block` Ellipsis & Responsive 2-Tier Flex Rows vs Fixed `%` Tables

- **Symptom**: Inside narrow `440px` `<agent-embed>` status cards, fixed-percentage single-row tables and `inline-flex` `.pill` badges clipped `CTX%`/`ΔQuota%` metrics and alert pills (`Fallback`, `Retry ×1`) or failed to emit clean `…` truncation on long model badges.
- **Root Cause**: `text-overflow: ellipsis` does not apply reliably on `inline-flex` elements without inner block spans, and multi-column fixed `%` tables collapse at narrow chat-embed widths (`440px`).
- **Actionable Prevention Rule**:
  1. Style standalone `.pill` elements with `display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;` (and `.pill-model { max-width: 165px }`).
  2. Render each topology node as a 2-tier responsive flex card (`.tree-row-main` wrapping `.node-cell` + `.node-badges` with `flex: 0 0 auto` badges, paired with `.tree-row-sub` carrying full model & last-tool detail) plus a `2×2` `@media (max-width: 460px)` fuel strip.
- **Verified By**: [`src/mcp/embed-card.ts`](../../src/mcp/embed-card.ts) lines 276–299, 470–666; [`tests/unit/mcp-embed-card.test.ts`](../../tests/unit/mcp-embed-card.test.ts) lines 275–343; browser inspection `1571a09f` (`640×520` Light/Dark & `440×520` Narrow Dark).

---

## `L-020`: Cold-Spawn `node:crypto` OpenSSL Penalty (`~8.3ms`) & Paired Bare-V8 Baseline Calibration

- **Symptom**: `dist/hook-probe.cjs` eagerly loaded `node:crypto` solely for `.tmp` suffix uniqueness in `writeJsonAtomic`, adding `~8.3ms` OpenSSL cold-init latency on every hook invocation; concurrently, under host CPU contention (`load average: 4.1–5.2`), bare `node -e ""` (`v24.21.0`) spawn latency rose to `43.4–54.1ms`, causing an uncalibrated `<= 50.0ms` OS wall-clock ceiling on `Metric 2` to fail despite `~12–13ms` marginal hook runtime cost.
- **Root Cause**: Importing `node:crypto` inside shared state-bus code pulls OpenSSL initialization into hot-path CLI hooks, while comparing absolute `fork+exec` wall-clock against a static `50ms` constant conflates host kernel/V8 startup load with hook code efficiency.
- **Actionable Prevention Rule**:
  1. Keep `dist/hook-probe.cjs` free of `node:crypto` (`writeJsonAtomic` uses monotonic `${process.pid}.${process.hrtime.bigint().toString(36)}.${atomicTmpSeq.toString(36)}` in [`src/state/state-dir.ts`](../../src/state/state-dir.ts)), verified by `! grep -q "node:crypto" dist/hook-probe.cjs`.
  2. Calibrate `Metric 2` via 1 warmup pair + 10 paired `bare node -e ''` vs `dist/hook-probe.cjs` spawns enforcing all three invariants simultaneously (`D-010`): `pairedDeltaMedianMs <= 20.0`, `probeMedianMs <= Math.max(50.0, bareMedianMs + 20.0)`, and `probeMedianMs <= 100.0`.
- **Verified By**: [`src/state/state-dir.ts`](../../src/state/state-dir.ts) lines 24 & 141–143; [`dist/hook-probe.cjs`](../../dist/hook-probe.cjs) (`34K`, `NO_CRYPTO_IN_HOOK_OK`); [`tests/benchmarks/hook-latency.test.ts`](../../tests/benchmarks/hook-latency.test.ts) lines 239–329; [`D-010`](./DECISION_LOG.md#d-010-contract_change_request-openssl-free-hook-bundle--paired-bare-v8-baseline-calibration-for-metric-2-refines-d-004--d-009).

---

## `L-021`: Automated `SKILL.md` Schema-Key Contract Guards & Unmapped Host `MODEL_PLACEHOLDER_*` Routing Trust

- **Symptom**: Initial `S3-QA` audit caught two silent semantic drifts: (1) `skills/model-pulse/SKILL.md` referenced stale/invented field names (`recommendedTier`, `quotaPressure`, `swarmDensity`) instead of `ComputeBudgetAdvice` / `pulse_status_card` keys (`recommendedSubagentModel`, `reason`, `warnings`, `embedTag`, `sidecarPill`), and (2) live Antigravity cascades using internal placeholders omitted from `clientModelConfigs` (`MODEL_PLACEHOLDER_M669`, `MODEL_PLACEHOLDER_M681`, `MODEL_PLACEHOLDER_M322`) or future unmapped placeholders (`MODEL_PLACEHOLDER_*`) triggered false `mismatch_or_fallback` warnings.
- **Root Cause**: `SKILL.md` lacked automated schema-key regression tests, while `decodeModelDescriptor()` previously synthesized literal fallback descriptors for unmapped `MODEL_PLACEHOLDER_*` strings so `reconcileRequestedVsServed()` compared `"model_placeholder_m669"` against `"gemini-flash-worker-agy"` and flagged a mismatch.
- **Actionable Prevention Rule**:
  1. Lock distributed skill docs against frozen [`src/types/telemetry.ts`](../../src/types/telemetry.ts) & MCP response keys in [`tests/contracts/manifest-contracts.test.ts`](../../tests/contracts/manifest-contracts.test.ts) (explicitly asserting required keys and banning deprecated aliases).
  2. Map known live host placeholders (`M669`, `M681`, `M322`) in `BUILTIN_ALIASES`, return `null` from `decodeModelDescriptor()` for unknown `^MODEL_PLACEHOLDER_` enums, and resolve unmapped `MODEL_PLACEHOLDER_*` requested models cleanly to `'matched'` or `'routed'` in `reconcileRequestedVsServed()`.
- **Verified By**: [`skills/model-pulse/SKILL.md`](../../skills/model-pulse/SKILL.md) lines 27–58; [`tests/contracts/manifest-contracts.test.ts`](../../tests/contracts/manifest-contracts.test.ts) lines 139–158; [`src/core/model-catalog.ts`](../../src/core/model-catalog.ts) lines 50–76, 316–318, 520–531; [`tests/unit/core-catalog.test.ts`](../../tests/unit/core-catalog.test.ts) lines 92–102, 296–383.

---

## `L-022`: Long-Lived Sidecar V8 Memory Caching Across Atomic Installs & Host `PLUGIN_DATA` Split-Brain

- **Symptom**: After upgrading an initial Stage 0 global install via `npm run install:global`, `/hud` continued rendering `"Idle · 未检测到活跃会话 / Language Server 未连接"` (`etag: "stage0"`, `hostConnected: false`), while standalone `agy-pulse` shells without `PLUGIN_DATA` looked in `~/.gemini/antigravity/pulse-state` instead of the host's `~/.gemini/antigravity/plugin_data/antigravity-pulse`.
- **Root Cause**: (1) Antigravity 2.0 injects `PLUGIN_DATA=<appDataDir>/plugin_data/antigravity-pulse` into Hook/MCP/Sidecar child processes, whereas external terminals lack `PLUGIN_DATA`; (2) `D-006` atomic `tmp + renameSync` replaces `sidecars/pulse_cockpit/dist/server.mjs` on disk without signaling an already-running Node/V8 Sidecar daemon, leaving pre-upgrade code resident in memory indefinitely unless the daemon watches its own bundle or the plugin is toggled.
- **Actionable Prevention Rule**:
  1. Match standalone CLI fallback in [`src/state/state-dir.ts`](../../src/state/state-dir.ts) to `<ANTIGRAVITY_APP_DATA_DIR || ANTIGRAVITY_DATA_DIR || ~/.gemini/antigravity>/plugin_data/antigravity-pulse`, check `ANTIGRAVITY_APP_DATA_DIR` before `ANTIGRAVITY_DATA_DIR` in [`src/sidecar/telemetry-engine.ts`](../../src/sidecar/telemetry-engine.ts), and scrub `ANTIGRAVITY_APP_DATA_DIR` alongside `ANTIGRAVITY_DATA_DIR` / `PLUGIN_DATA` in isolated child-process E2E spawns.
  2. Detect bundle inode/mtime/size changes via `watchBundleForRestart()` (`3000ms` `.unref()` `statSync` check + `400ms` deferred `shutdown()`) in [`src/sidecar/server.ts`](../../src/sidecar/server.ts) so `"restart_policy": "always"` respawns updated Sidecar bundles automatically, and run `agy plugin disable antigravity-pulse && agy plugin enable antigravity-pulse` once when replacing an older pre-watcher daemon.
- **Verified By**: [`src/state/state-dir.ts`](../../src/state/state-dir.ts) lines 102–116; [`src/sidecar/telemetry-engine.ts`](../../src/sidecar/telemetry-engine.ts) lines 228–232; [`src/sidecar/server.ts`](../../src/sidecar/server.ts) lines 262–353; [`tests/unit/state-dir.test.ts`](../../tests/unit/state-dir.test.ts) lines 49–96; [`tests/e2e/hud-loop.test.ts`](../../tests/e2e/hud-loop.test.ts) lines 377–380, 669–723.

---

## `L-023`: `agy plugin validate --strict` 64-Char MCP Tool Prefix Limit (`mcp_<plugin>_<server>_`)

- **Symptom**: Running `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` fails (exit `1`) with 1 warning on `mcp_config.json`:
  `server "antigravity-pulse": tools with names longer than 24 characters won't load: their names start with "mcp_antigravity-pulse_antigravity-pulse_" (40 characters), and a tool name can have at most 64. Shorten the plugin or server name`.
  First observed on `agy 1.5.15` baseline and reproduced identically on live `agy 1.6.1`.
- **Root Cause**: Antigravity namespaces every MCP tool as `mcp_<pluginName>_<serverKey>_<toolName>` under a hard 64-character ceiling. Repeating `"antigravity-pulse"` (17 chars) in both `plugin.json` `name` and `mcp_config.json` `mcpServers` consumes 40 prefix characters (`mcp_antigravity-pulse_antigravity-pulse_`), leaving only 24 characters of headroom — leaving `pulse_get_compute_budget` (24 chars) at the exact ceiling and Wave 4's `pulse_app_poll_snapshot` (23 chars) one character shy of silent drop.
- **Actionable Prevention Rule**:
  1. In Wave 1 (`D-012`), shorten the `mcp_config.json` server key from `"antigravity-pulse"` to `"pulse"` (Track A prefix `mcp_antigravity-pulse_pulse_` = 28 chars, **36 chars headroom**; Track B `name: "model-pulse"` + `"pulse"` prefix `mcp_model-pulse_pulse_` = 22 chars, **42 chars headroom** -> `0` warnings under `--strict`).
  2. Update `scripts/install.mjs` lines 192–194 (`mcpData.mcpServers['pulse']`) and `tests/contracts/manifest-contracts.test.ts` lines 114–115 & 393–394 atomically in the same wave.
  3. Add a permanent contract assertion checking `("mcp_" + pluginName + "_" + serverKey + "_" + toolName).length <= 64` for every registered MCP tool across both Track A and Track B, alongside `agy plugin validate <staged-or-installed-dir> --strict --json` asserting `"findings": []`.
- **Verified By**: Live `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` (`agy 1.6.1`, exit `1`, 1 warning; originally observed on `agy 1.5.15`); [`mcp_config.json`](../../mcp_config.json) lines 1–8; [`scripts/install.mjs`](../../scripts/install.mjs) lines 189–196.

---

## `L-024`: Mermaid 12.1 `sequenceDiagram` Semicolon Pitfall with HTML Entities (`&amp;`, `&lt;`, `&gt;`)

- **Symptom**: Running `agy-pele check . --strict-mermaid` fails on Mermaid `sequenceDiagram` blocks whose message text contains HTML entities (`&amp;`, `&lt;`, `&gt;`), reporting parser syntax errors such as `Expecting ... ARROW, got 'NEWLINE'`.
- **Root Cause**: In Mermaid 12.1's `sequenceDiagram` lexer/grammar, the semicolon character `;` is treated as a statement terminator inside message bodies. Embedding HTML entities that end in `;` splits the message line prematurely before the trailing newline, breaking arrow/message parsing.
- **Actionable Prevention Rule**:
  1. **NEVER** write HTML entities containing `;` (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#...;`) inside Mermaid `sequenceDiagram` message bodies.
  2. Use plain text or Unicode symbols instead: `与` (or `and`/`+`), `≤`, `≥`, `→`, `⇄`, `<=`, `>=`.
  3. In `flowchart` / `graph` diagrams, wrap every node label containing `()`, `[]`, `/`, `:`, `$`, `%`, or `<br/>` in double quotes `"..."`.
  4. Gate every Markdown doc change containing diagrams with `agy-pele check <paths> --strict-mermaid` (`0` errors, `0` warnings).
- **Verified By**: Mermaid 12.1 strict validation gate (`agy-pele check`) on [`docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md`](./01_V2_MASTER_UPGRADE_BLUEPRINT.md) and [`docs/roadmap/architecture-v2-upgrade-design.md`](../roadmap/architecture-v2-upgrade-design.md) line 281 (`≤1ms` Unicode convention).

---

## `L-025`: Synchronous `execFileSync` Starving In-Process `mockLs` HTTP Server & Non-Pinned Mock Timestamps

- **Symptom**: During parallel `npm test` load, `tests/e2e/full-system.test.ts` intermittently failed at line 597 with `assert.equal(jsonStatus.hostConnected, true)` (`hostConnected === false`), and `tests/e2e/stage1-acceptance.test.ts` lost `34B` ETag cache hits across consecutive polls.
- **Root Cause**:
  1. Calling synchronous `execFileSync` in the test process froze the Node.js event loop for `~4.4s` across sequential CLI/hook invocations while the in-process `mockLs` HTTP server lived on the same event loop. Sidecar loopback RPCs timed out at `AbortSignal.timeout(2500)` and flipped `hostConnected` to `false`.
  2. Mock fixtures returning unpinned wall-clock `resetTime` / `lastModifiedTime` values shifted snapshot payloads across polls, busting ETag equality.
- **Actionable Prevention Rule**:
  1. In E2E tests hosting an in-process HTTP mock (`mockLs`), spawn child CLI/hook processes asynchronously (`runChildAsync` / `runHookProbe` via `child_process.spawn`), never `execFileSync` on the event loop serving `mockLs`.
  2. Pin mock `resetTime` and `lastModifiedTime` to fixed ISO constants in E2E fixtures, and attach `sidecarStderr` capture for transparent failure diagnostics.
- **Verified By**: [`tests/e2e/full-system.test.ts`](../../tests/e2e/full-system.test.ts) (`runChildAsync`, `runHookProbe`); [`tests/e2e/stage1-acceptance.test.ts`](../../tests/e2e/stage1-acceptance.test.ts) (`runHookProbe`, pinned `lastModifiedIso`); [`V2_WAVE_1_AUDIT.md`](./V2_WAVE_1_AUDIT.md) (`5/5` consecutive parallel `npm test` runs, `112/112` pass, `0` flake).

---

## `L-026`: Model Tier Reclassification Breaking Sibling E2E Selectors (`t.tier === 'apex'`)

- **Symptom**: After Wave 1 (`D-012`) reclassified `gemini-4-argon` (`M418` redirect to Carbon) from `'workhorse'` to `'apex'`, `tests/e2e/fleet-timeline.test.ts` failed its Overthinking assertion even though the Carbon turn remained intact.
- **Root Cause**: The test selected the target turn in a reverse-chronological list solely via `.find((t) => t.cascadeId === CID_ALPHA_ROOT && t.tier === 'apex')`. Once the newer Argon turn also became `'apex'`, `.find()` returned the Argon turn instead of the intended Carbon turn.
- **Actionable Prevention Rule**:
  1. When querying turns or nodes in multi-model fixtures, narrow selectors by explicit model identity (e.g., `t.servedModelDisplayName.includes('Carbon')`) or turn index rather than mutable semantic tier alone.
  2. Whenever `classifyModelTier()` rules change (`D-012`), grep sibling E2E/unit fixtures for bare `.tier === 'apex'` / `'workhorse'` / `'fast'` selectors and tighten them cleanly.
- **Verified By**: [`tests/e2e/fleet-timeline.test.ts`](../../tests/e2e/fleet-timeline.test.ts) lines 692–698; [`V2_WAVE_1_AUDIT.md`](./V2_WAVE_1_AUDIT.md) (`112/112` pass).

---

## `L-027`: Multiplicative Host CPU Frequency Throttling Scaling Paired Spawn Benchmarks (`~5×`)

- **Symptom**: Under severe thermal/power CPU throttling (`/proc/cpuinfo` `492.889–548.046 MHz`, `load average: 6.40–8.21`), `tests/benchmarks/hook-latency.test.ts` Metric 2 failed `D-010`'s additive `paired_delta <= 20.0ms` gate (`bare=157.188ms`, `probe=211.315ms`, `delta=63.310ms`) despite **zero** code changes to `dist/hook-probe.cjs`, `src/hook/`, or `src/state/`.
- **Root Cause**: CPU clock scaling multiplies *both* V8 startup (`bare`) and hook execution (`probe - bare`) roughly proportionally (`~4.6–5.7×`, keeping `probe/bare = 1.344×` invariant vs baseline `1.359×`). An unscaled additive millisecond cap (`probe - bare <= 20.0ms`) falsely rejects unchanged code whenever base clock speed drops sharply.
- **Actionable Prevention Rule**:
  1. Preserve exact `D-010` thresholds in the nominal regime (`bareMedianMs <= 60.0`: `pairedDelta <= 20.0ms`, `medianMs <= max(50.0, bare + 20.0)`, `<= 100.0ms`).
  2. In the throttled regime (`bareMedianMs > 60.0`, `clockScale = bareMedianMs / 35.0`), enforce multiplicative calibration (`normalizedDeltaMs <= 20.0`, `overheadRatio <= 1.65`, `medianMs <= 400.0`) as recorded in the `D-012` Benchmark Calibration Addendum.
  3. Always verify `git diff -- dist/hook-probe.cjs` is empty (or justified) and `node:crypto` stays absent before attributing benchmark variance to host load. *(Note from `V2_WAVE_1_AUDIT.md` §5: `normalizedDeltaMs <= 20.0` mathematically implies `ratio <= 1.5714`; tighten `overheadRatio <= 1.50` only if revised in a future wave.)*
- **Verified By**: [`tests/benchmarks/hook-latency.test.ts`](../../tests/benchmarks/hook-latency.test.ts) lines 317–349; [`DECISION_LOG.md`](./DECISION_LOG.md) `D-012` Benchmark Calibration Addendum; [`V2_WAVE_1_AUDIT.md`](./V2_WAVE_1_AUDIT.md) §2.4 (`5/5` runs pass at `725–1043 MHz`).

---

## `L-028`: Volatile `quota.fetchedAt` / `resetInSeconds` Busting `34B` ETag Cache Hits Every Second

- **Symptom**: Consecutive `/api/hud` requests for unchanged live state returned full payloads (`6584 B !== 34 B`) instead of `34B` `{"unchanged":true,"etag":"..."}` cache hits.
- **Root Cause**: `stripVolatileHudFields()` in `src/core/etag.ts` stripped `phaseElapsedMs` from nodes, `etag`, and `generatedAt`, but omitted `quota.fetchedAt` and per-bucket `resetInSeconds`, causing the computed ETag hash to change every second as wall-clock countdowns ticked.
- **Actionable Prevention Rule**:
  1. Hash HUD quota snapshots strictly through `stripQuotaVolatileFields()` / `stripBucketVolatileFields()` in [`src/core/etag.ts`](../../src/core/etag.ts) (stripping ONLY `fetchedAt` and `resetInSeconds` while preserving `remainingFraction`, `resetTime`, `resetInLabel`, `isLowAlert`, `treeNetDelta5hPct`, and `burnRate5hPctPerMin`).
  2. **Wave 3 Follow-Up**: Reuse `stripQuotaVolatileFields()` inside `stripVolatileFleetFields()` at [`src/sidecar/telemetry-engine.ts`](../../src/sidecar/telemetry-engine.ts) line 121 (currently strips only `fetchedAt`, leaving `resetInSeconds` exposed on `/api/fleet`).
- **Verified By**: [`src/core/etag.ts`](../../src/core/etag.ts) lines 80–120; [`tests/unit/core-etag.test.ts`](../../tests/unit/core-etag.test.ts) lines 136–231; [`V2_WAVE_1_AUDIT.md`](./V2_WAVE_1_AUDIT.md) §3 (`stripQuotaVolatileFields`).

---

## `L-029`: `buildConfigPatch()` Missing Boolean Coercion for CLI `config set` Writes

- **Symptom**: Running `agy-pulse config set stampOnOrchestratorHandoff true` failed validation in `config-store.ts` because `buildConfigPatch()` passed the raw string `"true"` instead of boolean `true` when `stampOnOrchestratorHandoff` introduced the first boolean leaf in `DEFAULT_PULSE_USER_CONFIG`.
- **Root Cause**: [`src/cli/main.ts`](../../src/cli/main.ts) `buildConfigPatch()` (lines 141–195) previously coerced only `typeof defaultLookup.value === 'number'`, leaving boolean strings uncoerced.
- **Actionable Prevention Rule**:
  1. Coerce boolean leaves explicitly (`else if (typeof defaultLookup.value === 'boolean') { coerced = rawValue === 'true' ? true : rawValue === 'false' ? false : rawValue; }`) so `'true'`/`'false'` parse cleanly while invalid strings still trigger `ConfigValidationError`.
  2. Whenever a wave adds a new primitive type to `PulseUserConfig` (e.g., Wave 3 `preview2027CachePricing`), audit `buildConfigPatch()`, `config-store.ts`, `src/sidecar/server.ts` `allowedPostKeys`, `src/ui/state.ts` `applyConfigPatch`, and `scripts/preview-ui.mjs` together.
- **Verified By**: [`src/cli/main.ts`](../../src/cli/main.ts) lines 180–182; `tests/unit/cli-commands.test.ts` (`W2-B`).

---

## `L-030`: `stepOffset` Tail-Array Indexing Nuance in `extractTurnStepSignals()`

- **Symptom**: `extractTurnStepSignals(steps, stepIndices)` finds Tier-1 `exit_plan_mode` / `enter_plan_mode` / `[plan review due]` step signals cleanly on full-array unit fixtures, but silently misses signals when given tail-sliced RPC responses fetched with `stepOffset = Math.max(0, stepCount - 4)` (`L-004`).
- **Root Cause**: [`src/core/orchestrator-detector.ts`](../../src/core/orchestrator-detector.ts) lines 100–138 indexes `steps[idx]` using absolute `stepIndices`, whereas `GetCascadeTrajectorySteps` returns a short 3–4 element tail array whose local index `0` corresponds to global step `stepOffset`.
- **Actionable Prevention Rule**:
  1. Keep full-history indexing explicit and, when wiring live `CascadeNodeView.orchestratorMeta` / Tier-1 step signals across truncated RPC slices (Wave 3 `W3-A` `topology-builder.ts` handoff), track `{ steps, stepOffset }` and compute `localIdx = rawIdx - stepOffset` before bounds-checking.
  2. Never replace `stepOffset` with full-trajectory fetches (`GetCascadeTrajectory` remains strictly forbidden).
- **Verified By**: [`src/core/orchestrator-detector.ts`](../../src/core/orchestrator-detector.ts) lines 100–138; [`V2_WAVE_2_AUDIT.md`](./V2_WAVE_2_AUDIT.md) `W2-F05a`.

---

## `L-031`: Live `M669` `Gemini Helium (Orchestrator)` 80-Col Truncation & `'two-line'` Default Parity (`W2-F01`, `W2-F02`)

- **Symptom**: Round 1 `W2-QA` rejected `agy-pulse statusline` because (1) default layout was `'compact'` instead of plan-mandated `'two-line'` (`W2-F01`), and (2) live `MODEL_PLACEHOLDER_M669` (`displayName: "Gemini Helium (Orchestrator)"`, `effortTier: "flash"`) formatted to a 27-cell bracket `[Helium (Orchestrator)·F ✓]`, dropping the progress bar, clipping `Cache 77%` → `Cach…`, and dropping `| plan` at `80` cols (`W2-F02`).
- **Root Cause**: `compactModelDisplay()` did not strip `(Orchestrator)` and appended a redundant `·F` suffix for orchestrator entries whose underlying executor hint was `'flash'`; default layout drifted from `WAVE_2_CLI_ORCHESTRATOR_PLAN.md` L334/L387 without a `D-013` override.
- **Actionable Prevention Rule**:
  1. Default `parseStatuslineArgs()` and `--help` to `'two-line'` matching frozen plan specs (any default change requires an explicit `DECISION_LOG.md` entry).
  2. In `compactModelDisplay()`, strip `\s*\(orchestrator\)\s*`, skip redundant `·F` when `isOrchestrator && effort === 'flash'`, and emit compact `·Orch` only when no effort suffix or role tag is present (`[Helium·Orch ✓]` fits `w=78/80` preserving the CTX bar, `Cache 86%`, and `plan`).
  3. Always verify `statusline` output against live `$PULSE_STATE_DIR` snapshots at both `80` and `120` cols, not synthetic short labels like `[Neon·H]` alone.
- **Verified By**: [`src/cli/statusline.ts`](../../src/cli/statusline.ts) lines 234, 245, 453–508; `tests/unit/cli-statusline.test.ts` lines 221–226, 647, 657–743; [`V2_WAVE_2_AUDIT.md`](./V2_WAVE_2_AUDIT.md) §6.1–§6.2 (`w=78/80` live output).

---

## `L-032`: `L-013` Entrypoint Regex Rejects Hyphenated Temp Smoke Bundle Names (`w2b-smoke-cli.cjs`)

- **Symptom**: Running `node /tmp/w2b-smoke-cli.cjs --help` exits `0` with empty stdout instead of invoking `runCli()`.
- **Root Cause**: Per `L-013`, [`src/cli/main.ts`](../../src/cli/main.ts) gates CLI auto-execution on `/(?:^|[\\/])cli\.(?:c?js|mjs|ts)$/i` matching `require.main?.filename` so `esbuild`-bundled unit tests do not execute CLI side effects on import. A hyphenated filename like `w2b-smoke-cli.cjs` fails the filename regex.
- **Actionable Prevention Rule**:
  1. Place standalone temporary smoke bundles inside an isolated temp directory named literally `cli.cjs` (or `mcp.cjs` / `hook-probe.cjs`), or invoke the exported function directly (`runCli()`).
  2. Never weaken the `L-013` entrypoint regex or add test-only environment bypass flags.
- **Verified By**: `L-013` (`src/cli/main.ts`, `src/hook/hook-probe.ts`, `src/mcp/server.ts`).

---

## `L-033`: Container Queries for 3-Col Wide Matrices, `--pulse-subtle-ink` Contrast & Canonical Term `微章`

- **Symptom**: (1) At `1024×820`, 3-column `.pulse-matrix` cards (`minmax(320px, 1fr)`) render at `328px` wide, yet viewport `@media (max-width: 420px)` fails to trigger narrow-card wrapping; (2) muted gray text on inactive `.pulse-relay-slot` buttons risked dropping below WCAG AA `4.5:1` contrast (note pre-existing Stage 1 `.pulse-node-kind` light Overview at `4.01:1`); (3) ad-hoc copy edits risk mixing `徽章` vs `微章`.
- **Root Cause**: Media queries inspect viewport width (`1024px`), not individual card width (`328px`). Meanwhile canonical project copy standardizes on `微章` (`32` occurrences across `docs/` & `src/` vs `9` `徽章`).
- **Actionable Prevention Rule**:
  1. Set `container-type: inline-size; container-name: pulse-node;` on `.pulse-node-card` and drive internal compact wrapping with `@container pulse-node (max-width: 440px)` (verified at `344px` on `360px` and `328px` on `1024px`).
  2. Style inactive relay slots with `--pulse-subtle-ink` (`var(--pulse-ink-subtle)`, measured `5.75:1` light / `5.70:1` dark WCAG AA) instead of low-contrast `--pulse-muted` tints; track `.pulse-node-kind` (`4.01:1` light) for Wave 3 polish.
  3. Grep repository terminology (`微章` vs `徽章`) before introducing new CJK UI copy.
- **Verified By**: [`sidecars/pulse_cockpit/styles.css`](../../sidecars/pulse_cockpit/styles.css) lines 52, 162, 203, 1947, 1955, 2128; [`V2_WAVE_2_AUDIT.md`](./V2_WAVE_2_AUDIT.md) §6.2–§6.3 (`w2-vis-v3` `PASS`, `w2-vis-v2` WCAG matrix `5.47–7.75:1`).

---

## `L-034`: `mock.method` Fails on `esbuild` `import * as fs` Namespaces — Spy `require('node:fs')`

- **Symptom**: Calling `mock.method(fs, 'readFileSync', ...)` against an `import * as fs from 'node:fs'` namespace in an `esbuild`-bundled `.cjs` test throws `TypeError [ERR_INVALID_ARG_VALUE]: Received undefined` or silently fails to intercept calls inside `src/core/billing-regime.ts`.
- **Root Cause**: `esbuild` wraps ESM namespace imports in getter-only synthetic module objects (`__toESM(require('node:fs'))`) that are not writable/patchable via `node:test`'s `mock.method()`, whereas `require('node:fs')` returns the live CommonJS builtin object shared across the bundle.
- **Actionable Prevention Rule**:
  1. Spy CommonJS `require('node:fs')` directly in `node:test` runtime security guards (`mock.method(require('node:fs'), 'readFileSync', ...)`).
  2. Always assert non-vacuity (`existsSyncSpy.mock.callCount() >= 1`, `statSyncSpy.mock.callCount() >= 1`) alongside zero forbidden reads (`readFileSync === 0`, `openSync === 0`, `createReadStream === 0`, `readFile === 0`) and sentinel absence.
- **Verified By**: [`tests/contracts/readonly-guard.test.ts`](../../tests/contracts/readonly-guard.test.ts) lines 529–620; [`V2_WAVE_3_AUDIT.md`](./V2_WAVE_3_AUDIT.md) §4.

---

## `L-035`: Async `apiProviders` Ordering in `loadMcpTelemetry()`

- **Symptom**: Calling `detectBillingRegime()` before `GetCascadeTrajectoryGeneratorMetadata` resolves in `loadMcpTelemetry()` misses `apiProvider` hints (e.g., direct Gemini API / BYOK / Vertex signals) and misclassifies the billing regime.
- **Root Cause**: `GetCascadeTrajectoryGeneratorMetadata` runs asynchronously after the initial quota/trajectory fetch; evaluating `billingRegime` prior to awaiting metadata leaves `apiProviders` empty.
- **Actionable Prevention Rule**:
  1. Always compute or re-evaluate `detectBillingRegime()` **after** `GetCascadeTrajectoryGeneratorMetadata` resolves and `apiProviders` are collected inside `loadMcpTelemetry()`.
- **Verified By**: [`src/mcp/server.ts`](../../src/mcp/server.ts) (`loadMcpTelemetry`); `tests/unit/mcp-tools.test.ts`.

---

## `L-036`: Scope 2048-LRU `appendUnseenFinopsLedgerEntries()` to `updatedMetaCids`

- **Symptom**: Iterating all cached cascades into the 2048-key LRU dedup set on every Sidecar poll cycle causes older evicted `turnKey`s to be re-appended repeatedly to `$PULSE_STATE_DIR/finops-ledger.jsonl` during idle cycles, inflating totals and triggering unnecessary `1 MiB` rotations.
- **Root Cause**: Once total historical turns exceed `2048`, scanning untouched cached cascades re-encounters keys evicted from the bounded LRU set.
- **Actionable Prevention Rule**:
  1. Pass `updatedMetaCids` (only cascades whose metadata actually refreshed on `stepCount` growth) into `appendUnseenFinopsLedgerEntries(nowMs, updatedMetaCids)`.
  2. Never pass the entire cached cascade map on idle polls.
- **Verified By**: [`src/sidecar/telemetry-engine.ts`](../../src/sidecar/telemetry-engine.ts) lines 448, 1107; `tests/unit/state-dir.test.ts`.

---

## `L-037`: Re-Pricing `FinOpsLedgerEntry` Effort Tier & Future-Timestamp Report Window Bounds

- **Symptom**: (1) Re-pricing historical `finops-ledger.jsonl` entries under `--cache-policy 2027-01-12` vs `legacy` in `agy-pulse report` loses apex overthinking status because `FinOpsLedgerEntry` omits `tier`; (2) adding an upper `ts <= nowMs` cutoff drops valid `2027-01-12` boundary fixture entries tested before `2027-01-12`.
- **Root Cause**: `FinOpsLedgerEntry` intentionally omits full model descriptor fields to keep lines compact, storing `isStrictApexOverthinking` directly instead of `tier`.
- **Actionable Prevention Rule**:
  1. When re-pricing ledger entries inside [`src/cli/report.ts`](../../src/cli/report.ts), derive `tier: entry.isStrictApexOverthinking ? 'apex' : 'workhorse'` (line 420) so strict apex overthinking classification stays lossless.
  2. Filter report windows using the lower bound (`entryMs >= windowStartMs`) without imposing an upper `<= nowMs` cap that drops forward-dated `2027-01-12` boundary fixtures.
- **Verified By**: [`src/cli/report.ts`](../../src/cli/report.ts) lines 420, 448, 530; `tests/unit/cli-report.test.ts`; [`V2_WAVE_3_AUDIT.md`](./V2_WAVE_3_AUDIT.md) §5.3.

---

## `L-038`: Explanatory Copy Tripping Negative Compliance Regexes & `<style>` Tag Scope

- **Symptom**: (1) Honest explanatory UI copy such as `"无消费级 5h/Weekly"` or `"不折算为 0.0%"` triggers negative regex compliance tests scanning rendered text for forbidden `5h/Weekly` or `0.0%` strings; (2) full-HTML regex assertions in `embed-card.ts` tests match CSS selectors like `.fuel-cell[data-fuel-level="alert"]` inside `<style>`.
- **Root Cause**: Negative substring assertions cannot distinguish prohibitory disclaimers from forbidden consumer countdowns, nor CSS selector names inside `<style>` from rendered body content.
- **Actionable Prevention Rule**:
  1. Phrase non-consumer billing copy cleanly without echoing forbidden tokens (e.g., avoid `5h/Weekly`, `/credits`, or `0.0%` inside explanatory disclaimers).
  2. Slice out `<body>...</body>` (stripping `<style>`) before running negative content/compliance regex checks on self-contained HTML cards (`src/mcp/embed-card.ts`).
- **Verified By**: [`src/mcp/embed-card.ts`](../../src/mcp/embed-card.ts); `tests/unit/mcp-embed-card.test.ts`; `tests/e2e/fleet-timeline.test.ts`.

---

## `L-039`: `data-root-cid` Fleet Query Scoping & `clearTimelineTimerAndAbort()` Loading Reset

- **Symptom**: (1) Querying `[data-root-cid]` across the entire `/fleet` DOM hits `.pulse-fleet-tree-card` project nodes before `.pulse-burner-row` Top 5 items, masking reorder assertions; (2) aborting an in-flight Timeline fetch leaves `uiState.timelineLoading = true` stuck.
- **Root Cause**: Both project tree cards and Top 5 burner rows share the `data-root-cid` attribute; meanwhile `clearTimelineTimerAndAbort()` cleared timers/controllers without resetting the loading flag.
- **Actionable Prevention Rule**:
  1. Always scope Top 5 burner reorder assertions inside `[data-testid="fleet-burner-list"]` (or `.pulse-burner-row`), never unscoped document-level `[data-root-cid]`.
  2. Always reset `uiState.timelineLoading = false` inside `clearTimelineTimerAndAbort()` at [`src/ui/state.ts`](../../src/ui/state.ts) line 367.
- **Verified By**: [`src/ui/state.ts`](../../src/ui/state.ts) lines 367, 753, 762, 842; `tests/e2e/fleet-timeline.test.ts`.

---

## `L-040`: Flex Shorthand Basis Axis Mismatch on Shared `.pulse-billing-clause-list`

- **Symptom**: Reusing `.pulse-billing-clause-list { flex: 1 1 200px; }` inside column-oriented `.pulse-billing-status-card` stretched the clause chip list vertically to `200px`, creating a large empty gap on `360×820` BYOK/Teams views.
- **Root Cause**: In CSS Flexbox, the `flex-basis` component of `flex: 1 1 200px` applies along the **main axis** — horizontal width inside a `row` container, but **vertical height** inside a `column` container.
- **Actionable Prevention Rule**:
  1. Default shared flex children to `flex: 0 0 auto; align-content: flex-start;` (`styles.css` line 2225).
  2. Scope `flex: 1 1 200px;` strictly to row-oriented parents (`.pulse-billing-overview-banner .pulse-billing-clause-list`, line 2237).
- **Verified By**: [`sidecars/pulse_cockpit/styles.css`](../../sidecars/pulse_cockpit/styles.css) lines 2198–2240; [`V2_WAVE_3_AUDIT.md`](./V2_WAVE_3_AUDIT.md) §7.1–§7.2 (`w3-vis-v3` `ulRect.h = 40.7`, `overflowOk: true`).

---

## `L-041`: `@modelcontextprotocol/ext-apps@2.2.0` Bundle Bloat, `new Function` & Dual Apache-2.0/MIT License

- **Symptom**: Bundling `@modelcontextprotocol/ext-apps@2.2.0` directly produces `225,403 B` minified (`zod/v4` `~90 KB` + `client` `74.7 KB`), leaving insufficient headroom under `< 256,000 B` cockpit / `< 122,880 B` card budgets; `./app-with-deps` (`257.8 KB`) contains `new Function`; and `node_modules/@modelcontextprotocol/ext-apps/LICENSE` is dual Apache-2.0/MIT even though `package.json` line 9 declares `"license": "MIT"`.
- **Root Cause**: The SDK ships full runtime Zod v4 schemas and dynamic helpers intended for general web hosts rather than size-constrained `default-src 'none'` inline iframes, and the MCP project is undergoing a MIT → Apache-2.0 relicensing transition.
- **Actionable Prevention Rule**:
  1. Adopt Option A (`D-015`): keep `@modelcontextprotocol/ext-apps@2.2.0` strictly in `devDependencies` for `import type` and Zod wire-conformance unit tests (`tests/unit/mcp-app-transport.test.ts`), and ship a tiny zero-dep SEP-1865 `2026-01-26` `window.parent.postMessage` client in `src/ui/transport-mcp-app.ts` (`cockpit 147,898 B`, `card 28,072 B`, `0` `fetch(` / `eval(` / `new Function`).
  2. Attribute both MIT and Apache-2.0 notices cleanly in `THIRD_PARTY_NOTICES.md` during `V2-DOC-1` and re-run `npm run pack:marketplace` before publish.
- **Verified By**: [`DECISION_LOG.md`](./DECISION_LOG.md) `D-015` Option A Addendum; `node_modules/@modelcontextprotocol/ext-apps/LICENSE`; [`V2_WAVE_4_AUDIT.md`](./V2_WAVE_4_AUDIT.md) §2.2.

---

## `L-042`: Headless Chromium `deviceScaleFactor: 2` Halving Opaque-Origin `<iframe sandbox>` Viewport

- **Symptom**: Running Playwright visual QA against opaque-origin `<iframe sandbox="allow-scripts">` hosting `dist/mcp-app-cockpit.html` / `card.html` at `deviceScaleFactor: 2` reports a halved CSS viewport (`180×410` instead of `360×820`), triggering false narrow-layout clipping and truncation failures.
- **Root Cause**: Headless Chromium (build `1255`) mis-scales opaque-origin sandboxed iframe CSS viewports by `1 / deviceScaleFactor`.
- **Actionable Prevention Rule**:
  1. Execute sandboxed Track B MCP App visual QA at `deviceScaleFactor: 1`.
  2. Assert `window.innerWidth` and `window.innerHeight` explicitly inside the iframe before capturing overflow, contrast, or screenshot metrics.
- **Verified By**: Wave 4 `w4-vis` / `w4-vis-v2` QA captures; [`V2_WAVE_4_AUDIT.md`](./V2_WAVE_4_AUDIT.md) §5.

---

## `L-043`: `agy 1.6.1` `.antigravity-plugin/plugin.json` Precedence Over Root `plugin.json` (`W4-F01`)

- **Symptom**: Once Wave 4 adds `.antigravity-plugin/plugin.json` (Track B) alongside root `plugin.json` (Track A), repo-root `agy plugin validate . --json` selects `.antigravity-plugin/plugin.json` (`name: "model-pulse"`) and emits `2` warnings instead of `1`: `AGENTS.md` (`L-008`) plus `"file": "plugin.json", "message": "ignored: .antigravity-plugin/plugin.json takes precedence"`.
- **Root Cause**: `agy 1.6.1` prioritizes `.antigravity-plugin/plugin.json` over root `plugin.json` when both coexist in a directory.
- **Actionable Prevention Rule**:
  1. Treat the 2 repo-root warnings as expected under dual-manifest coexistence (`0` errors, `components.rules === 0`).
  2. Validate BOTH distributed outputs separately with `--strict --json`: installed Track A (`~/.gemini/config/plugins/antigravity-pulse`, no `.antigravity-plugin/`) and staged Track B (`.marketplace-dist/`, no root `plugin.json` or `sidecars/`), requiring `"findings": []` on both.
- **Verified By**: [`V2_WAVE_4_AUDIT.md`](./V2_WAVE_4_AUDIT.md) §4.1–§4.3 (`W4-F01`); [`DECISION_LOG.md`](./DECISION_LOG.md) `D-015` Addendum.

---

## `L-044`: `Bus-First <= 2500ms` Freshness Backdating, Optional `LoadedMcpTelemetry` Fields & `buildFleetSnapshot()`

- **Symptom**: (1) E2E test `4B` (`tests/e2e/full-system.test.ts`) silently skips On-Demand LS fallback when `live-snapshot.json` was written `< 2500ms` earlier; (2) adding required fields to `LoadedMcpTelemetry` breaks existing test literals (e.g. `tests/contracts/readonly-guard.test.ts:717`); (3) callers reading `buildFleetSnapshot().etag` receive `undefined`.
- **Root Cause**: Wave 4's `Bus-First <= 2500ms` short-circuit (`D-015`) returns fresh bus snapshots with `0` RPC calls; `readonly-guard.test.ts` constructs minimal `LoadedMcpTelemetry` objects; and `buildFleetSnapshot()` in `src/core/fleet-builder.ts` (line 471) omits `etag` (which `TelemetryEngine` computes separately).
- **Actionable Prevention Rule**:
  1. Backdate `live-snapshot.json` `updatedAt` by `> 2500ms` in E2E tests specifically verifying On-Demand LS `1500ms` fallback.
  2. Keep any new `LoadedMcpTelemetry` fields optional so minimal test fixtures stay compatible.
  3. Compute or guard `etag` outside `buildFleetSnapshot()` when surfacing `FleetSnapshotResponse` directly from `dist/mcp.cjs`.
- **Verified By**: `src/mcp/server.ts`, `src/core/fleet-builder.ts:471`, `tests/e2e/full-system.test.ts`, `tests/contracts/readonly-guard.test.ts:710–724`.

---

## `L-045`: Raw-Text Security Scanners Matching JSDoc Comments & `.gitignore` Trailing Slash

- **Symptom**: (1) Raw-text static checks banning `fetch(`, `eval(`, `new Function(`, or `node:crypto` inside source/bundle files trigger false positives on JSDoc comments mentioning those tokens; (2) `git check-ignore .marketplace-dist` returns non-zero before the directory exists even when `.gitignore` contains `.marketplace-dist/`.
- **Root Cause**: Unstripped regex scans inspect comments alongside code, and Git matches trailing-slash directory patterns (`dir/`) only against existing directories or paths queried with a trailing slash (`dir/`).
- **Actionable Prevention Rule**:
  1. Avoid embedding literal forbidden tokens (`fetch(`, `eval(`, `new Function(`, `node:crypto`) inside JSDoc comments of zero-dep/MCP-app files, and strip comments when authoring AST/regex guards.
  2. Pass a trailing slash (`git check-ignore .marketplace-dist/`) when verifying directory ignore rules prior to creation.
- **Verified By**: [`V2_WAVE_4_AUDIT.md`](./V2_WAVE_4_AUDIT.md) §2.1–§2.2; `.gitignore:18`.

---

## `L-046`: Duplicate Sidebar / Aux Pane Entrypoints on Track A & Scrubbing `PLUGIN_ROOT` in Track B Tests

- **Symptom**: After Track A (`npm run install:global`) installation, Antigravity IDE renders **two** `"Pulse Fleet"` items in the left Plugins sidebar and duplicate `"Model Pulse"` entries in the right Aux Pane menu; in isolated Track B child-process tests, an ambient `PLUGIN_ROOT` environment variable could misidentify a Sidecar-less bundle as Track A if `PLUGIN_ROOT` outranks `__dirname`.
- **Root Cause**: Both `sidecars/pulse_cockpit/sidecar.json` (`SIDECAR_UI_ENTRYPOINT_SIDEBAR` + `SIDECAR_UI_ENTRYPOINT_AUX_PANE`) and MCP `pulse_open_cockpit._meta['com.google.antigravity/ui'].entrypoints` (`global` + `aux_pane`) registered identical panel entrypoints concurrently in Track A installs.
- **Actionable Prevention Rule**:
  1. Resolve plugin root from `context.pluginRoot` / `context.distDir` / bundle `__dirname` parent (`dist`/`.test-dist` or `src/mcp`) **before** falling back to `env.PLUGIN_ROOT`, and omit `pulse_open_cockpit._meta['com.google.antigravity/ui']` whenever `sidecars/pulse_cockpit/sidecar.json` exists (`D-016`, overrideable via `ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS`).
  2. Always scrub `PLUGIN_ROOT` alongside `ANTIGRAVITY_*` / `PULSE_*` / `PLUGIN_DATA` / `CLAUDE_PLUGIN_DATA` when spawning isolated Track B child-process contract tests (`tests/contracts/marketplace-contracts.test.ts`).
- **Verified By**: [`DECISION_LOG.md`](./DECISION_LOG.md) `D-016`; [`src/mcp/server.ts`](../../src/mcp/server.ts); `tests/unit/mcp-protocol.test.ts`, `tests/contracts/manifest-contracts.test.ts`, `tests/contracts/marketplace-contracts.test.ts`, `tests/e2e/full-system.test.ts`.
