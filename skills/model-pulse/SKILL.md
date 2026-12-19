---
name: model-pulse
description: >
  On-demand guidance for inspecting active model telemetry, subagent/swarm compute
  budgets, and quota health via Model Pulse (antigravity-pulse) MCP tools, sidecar
  views, and the agy-pulse CLI.
---

# Model Pulse (`antigravity-pulse`)

Model Pulse delivers **100% local (`127.0.0.1`), read-only** active model observability, multi-agent swarm topology tracking, and 5h/weekly quota awareness for Google Antigravity 2.0 without modifying `app.asar` or session databases.

## When to Invoke This Skill

- Before spawning parallel subagents or swarm workers, to avoid exhausting 5h quota or pushing high-cost reasoning models on lightweight exploration.
- When the user asks which model actually served a turn (`Requested -> Served`), what phase an agent or subagent is stuck in, or why quota dropped.
- To render an inline Flexoki telemetry snapshot card (`ui://model-pulse/card.html` on SEP-1865 UI hosts, or `<agent-embed>` fallback in CLI/non-UI hosts), open the interactive cockpit (`pulse_open_cockpit`), or configure inline turn stamp / HUD preferences.

## 1. Adaptive Compute Governance (`pulse_get_compute_budget`)

Before creating subagents or delegating bulk exploration, call `pulse_get_compute_budget` with optional parameters:

- `conversationId` (UUID): target cascade (auto-resolved if omitted).
- `plannedSubagentCount` (integer >= 0): expected parallel child runs.
- `taskKind`: `"exploration" | "coding" | "review" | "general"`.

Returned `ComputeBudgetAdvice` payload fields:

- `generatedAt`, `conversationId`, `billingRegime`
- `activeModel`: `{ displayName, responseModel, tier } | null`
- `contextWindowPct`: `number | null`
- `quota`: `{ gemini5hRemainingPct, geminiWeeklyRemainingPct, thirdParty5hRemainingPct, thirdPartyWeeklyRemainingPct, resetInLabel }`
- `bottleneckBucket`: `{ bucketId, window, remainingPct, resetInLabel } | null` — lowest remaining bucket across `gemini-5h`, `gemini-weekly`, `3p-5h`, and `3p-weekly`
- `crossFamilyFallbackSuggested`: `boolean` — `true` when the active model is Claude/3P, a 3P bucket is low, and Gemini 5h is `>= 40%`
- `recommendedSubagentModel`: `"inherit" | "pro" | "flash" | "flash_lite"`
- `recommendedDisplayModel`: `string | null` — explicit display target (for example, `"Gemini Helium (High)"`)
- `reason`: concise rule explanation
- `warnings`: array of quota (`5h`, weekly, third-party), deprecated model (`gemini-4-argon` sunset `2026-12-15` -> `gemini-4-carbon`), context (`> 70%` elevated / `> 85%` critical), staleness, or disconnect notices

Decision rules evaluated in strict short-circuit order for `recommendedSubagentModel`:

| Priority | Condition | `recommendedSubagentModel` | `recommendedDisplayModel` | Guidance |
| :--- | :--- | :--- | :--- | :--- |
| **1** | `gemini5h < 15%` or `geminiWeekly < 10%` | `flash_lite` | `Gemini Helium (Low)` | Critical budget exhaustion; downgrade subagents immediately. |
| **2** | `gemini5h < 25%` or `geminiWeekly < 20%` or (`runningApexNodes >= 3` and `gemini5h < 40%`) | `flash` | `Gemini Helium (Medium)` | Conserve quota / Smart Governance active; downgrade fan-out. |
| **3** | `taskKind === "exploration"` and (`gemini5h < 50%` or `plannedSubagentCount >= 3`) | `flash` | `Gemini Helium (Medium)` | Use fast low-cost workers for retrieval/discovery. |
| **4** | (`plannedSubagentCount >= 4` and `gemini5h < 55%`) or (`runningApexNodes + plannedSubagentCount >= 5` and `gemini5h < 50%`) | `flash` | `Gemini Helium (Medium)` | Prevent multi-worker 5h cliff on heavy subagent fan-out. |
| **5** | Active model is Claude and (`3p-5h < 20%` or `3p-weekly < 15%`) and `gemini5h >= 40%` | `flash` | `Gemini Helium (High)` | Sets `crossFamilyFallbackSuggested: true`; route subagents to Gemini. |
| **6** | `gemini5h` in `25%..45%` | `pro` | `Gemini Helium (High)` | Balanced cost and capability without hitting an apex cliff. |
| **7** | Healthy (`gemini5h >= 45%`) or live telemetry unavailable (`null`) | `inherit` | Active model display name (or `null`) | Safe to inherit primary model; inspect `bottleneckBucket` and `warnings`. |

