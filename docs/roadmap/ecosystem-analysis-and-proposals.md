# 生态调研、平台演进分析与演进提议（2026-12）

> **文档状态**：Empirical Ecosystem Analysis & Evolution Proposals  
> **调研日期**：2026-12-19  
> **基线版本**：`antigravity-pulse v0.1.0`（commit `0196fe1`，已完成 `Stage 0`–`Stage 3` 与 `RTM-01`–`RTM-28` 验收）  
> **下游架构蓝图**：[下一代架构升级设计蓝图（`v0.1.1` → `v0.2.0` → `v1.0.0`）](architecture-v2-upgrade-design.md)  
> **关联基线规范**：[PRODUCT_DESIGN.md](../PRODUCT_DESIGN.md) · [00_MASTER_IMPLEMENTATION_BLUEPRINT.md](../plans/00_MASTER_IMPLEMENTATION_BLUEPRINT.md) · [DECISION_LOG.md](../plans/DECISION_LOG.md)

---

## 1. 本项目目的、五大深层意图（JTBD）与 `v0.1.0` 实测基线审计

### 1.1 四重黑盒与五大递进意图（JTBD）

`antigravity-pulse`（展示名：**Model Pulse**，配套 CLI：**`agy-pulse`**）是面向 **Google Antigravity 2.0** 的 **100% 本地回环（`127.0.0.1`）、零 `app.asar` 篡改、零闲置 Token 注入** 的多智能体模型与算力可观测性驾驶舱。

在 `Root Cascade + invoke_subagent + run_workflow + Native Swarm` 并发工程范式下，开发者面对的并非静态单模型聊天框，而是“四重黑盒”：四层模型枚举间接映射、`15s–65s+` Extended Thinking 静默期假死焦虑、子代理独立会话缺乏身份铭牌、并发算力燃烧与上下文退化滞后感知。本项目将表面诉求收敛为五个递进层次的真实工程意图（Jobs-to-be-Done），并通过四个官方合规表面交付：

```mermaid
flowchart LR
  subgraph Boxes["四大工程黑盒"]
    B1["四层模型间接映射<br/>Auto / Orchestrator / M* 枚举"]
    B2["长思考静默期焦虑<br/>15s–65s+ TTFT 无反馈"]
    B3["并发子代理身份盲区<br/>Subagent / Workflow / Swarm"]
    B4["配额与上下文滞后<br/>5h 突烧与 429 被动察觉"]
  end

  subgraph JTBD["五大深层意图 (JTBD)"]
    I1["1. 路由确权<br/>Requested ➔ Served 核验"]
    I2["2. 实时心跳归因<br/>7 态生命周期读秒"]
    I3["3. 拓扑性价比治理<br/>多级树模型档位矩阵"]
    I4["4. 配额与缓存前瞻<br/>8 位 ΔQuota% / CTX% / Cache%"]
    I5["5. 零打扰渐进控场<br/>0 Token 微章与一键跳转"]
  end

  subgraph Surfaces["v0.1.0 四大官方表面"]
    S1["Inline Turn Stamp<br/>hooks.json 零 Token 微章"]
    S2["Pulse HUD (/hud)<br/>AUX_PANE + Timeline 火焰轴"]
    S3["Pulse Fleet (/fleet)<br/>SIDEBAR 跨项目 Top 5 榜"]
    S4["双帧 MCP &amp; agy-pulse CLI<br/>&lt;agent-embed&gt; / waybar / tmux / top"]
  end

  B1 --> I1
  B2 --> I2
  B3 --> I3
  B4 --> I4
  I1 --> I5
  I2 --> I5
  I3 --> I5
  I4 --> I5

  I5 --> S1
  I5 --> S2
  I5 --> S3
  I5 --> S4
```

