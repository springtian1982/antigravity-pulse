# Model Pulse (`v1.0.0`) 快速上手与双轨全形态指南

本文档详细介绍 **Model Pulse**（Track A：`antigravity-pulse` · Track B Marketplace：`model-pulse` · CLI：**`agy-pulse`**）在 **Google Antigravity 2.0**（Linux & Windows）中的双轨安装、六大观测表面、`agy-pulse` CLI 全量参数、6 工具 MCP 契约以及 `$PULSE_STATE_DIR/config.json` 配置参考。

---

## 1. 环境要求与双轨零依赖安装

### 1.1 运行环境

- **宿主应用**：Google Antigravity 2.0 Desktop App（`v2.42+`）与 CLI（`v1.5.30+` 支持原生 `/statusline`）。
- **JavaScript 运行时**：优先使用 `PATH` 上的 `node`（推荐 `>= 20`）；缺失时安装器与 `bin/agy-pulse*` 自动回退至 Antigravity 内置 `agy-node` / `agy-node.exe`。

### 1.2 Track A（本地完整版）vs Track B（Marketplace 合规版）

| 维度 | Track A：`antigravity-pulse`（本地 Git 安装） | Track B：`model-pulse`（Marketplace 分发包） |
| :--- | :--- | :--- |
| **清单与构建** | 根 `plugin.json` · 预构建 **7 个**单文件产物随 Git 追踪（`D-005`） | `.antigravity-plugin/plugin.json` · `npm run pack:marketplace` → `.marketplace-dist/`（`12` 文件，`529,544 B`） |
| **交互 UI 宿主** | `Sidecar`（`/hud` + `/fleet`，`sidecar://antigravity-pulse/pulse_cockpit/hud`）**优先**，同时包含 `MCP Apps` | SEP-1865 **`MCP Apps` (`ui://`)**：`cockpit.html`（`aux_pane` + `global`）与 `card.html`（内联，`scrollable: false`），**不含 `sidecars/`** |
| **CLI 与启动器** | 包含 `dist/cli.cjs` 与 `bin/agy-pulse{,.cmd,.ps1}` | 不包含 `bin/` 与 `dist/cli.cjs` |
| **遥测链路** | Sidecar 常驻写入 `$PULSE_STATE_DIR`；MCP/CLI 走 `Bus-First` | `dist/mcp.cjs` `Bus-First <= 2500ms`，过期/缺失时按需只读 RPC（`1500ms` 超时） |
| **`rules/` 与严格校验** | `0` `rules/` · `--strict --json` → **`findings: []`** | `0` `rules/`, `0` `sidecars/` · `--strict --json` → **`findings: []`** |

### 1.3 Track A 一键原子安装与热升级（零 `npm install`）

```bash
git clone https://github.com/springtian1982/antigravity-pulse.git
cd antigravity-pulse

# 保 inode 原子安装（升级不中断运行中 Sidecar / MCP，D-006）
node scripts/install.mjs
# 等价于：npm run install:global

# 五维非破坏性自检（runtime / state_dir / host_ls / plugin_install / launcher_link）
agy-pulse doctor
```

- **Linux**：`~/.gemini/config/plugins/antigravity-pulse` + 符号链接 `~/.local/bin/agy-pulse`。
- **Windows**：`%USERPROFILE%\.gemini\config\plugins\antigravity-pulse` + 垫片 `%LOCALAPPDATA%\Microsoft\WindowsApps\agy-pulse.cmd`（附 `bin\agy-pulse.ps1`）。
- **可选安装参数**：`node scripts/install.mjs [--target-dir <dir>] [--bin-dir <dir>] [--node-path <exe>] [--force-patch]`。
- **热重载（`D-011` / `L-022`）**：`server.mjs` 内置 `watchBundleForRestart` 每 `3s` 自检产物签名，原子覆盖后约 `3.4s` 自动优雅重启。

### 1.4 `$PULSE_STATE_DIR` 状态目录回退链（`D-011` / `D-015`）