Also inspect `contextWindowPct` and `warnings`: above `85%`, compact conversation context before spawning child runs.

## 2. Interactive Cockpit & Inline Telemetry Card (`pulse_open_cockpit`, `pulse_status_card`)

- **`pulse_open_cockpit`** (`{ view?: "hud" | "fleet", conversationId?, theme?: "auto" | "light" | "dark" }`): all arguments are optional (supports empty `{}` entrypoint launch). Opens the interactive SEP-1865 MCP App cockpit (`ui://model-pulse/cockpit.html`) mounted in `aux_pane` (`Model Pulse`, `hideFloatingComposer: true`) and `global` (`Pulse Fleet`), with `HUD`, `Timeline`, and `Fleet` views and click-only `[+ 附加诊断]` node context attachment (`app.updateModelContext`).
- **`pulse_status_card`** (`{ conversationId?, theme?: "auto" | "light" | "dark", includeTree?: boolean }`): upgraded to SEP-1865 `ui://model-pulse/card.html` (`scrollable: false`).
  - When the host negotiates `io.modelcontextprotocol/ui`, returns compact text summary alongside `structuredContent` (`kind: "pulse_status_card"`) for inline MCP App rendering.
  - On CLI or non-UI MCP hosts without `io.modelcontextprotocol/ui`, falls back to writing a self-contained Flexoki HTML card under `$PULSE_STATE_DIR/cards/` and returning:
    - `embedTag`: embed verbatim in Markdown as `<agent-embed src="file:///..."></agent-embed>`.
    - `sidecarPill`: `[Model Pulse](sidecar://antigravity-pulse/pulse_cockpit/hud)` — surface alongside the card so the user can open live HUD details in one click.
    - `summary`, `hostConnected`, `stale`, `nodeCount`.

Never pass untrusted or malformed paths into `conversationId` (must be a canonical UUID).

App-only MCP App RPCs (`pulse_app_poll_snapshot` for `34B` ETag polling and `pulse_app_set_config` for immediate persistence) carry `_meta.ui.visibility: ["app"]` so hosts hide them from LLM tool schemas (**0 idle prompt tokens**).

## 3. Preferences (`pulse_set_preference`)

Update user preferences atomically in `$PULSE_STATE_DIR/config.json`:

- `inlineStampMode`: `"smart"` (default — zero clutter on routine turns) | `"every-turn"` | `"off"`
- `hudSortMode`: `"active-first"` | `"topology-tree"`
- `timelineScope`: `"conversation"` | `"tree"`
- `smartThresholds`: `{ contextWarnPct, contextCriticalPct, stampContextTriggerPct, quotaLowTriggerPct, heavyConcurrentAlertCount, heavyQuotaThresholdPct }`

## 4. Sidecar Views & CLI (`agy-pulse`)

- **Pulse HUD (`AUX_PANE`)**: Open [Model Pulse](sidecar://antigravity-pulse/pulse_cockpit/hud) for live phase attribution (`Thinking`, `Streaming`, `Waiting Tool`, `Retrying`, `Idle`), `Requested -> Served` trust pills, context saturation, and cascade tree matrix.
- **Pulse Fleet (`SIDEBAR`)**: Open the **Pulse Fleet** sidebar (`/fleet`) for cross-project active cascades and Top 5 Quota Burners.
- **CLI**:
  - `agy-pulse status --format waybar|tmux|json|text [--watch]` — single-line bar integration or streaming JSON updates.
  - `agy-pulse top [--interval <ms>] [--once] [--no-color]` — live terminal multi-agent and quota monitor.
  - `agy-pulse config [get [key] | set <key> <value> | reset | path]` — inspect or update `$PULSE_STATE_DIR/config.json`.
  - `agy-pulse doctor [--json]` — verify runtime, state dir, host LS, plugin install, and PATH launcher.