`v0.1.0` 已落地的五大核心工程支柱：
- **单进程双视图 Sidecar（`D-002`）**：`sidecars/pulse_cockpit` 同时托管 `/hud`（`SIDECAR_UI_ENTRYPOINT_AUX_PANE`）与 `/fleet`（`SIDECAR_UI_ENTRYPOINT_SIDEBAR`），统一深链 URI 为 `sidecar://antigravity-pulse/pulse_cockpit/hud`，并通过 `34B` ETag 短路降低轮询开销。
- **跨进程原子状态总线（`D-003` / `D-011`）**：默认对齐宿主 `PLUGIN_DATA`（`<appDataDir>/plugin_data/antigravity-pulse`），通过 `tmp + renameSync` 与单行 `O_APPEND` 解耦 Hook、Sidecar、MCP 与 CLI，`watchBundleForRestart()` 实现升级后热重启。
- **零 OpenSSL 极速 Hook 探针（`D-004` / `D-009` / `D-010`）**：`dist/hook-probe.cjs`（`34K`）剔除 `node:crypto` 冷启动开销，进程内 JS 耗时中位数 `~0.2ms`（严守 `<= 8.0ms`），通过 `systemMessage: ""` + `metadata.user_markdown` 实现零 Token 内联回执。
- **零闲置 Token 插件卫生（`D-007`）**：发行包严禁携带插件根目录 `rules/`，仅随包提供按需激活的 `skills/model-pulse/SKILL.md`，保护用户会话上下文与 Prompt Cache 前缀。
- **100% 本地只读边界**：`ReadOnlyLsClient` 双层锁定 5 方法只读 Connect-RPC 白名单（严禁调用高载荷 `GetCascadeTrajectory` 与一切写 RPC），可选 SQLite 回退强制 `file:...?mode=ro`。

### 1.2 基于本机 `$PULSE_STATE_DIR`（2026-12-19 实时快照）的 4 项代际漂移实证缺陷

仓库在 **2026-11-14 至 11-28** 完成终验后，过去一个月 Antigravity 宿主与 Gemini API 经历了密集的模型与协议换代。直接核查本机实时运行的 `~/.gemini/antigravity/plugin_data/antigravity-pulse/` 快照（`2026-12-19T02:39Z–02:42Z`），已抓到 **4 项真实发生的代际漂移缺陷**：

| 缺陷编号 | 缺陷现象（本机实测证据） | 源码根因定位 | 业务与用户影响 |
| :--- | :--- | :--- | :--- |
| **缺陷 A** | **`Gemini Helium` 正常调用被误报为 `mismatch_or_fallback`**。<br/>本机 `live-snapshot.json` 中子代理 `47699e0f-938a-4e74-be5b-e2c1882751b1` 请求 `MODEL_PLACEHOLDER_M559`（`modelId: "gemini-helium-xhigh"`），后端实测返回 `responseModel: "gemini-4-helium"`，却被标为 `"routingStatus": "mismatch_or_fallback"`。 | [`src/core/model-catalog.ts`](../../src/core/model-catalog.ts) 的 `canonicalBaseModel()` 仅剥离努力度后缀，未归一化可选的 `-4-` 代际中缀，导致 `"gemini-helium"` 与 `"gemini-4-helium"` 字符串不等。 | 破坏 `Requested ➔ Served` 路由确权核心信任指标，造成大量假阳性黄/红告警与 `smart` 内联微章误刷屏。 |
| **缺陷 B** | **新默认旗舰 `Gemini Neon (High)` (`M532`) 被降格误判为 `workhorse`**。<br/>本机 `model-map.json` 中默认模型 `M532`（`Gemini Neon (High)`）被归为 `"tier": "workhorse"`；与此同时，平价 Free 层可用的 `M525`（`Gemini Hydrogen (High)`）反而被归为 `"tier": "apex"`。 | [`src/core/model-catalog.ts`](../../src/core/model-catalog.ts) 的 `classifyModelTier()` 仅匹配 `/hydrogen|carbon|opus/i`，遗漏 11 月末上线的 `neon`，且未同步 `Helium`/`Hydrogen` 定位。 | 并发运行 `>= 3` 个 `Neon (High)` 节点时，`SmartGovernanceBanner` 与 `evaluateComputeBudget` 的 `runningApexNodes` 漏警，高算力治理失效。 |
| **缺陷 C** | **MCP `pulse_get_compute_budget` 推荐已下架且非法的 `'argon'` 枚举**。<br/>当 Gemini 5h 配额处于 `25%–45%` 区间时，工具返回 `recommendedSubagentModel: 'argon'`。 | [`src/types/telemetry.ts`](../../src/types/telemetry.ts) 冻结契约仅允许 `'inherit' \| 'argon' \| 'flash'`；[`src/mcp/server.ts`](../../src/mcp/server.ts) 在配额中段硬编码返回 `'argon'`。 | 当前宿主 `invoke_subagent` / `run_workflow` 合法枚举为 `"inherit" \| "pro" \| "flash" \| "flash_lite"`（加显式模型展示名），主 Agent 若采纳 `'argon'` 会直接触发参数校验报错。 |
| **缺陷 D** | **单一 `gemini-5h` 配额维度盲区与多计费制度失配**。<br/>本机 `quota-cache.json` 实测 `gemini-5h` 剩 `86.0%`，而 `3p-weekly` 仅剩 `12.5%`（已触发 `isLowAlert: true`）。 | `evaluateComputeBudget()` 仅读取 `gemini5h`，忽略 `geminiWeekly`、`thirdParty5h`、`thirdPartyWeekly`；UI Fuel Bar 默认假设存在消费者 `5h / Weekly` 重置倒计时。 | 当 Claude 周配额枯竭或处于 Workspace Team / PAYG / GCP ADC / 个人 BYOK API Key 模式时，无法给出准确的跨模型族降档建议或诚实的计费态展示。 |

