# 下一代架构升级设计蓝图（`v0.1.1` → `v0.2.0` → `v1.0.0`）

> **文档状态**：Architecture Design RFC（全量吸收 `P0.1`–`P0.2`、`P1.3`–`P1.5`、`P2.6`–`P2.7` 共 7 项提议）  
> **设计日期**：2026-12-19  
> **上游依据**：[生态调研、平台演进分析与演进提议（2026-12）](ecosystem-analysis-and-proposals.md)  
> **现行基线**：[00_MASTER_IMPLEMENTATION_BLUEPRINT.md](../plans/00_MASTER_IMPLEMENTATION_BLUEPRINT.md) · [DECISION_LOG.md](../plans/DECISION_LOG.md)（`D-001`–`D-011`）· [LESSONS_LEARNED.md](../plans/LESSONS_LEARNED.md)（`L-001`–`L-024`）  
> **目标版本**：`v0.1.1`（止血热修） → `v0.2.0`（CLI 与接力） → `v0.3.0`（多计费与 2027 FinOps） → `v1.0.0`（MCP Apps 双轨与 Marketplace）

---

## 1. 架构升级愿景与六大不可违背的设计不变量

本次升级将 **Model Pulse (`antigravity-pulse` / `agy-pulse`)** 从 `v0.1.0` 的“**桌面 Sidecar 驱动的实时遥测插件**”，演进为“**覆盖桌面 App、CLI `/statusline`、SEP-1865 MCP Apps 与 2027 FinOps 缓存账本的双轨全栈多智能体算力治理平台**”，同时保持对现行 `v0.1.0` 工程底座的 100% 平滑兼容。

### 1.1 六大不可违背的架构不变量（Invariants）

1. **零闲置 Token 与 100% Prompt Cache 前缀神圣不可侵犯（延续 `D-007`）**：
   - 发行包永久严禁包含插件根目录 `rules/`；
   - 新增的 MCP App 轮询与偏好写入工具全部声明 `_meta.ui.visibility: ["app"]`，**对 LLM 模型完全隐藏**，确保零工具列表膨胀、零闲置 Token 损耗；
   - `hooks.json` 的内联微章严格维持 `systemMessage: ""` + `metadata.user_markdown`。
2. **极速零阻塞 Hook 物理红线（延续 `D-004` / `D-009` / `D-010`）**：
   - `dist/hook-probe.cjs` 永久严禁引入 `node:crypto`、网络 I/O、`/proc` 探测或递归目录扫描；
   - 顺序基准测试继续强制双指标：`in-process JS <= 8.0ms` 且配对裸 V8 增量 `pairedDeltaMedianMs <= 20.0ms`（名义负载 `<= 50.0ms`，硬上限 `<= 100.0ms`）。
3. **100% 本地只读与零密钥触碰（Read-Only & Zero-Secret）**：
   - 严守 `ReadOnlyLsClient` 5 方法只读 Connect-RPC 白名单与 `file:...?mode=ro` SQLite 约束；
   - BYOK / Workspace / OAuth 计费态探测**严禁读取、解析、缓存或输出任何 API Key、Token 或 `~/.config/antigravity/byok-secrets.json` 文件内容**（仅允许检查文件存在性 / `statSync` 元数据与非敏感 RPC 字段）。
4. **同源视图内核 + 双轨宿主适配（Shared View Core, Dual-Track Host Delivery）**：
   - `src/ui/hud-view.ts`、`src/ui/fleet-view.ts` 与 `sidecars/pulse_cockpit/styles.css` 保持唯一视图真相源，经 `PulseTransportAdapter` 抽象同时驱动 **Track A（常驻 `Sidecar`，兼容 `sidecar://antigravity-pulse/pulse_cockpit/hud` `D-002`）** 与 **Track B（SEP-1865 `MCP Apps ui://`，满足 Marketplace 免 Sidecar 上架规则）**。
5. **全桶短板与多计费制度诚实呈现（Multi-Bucket & Billing Honesty）**：
   - 算力预算仲裁联检 `gemini-5h`、`gemini-weekly`、`3p-5h`、`3p-weekly` 四维短板；
   - 对 Workspace Team / PAYG / GCP ADC 账户，**严禁渲染消费者 `5h / Weekly` 重置倒计时或引导至 `one.google.com/ai/credits`**；对 BYOK 账户明确提示“按 API 计费且无计划配额自动回退”。
6. **零外部运行时依赖与预构建追踪（延续 `D-005` / `D-006`）**：
   - 所有新增产物（含内联 `@modelcontextprotocol/ext-apps` 协议桥的单文件 `ui://` HTML 字符串模板）均在构建期由 `esbuild` 静态编译进 git 追踪的 `dist/` 与 `sidecars/pulse_cockpit/dist/`，终端用户克隆即装、零 `npm install`，保持 `node` / `agy-node` 自动回退。

### 1.2 目标系统全景架构图

```mermaid
flowchart TB
  subgraph Sources["多通道只读信号源"]
    Hook["hooks.json 极速探针<br/>(零 OpenSSL, JS &lt;=8ms)"]
    RPC["5 方法只读 Connect-RPC 白名单<br/>(ModelConfig / Quota / Traj / Meta / Steps)"]
    FS["只读三源拓扑 &amp; 状态元数据<br/>(subagents / swarm / annotations / stat-only BYOK)"]
    CliStdin["agy CLI /statusline stdin JSON<br/>(300ms 节流, auto-compact ctx%)"]
  end

  subgraph Bus["PULSE_STATE_DIR v2 原子总线 (0700/0600)"]
    Ring["events.ring.jsonl"]
    Snap["live-snapshot.json / model-map.json"]
    QuotaCache["quota-cache.json"]
    Ledger["finops-ledger.jsonl (新增 1 MiB 滚动账本)"]
    Cfg["config.json / stamp-dedup.json"]
  end

  subgraph Core["共享零依赖领域引擎 (src/core/)"]
    Cat["model-catalog v2<br/>(Neon/Helium 归一化 + 废弃提示)"]
    Orch["orchestrator-detector (新增)<br/>(Plan ⇄ Exec 接力归因)"]
    Bill["billing-regime (新增)<br/>(5 态计费制度零密钥识别)"]
    Fin["finops-calculator (新增)<br/>(2027 缓存读写 + 影子美元 + Overthinking)"]
    Base["state-machine / topology / timeline / fleet / etag"]
  end

  subgraph Delivery["六大交付表面 (Track A 完整版 + Track B Marketplace 版)"]
    S1["1. 聊天零 Token 微章<br/>(正常接力降噪)"]
    S2["2. Sidecar 伴随舱 (Track A)<br/>(/hud AUX_PANE &amp; /fleet SIDEBAR)"]
    S3["3. MCP Apps ui:// (Track B)<br/>(inline / aux_pane / global)"]
    S4["4. agy-pulse statusline (新增)<br/>(Antigravity 版 claude-hud)"]
    S5["5. waybar / tmux / TUI top<br/>(跨桌面全局状态栏)"]
    S6["6. agy-pulse report (新增)<br/>(FinOps 缓存与成本审计报告)"]
  end

  Hook -->|"O_APPEND"| Ring
  RPC --> Core
  FS --> Core
  Ring --> Core
  CliStdin --> S4

  Core -->|"tmp + renameSync"| Snap
  Core -->|"tmp + renameSync"| QuotaCache
  Fin -->|"去重 O_APPEND"| Ledger
  Cfg <--> Core
  Snap -->|"Bus-First &lt;1ms"| S4
  Ledger --> S6

  Core -->|"HTTP + 34B ETag"| S2
  Core -->|"Hybrid Bus / On-Demand RPC"| S3
  Hook -.->|"0-Token user_markdown"| S1
  Snap --> S5
  Cat --> Base
  Orch --> Base
  Bill --> Base
  Fin --> Base
```

