# Model Pulse (`antigravity-pulse` / `agy-pulse`) `v1.0.0`

[![Version: v1.0.0](https://img.shields.io/badge/Version-v1.0.0-5e409d.svg)](docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-205ea6.svg)](LICENSE)
[![Platform: Windows & Linux](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux-24837b.svg)](docs/user-guide/getting-started.md)
[![Theme: Flexoki Light & Dark](https://img.shields.io/badge/Theme-Flexoki%20Light%20%26%20Dark-bc5215.svg)](DESIGN.md)
[![Runtime: Node >=20 / agy-node](https://img.shields.io/badge/Runtime-Node%20%3E%3D20%20%7C%20agy--node-66800b.svg)](docs/developer-guide/contributing.md)

面向 **Google Antigravity 2.0**（桌面 App `v2.42+`、CLI `v1.5.30+` 与 SEP-1865 **MCP Apps**）构建的跨平台（**Windows & Linux**）实时活跃模型指示器、多智能体并发拓扑 HUD、`Orchestrator` `PLAN ⇄ EXEC` 接力观测与 2027 FinOps 缓存精算平台。

> **品牌辨识度声明（Brand Disambiguation）**：本项目对外统一展示为 **Model Pulse**（仓库：[`springtian1982/antigravity-pulse`](https://github.com/springtian1982/antigravity-pulse)，Marketplace 机器名：`model-pulse`，CLI：`agy-pulse`），专注于本地只读多智能体拓扑、`Requested ➔ Served` 路由核验、2027 FinOps 缓存账本与 SEP-1865 `MCP Apps`；与 VS Code/OpenVSX 上同名的 `codavidgarcia/antigravity-pulse`（状态栏扩展）无任何隶属或关联关系。

[双轨发行矩阵](#双轨发行矩阵track-a-vs-track-b) · [零依赖快速安装](#零依赖快速安装) · [系统架构总览](#系统架构总览) · [六大核心表面](#六大核心表面渐进式可观测体验) · [安全与零 Token 保证](#安全与零-token-保证) · [交付里程碑](#交付里程碑roadmap) · [文档中心](#文档中心-docs) · [致敬与开源协议](#致敬与设计灵感)

---

## 项目背景与核心价值

在 Antigravity 2.0 的 `Root Cascade + invoke_subagent + run_workflow + Native Swarm + Orchestrator` 并发范式下，开发者长期面对四重黑盒：四层模型枚举间接映射、`15s–65s+` 长思考静默期假死焦虑、子代理独立会话缺乏身份铭牌、并发算力突烧与 2027 隐式缓存冷重写滞后感知。

**Model Pulse** 在**零解包、零篡改 `app.asar`、100% 本地回环（`127.0.0.1`）只读、零运行时 `npm` 依赖**前提下，提供六大渐进式可观测表面：

| 能力维度 | Antigravity 2.0 原生体验 | Model Pulse `v1.0.0` (`antigravity-pulse` / `model-pulse` / `agy-pulse`) |
| :--- | :--- | :--- |
| **路由确权与模型代际 (`D-012`)** | 仅静态下拉框（不知 `Auto` / `Orchestrator` 实际响应型号） | **`Requested ➔ Served` 双层核验铭牌**：归一化 `-4-` 代际中缀（消除 `gemini-helium-xhigh` vs `gemini-4-helium` 误报），准确分级 `Neon` / `Carbon` / `Helium` / `Hydrogen` / `minimal`，标记 `gemini-4-argon` 2026-12-15 废弃重定向 |
| **`Orchestrator` 双模型接力 (`D-013`)** | 同会话内 `Planner ⇄ Executor` 交替无分账 | **`PLAN ⇄ EXEC` 双角色接力条与 Split Ledger**：自动分账规划/执行轮次、耗时与 Token，`smart` 内联微章默认屏蔽正常接力刷屏（仅在首次配对、组合变化或真实降级时提醒） |
| **并发拓扑与长思考读秒** | 子代理与 Swarm 缺乏集中状态与工具摘要 | **三源融合实时矩阵 + 7 态状态机**：精确区分 `PRE_FLIGHT`/`THINKING`/`STREAMING tok/s`/`TOOL_RUNNING`/`BLOCKED_APPROVAL`/`ERROR_OR_QUOTA`/`IDLE`，点击 **`[↗]`** 秒级直达子会话 |
| **多计费诚实与 2027 FinOps (`D-014`)** | 仅总配额百分比，无 2027 `1.25x` 缓存冷写成本视角 | **五态零密钥计费识别 + `1 MiB` 本地精算账本**：BYOK 仅 `existsSync`/`statSync`（零内容读取）；Workspace/PAYG 严禁消费者倒计时与 Credits 导流；量化 `ttl_cold_rewrite` vs `prefix_mutation_bust` 与 Overthinking 潜在节约 |
| **跨终端与系统顶栏外延 (`D-013` / `D-014`)** | 仅限桌面窗口内 | **`agy-pulse statusline`**（Antigravity 版 `claude-hud`，`25ms` stdin + `≤1ms` 总线、CJK 对齐、无条件 `exit 0`）+ **`report`** + **`status` (`waybar`/`tmux`/`json`/`text`)** + **`top`** + **`config`** + **`doctor`** |
| **Marketplace 免 Sidecar 面板 (`D-015`)** | 官方市场包不包含 `sidecars/` | **SEP-1865 `MCP Apps` (`ui://`) 双轨同源**：复用同一 Flexoki UI 内核，支持 `aux_pane`/`global`/`inline`、零 Token App-Only 轮询（`visibility: ["app"]`）与点击触发 `[+ 附加诊断]` |

---

## 双轨发行矩阵（Track A vs Track B）

由于官方 Marketplace 分发包不包含 `sidecars/`，Model Pulse `v1.0.0` 采用**同源源码、同源 Flexoki 视图内核、双轨合规发行**：

| 对比维度 | Track A：本地 Git 完整版（`antigravity-pulse`） | Track B：Marketplace 合规版（`model-pulse`） |
| :--- | :--- | :--- |
| **清单与安装方式** | 根 `plugin.json` · `node scripts/install.mjs`（保 inode 原子安装，`D-006`） | `.antigravity-plugin/plugin.json` · `npm run pack:marketplace` → `.marketplace-dist/`（`12` 文件，`529,544 B`） |
| **包含组件** | `hooks.json` + `mcp_config.json` + `sidecars/pulse_cockpit/` + `skills/model-pulse/` + `bin/agy-pulse*` + `dist/*.cjs` + `dist/mcp-app-*.html` | `.antigravity-plugin/plugin.json` + `hooks.json` + `mcp_config.json` + `LICENSE` + `THIRD_PARTY_NOTICES.md` + `README.md` + `assets/` + `skills/model-pulse/` + `dist/{hook-probe,mcp}.cjs` + `dist/mcp-app-*.html`（**剔除 `sidecars/`、`bin/`、`dist/cli.cjs`**） |
| **主交互 UI** | 常驻 `Sidecar`（`/hud` & `/fleet`，标准胶囊 `sidecar://antigravity-pulse/pulse_cockpit/hud`）为唯一面板入口；`pulse_open_cockpit` 自动省略重复 `entrypoints`（`D-016`），对话内调用不受影响 | **SEP-1865 `MCP Apps`**：`ui://model-pulse/cockpit.html`（`aux_pane` + `global`，`147,898 B`）与 `ui://model-pulse/card.html`（`inline`，`scrollable: false`，`28,072 B`） |
| **遥测链路** | Sidecar 常驻轮询写入 `$PULSE_STATE_DIR`；MCP/CLI 走 `Bus-First` | `dist/mcp.cjs` 优先读总线（`≤ 2500ms`），缺失/过期时按需直调只读 `ReadOnlyLsClient`（`1500ms` 超时） |
| **MCP 工具前缀 (`L-023`)** | `mcp_antigravity-pulse_pulse_`（`28` ch → `36` ch 余量） | `mcp_model-pulse_pulse_`（`22` ch → `42` ch 余量） |
| **`rules/` 与严格校验** | `rules: 0` · `agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json` → **`findings: []`** | `rules: 0`, `sidecars: 0` · `agy plugin validate .marketplace-dist --strict --json` → **`findings: []`** |

---

## 零依赖快速安装

仓库内置全部 **7 个零外部运行时依赖、带 SPDX MIT 版权头的预构建产物**（`dist/*` 与 `sidecars/pulse_cockpit/dist/*`，`D-005`），克隆仓库后**无需 `npm install` 或编译 TypeScript** 即可安装 Track A：

```bash
git clone https://github.com/springtian1982/antigravity-pulse.git
cd antigravity-pulse

# Track A: 保 inode 原子安装至 ~/.gemini/config/plugins/antigravity-pulse 并链接 agy-pulse
node scripts/install.mjs
# 等价于（若已安装开发依赖）：npm run install:global

# 五维非破坏性健康诊断
agy-pulse doctor
```

- **Linux**：安装至 `~/.gemini/config/plugins/antigravity-pulse`，软链至 `~/.local/bin/agy-pulse`。
- **Windows**：安装至 `%USERPROFILE%\.gemini\config\plugins\antigravity-pulse`，垫片位于 `%LOCALAPPDATA%\Microsoft\WindowsApps\agy-pulse.cmd`（附 `bin/agy-pulse.ps1`）。
- **`agy-node` 自动回退**：系统 `PATH` 无 `node` 时自动回退至 Antigravity 内置 `agy-node` / `agy-node.exe`。
- **状态目录平滑兼容（`D-011` / `D-015`）**：`resolveStateDir()` 优先复用既有 `<appDataDir>/plugin_data/antigravity-pulse`，全新 Track B 安装回退至 `<appDataDir>/plugin_data/model-pulse`，杜绝双轨脑裂。
- **Track B 市场包打包（贡献者/发布）**：`npm run pack:marketplace`（产出 gitignored `.marketplace-dist/` 并自动执行 `agy plugin validate .marketplace-dist --strict --json`）。

---

## 系统架构总览

```mermaid
flowchart LR
  subgraph Sources["Antigravity 2.0 本地只读信号源"]
    Hook["hooks.json 零 OpenSSL 探针<br/>(JS <=8ms, zero node:crypto)"]
    RPC["5 方法只读 Connect-RPC 白名单<br/>(ModelConfig / Quota / Traj / Meta / Steps)"]
    Topo["只读三源拓扑与元数据<br/>(subagents / swarm / .pbtxt / BYOK stat-only)"]
    CliIn["agy CLI /statusline stdin JSON<br/>(300ms throttle, auto-compact ctx%)"]
  end

  Bus["PULSE_STATE_DIR 原子总线 (0700/0600)<br/>events.ring / live-snapshot / model-map<br/>quota-cache / finops-ledger (1 MiB) / config"]
  Core["零依赖共享领域引擎 (src/core/*)<br/>catalog v2 + orchestrator + billing + finops<br/>state-machine + topology + timeline + fleet + etag"]

  Hook -->|"O_APPEND"| Bus
  Bus --> Core
  RPC --> Core
  Topo --> Core
  Core -->|"tmp + renameSync"| Bus

  Hook -.->|"0-Token user_markdown"| S1["1. 聊天内联微章<br/>(接力降噪)"]
  Core -->|"HTTP + 34B ETag"| S2["2. Track A Sidecar<br/>(/hud AUX_PANE & /fleet SIDEBAR)"]
  Bus -->|"Bus-First <=2.5s / LS 1.5s"| S3["3. Track B MCP Apps (ui://)<br/>(cockpit.html & card.html)"]
  CliIn --> S4["4. agy-pulse statusline<br/>(compact / two-line, exit 0)"]
  Bus --> S4
  Bus --> S5["5. waybar / tmux / top TUI"]
  Bus --> S6["6. agy-pulse report<br/>(2027 FinOps 缓存审计)"]
```

---

## 六大核心表面（渐进式可观测体验）

### 1. 右侧会话伴随舱：`Pulse HUD` (`/hud` · `AUX_PANE`)

统一深链胶囊 URI：`[Model Pulse](sidecar://antigravity-pulse/pulse_cockpit/hud)`（`D-002`）。包含：
- **吸顶主会话脉冲栏**：面包屑返回父会话、7 态秒表与 `tok/s`、`Requested ➔ Served` 路由核验铭牌、`PLAN ⇄ EXEC` 双角色接力条（`Orchestrator` 会话）、`MINIMAL` 与 `Argon Sunset` 徽章、上下文水位条（`>70%`/`>85%`）与 Prompt Cache 命中率。
- **并发智能体矩阵 & Smart Governance 横幅**：`Active-First` / `Topology-Tree` 切换、`[↗]` 跨会话直达；`@container pulse-node (max-width: 440px)` 自适应窄栏与 3 列宽屏卡片。
- **`Timeline` 火焰轴**：`Current Session` / `Cascade Tree` 切换、紫色 `TTFT` vs 青色 `Streaming` 双段条、`PLAN`/`EXEC` 分账 Split Ledger、成本槽位与 `429` 重试标签。
- **五态自适应 Fuel Bar & FinOps 折叠卡**：消费者显示 `5h/Weekly` 8 位精度余量与倒计时；BYOK 显示 API 按量与无计划回退提示；Workspace Team / PAYG 严格隐藏消费级倒计时与 Credits 链接；可折叠 2 行 FinOps 卡片展示 Shadow USD、2027 `1.25x` 开关与冷重写诊断。

### 2. 聊天流零 Token 内联微章（`hooks.json` → `dist/hook-probe.cjs`）

默认 **`smart` 模式**：仅在首轮、非正常接力模型切换（`stampOnOrchestratorHandoff` 默认 `false`）、组合变化、后端重试/降级、`CTX > 75%` 或 `5h < 20%` 时输出单行 `metadata.user_markdown`（`systemMessage: ""`，**0 Token**）。`dist/hook-probe.cjs`（`44,708 B`）严禁 `node:crypto`，`Metric 1` 实测中位数 `0.470ms`（`<= 8.0ms`）。

### 3. 左侧全局舰队雷达：`Pulse Fleet` (`/fleet` · `SIDEBAR`)

汇总全局活跃 Root/Subagent/Swarm 并发数、按项目分组的会话树抽屉、Top 5 **`ΔQuota%` / `Shadow USD` 双模排序切换**，以及自适应五态计费表头。

### 4. SEP-1865 `MCP Apps (ui://)`（`dist/mcp.cjs` + `dist/mcp-app-*.html`）

通过零外部依赖、默认 CSP `default-src 'none'` 的单文件内联 HTML 复用同一 Flexoki UI 内核（Option A，`D-015`）：
- `ui://model-pulse/cockpit.html`（`147,898 B < 256,000 B`）：挂载 `aux_pane`（`hideFloatingComposer: true`）与 `global`（`HUD | Fleet` 视图切换）。
- `ui://model-pulse/card.html`（`28,072 B < 122,880 B`，`scrollable: false`）：对话内联卡片（无 UI 能力客户端自动降级为 `<agent-embed>`）。
- **`[+ 附加诊断]`**：仅在 `mcp-app-bridge` 模式下对异常/过度思考节点显示，严格响应用户点击调用 `updateModelContext`。

**6 工具 MCP 表面（`"pulse"` 服务键，`L-023`）**：

| 工具名 | 可见性 | 核心用途 |
| :--- | :--- | :--- |
| `pulse_status_card` | `["model", "app"]` | 返回内联 `ui://model-pulse/card.html`（或向 CLI/非 UI 客户端降级返回 `<agent-embed>`） |
| `pulse_open_cockpit` | `["model", "app"]` | 打开 `ui://model-pulse/cockpit.html`（所有入参可选，初始载荷 `< 1 MiB`） |
| `pulse_get_compute_budget` | `["model", "app"]` | 预算 v2（含必填 `billingRegime`）：4 桶 `bottleneckBucket`、`crossFamilyFallbackSuggested`、`recommendedSubagentModel: "inherit" \| "pro" \| "flash" \| "flash_lite"` 与 `recommendedDisplayModel` |
| `pulse_set_preference` | `["model", "app"]` | 校验并原子更新 `$PULSE_STATE_DIR/config.json` |
| `pulse_app_poll_snapshot` | `["app"]`（**0 LLM Token**） | 供 MCP App 前端轮询 `hud`/`timeline`/`fleet`（`34B` ETag 命中，并发 `<= 2`） |
| `pulse_app_set_config` | `["app"]`（**0 LLM Token**） | 供 MCP App 前端即时持久化开关/偏好（不依赖销毁回调） |

### 5. `agy-pulse` CLI（`dist/cli.cjs`）

```bash
# 1. agy CLI v1.5.30+ 原生提示符底部状态栏（Antigravity 版 claude-hud，默认 two-line，无条件 exit 0）
agy-pulse statusline [--layout <compact|two-line>] [--no-color] [--show-cost] [--state-dir <path>]

# 2. 2027 缓存新规 FinOps 影子成本与失效归因审计报告
agy-pulse report [--window <5h|24h|7d|30d>] [--group-by <project|model|cascade|day>] [--format <text|json|markdown>] [--cache-policy <auto|legacy|2027-01-12>]

# 3. 系统状态栏、交互式监视器、偏好配置与五维诊断
agy-pulse status [--format <waybar|tmux|json|text>] [--watch] [--interval <ms>] [--conversation <uuid>] [--live]
agy-pulse top [--interval <ms>] [--once] [--conversation <uuid>] [--sort <active-first|topology-tree>] [--no-color] [--live]
agy-pulse config [get [key] | set <key> <value> | reset | path]
agy-pulse doctor [--json]
```

---

## 安全与零 Token 保证

1. **零闲置 Token 插件卫生（`D-007`）**：Track A / Track B 均严禁包含插件根目录 `rules/`、`AGENTS.md` 或 `.agents/`；`pulse_app_*` 声明 `visibility: ["app"]` 对 LLM 完全隐藏；仅分发按需触发的 `skills/model-pulse/SKILL.md`。
2. **100% 本地只读与零密钥触碰（`D-014`）**：`ReadOnlyLsClient` 硬性锁定 5 个只读 Connect-RPC 白名单；SQLite 回退强制 `file:...?mode=ro`；`src/core/billing-regime.ts` 严禁读取 `~/.config/antigravity/byok-secrets.json` 正文（仅 `existsSync`/`statSync` 与环境变量布尔判空）。
3. **回环隔离、严格 CSP 与零外网请求**：Sidecar 仅绑定 `127.0.0.1`（UUID 校验 + `x-sidecar-token`）；MCP App 单文件 HTML 运行于 `default-src 'none'`（零 `fetch(`、零 `eval(`、零 `new Function`、零外网 URL）。
4. **账本隐私（`D-014`）**：`$PULSE_STATE_DIR/finops-ledger.jsonl`（`0600`，`1 MiB` 滚动）仅保存时间戳、项目/模型标识、Token 数与成本数值，严禁存储对话正文或代码片段。

---

## 交付里程碑（Roadmap）

### v0.1.0 基础交付（`Stage 0`–`Stage 3`，`RTM-01`–`RTM-28`）
- [x] **Stage 0 (`5ca47d4`)** — 工程骨架、`$PULSE_STATE_DIR`、`DESIGN.md` 与保 inode 安装器。
- [x] **Stage 1 (`bbf1a68`)** — Connect-RPC、7 态状态机、三源拓扑、极速 Hook 与 `/hud`。
- [x] **Stage 2 (`71a621f`)** — `Timeline` 火焰轴与 `/fleet` 跨项目雷达。
- [x] **Stage 3 (`4064b48`)** — `agy-pulse` CLI、双帧 MCP 服务与 `SKILL.md`（终验 `99fbaa3` / Host-Sync `0196fe1`）。

### v1.0.0 架构升级（`Wave 1`–`Wave 4`，`RTM-29`–`RTM-56`）
- [x] **Wave 1 (`v0.1.1` · `e144b9a` · `D-012`)** — `Neon`/`Helium`/`minimal`/Argon sunset、`ComputeBudgetAdvice` v2、4 桶仲裁、`"pulse"` 键名（`L-023`）与 `e2e--full-system` 竞态修复（`112/112 + 2/2`）。
- [x] **Wave 2 (`v0.2.0` · `0b34f9c` · `D-013`)** — `agy-pulse statusline`（Antigravity `claude-hud`）与 `Orchestrator` `PLAN ⇄ EXEC` 接力观测及降噪（`132/132 + 2/2`）。
- [x] **Wave 3 (`v0.3.0` · `9c60b97` · `D-014`)** — 五态零密钥计费识别、Workspace 诚实红线、2027 `1.25x`/`0.05x` FinOps 账本与 `agy-pulse report`（`155/155 + 2/2`）。
- [x] **Wave 4 (`v1.0.0` · `cb40370` · `D-015`)** — Option A 零依赖 SEP-1865 `MCP Apps (ui://)`、App-Only RPC、混合 `Bus-First + LS 1.5s` 与 Track B `.marketplace-dist/`（`170/170 + 2/2`，双轨 `--strict` `"findings": []`）。

---

## 文档中心 (`docs/`)

完整索引位于 [`docs/README.md`](docs/README.md)：
- **用户指南与规范**：[快速上手与全形态指南](docs/user-guide/getting-started.md) · [完整产品设计与实证](docs/PRODUCT_DESIGN.md) · [视觉与交互设计系统 (`DESIGN.md`)](DESIGN.md)
- **开发者与架构**：[系统架构与内部原理](docs/developer-guide/architecture.md) · [开发、测试与贡献指南](docs/developer-guide/contributing.md)
- **蓝图与审计台账**：[v1 蓝图](docs/plans/00_MASTER_IMPLEMENTATION_BLUEPRINT.md) · [v2 总控蓝图](docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md) · [决策日志 (`D-001`–`D-015`)](docs/plans/DECISION_LOG.md) · [避坑台账 (`L-001`–`L-045`)](docs/plans/LESSONS_LEARNED.md)
- **调研与演进 RFC**：[2026-12 生态调研与提议](docs/roadmap/ecosystem-analysis-and-proposals.md) · [v2 架构升级设计 RFC](docs/roadmap/architecture-v2-upgrade-design.md)

---

## 致敬与设计灵感

- **[Steph Ango (`@kepano`) — Flexoki](https://stephango.com/flexoki)**：暖纸与黑曜石五档墨色体系。
- **姊妹项目 [`antigravity-pele`](https://github.com/springtian1982/antigravity-pele)**：零依赖预构建体系、`agy-node` 回退与严格 Mermaid 12.1 校验工具。

---

## 开源协议与署名说明

本项目采用 **[MIT License](LICENSE)** 开源发布（`Copyright (c) 2026 springtian <springtian@gmail.com>`）。第三方声明与开发期 `@modelcontextprotocol/ext-apps@2.2.0` 双协议（Apache-2.0 / MIT）说明详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

---

## 商标与非官方声明

`Model Pulse`（`antigravity-pulse` / `model-pulse` / `agy-pulse`）为独立第三方开源项目，与 **Google LLC**、**Anthropic PBC** 及 **OpenAI** 无官方隶属或背书关系；文中产品与模型名称仅用于客观指代兼容宿主与遥测对象。