---

## 2. Google Antigravity 近期关键演进分析（2026.11 中旬 → 2026.12.19）

依据 `https://antigravity.google/api/releases.json` 及线上官方文档镜像，截至 **2026-12-19** 最新版本线为：**App `v2.42.0`（12-17）**、**CLI `v1.5.30`（12-12）**、**Models `gemini-helium`（12-18）**、**IDE `v2.10.0`（12-04）**、**Python SDK `v0.1.24`（11-16）**（本机当前 `agy --version` 为 `1.5.15`）。

### 2.1 模型矩阵代际换血：`Neon` + `Helium` 全面上位，`Argon` 退场

| 模型家族 | 本机 `model-map.json` 实测枚举 | 思考档位 | 计划可用性与官方定位 |
| :--- | :--- | :--- | :--- |
| **Gemini Neon** | `M532` (H) / `M533` (M) / `M534` (L) / `M535` (XH) | `Low` / `Medium` / `High` / `Extra (xhigh)` | 付费 Pro / Ultra / Business / Enterprise 主力前沿推理与默认模型 |
| **Gemini Carbon** | `M427` (H) / `M437` (M) / `M438` (L) | `Low` / `Medium` / `High` | 付费 Pro / Ultra / Business / Enterprise 极限深度推理与审计模型 |
| **Gemini Helium** *(2026-12-18 上线)* | `M556` (H) / `M557` (M) / `M558` (L) / `M559` (XH) | `Low` / `Medium` / `High`（默认）/ `Extra (xhigh)` | **全计划（含 Free / Plus / Business）可用**，App 内 `512K` 上下文，主打高速并行 Subagents 与 Orchestrator Executor |
| **Gemini Hydrogen** | `M525` (H) / `M526` (M) / `M527` (L) / `M528` (XH) | `Low` / `Medium` / `High` / `Extra (xhigh)` | 全计划可用，日常编码基座（正逐步由 `Helium` 接棒） |
| **Orchestrator** | `M537` (Neon) / `M667` (Carbon) | 由 Planner / Executor 独立配置 | 付费 Pro / Ultra / Enterprise 首推默认协作模式 |
| **Claude 5.5 (thinking)** | `M400..M402` (Opus) / `M403..M405` (Sonnet) | `Low` / `Medium` / `High` | 非试用 Pro / Ultra / Enterprise（受独立 `3p-5h` / `3p-weekly` 桶约束） |
| **Gemini Argon** | *(已从个人/Pro/Ultra 选择器下架)* | — | 仅 Enterprise 遗留兼容；API 侧已于 2026-12-15 废弃 |