---

## 2. 目标目录结构、双轨分发与品牌辨识度设计（吸收 `P2.7`）

### 2.1 目标仓库增量目录布局

以下仅标注相对于 `v0.1.0` 冻结目录树（见 [00_MASTER_IMPLEMENTATION_BLUEPRINT.md §2](../plans/00_MASTER_IMPLEMENTATION_BLUEPRINT.md)）的新增与演进点；所有未列出文件保持原位与原契约：

```text
antigravity-pulse/
├── .antigravity-plugin/
│   └── plugin.json                        # [新增 · Wave 4] Marketplace 权威清单 (name: "model-pulse", 含 $schema/license/keywords)
├── plugin.json                            # [更新 · Wave 4] 根清单（保留 "antigravity-pulse" 兼容本地 Git 安装；补齐 $schema/license/keywords）
├── hooks.json                             # [保持] "pulse-telemetry" 包装 + 零 Token 微章
├── mcp_config.json                        # [演进 · Wave 1] 服务键缩短为 "pulse"（L-023 / D-012：28ch/22ch 前缀）并指向 dist/mcp.cjs（Wave 4 新增 ui:// 与 App-Only RPC）
├── assets/logo.svg                        # [保持] 1:1 透明留白 10% 亮暗高对比 Pulse 图标
├── src/
│   ├── types/
│   │   ├── telemetry.ts                   # [演进 · Wave 1-3] ComputeBudgetAdvice v2、OrchestratorTurnMeta、BillingRegimeView、FinOpsSummary
│   │   └── mcp-app.ts                     # [新增 · Wave 4] SEP-1865 ui:// 资源、_meta 入口与 App-Only RPC 契约
│   ├── state/
│   │   └── state-dir.ts                   # [演进 · Wave 3-4] 新增 finops-ledger.jsonl (1 MiB 滚动) 与兼容 plugin_data 目录探测
│   ├── core/
│   │   ├── model-catalog.ts               # [演进 · Wave 1] -4- 代际归一化、Neon/Helium 五档分类、Argon 废弃元数据
│   │   ├── quota-calculator.ts            # [演进 · Wave 1/3] 四维短板计算与多计费态适配
│   │   ├── orchestrator-detector.ts       # [新增 · Wave 2] Planner ⇄ Executor 接力角色归因与切换分类
│   │   ├── billing-regime.ts              # [新增 · Wave 3] 五态计费制度零密钥识别器
│   │   ├── finops-calculator.ts           # [新增 · Wave 3] 2027-01-12 缓存读写公式、影子成本与 Overthinking 审计
│   │   ├── timeline-builder.ts            # [演进 · Wave 2/3] 叠加 orchestratorRole 与 turnFinOps
│   │   └── fleet-builder.ts               # [演进 · Wave 3] 增加项目级 shadowCostUsd 与 cacheSavedUsd 聚合
│   ├── ui/
│   │   ├── transport.ts                   # [新增 · Wave 4] PulseTransportAdapter (HTTP Sidecar / MCP App Bridge 双实现)
│   │   ├── hud-view.ts                    # [演进 · Wave 2-4] Plan ⇄ Exec 徽章、自适应 Fuel Bar、FinOps 折叠摘要、一键附加诊断
│   │   ├── fleet-view.ts                  # [演进 · Wave 3-4] 多计费态表头与 Top 5 Shadow USD 排序切换
│   │   └── main.ts                        # [演进 · Wave 4] 默认注入 SidecarHttpTransport
│   ├── apps/                              # [新增 · Wave 4] SEP-1865 MCP Apps 打包入口（构建期静态内联为单文件 HTML）
│   │   ├── mcp-cockpit-entry.ts           #   ui://model-pulse/cockpit.html (aux_pane + global)
│   │   └── mcp-card-entry.ts              #   ui://model-pulse/card.html (inline, scrollable: false)
│   ├── mcp/
│   │   ├── app-resources.ts               # [新增 · Wave 4] resources/list & resources/read 与内联 HTML 生成
│   │   ├── embed-card.ts                  # [保留] 无 UI 能力客户端 / CLI <agent-embed> 优雅降级路径
│   │   └── server.ts                      # [演进 · Wave 1/4] 预算 v2、能力协商、Bus-First 混合轮询与 App-Only RPC
│   └── cli/
│       ├── statusline.ts                  # [新增 · Wave 2] agy CLI v1.5.30 /statusline stdin/ANSI 极速处理器
│       ├── report.ts                      # [新增 · Wave 3] FinOps 缓存冷重写与成本审计报告生成器
│       └── main.ts                        # [演进 · Wave 2-3] 注册 statusline 与 report 子命令
├── scripts/
│   ├── build.mjs                          # [演进 · Wave 4] 增加单文件 ui:// HTML 产物构建（esbuild IIFE 内联）
│   └── pack-marketplace.mjs               # [新增 · Wave 4] 产出剔除 sidecars/ 的 Track B Marketplace 发行包并执行 strict 校验
└── dist/
    ├── mcp-app-cockpit.html               # [新增 · Wave 4 · Git 追踪] 自包含单文件驾驶舱 (< 250KB, default-src 'none')
    └── mcp-app-card.html                  # [新增 · Wave 4 · Git 追踪] 自包含内联状态卡 (< 120KB, default-src 'none')
```

### 2.2 双轨发行矩阵（Track A 本地完整版 vs Track B Marketplace 合规版）

由于官方 Marketplace 分发机制**不打包 `sidecars/`**，同时本机直装用户仍受益于常驻 `Sidecar` 的毫秒级 `fs.watch` 实时推送与 `sidecar://` 胶囊直达，架构采用“同一套源码仓库、双轨打包输出”：