状态目录按以下顺序解析（目录权限 `0700`，JSON/JSONL 文件权限 `0600`）：
1. 显式 `--state-dir <path>` 参数；
2. `ANTIGRAVITY_PULSE_STATE_DIR` 环境变量；
3. 宿主注入的 `PLUGIN_DATA`；
4. 若 `<appDataDir>/plugin_data/antigravity-pulse` 已存在，优先复用（防双轨脑裂）；
5. 否则回退至 `<appDataDir>/plugin_data/model-pulse`（`<appDataDir>` = `ANTIGRAVITY_APP_DATA_DIR || ANTIGRAVITY_DATA_DIR || ~/.gemini/antigravity`）。

---

## 2. 六大核心观测表面使用指南

### 2.1 `Pulse HUD` (`/hud` · `AUX_PANE`) 与 `Timeline` 火焰轴

通过 `Extensions ➔ Model Pulse` 或胶囊 `[Model Pulse](sidecar://antigravity-pulse/pulse_cockpit/hud)`（`D-002`）打开：
- **Sticky Hero Card**：子会话面包屑与返回父级、7 态阶段秒表与 `tok/s`、`Requested ➔ Served` 双层核验铭牌（归一化 `-4-` 代际中缀，`Neon`/`Carbon`/`Helium`/`Hydrogen`/`minimal` 分级与 `Argon Sunset` 废弃提示，`D-012`）、`Orchestrator` **`PLAN ⇄ EXEC` 双角色接力条**（`D-013`）、`CTX`（`>70%` / `>85%`）与 `Cache Hit %` 健康条。
- **并发矩阵与 Governance 横幅**：支持 `Active-First` / `Topology-Tree` 切换、`[↗]` 跳转子会话、宽屏 3 列 `@container pulse-node (max-width: 440px)` 自适应卡片（`L-033`）；并发 `>= 3` 个 `apex` 节点且 `5h < 40%` 时弹出治理横幅。
- **`Timeline` 火焰轴**：`conversation` / `tree` 作用域切换、紫色 `TTFT` vs 青色 `Streaming` 双段条、`PLAN`/`EXEC` 徽章与 **Split Ledger** 分账行（含成本槽位）、`429` 重试标签。
- **五态自适应 Fuel Bar & FinOps 折叠卡（`D-014`）**：
  - `consumer_metered`：`5h / Weekly` 8 位精度余量与重置倒计时；
  - `byok_gemini_api`：提示 API 按量计费、无计划配额自动回退及第三方 Claude 不可用（零读取 `byok-secrets.json` 正文）；
  - `workspace_shared_team` / `workspace_or_gcp_payg`：展示共享池或 PAYG 预估成本，**严格隐藏消费级重置倒计时与 Credits 链接**；
  - `count_metered_or_trial`：青色显示 `<N> remaining`，不误报耗尽。
  - 可折叠 `.pulse-finops-fold` 展示 Shadow USD、2027 `1.25x` 开关、`ttl_cold_rewrite` vs `prefix_mutation_bust` 与严格 apex 过度思考节约空间。

### 2.2 零 Token 聊天内联微章（`hooks.json` → `dist/hook-probe.cjs`）

| 模式 | 触发条件 | LLM Token |
| :--- | :--- | :--- |
| **`smart`（默认）** | 首轮响应、非正常接力模型切换（`stampOnOrchestratorHandoff: false` 默认屏蔽正常 `PLAN ⇄ EXEC` 接力刷屏）、接力组合变化、重试/降级、`CTX > 75%` 或 `5h < 20%` | **0 Token** |
| **`every-turn`** | 每轮结束均注入单行回执与 `sidecar://antigravity-pulse/pulse_cockpit/hud` 入口 | **0 Token** |
| **`off`** | 关闭内联回执 | **0 Token** |

### 2.3 `Pulse Fleet` (`/fleet` · `SIDEBAR`)

汇总全局活跃 Root/Subagent/Swarm 头条、五态计费表头、按项目分组的会话树抽屉（`[↗]` 直达），以及支持 **`ΔQuota%` / `Shadow USD` 双模排序**的 Top 5 排行榜。