### 2.2 原生 `Orchestrator`（Planner ⇄ Executor 同会话双模型接力）

`Orchestrator` 不再是“启动时按 Prompt 一次性分类”的单次路由器，而是**同一 `cascadeId` 会话内部的动态双模型协作状态机**：
- **Planner（编排/规划器）**：`Gemini Neon`（默认）、`Gemini Carbon` 或 `Claude Opus 5.5`。负责只读代码探索、消除歧义、输出含回退条件的执行计划，并在 `[plan review]` 阶段或执行遇阻（如验证连续失败两次）时接回控制权。
- **Executor（执行器）**：`Gemini Helium`、`Gemini Hydrogen`（默认）、`Gemini Neon` 或 `Claude Sonnet 5.5`。负责搜文件、改代码、跑构建和测试，遇预期外问题时主动交回 Planner。
- **对可观测性的深刻启示**：在同一会话内，相邻 Turn 在 `Neon (High)` 与 `Helium (High)` 之间来回切换属于**正常的预期协同接力**，若沿用旧版“模型一变即标注 `routingChangedFromPrevTurn` 并触发 `smart` 微章”，会制造严重视觉噪音；相反，用户真正需要的是 **`🧠 Plan Turn ⇄ ⚡ Execute Turn` 的角色归因、接力次数与耗时/Token/成本分账**。

### 2.3 账号与计费制度裂变 + 原生配额 UI 补强

1. **五种截然不同的计费制度并存**：
   - **个人消费者（Free / Plus / Pro / Ultra）**：Free/Plus 为周限额；Pro/Ultra 为 `5h + Weekly` 双滚动重置桶 + 可选 Google One AI Credits 超额包。
   - **个人 Gemini API Key（BYOK，App `v2.38.0+`）**：仅限个人账户桌面端本地会话。密钥存为 OS Keychain 或 Linux `0600` 文件 `~/.config/antigravity/byok-secrets.json`。**本地会话始终优先走 API Key 按 Token 计费、不扣减计划配额、无自动回退至计划配额，且禁用第三方 Claude 模型**。
   - **Google Workspace Team (`Team Standard / Premium`)**：共享配额池（产品内展示 `Gemini Teams Quota`），**不存在消费者 `5h / Weekly` 重置倒计时**；**严禁引导用户访问 `one.google.com/ai/credits` 或 `/credits`**。
   - **Workspace PAYG 与 GCP Vertex PAYG (`AGY_ADC_AUTH`)**：无内置配额，按 Token 实耗扣费；CLI `v1.5.30` 起 `AGY_ADC_AUTH` 默认动态拉取云端实时模型目录与功能开关。
   - **Gemini Enterprise**：席位共享池或 PAYG，受管理员策略与 LLM Gateway 管控。
2. **原生 App `v2.41–2.42` 正在吸收“浅层配额展示”**：
   - 模型选择器与 `Settings > Models & Usage` 现已支持**返回应用时及打开菜单期间每 5 秒自动刷新总配额**。
   - 这意味着**单纯展示“当前剩余百分比”的插件正在被官方原生 UI 商品化**，`antigravity-pulse` 的差异化重心必须牢牢锚定在**多智能体并发拓扑、路由核验、Turn 火焰轴、缓存与影子成本精算以及 Agent 自治预算闭环**。

### 2.4 插件规范 1.1.0、SEP-1865 `MCP Apps (ui://)` 与 CLI `/statusline` 生态