| 对比维度 | Track A：本地 Git 安装完整版（`scripts/install.mjs`） | Track B：Marketplace 合规版（`scripts/pack-marketplace.mjs`） |
| :--- | :--- | :--- |
| **包含组件** | `hooks.json` + `mcp_config.json` + `sidecars/pulse_cockpit/` + `skills/model-pulse/` + `bin/agy-pulse*` | `.antigravity-plugin/plugin.json` + `hooks.json` + `mcp_config.json` + `skills/model-pulse/` + `dist/mcp-app-*.html`（**剔除 `sidecars/`**） |
| **交互 UI 宿主** | 常驻 `Sidecar`（`/hud` + `/fleet`，`sidecar://`）**优先**；同时注册 `MCP Apps` | **SEP-1865 `MCP Apps`**（`ui://model-pulse/cockpit.html` 挂载 `aux_pane` & `global`；`card.html` 内联） |
| **数据采集链路** | 常驻 Sidecar 轮询并写入 `$PULSE_STATE_DIR`；MCP / CLI 走 `Bus-First` | `dist/mcp.cjs` 在无新鲜总线快照时**按需直调只读 `ReadOnlyLsClient`**（`1500ms` 超时） |
| **插件 `rules/`** | 0（严守 `D-007` 零闲置 Token） | 0（严守 `D-007` 零闲置 Token） |
| **校验门禁** | `agy plugin validate <installed-dir> --strict --json` | `agy plugin validate <marketplace-staging-dir> --strict --json` |

### 2.3 品牌辨识度与同名防撞策略

针对开源生态中已存在的 VS Code 底部状态栏同名扩展 `codavidgarcia/antigravity-pulse`，从三个层面明确隔离：
1. **Marketplace 与对外展示名**：统一使用 **`Model Pulse`**（`displayName: "Model Pulse"`，满足官方禁止以 `Antigravity`/`Gemini`/`Claude`/`Cursor` 开头的命名规范），副标题突出 *“Multi-Agent Topology, Routing Trust & FinOps Cockpit”*。
2. **CLI 与协议命名空间**：CLI 维持 **`agy-pulse`**；新 MCP App URI 采用 **`ui://model-pulse/...`**；Marketplace 清单 `.antigravity-plugin/plugin.json` 建议使用机器名 **`"model-pulse"`**（仓库目录与 Track A 本地安装名保持 `antigravity-pulse` 以兼容现有脚本与旧深链）。
3. **状态目录平滑兼容**：`resolveStateDir()` 按以下顺序解析，确保 Track A 与 Track B 绝不发生总线脑裂：
   1. `ANTIGRAVITY_PULSE_STATE_DIR`（显式环境变量优先）；
   2. `PLUGIN_DATA`（由宿主自动注入）；
   3. 若 `<appDataDir>/plugin_data/antigravity-pulse` 已存在，优先复用历史数据目录；
   4. 否则回退 `<appDataDir>/plugin_data/model-pulse`（若由 `"model-pulse"` 清单挂载）。

---

## 3. 第二代模型目录、路由核验与全桶配额治理设计（吸收 `P0.1` & `P0.2`）

### 3.1 `canonicalBaseModel` 与路由核验误报根除（`src/core/model-catalog.ts`）

针对本机实测 `modelId: "gemini-helium-xhigh"` vs `responseModel: "gemini-4-helium"` 导致的假阳性 `mismatch_or_fallback`，重构 `canonicalBaseModel()` 与匹配优先级：

```ts
// 目标实现规约（src/core/model-catalog.ts）
function canonicalBaseModel(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\((xhigh|high|medium|med|low|minimal|extra)\)/gi, '')
    .replace(/[\s._]+/g, '-')
    // 关键修复：统一剥离 Gemini 代际中缀（gemini-4-helium -> gemini-helium）
    .replace(/^gemini-4-(neon|carbon|helium|hydrogen|argon)(?=-|$)/i, 'gemini-$1')
    .replace(/-(xhigh|high|medium|med|low|minimal|extra)$/i, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
```

**匹配判定增强规则**：
1. 当 `requestedModel.raw` 与 `servedModel.modelEnum` 精确一致（如均为 `MODEL_PLACEHOLDER_M559`），且经上述规约后的 base model 相等、同时不存在 effort/tier 降级时，**严格判为 `'matched'`**。
2. 当 `requestedModel` 是 `Orchestrator` 组合模式（`M537` / `M667` / `M669` / `M681`）时，路由判定交由第 4.2 节 `orchestrator-detector.ts` 细化为 `'matched'`（正常接力）或 `'routed'`，不再与异常降级混淆。
3. 支持 `effortTier: 'minimal'`（匹配 Gemini Helium 新增的近零思考档位）及 `Extra` 标签映射为 `'xhigh'`。

### 3.2 `classifyModelTier` v2 五档矩阵与废弃模型提醒

| 语义档位 (`ModelTier`) | 匹配规则（优先级自上而下） | 典型模型示例 | Flexoki 色板语义 |
| :--- | :--- | :--- | :--- |
| **`orchestrator`** | `isOrchestrator \|\| family === 'auto' \|\| effortTier === 'auto'` | `Orchestrator (Neon)`、`Orchestrator (Carbon)`、`Auto` | Amber 琥珀色 |
| **`apex`** | `effortTier === 'xhigh'` **或** (`effortTier === 'high'` 且命中 `/\b(neon|carbon|opus)\b/i`) **或** `/\bargon\b/i`（遗留高价重定向） | **`Gemini Neon (High/XHigh)`**、`Gemini Carbon (High)`、`Gemini Helium (XHigh)`、`Gemini Hydrogen (XHigh)`、`Claude Opus 5.5 (High)` | Purple 紫墨色 |
| **`fast`** | `effortTier === 'minimal' \|\| effortTier === 'flash'` **或** `/\b(flash|flash[-_]lite|haiku)\b/i` **或** (`/\b(helium|hydrogen)\b/i` 且 `effortTier === 'low'`) | `Gemini Helium (Low/Minimal)`、`Gemini Hydrogen (Low)`、`Gemini 3.5 Flash-Lite`、`Claude Haiku` | Cyan 青墨色 |
| **`workhorse`** | 其余常规模型与档位 | `Gemini Helium (High/Med)`、`Gemini Hydrogen (High/Med)`、`Gemini Neon (Med/Low)`、`Gemini Carbon (Med/Low)`、`Claude Sonnet 5.5` | Blue 蓝墨色 |
| **`alert`** | 仅用于运行时 `retryCount > 0` 或真实降级告警态 | 状态徽章覆盖渲染 | Coral 红墨色 |

> **废弃模型显式提示（`deprecationInfo`）**：在 `ModelConfigEntry` 上新增可选只读字段 `deprecationInfo?: { deprecated: true; sunsetDate: string; redirectTo: string; note: string }`。当检测到历史轨迹或请求引用 `gemini-4-argon` 时，自动提示：`2026-12-15 已废弃，API 自动重定向至 gemini-4-carbon 并按 Carbon ($4/$20) 高价计费`。

### 3.3 `[CONTRACT_CHANGE_REQUEST] D-012`：`ComputeBudgetAdvice` v2 与四维短板仲裁器

更新 [`src/types/telemetry.ts`](../../src/types/telemetry.ts) 中 `ComputeBudgetAdvice`，消除非法的 `'argon'` 枚举并纳入全部 4 个配额桶短板感知：