### 2.4 SEP-1865 `MCP Apps (ui://)`（Track A & Track B）

- **`ui://model-pulse/cockpit.html`**（`147,898 B`）：挂载 `aux_pane`（`hideFloatingComposer: true`）与 `global`，顶部内置 `HUD | Fleet` 切换器。
- **`ui://model-pulse/card.html`**（`28,072 B`，`scrollable: false`）：对话内联状态卡（无 UI 能力宿主自动降级为 `<agent-embed>`）。
- **`[+ 附加诊断]`**：仅在 MCP App 桥接模式下对异常/过度思考节点显示，点击后调用 `updateModelContext` 挂入下一条输入框（绝不自动注入）。

---

## 3. `agy-pulse` CLI 全量参考（Track A）

### 3.1 `agy-pulse statusline` — `agy` CLI 原生提示符底部状态栏（`D-013`）

```bash
# 在 agy CLI TUI（v1.5.30+）内挂载：
/statusline agy-pulse statusline --layout two-line

# 手动调试或管道回放（25ms stdin 超时、≤1ms 总线叠加、无条件 exit 0）：
agy-pulse statusline [--layout <compact|two-line>] [--no-color] [--show-cost] [--state-dir <path>]
```

默认输出 **`two-line`** 布局（优先采用 CLI `stdin` 对齐 `auto-compaction` 的 `context_window.used_percentage`，中文/Emoji 使用 `codePointDisplayWidth` 严格按列宽裁剪，`M669` 紧凑渲染 `[Helium·Orch ✓]` 保留进度条、`Cache` 与 `plan`）。

### 3.2 `agy-pulse report` — 2027 缓存新规 FinOps 审计报告（`D-014`）

```bash
agy-pulse report [--window <5h|24h|7d|30d>] [--group-by <project|model|cascade|day>] [--format <text|json|markdown>] [--cache-policy <auto|legacy|2027-01-12>] [--state-dir <path>]
```

仅读取本地 `$PULSE_STATE_DIR/finops-ledger.prev.jsonl` 与 `finops-ledger.jsonl`（`0600`，`1 MiB` 滚动，无对话正文），输出总 Shadow USD、Cache 净节约（含 `1.25x` 冷写负节约溢价）、`ttl_cold_rewrite` (`> 5m`) vs `prefix_mutation_bust` (`<= 5m`) 次数、Top 5 Overthinking 会话及推荐切至 `Helium` 潜在节约，以及 `Planner vs Executor` 成本分账。

### 3.3 `status`、`top`、`config` 与 `doctor`

```bash
# Waybar / tmux / JSON / text 流式状态（--watch 基于 fs.watch 去重推流）
agy-pulse status [--format <waybar|tmux|json|text>] [--watch] [--interval <ms>] [--conversation <uuid>] [--live] [--state-dir <path>]

# 交互式终端监视器（CJK 对齐；q/r/s/j/k 快捷键；非 TTY 自动单帧）
agy-pulse top [--interval <ms>] [--once] [--conversation <uuid>] [--sort <active-first|topology-tree>] [--no-color] [--live] [--state-dir <path>]

# 原子偏好管理（支持布尔与数值点分路径校验）
agy-pulse config [get [key] | set <key> <value> | reset | path] [--state-dir <path>]

# 五维环境诊断（runtime / state_dir / host_ls / plugin_install / launcher_link）
agy-pulse doctor [--json] [--state-dir <path>]
```

**Waybar & tmux 示例**：

```json
"custom/agy-pulse": {
  "exec": "agy-pulse status --format waybar --watch",
  "return-type": "json",
  "restart-interval": 5
}
```

```tmux
set -g status-interval 2
set -g status-right '#(agy-pulse status --format tmux) | %H:%M'
```

---

## 4. 6 工具 MCP 表面（`"pulse"` 服务键，`L-023`）