1. **Marketplace 分发硬边界 — 不包含 `sidecars/`**：
   - 官方《Extending Antigravity》明确规定：本地插件可携带 `sidecars/`（默认关闭待手动开启），但 **Sidecar 不会随 Marketplace 分发包下发**（`"sidecars aren't distributed in Marketplace bundles"`）。
   - 官方唯一支持上架 Marketplace 的交互式 UI 面板载体是 **SEP-1865 `MCP Apps`（`@modelcontextprotocol/ext-apps`）**：通过 `ui://` 资源（MIME `text/html;profile=mcp-app`，单文件 `< 10 MiB`，默认 CSP `default-src 'none'`）与工具 `_meta["com.google.antigravity/ui"].entrypoints`（`aux_pane` / `global`，支持 `hideFloatingComposer: true`）同时渲染内联卡片、右侧边栏与全局面板。
   - **Marketplace 命名与元数据红线**：`displayName` 禁止以 `Antigravity` / `Gemini` / `Claude` / `Cursor` 开头（本项目展示名 **`Model Pulse`** 天然合规）；同时支持多工具共存根目录 `.antigravity-plugin/plugin.json`（优先于根 `plugin.json`）。
2. **Antigravity CLI `v1.5.29–1.5.30` 开放的强力观测通道**：
   - **`/statusline` 自定义命令管道**：每 `300ms`（上限 `5s` 超时，连续失败 `30` 次自动熔断）将包含 `model`、`context_window`（`used_percentage` 已对齐 `auto-compaction` 自动压缩阈值）、`quota`、`subagents`、`agent_state`、`cycle_mode`、`vcs`、`cost.total_usd`、`terminal_width` 的完整 JSON 推入自定义命令 `stdin`，并将 `stdout` ANSI 文本渲染于 TUI 提示符底部。
   - **CLI 原生渲染 `<agent-embed>` HTML 卡片**：`v1.5.29` 起终端可直接将静态本地 HTML 状态卡转为 Markdown 表格渲染。
   - **App `v2.39+` Portable Hooks (`Agent Plugins 1.1.0`)**：新增支持 `SessionStart`、`UserPromptSubmit` 等跨客户端可移植事件；CLI `v1.5.30` 同时修复了 `PreToolUse` 返回 `{}` 时默认放行的兼容性行为。

---

## 3. Gemini API 核心内容与代际变化（SDK `>= 3.8.0` · 2026 Q4 — 2026.12）

### 3.1 `Interactions API`（`v1` 稳定版）成为默认主干

Google GenAI SDK（`google-genai` / `@google/genai` `>= 3.8.0`）已默认指向稳定版 `POST /v1/interactions`（`client.interactions.create`）：
- **服务端状态与步骤化模型**：默认 `store=True`（Paid 保留 55 天），通过 `previous_interaction_id` 串联多轮，响应统一收敛至 `interaction.steps` 与 `output_text` 辅助属性。
- **推理参数全面收敛**：Gemini 4 系列彻底废弃 `temperature` / `top_p` / `top_k` 与 `thinking_budget`，统一采用 **`thinking_level`**（`minimal` [仅 Helium 等支持] / `low` / `medium` / `high` / `xhigh`），并通过 `background=True` 启用共享 `1M` 上下文的 Long Decode。
- **会话中途零缓存失效更新（2026-12-03，`v1beta`）**：新增 `system_input` 步骤，允许在不破坏 Prompt Cache 前缀的前提下动态更新系统指令或增删工具（`added_tools` / `removed_tools`）。

### 3.2 Gemini 4 推理模型谱系、最新定价与 2026-12 多模态换代

| 模型 ID | 关键时间节点 | 上下文与定位 | 输入单价<br/>(Paid / 1M tok) | 输出单价（含 Thinking）<br/>(Paid / 1M tok) | 隐式缓存读取 (`0.05x`)<br/>(Paid / 1M tok) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `gemini-4-carbon` | 2026-11-10 GA | `1M`，最强推理/安全审计，无 Free 层，最高 `high` | `$4.00` | `$20.00` | `$0.20` |
| `gemini-4-neon` | 2026-11 GA | `1M`，高速端到端工程主力，无 Free 层，支持 `xhigh` | `$3.00` | `$15.00` | `$0.15` |
| `gemini-helium` | **2026-12-18 GA** | `1M`（含 Free 层），接棒 Hydrogen；5 档思考（含 `minimal`/`xhigh`）、`auto` 视频与精简 PDF `page_image` | `$1.50` | `$7.50` | `$0.075` |
| `gemini-4-hydrogen` | 2026-11-12 GA | `1M`（含 Free 层），日常编码与 Agent 基座，支持 `xhigh` | `$1.50` | `$7.50` | `$0.075` |
| `gemini-4-argon` | **2026-12-15 废弃** | AI Studio 已移除；**API 遗留调用自动重定向至 `gemini-4-carbon` 并按 Carbon 高价计费** | *(同 Carbon `$4.00`)* | *(同 Carbon `$20.00`)* | *(同 Carbon `$0.20`)* |