```ts
export interface QuotaBottleneckRef {
  bucketId: string;
  window: '5h' | 'weekly' | string;
  remainingPct: number;
  resetInLabel: string;
}

export interface ComputeBudgetAdvice {
  generatedAt: string;
  conversationId: string | null;
  billingRegime?: string; // Wave 1 预留可选字符串；Wave 3 (D-014) 收窄为必填 BillingRegimeId
  activeModel: {
    displayName: string;
    responseModel: string;
    tier: ModelTier;
  } | null;
  contextWindowPct: number | null;
  quota: {
    gemini5hRemainingPct: number | null;
    geminiWeeklyRemainingPct: number | null;
    thirdParty5hRemainingPct: number | null;
    thirdPartyWeeklyRemainingPct: number | null;
    resetInLabel: string | null;
  };
  /** 全部已监测桶中剩余比例最低的短板桶（例如 3p-weekly 12.5%）。 */
  bottleneckBucket: QuotaBottleneckRef | null;
  /** 当第三方模型族配额告急而 Gemini 配额充裕时置为 true。 */
  crossFamilyFallbackSuggested: boolean;
  /** 严格对齐宿主 invoke_subagent / run_workflow 合法枚举。 */
  recommendedSubagentModel: 'inherit' | 'pro' | 'flash' | 'flash_lite';
  /** 供人读与自定义子代理显式绑定的推荐模型名。 */
  recommendedDisplayModel: string | null;
  reason: string;
  warnings: string[];
}
```

**四维短板仲裁决策矩阵（`evaluateComputeBudget` v2）**：

| 触发条件（按优先级短路，与 `WAVE_1_MODEL_QUOTA_PLAN.md` §4.2 严格一致） | `recommendedSubagentModel` | `recommendedDisplayModel` | 关键附加字段 / 告警 |
| :--- | :--- | :--- | :--- |
| **1.** `gemini5h < 15%` **或** `geminiWeekly < 10%` | `'flash_lite'` | `'Gemini Helium (Low)'` | `CRITICAL`：优先保主会话收尾 |
| **2.** `gemini5h < 25%` **或** `geminiWeekly < 20%` **或** (`runningApexNodes >= 3 && gemini5h < 40%`) | `'flash'` | `'Gemini Helium (Medium)'` | 严控并发旗舰扇出 |
| **3.** `taskKind === 'exploration'` 且 (`gemini5h < 50%` \|\| `planned >= 3`) | `'flash'` | `'Gemini Helium (Medium)'` | 探索检索类任务默认轻量化 |
| **4.** (`planned >= 4 && (gemini5h ?? 100) < 55%`) **或** (`projectedHeavyCount >= 5 && (gemini5h ?? 100) < 50%`) *(延续 `v0.1.0` 扇出保护)* | `'flash'` | `'Gemini Helium (Medium)'` | 高扇出并行保护 |
| **5.** 主会话为 Claude 族 **且** (`3p-5h < 20%` \|\| `3p-weekly < 15%`) **且** `(gemini5h ?? 0) >= 40%` | `'flash'` | `'Gemini Helium (High)'` | `crossFamilyFallbackSuggested: true`，明确指出 `3p` 短板桶 |
| **6.** `gemini5h` 位于 `25%..45%`（替代旧 `'argon'` 分支） | `'pro'` | `'Gemini Helium (High)'` | 均衡性价比档位，避免直接继承 `Neon/Carbon XHigh` |
| **7.** 其余健康区间或 `gemini5h === null` | `'inherit'` | `activeModel?.displayName ?? null` | 安全继承当前主会话模型 |

---

## 4. 原生 `agy` CLI `/statusline` 引擎与 `Orchestrator` 双模型接力观测（吸收 `P1.3` & `P1.4`）

### 4.1 `agy-pulse statusline`（`src/cli/statusline.ts`）协议与融合管道

打造 **Antigravity 版 `claude-hud`**：利用 `agy` CLI `v1.5.30` 原生 `/statusline` 管道，以零侵入方式在终端提示符底部实时呈现 `Model + Effort + Context(auto-compact 对齐) + Subagent 拓扑计数 + Routing 校验徽章 + 5h/Weekly 短板配额`。

```mermaid
sequenceDiagram
  participant CLI as agy CLI TUI (300ms 节流)
  participant SL as agy-pulse statusline
  participant Bus as PULSE_STATE_DIR 总线

  CLI->>SL: stdin JSON (model / context_window / quota / subagents / cost / cycle_mode)
  SL->>SL: 限时 25ms 非阻塞解析 stdin (严守 5s 超时红线)
  SL->>Bus: 读取 live-snapshot.json 与 config.json (≤1ms, 零网络 I/O)
  Bus-->>SL: 叠加 servedModel / routingStatus / Orchestrator 角色 / 活跃节点数
  SL->>SL: 按 terminal_width 与 codePointDisplayWidth 裁剪并着 Flexoki ANSI 色
  SL-->>CLI: stdout 1 行 (compact) 或 2 行 (with-subagents), 无条件 exit 0
```

**命令接口与配置方式**：
```bash
# 用户在 agy CLI 交互界面中一键挂载：
/statusline agy-pulse statusline --layout two-line

# 也可通过 CLI 参数调试或管道回放：
agy-pulse statusline [--layout <compact|two-line>] [--no-color] [--show-cost] [--state-dir <path>]
```

**两行布局渲染示例（`two-line` 模式，复刻并超越 `claude-hud` 信噪比）**：
```text
[Neon·H ✓] CTX 34% ████░░░░░░ | 5h 86% (3h05m) · 3pWk 12%! | $0.42 · Cache 91% | plan
  ↳ 3 agents: ⚡Research(Helium·H) · 🔧Coder(Helium·M) · 🧠Auditor(Carbon·H)
```

**可靠性防熔断护栏**：
1. `agy` CLI 规定状态栏命令连续失败 30 次即自动禁用。因此 `src/cli/statusline.ts` 必须全局 `try/catch` Fail-Open，**任何 JSON 缺失、总线文件损坏或并发写入竞态均无条件 `exit 0`**，退化为仅渲染 `stdin` 基础字段或简洁单行占位。
2. 若 `context_window.used_percentage` 已由 CLI 传入，**优先采用该值**（已对齐 `auto-compaction` 自动压缩天花板与 `AGY_CLI_AUTO_COMPACT_OVERRIDE`），不再用原始容量重算而产生口径偏差。
3. 复用 `src/cli/top-tui.ts` 已验证的 East Asian/Emoji `codePointDisplayWidth` 算法（`L-018`），杜绝中文会话标题或宽字符造成终端换行抖动。

### 4.2 `Orchestrator`（Planner ⇄ Executor）接力识别器（`src/core/orchestrator-detector.ts`）

针对 `Orchestrator (Neon)` (`M537`) 与 `Orchestrator (Carbon)` (`M667`) 同一 `cascadeId` 内频繁出现的合法双模型交替，引入独立纯函数模块 `orchestrator-detector.ts`：