| 工具名 | 可见性 (`_meta.ui.visibility`) | 参数与返回摘要 |
| :--- | :--- | :--- |
| `pulse_status_card` | `["model", "app"]` | `{ conversationId?, theme?, includeTree? }` → 支持 UI 时渲染 `ui://model-pulse/card.html`；否则降级为 `<agent-embed>` HTML 文件与 Markdown 摘要 |
| `pulse_open_cockpit` | `["model", "app"]` | 所有参数可选（支持 `{}` 入口启动），挂载 `ui://model-pulse/cockpit.html`（`aux_pane` + `global`，初始载荷 `< 1 MiB`） |
| `pulse_get_compute_budget` | `["model", "app"]` | `{ conversationId?, plannedSubagentCount?, taskKind? }` → 预算 v2（含必填 `billingRegime`、4 桶 `bottleneckBucket`、`crossFamilyFallbackSuggested`、`recommendedSubagentModel: "inherit" \| "pro" \| "flash" \| "flash_lite"`、`recommendedDisplayModel`） |
| `pulse_set_preference` | `["model", "app"]` | 校验并原子更新 `$PULSE_STATE_DIR/config.json` |
| `pulse_app_poll_snapshot` | `["app"]`（**对 LLM 隐藏**） | MCP App 前端轮询 `hud`/`timeline`/`fleet`（`34B` ETag 短路，并发 `<= 2`，0 Prompt Token） |
| `pulse_app_set_config` | `["app"]`（**对 LLM 隐藏**） | MCP App 前端点击即刻原子落盘（不依赖销毁回调，0 Prompt Token） |

---

## 5. `$PULSE_STATE_DIR/config.json` 配置参考

| 配置键路径 | 类型 / 可选值 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `inlineStampMode` | `"smart" \| "every-turn" \| "off"` | `"smart"` | 内联微章触发策略 |
| `stampOnOrchestratorHandoff` | `boolean` | `false` | 正常 `PLAN ⇄ EXEC` 接力时是否输出内联微章（`D-013`） |
| `hudSortMode` | `"active-first" \| "topology-tree"` | `"active-first"` | 默认节点排序 |
| `timelineScope` | `"conversation" \| "tree"` | `"tree"` | Timeline 统计作用域 |
| `preview2027CachePricing` | `boolean` | `false` | 提前启用 `2027-01-12` `1.25x` 缓存写计价预览（`D-014`） |
| `pricingOverrides` | `Record<string, Partial<ModelPricingEntry>>` | `{}` | 自定义模型单价覆盖（企业折扣等，`D-014`） |
| `smartThresholds.contextWarnPct` | `number` (`1..100`) | `70` | 上下文琥珀预警阈值 |
| `smartThresholds.contextCriticalPct` | `number` (`1..100`) | `85` | 上下文珊瑚红危急阈值 |
| `smartThresholds.stampContextTriggerPct` | `number` (`1..100`) | `75` | `smart` 微章上下文触发阈值 |
| `smartThresholds.quotaLowTriggerPct` | `number` (`1..100`) | `20` | `smart` 微章低配额触发阈值 |
| `smartThresholds.heavyConcurrentAlertCount` | `integer` (`1..100`) | `3` | Smart Governance 并发 `apex` 阈值 |
| `smartThresholds.heavyQuotaThresholdPct` | `number` (`1..100`) | `40` | Smart Governance 5h 配额上限 |
| `pollIntervalsMs.{active,idle,quota,modelConfig}` | `number` (`50..3600000`) | `1000 / 3000 / 30000 / 30000` | Sidecar 轮询周期（ms） |

---

## 6. 数据隐私与只读安全承诺

- 100% 本地回环（`127.0.0.1`），绝不上传任何 Prompt、标题、账本或密钥。
- `ReadOnlyLsClient` 硬性锁定 5 个只读 Connect-RPC 接口，SQLite 仅 `file:...?mode=ro`。
- BYOK 探测绝不读取 `~/.config/antigravity/byok-secrets.json` 内容，仅检查存在性与文件元数据（`existsSync`/`statSync`）。
- 详见 [系统架构与内部原理](../developer-guide/architecture.md)。