> **同期其他多模态与托管 Agent 关键发布（2026-12）**：
> - **实时交互与世界模型**：`gemini-live-1` 与全双工 `gemini-live-duplex-1`（12-16，基于 `Live Interactions API` WebRTC / WebSocket）；交互式世界模型 `models/genie-4`（11-19 GA）。
> - **校准决策、音频、音乐与视觉**：`gemini-decision-2`（12-15，`$0.10 / 1M` 输入 / `0` 输出，支持 `[0, 1]` 校准概率）；`gemini-nano-banana-3`（12-08，`8K`、原生 RGBA 透明、图层分解、分层 SVG）；`gemini-transcribe-1` & `gemini-transcribe-live-1`（12-10，单次 8h、降价 37%）；`lyria-4`（12-15，同期关停 `lyria-realtime-exp`）；`gemini-omni-1.2-flash`（12-10 替代 `1.1`）。
> - **托管代理可观测参考**：Google AI Studio 于 12-08 上线 **Managed Agents Dashboard**（`antigravity-preview-09-2026`），将云端 Agent 的多轮 Interaction、工具调用、Token 消耗与 Trigger 集中可观测化——与本项目在**本地桌面端**构建的态势驾驶舱形成清晰互补。

### 3.3 2027-01-12 隐式缓存计费新规：**25 倍** 边际成本杠杆

- **2026-12-04**：Gemini 4 全系上线加密 SSD 持久化隐式缓存（Durable Implicit Caching），驱逐前缀最多保留 **12 小时**，免存储费；注意 Gemini 4 **不支持显式 `cachedContents` 缓存**。
- **2026-12-11 公告（2027-01-12 正式生效）**：Gemini 4 隐式缓存将实施新计费模型：
  - **Cache Read（缓存命中读）**：维持 **`0.05x`** 基础输入单价（95% 折扣），并承诺**保底至少 5 分钟 TTL**；
  - **Cache Write（缓存冷写入）**：按基础输入单价的 **`1.25x`** 计费！
- **核心经济学推论**：一次冷写入（`1.25x`）与一次热命中（`0.05x`）的单次输入成本相差整整 **25 倍**！
  - 这从第一性原理验证了本项目 `D-007`（绝不打包 `rules/`、绝不注入动态系统提示词）的前瞻价值；
  - 同时为 BYOK / PAYG / AI Credits 开发者催生了明确刚需：**区分“`>5 分钟` 停顿导致的 TTL 冷重写”与“`<=5 分钟` 内发生的疑似前缀污染失效”**，并量化缓存省下的美元金额与 `Thinking Ratio >= 80%` 的 Overthinking 浪费。

---

## 4. 类似开源项目调研与横向能力矩阵

### 4.1 详细能力对比矩阵