```ts
export type OrchestratorRole = 'planner' | 'executor' | 'standalone';

export type TurnTransitionKind =
  | 'none'
  | 'orchestrator_handoff'     // Planner -> Executor（如 exit_plan_mode 后正常接力）
  | 'orchestrator_review'      // Executor -> Planner（如 [plan review due] 或遇阻重规划）
  | 'manual_or_auto_switch'    // 非 Orchestrator 会话内用户或 Auto 切换模型
  | 'fallback_downgrade';      // 同请求发生重试/降级/意外型号偏移

export interface OrchestratorTurnMeta {
  orchestratorRole: OrchestratorRole;
  transitionKind: TurnTransitionKind;
  plannerModelLabel: string | null;
  executorModelLabel: string | null;
}

export interface OrchestratorSplitSummary {
  isOrchestratorSession: boolean;
  activeRole: OrchestratorRole;
  plannerModel: string | null;
  executorModel: string | null;
  plannerTurns: number;
  executorTurns: number;
  plannerMs: number;
  executorMs: number;
  plannerTokens: number;
  executorTokens: number;
  handoffCount: number;
  reviewCount: number;
}
```

**角色归因判定优先级**：
1. **显式工具/步骤边界信号（最高置信）**：前一 Turn 末步含 `exit_plan_mode` 工具调用 ➔ 下一 Turn 标为 `'executor'`（`'orchestrator_handoff'`）；当前 Turn 首步含 `enter_plan_mode` 或 `[plan review due]` 注入 ➔ 标为 `'planner'`（`'orchestrator_review'`）。
2. **双模型配对签名（次高置信）**：仅在 `isOrchestratorSession === true` 时生效——集合内权重最高者（`Carbon > Neon > Opus` 或同模型更高 `effortTier`）归为 `'planner'`，执行侧较低成本/较高吞吐模型（`Helium / Hydrogen / Sonnet` 或同模型更低 `effortTier`）归为 `'executor'`。
3. **默认**：非 `Orchestrator` 会话统一标为 `'standalone'`。

**跨表面联动体验**：
- **Hero Card（`/hud`）**：当 `isOrchestratorSession` 为真时，铭牌升级为双角色接力条：`🧠 Plan: Neon (H) ⇄ ⚡ Exec: Helium (H)`，当前活跃侧高亮呼吸灯。
- **Timeline 火焰轴**：每轮显示紧凑 `PLAN`（紫框）或 `EXEC`（青框）徽章，顶部新增一行 **Split Ledger**（如 `Plan 3轮 · 41%耗时 · $0.18 | Exec 14轮 · 59%耗时 · $0.24`）。
- **`smart` 内联微章防刷屏（`config.json` 新增开关 `stampOnOrchestratorHandoff: false`）**：默认屏蔽正常的 `orchestrator_handoff` / `orchestrator_review` 刷屏，仅在首次配对确立、跨组合切换（如从 `Neon ⇄ Helium` 改为 `Carbon ⇄ Hydrogen`）或触发 `fallback_downgrade` 时输出单行回执。

---

## 5. 多计费制度自适应与 2027 缓存感知 FinOps 精算引擎（吸收 `P1.5` & `P2.6`）

### 5.1 五态计费制度零密钥识别器（`src/core/billing-regime.ts`）

```ts
export type BillingRegimeId =
  | 'consumer_metered'         // 个人 AI Pro / Ultra（5h + Weekly 重置桶）
  | 'byok_gemini_api'          // 个人桌面端 BYOK Gemini API Key（直连 API 计费，无回退）
  | 'workspace_shared_team'    // Google Workspace Team Standard / Premium 共享池
  | 'workspace_or_gcp_payg'    // Workspace PAYG AI Credits 或 GCP Vertex PAYG (AGY_ADC_AUTH)
  | 'count_metered_or_trial';  // 免费/试用/按次计数型桶或信息型分组
```

| 识别态 | 零密钥判定规则（严禁读取秘密文件明文） | 底部 Fuel Bar / 状态栏自适应文案 | 合规红线 |
| :--- | :--- | :--- | :--- |
| **`consumer_metered`** | 存在标准 `gemini-5h` / `gemini-weekly` 浮点 `remainingFraction` 桶且非 BYOK | `Gemini 5h: 86.0% (3h05m) · Wk: 40.8% \| 3p Wk: 12.5%!` | 延续现行 8 位精度与重置倒计时 |
| **`byok_gemini_api`** | `env.GEMINI_API_KEY` 非空（仅判断布尔值）**或** `apiProvider` 指向直连 Gemini API **或** `existsSync(~/.config/antigravity/byok-secrets.json)`（**零 `readFileSync`!**）+ 无计划配额扣减 | `BYOK API Key · 本树影子成本 $0.42 · Cache 91% · ⚠ 无计划回退` | 提示第三方 Claude 不可用且达限流不自动切回计划 |
| **`workspace_shared_team`** | `RetrieveUserQuotaSummary` 返回不含 `5h`/`weekly` 重置桶的 `Teams` 信息组 | `Gemini Teams Quota（共享配额） · 本树 $0.42 / 248k tok` | **严禁渲染 `5h/Weekly` 倒计时与 `one.google.com/ai/credits` 链接** |
| **`workspace_or_gcp_payg`** | `AGY_ADC_AUTH` 环境变量为真 **或** 仅存在 `Workspace AI Credits` / PAYG 信息组 | `PAYG 按量计费 · 本树预估 $0.42 · Cache 91%` | 严禁显示消费级重置计时 |
| **`count_metered_or_trial`** | 仅存在 `remainingAmount` 计数型字段或缺失桶数据 | `<N> remaining` 或 `Quota info unavailable · 按 Token 追踪` | 对齐 CLI `v1.5.29` 修复语义，不误报 `0.0% 耗尽` |

### 5.2 2027 隐式缓存物理模型、影子成本与 Overthinking 审计（`src/core/finops-calculator.ts`）

内置带生效日期的版本化单价表（USD / 1M Tokens，参考 2026-12 官方定价），并显式区分 **2027-01-12 前后缓存写入计价规则**：

```ts
export interface ModelPricingEntry {
  modelKey: string;              // 归一化基名，如 "gemini-4-carbon" | "gemini-helium"
  inputUsdPer1M: number;
  outputUsdPer1M: number;        // 含 thinkingOutputTokens
  cacheReadMultiplier: number;   // 0.05 (95% 折扣)
  cacheWriteMultiplier: number;  // 2027-01-12 前按 1.0；2027-01-12 起按 1.25（可配置预览）
  minCacheTtlMs: number;         // 300_000 (5 分钟保底 TTL)
}
```