| 项目 / 产品 | 目标生态与形态 | 配额与账户监测 | 多智能体拓扑 (`Subagent` / `Swarm`) | `Requested ➔ Served` 与火焰轴 | 终端 / 顶栏 / 成本精算 (FinOps) | 关键局限 / 与本项目差异 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`antigravity-pulse` (`Model Pulse`) — 本项目 `v0.1.0`** | Antigravity 2.0 桌面 Sidecar + Hook + MCP + CLI | `5h/Weekly` 8 位精度 `ΔQuota%`、燃烧率、Top 5 榜 | **三源融合实时矩阵 + `[↗]` 跨会话直达 + 治理横幅** | **双层核验铭牌 + `TTFT` / `Streaming` / `Thinking%`** | Waybar / tmux / TUI `top` + MCP 自治降档 *(待补 `statusline` 与 USD)* | 暂缺 `agy` `/statusline`、Shadow USD 与 `MCP Apps` Marketplace 分发态 |
| **`codavidgarcia/antigravity-pulse`** *(同名撞车)* | VS Code / Antigravity IDE 状态栏扩展 (`~85KB`) | 读本地 `GetUserStatus` 展示池余量、重置时间与 **Google One AI Credits** | 无 | 无 | 仅编辑器底部状态栏 | **无桌面 Sidecar、无子代理树、无路由审计**；对外推广须强区分品牌名 |
| **`jlcodes99/vscode-antigravity-cockpit`** | VS Code / IDE Webview 仪表盘扩展 | 环形表盘、池分组、**历史折线 (Sparklines)**、登录账号标识 | 无 | 无 | Webview 内置展示 | 聚焦账户级配额，不追踪单会话实时生命周期与工具读秒 |
| **`Henrik-3/AntigravityQuota`** / Raycast 插件 | 状态栏 / macOS 菜单栏轻量组件 | 极简剩余百分比与倒计时 | 无 | 无 | 极简只读 | 正被 Antigravity App `v2.42` 原生 5s 自动刷新快速商品化 |
| **`jarrodwatts/claude-hud`** & **`ccstatusline`** | Claude Code / Codex 终端 Statusline 插件 | 读取 CLI 传入的上下文与账期百分比 | 在终端页脚展示运行中 Subagents 与 Todo 进度 | 无后端真实 `responseModel` 反解 | **`~300ms` 原生提示符下方内联 HUD**（极具借鉴价值） | 仅限终端 TUI，无桌面图形伴随舱与跨项目舰队雷达 |
| **`ryoppippi/ccusage`** & **`junhoyeo/tokscale`** (Rust) | 跨 Coding Agent 本地日志精算 CLI / TUI | 追踪 `5h` 计费块与历史周/月分布 | 按目录 / Git Worktree 汇总 | 无实时思考读秒 | **离线解析 JSONL 计算等效 API 美元账单（Shadow USD）** | 偏事后账单审计，缺乏飞行中毫秒级归因与 MCP 自治控制闭环 |
| **`steipete/CodexBar`** | macOS 菜单栏 Swift 应用 + CLI | 跨 60+ 厂商盯盘 `5h + Weekly` 双进度条与服务状态 | 无 | 无 | macOS 原生菜单栏 + 故障徽章 | 偏多厂商账户看板；本项目已在 Linux Waybar / tmux 占住生态位 |

### 4.2 三项关键调研洞察

1. **浅层“余量看板”正在被宿主官方吞并**：随着 Antigravity App `v2.42.0` 原生支持打开菜单期间每 5 秒刷新总配额，以及 CLI `v1.5.30` 内建 `usageIndicators`（`context` / `quota` / `reset`），单纯搬运 `remainingFraction` 的轻量扩展已失去长期护城河。
2. **深水区多智能体可观测与自治闭环仍属蓝海**：开源生态中尚无第二个工具能同时做到 **“零 Token Hook 微章 + 7 态思考归因 + 三源 Subagents/Swarm 拓扑直达 + `Requested ➔ Served` 路由审计 + MCP 算力自省降档”**。
3. **品牌防撞车与跨平面补齐势在必行**：鉴于 VS Code / OpenVSX 生态已存在同名项目 `codavidgarcia/antigravity-pulse`，本项目对外分发、文档与 Marketplace 卡片必须强化 **`Model Pulse`** 展示名与 **`agy-pulse`** CLI 标识，同时吸收 `claude-hud`（CLI `/statusline`）、`ccusage`/`tokscale`（Shadow USD + 缓存冷重写 FinOps）与官方 SEP-1865 `MCP Apps`（免 Sidecar 一键上架）三大范式。

---

## 5. 七大演进提议全景清单（`P0.1`–`P0.2` · `P1.3`–`P1.5` · `P2.6`–`P2.7`）

以下全部 7 项提议均已完整纳入下游 [下一代架构升级设计蓝图（`v0.1.1` → `v0.2.0` → `v1.0.0`）](architecture-v2-upgrade-design.md) 的统一架构设计中：

| 提议 ID | 优先级 | 目标版本 | 核心演进能力 | 涉及关键模块 | 契约影响 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`P0.1`** | **P0 紧急** | `v0.1.1` | **修复 `Neon` / `Helium` 模型目录、档位分类与路由核验误报**（消除 `gemini-helium-xhigh` vs `gemini-4-helium` 假阳性告警；将 `Neon High/XHigh` 归入 `apex`；标记 `argon` 废弃提醒） | `src/core/model-catalog.ts` | 无破坏性变更（内部算法修正 + 扩展可选 `deprecationInfo`） |
| **`P0.2`** | **P0 紧急** | `v0.1.1` | **升级 `pulse_get_compute_budget` v2 与四维配额短板仲裁**（移除非法 `'argon'`，对齐 `'inherit' \| 'pro' \| 'flash' \| 'flash_lite'` 并附 `recommendedDisplayModel`；联检 `gemini5h/Weekly` 与 `3p-5h/Weekly` 短板） | `src/types/telemetry.ts`、`src/mcp/server.ts` | `[CONTRACT_CHANGE_REQUEST] D-012` |
| **`P1.3`** | **P1 高优** | `v0.2.0` | **原生适配 `agy` CLI `v1.5.30` `/statusline` 协议**（新增 `agy-pulse statusline`，融合 `stdin` 官方 JSON 与 `$PULSE_STATE_DIR` 子代理拓扑输出 Antigravity 版 `claude-hud`） | `src/cli/statusline.ts`（新增）、`src/cli/main.ts` | `[CONTRACT_CHANGE_REQUEST] D-013`（CLI 子命令扩展） |
| **`P1.4`** | **P1 高优** | `v0.2.0` | **`Orchestrator`（Planner ⇄ Executor）双模型接力可观测增强**（识别 `PLAN ⇄ EXEC` 协作回合、Timeline 规划/执行耗时与 Token 分账、`smart` 微章正常接力降噪） | `src/core/orchestrator-detector.ts`（新增）、`src/core/timeline-builder.ts`、`src/hook/hook-probe.ts`、`src/ui/hud-view.ts` | `[CONTRACT_CHANGE_REQUEST] D-013` |
| **`P1.5`** | **P1 高优** | `v0.3.0` | **五态账号计费制度自适应**（零密钥探测消费者配额、BYOK API Key、Workspace Team 共享池、Workspace/GCP PAYG 与试用/计数型配额，自适应 Fuel Bar 并严守 Workspace 提示红线） | `src/core/billing-regime.ts`（新增）、`src/core/quota-calculator.ts`、`src/ui/hud-view.ts`、`src/ui/fleet-view.ts` | `[CONTRACT_CHANGE_REQUEST] D-014` |
| **`P2.6`** | **P2 战略** | `v0.3.0` | **2027 缓存新规 FinOps 精算账本与 `agy-pulse report`**（内置 Gemini 4 / Claude 单价与 `2027-01-12` `1.25x` 写 / `0.05x` 读公式，区分 TTL 冷重写与前缀污染失效，量化影子美元成本与 Overthinking 节约空间） | `src/core/finops-calculator.ts`（新增）、`src/cli/report.ts`（新增）、`src/state/state-dir.ts`、`src/ui/hud-view.ts` | `[CONTRACT_CHANGE_REQUEST] D-014` |
| **`P2.7`** | **P2 战略** | `v1.0.0` | **SEP-1865 `MCP Apps (ui://)` + `Sidecar` 双轨架构与 Marketplace 发布包**（复用共享 UI 内核，支持 `aux_pane`/`global`/`inline` 免 Sidecar 上架分发；补齐 `.antigravity-plugin/plugin.json` 与品牌辨识度策略） | `src/ui/transport.ts`、`src/mcp/app-resources.ts`、`src/apps/mcp-cockpit-entry.ts`（新增）、`.antigravity-plugin/plugin.json`、`scripts/pack-marketplace.mjs` | `[CONTRACT_CHANGE_REQUEST] D-015` |