**默认内置单价表（USD / 1M Tokens）**：
- `gemini-4-carbon`（含废弃重定向的 `gemini-4-argon`）：输入 `$4.00` / 输出 `$20.00` / 缓存读 `$0.20`（`0.05x`）
- `gemini-4-neon`：输入 `$3.00` / 输出 `$15.00` / 缓存读 `$0.15`（`0.05x`）
- `gemini-helium` / `gemini-4-hydrogen`：输入 `$1.50` / 输出 `$7.50` / 缓存读 `$0.075`（`0.05x`）
- `gemini-3.5-flash-lite` / `gemini-3.1-flash-lite`：作为低价基线配置（支持用户在 `config.json` 覆盖自定义单价以匹配企业折扣）
- `claude-opus-5-5` / `claude-sonnet-5-5`：默认标记 `pricingEstimated: true` 并在报告中显著提示“按公开列表价估算（Shadow USD），非实际账单”。

**核心核算与诊断公式**：
1. **单轮影子成本（Shadow USD）**：
   - 未命中输入（视为潜在 Cache Write）：`writeCost = (inputTokens / 1e6) * inputUsdPer1M * effectiveWriteMultiplier`（`effectiveWriteMultiplier` 在 `ts >= 2027-01-12T00:00:00Z` 或开启 `preview2027CachePricing` 时取 **`1.25`**，之前取 `1.0`）；
   - 缓存命中输入：`readCost = (cacheReadTokens / 1e6) * inputUsdPer1M * 0.05`；
   - 输出与思考：`outCost = (outputTokens / 1e6) * outputUsdPer1M`；
   - `shadowCostUsd = writeCost + readCost + outCost`。
2. **缓存净节约金额（`cacheSavedUsd`）**：对比完全无缓存基线 `((inputTokens + cacheReadTokens) / 1e6) * inputUsdPer1M - (writeCost + readCost)`（注：当启用 `1.25x` 时，若单轮几乎全冷写则可能出现负节约，**诚实透出冷写溢价成本**！）。
3. **两类缓存失效根因分类（Cache Bust Diagnostics）**：
   - 计算同 `cascadeId` 相邻两轮时间差 `interTurnGapMs` 与 `cacheReadTokens` 断崖下跌（跌幅 `> 50%` 且未命中 `inputTokens > 8_000`）：
     - 若 **`interTurnGapMs > 300_000`（`> 5 分钟`）** ➔ 标记 **`ttl_cold_rewrite`（闲置过 TTL 冷重写）**，建议在连续高频任务中保持活跃或及时 `/compact`；
     - 若 **`interTurnGapMs <= 300_000`** ➔ 标记 **`prefix_mutation_bust`（疑似前缀变动/工具集合改写失效）**，提醒检查动态规则或 MCP 工具热重载。
4. **Overthinking 审计（`estimatedHeliumSavingsUsd`）**：
   - 沿用并强化 `timeline-builder.ts` 现有 `isOverthinkingTurn()`：当 `tier === 'apex'` 且 `thinkingRatioPct >= 80%` 且 `responseOutputTokens <= 500` 时，估算将同量 Token 切至 `gemini-helium` 的潜在节约差额，汇总至 `report`。

### 5.3 本地滚动精算账本与 `agy-pulse report` CLI（`src/cli/report.ts`）

- **账本文件**：`$PULSE_STATE_DIR/finops-ledger.jsonl`（权限 `0600`，单行 JSON，超过 `1 MiB` 自动滚动至 `finops-ledger.prev.jsonl`），按 **`turnKey = "<cascadeId>:<firstStepIndex>"`** 去重（Sidecar 内存维持最近 `2048` 个已落账键，启动时仅扫描末段去重），严禁记录任何对话正文或代码片段（仅存时间戳、ID 哈希/标题、项目名、模型、Token 数、间隙毫秒、`cacheBustKind` 与 `shadowCostUsd`）。
- **CLI 命令设计**：
  ```bash
  # 汇总最近 5h / 24h / 7d / 30d 的影子成本、2027 缓存写惩罚与冷重写诊断
  agy-pulse report [--window <5h|24h|7d|30d>] [--group-by <project|model|cascade|day>] [--format <text|json|markdown>] [--cache-policy <auto|legacy|2027-01-12>]
  ```
- 输出核心摘要模块：总影子成本（USD）、Prompt Cache 命中率与净节约/冷写溢价、`ttl_cold_rewrite` vs `prefix_mutation_bust` 次数分布、**Top 5 Overthinking 会话与推荐切至 `Helium` 的潜在节省金额**、以及 `Orchestrator` `Planner vs Executor` 成本分账。

---

## 6. SEP-1865 `MCP Apps (ui://)` + `Sidecar` 双轨交互架构（吸收 `P2.7`）

### 6.1 传输解耦层（`src/ui/transport.ts` · `PulseTransportAdapter`）

为了零代码分叉地复用全部 Flexoki `hud-view.ts` / `fleet-view.ts` / `styles.css`，引入最小传输适配器接口：

```ts
export interface PulseTransportAdapter {
  readonly mode: 'sidecar-http' | 'mcp-app-bridge';
  fetchHud(params: { conversationId?: string | null; etag?: string | null }): Promise<HudSnapshotResponse | UnchangedEtagResponse>;
  fetchTimeline(params: { conversationId?: string | null; scope: 'conversation' | 'tree'; etag?: string | null }): Promise<TimelineSnapshotResponse | UnchangedEtagResponse>;
  fetchFleet(params: { etag?: string | null }): Promise<FleetSnapshotResponse | UnchangedEtagResponse>;
  updateConfig(patch: Partial<PulseUserConfig>): Promise<PulseUserConfig>;
  openConversation(cascadeId: string): Promise<boolean>; // Sidecar 用 toggleConversation；MCP App 可降级或复制提示
  attachNodeDiagnostics?(summaryText: string, label: string): Promise<void>; // MCP App 专属 updateModelContext
  onThemeChange(cb: (theme: 'light' | 'dark', vars?: Record<string, string>) => void): () => void;
}
```

**主题变量双向映射（兼容 `D-008` 与 `@modelcontextprotocol/ext-apps`）**：
- `SidecarHttpTransport`：保持读取宿主注入的 `--background`、`--foreground`、`--primary`、`--border` 与 `body !important` 覆盖 `preload.js` `#fafafa`；
- `McpAppBridgeTransport`：在 `app.connect()` 与 `onhostcontextchanged` 中调用 `applyDocumentTheme` / `applyHostStyleVariables`，并将标准 SEP-1865 变量映射至 `--pulse-*`（如 `--pulse-bg: var(--color-background-primary, var(--background, var(--pulse-paper)))`、`--pulse-fg: var(--color-text-primary, var(--foreground, var(--pulse-ink)))`），确保两种宿主下的 Flexoki 暖纸/黑曜石与 WCAG `>= 4.5:1` 对比度完全一致。

### 6.2 `dist/mcp.cjs` 协议扩展：`ui://` 资源与工具可见性矩阵

**`ui://` 资源列表（`resources/list` & `resources/read`）**：

| 资源 URI | MIME Type | `_meta` 配置 | 打包产物与体积预算 |
| :--- | :--- | :--- | :--- |
| `ui://model-pulse/cockpit.html` | `text/html;profile=mcp-app` | `{ ui: { prefersBorder: false } }`（默认 CSP `default-src 'none'`，纯内联零外网请求） | `dist/mcp-app-cockpit.html`（`< 250KB`） |
| `ui://model-pulse/card.html` | `text/html;profile=mcp-app` | `{ ui: { prefersBorder: false }, "com.google.antigravity/ui": { scrollable: false } }`（内联流式展开） | `dist/mcp-app-card.html`（`< 120KB`） |

**MCP 工具可见性与入口矩阵（严格守卫 `D-007` 零提示词膨胀）**：

| 工具名 | 可见性 (`_meta.ui.visibility`) | UI 资源与宿主入口 (`entrypoints`) | 数据源与安全护栏 |
| :--- | :--- | :--- | :--- |
| `pulse_status_card` *(升级)* | `["model", "app"]`（默认） | `ui://model-pulse/card.html`（对话内联卡片） | **能力协商降级**：宿主支持 `io.modelcontextprotocol/ui` 时返回 `content` + `structuredContent`；否则（如 `agy` CLI 或第三方 MCP 客户端）保持返回 `<agent-embed>` + Markdown 摘要 |
| `pulse_open_cockpit` *(新增)* | `["model", "app"]` | `ui://model-pulse/cockpit.html`；入口点：`aux_pane`（`title: "Model Pulse"`, `hideFloatingComposer: true`）与 `global`（`title: "Pulse Fleet"`） | **所有入参可选**（入口点启动时宿主会以 `{}` 调用）；返回紧凑摘要 + 轻量初始快照（严控 `< 1 MiB` 轨迹上限） |
| `pulse_get_compute_budget` *(v2)* | `["model", "app"]` | 无 UI（纯推理决策 JSON） | Wave 1 升级为 `ComputeBudgetAdvice` v2，移除 `'argon'`，输出四维短板与 `crossFamilyFallbackSuggested` |
| `pulse_set_preference` *(保留)* | `["model", "app"]` | 无 UI | 校验并原子更新 `$PULSE_STATE_DIR/config.json` |
| **`pulse_app_poll_snapshot`** *(新增)* | **`["app"]`（对模型完全隐藏！）** | 仅限 MCP App 前端通过 `app.callServerTool()` 调用 | **0 LLM Prompt Token**；支持 `view: "hud" \| "timeline" \| "fleet"` + `etag`（命中返回 `34B` `unchanged: true`）；前端并发上限 `<= 2`（远低于宿主 24 上限） |
| **`pulse_app_set_config`** *(新增)* | **`["app"]`（对模型完全隐藏！）** | 仅限 MCP App 前端点击开关/下拉框时即时触发 | 因宿主**不发送 `ui/resource-teardown`**，所有偏好变更必须即时落盘持久化，不依赖页面销毁回调 |

**MCP App 独有的双向赋能交互**：
- **异常节点一键注入对话上下文**：在 `ui://model-pulse/cockpit.html` 中点击异常子代理（`ERROR_OR_QUOTA` / `fallback_downgrade` / `Overthinking`）的 **`[+ 附加诊断]`** 按钮，调用 `app.updateModelContext()` 将紧凑的节点诊断文本作为可预览 pill 挂到用户下一条输入框上（严格仅响应用户点击，绝不自动注入）。
- **`Bus-First` 混合遥测解析**：`dist/mcp.cjs` 每次被调用（或 `pulse_app_poll_snapshot` 触发）时，优先读取 `$PULSE_STATE_DIR/live-snapshot.json`；仅当快照缺失或陈旧 `> 2500ms` **且** 当前进程持有 `ANTIGRAVITY_LS_ADDRESS` / `ANTIGRAVITY_CSRF_TOKEN` 时，回退执行一次只读 `ReadOnlyLsClient` 增量拉取（`1500ms` 超时）——无缝兼容 **Track B Marketplace 免 Sidecar 模式**。

---

## 7. 四波次正交实施路线图（Wave 1 → Wave 4）与契约变更规划

### 7.1 四波次依赖 DAG

```mermaid
flowchart LR
  W1["Wave 1 (v0.1.1): 代际对齐与配额止血<br/>P0.1 model-catalog v2 (Neon/Helium)<br/>P0.2 ComputeBudgetAdvice v2 (D-012)"]
  W2["Wave 2 (v0.2.0): CLI 融合与接力观测<br/>P1.3 agy-pulse statusline<br/>P1.4 orchestrator-detector (D-013)"]
  W3["Wave 3 (v0.3.0): 多计费与 2027 FinOps<br/>P1.5 5 态计费识别 + 自适应 Fuel Bar<br/>P2.6 finops-ledger + report (D-014)"]
  W4["Wave 4 (v1.0.0): 双轨 MCP Apps 与上架<br/>P2.7 PulseTransportAdapter + ui://<br/>Marketplace 打包与品牌升级 (D-015)"]

  W1 --> W2
  W2 --> W3
  W3 --> W4
```

### 7.2 各波次实施范围与预计 `[CONTRACT_CHANGE_REQUEST]` 台账

| 波次与目标版本 | 对应提议 | 核心交付文件（新增 / 修改） | 对应 `DECISION_LOG.md` 变更单 | 完成标志（Exit Criteria） |
| :--- | :--- | :--- | :--- | :--- |
| **Wave 1 (`v0.1.1`)** | `P0.1` + `P0.2` | `src/types/telemetry.ts`、`src/core/model-catalog.ts`、`src/mcp/server.ts`、`mcp_config.json`（`"pulse"` `L-023`）、`scripts/install.mjs`、`src/cli/top-tui.ts`、`src/sidecar/server.ts`、`tests/unit/core-catalog.test.ts`、`tests/unit/mcp-tools.test.ts` | **`D-012`**：`ComputeBudgetAdvice` v2（移除 `'argon'`，新增 `bottleneckBucket` / `crossFamilyFallbackSuggested` / `recommendedDisplayModel`）+ `mcp_config.json` `"pulse"` 键 | 本机 `M559 Helium (XHigh)` 路由状态恢复 `'matched'`；`M532 Neon (High)` 判为 `'apex'`；`3p-weekly 12.5%` 准确触发跨族降档提示 |
| **Wave 2 (`v0.2.0`)** | `P1.3` + `P1.4` | `src/core/orchestrator-detector.ts`、`src/core/timeline-builder.ts`、`src/hook/hook-probe.ts`、`src/sidecar/server.ts`、`src/cli/statusline.ts`、`src/cli/main.ts`、`src/ui/hud-view.ts` | **`D-013`**：`TimelineTurnItem` 叠加 `orchestratorRole`/`transitionKind`；`config.json` 增 `stampOnOrchestratorHandoff`；`agy-pulse statusline` 子命令 | `agy-pulse statusline` 端到端 `<15ms` JS 且无条件 `exit 0`；`Orchestrator (Neon)` Timeline 显示 `PLAN ⇄ EXEC` 分账且 `smart` 微章不再因正常接力刷屏 |
| **Wave 3 (`v0.3.0`)** | `P1.5` + `P2.6` | `src/types/rpc.ts`、`src/core/billing-regime.ts`、`src/core/finops-calculator.ts`、`src/core/quota-calculator.ts`、`src/core/timeline-builder.ts`、`src/core/fleet-builder.ts`、`src/state/state-dir.ts`、`src/sidecar/telemetry-engine.ts`、`src/sidecar/server.ts`、`src/mcp/server.ts`、`src/cli/report.ts`、`src/ui/hud-view.ts`、`src/ui/fleet-view.ts`、`tests/unit/mcp-tools.test.ts` | **`D-014`**：`BillingRegimeId`、`$PULSE_STATE_DIR/finops-ledger.jsonl` schema、`agy-pulse report`、`2027-01-12` 缓存写 `1.25x` 规则 | 5 态计费矩阵全覆盖且 Workspace 零消费者倒计时；`byok-secrets.json` 仅 `stat`/存在性检查零内容读取；`report` 精确区分 `ttl_cold_rewrite` 与 `prefix_mutation_bust` |
| **Wave 4 (`v1.0.0`)** | `P2.7` | `src/types/mcp-app.ts`、`src/ui/transport.ts`、`src/apps/mcp-cockpit-entry.ts`、`src/apps/mcp-card-entry.ts`、`src/mcp/app-resources.ts`、`src/mcp/server.ts`、`src/sidecar/server.ts`、`scripts/build.mjs`、`scripts/pack-marketplace.mjs`、`.antigravity-plugin/plugin.json`、`plugin.json` | **`D-015`**：SEP-1865 `ui://model-pulse/*` 资源与 App-Only RPC；Track A / Track B 双轨发行与 `$PULSE_STATE_DIR` 回退兼容 | Track A（含 Sidecar）与 Track B（无 Sidecar Marketplace 包）双双通过 `agy plugin validate --strict --json`；`dist/mcp-app-*.html` 无外网 URL 且 `default-src 'none'` 实机渲染通过 |

---

## 8. 八维验证门禁与风险缓释矩阵

### 8.1 每波次合入必过的八维验证门禁

1. **TypeScript 严格检查**：`npm run typecheck`（`tsc --noEmit`）零错误。
2. **零依赖预构建产物新鲜度与体积预算**：`npm run build` 成功；`dist/hook-probe.cjs` **严禁匹配 `node:crypto`**；`dist/mcp-app-cockpit.html < 250KB`、`dist/mcp-app-card.html < 120KB`。
3. **全量功能与契约单测**：`npm test` 中 `unit` + `contracts` + `e2e`（在 `v0.1.0` 109 项基线上随波次增量扩展）`100%` 通过；包含**只读 RPC 守卫**、**Workspace 零消费者链接守卫**与**BYOK 零密钥读取守卫**（单测 Mock `readFileSync` 断言永不打开 `byok-secrets.json`）。
4. **顺序校准 Hook 延迟基准（`D-009` / `D-010`）**：`benchmarks--hook-latency.test.cjs` 单独顺序执行，`in-process JS <= 8.0ms`、`pairedDeltaMedianMs <= 20.0ms`、`probeMedianMs <= max(50.0, bareMedianMs + 20.0)`、`<= 100.0ms`。
5. **上下文与链接完整性门禁**：`node scripts/verify-context.mjs --strict-paths` PASS（`AGENTS.md` 与规则字节预算达标、零失效路径、零插件 `rules/`）。
6. **Mermaid 12.1 严格语法门禁**：`agy-pele check . --strict-mermaid`（`0` errors, `0` warnings）。
7. **双轨插件严格校验**：
   - 源仓库根：`agy plugin validate . --json`（`0` errors、`components.rules === 0`，仅根 `AGENTS.md` 1 条开发态预期 warning `L-008`）；
   - Track A 安装目录：`agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json`（`0` errors, `0` warnings）；
   - Track B Marketplace 包（Wave 4 起）：`agy plugin validate <marketplace-staging-dir> --strict --json`（`0` errors, `0` warnings, `components.rules === 0`）。
8. **视觉与多端真机验收**：`360×820`（窄侧栏 `AUX_PANE`）与 `1024×820`（`global` / `/fleet`）在 Light / Dark 双极性下验证零横向溢出（`scrollWidth === clientWidth`）、`>= 4.5:1` 对比度、`PLAN ⇄ EXEC` 铭牌与 5 态 Fuel Bar 可读性；Wave 2 额外验证 `agy-pulse statusline` 在 `80` / `120` 列及中文标题下的对齐表现。

### 8.2 关键风险与缓释对策

| 风险项 | 严重度 | 缓释与回退设计 |
| :--- | :--- | :--- |
| **Marketplace 禁止携带 `sidecars/`，导致 Track B 缺少常驻轮询** | 高 | Wave 4 引入 `Bus-First + On-Demand ReadOnlyLsClient` 混合解析：Sidecar 缺席时 `pulse_app_poll_snapshot` 直接以 `1500ms` 超时按需拉取只读 RPC，前端采用退避轮询并在窗口不可见（`document.hidden`）时暂停。 |
| **`agy` CLI `/statusline` 连续失败 30 次自动熔断** | 高 | `src/cli/statusline.ts` 设置 `25ms` stdin 读上限、零网络 I/O、全局 Fail-Open `exit 0`；单测注入截断 JSON、损坏快照与超大文本验证绝不抛非零退出码。 |
| **与 `codavidgarcia/antigravity-pulse` 同名冲突导致用户误装或混淆** | 中 | Marketplace 与对外展示名锚定 **`Model Pulse`**（机器名 `model-pulse`），CLI 保持 **`agy-pulse`**，在 `README.md` 与 Marketplace 描述首句明确“Antigravity 2.0 多智能体拓扑与 FinOps 驾驶舱”。 |
| **BYOK 探测触发安全敏感审查或意外泄露用户 API Key** | 高 | 在 `src/core/billing-regime.ts` 中硬编码禁止读取 `~/.config/antigravity/byok-secrets.json` 正文（仅 `existsSync` / 环境变量布尔判空），并由 `tests/contracts/readonly-guard.test.ts` 静态与运行时双重守护。 |
| **MCP App 缺少 `ui/resource-teardown` 且 `CallToolResult` 上限 `1 MiB`** | 中 | 所有偏好/开关变更即时调用 `pulse_app_set_config` 落盘；`pulse_open_cockpit` 初始返回体裁剪为轻量摘要 + 活跃节点子集，明细通过 `pulse_app_poll_snapshot` 配合 `34B` ETag 分页按需加载。 |
| **`claude-opus-5-5` / `claude-sonnet-5-5` 等第三方单价随时间波动或存在企业折扣** | 低 | 所有 Shadow USD 均显著标注 `Estimated`（非实收账单），并在 `config.json` 中提供可选 `pricingOverrides` 允许企业用户填入真实合同单价。 |
