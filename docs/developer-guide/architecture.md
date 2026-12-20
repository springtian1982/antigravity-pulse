# 系统架构与内部原理 (`v1.0.0`)

本文档深入剖析 **Model Pulse (`antigravity-pulse` Track A / `model-pulse` Track B / `agy-pulse` CLI)** 如何在**零篡改 `app.asar`、零闲置 LLM Token 注入（`D-007`）、零运行时 `npm` 依赖（`D-005`）、零密钥触碰（`D-014`）**的前提下，通过 `$PULSE_STATE_DIR` 原子总线与共享视图内核实现双轨全栈多智能体观测。

---

## 1. 双轨全景架构与 `$PULSE_STATE_DIR` 原子状态总线

- **目录解析回退链（`src/state/state-dir.ts`，`D-011` / `D-015`）**：`override` → `ANTIGRAVITY_PULSE_STATE_DIR` → `PLUGIN_DATA` → 若 `<appDataDir>/plugin_data/antigravity-pulse` 已存在则复用 → 否则回退 `<appDataDir>/plugin_data/model-pulse`（权限 `0700` 目录 / `0600` 文件）。
- **零 `node:crypto` 原子写与滚动账本（`D-010` / `D-014`）**：`writeJsonAtomic()` 使用 `${process.pid}.${process.hrtime.bigint().toString(36)}.${atomicTmpSeq.toString(36)}` 临时后缀 + `renameSync`；`events.ring.jsonl`（`512 KiB` 滚动至 `.prev.jsonl`）由 Hook 通过 `O_APPEND` 单行写入；`finops-ledger.jsonl`（`1 MiB` 滚动至 `finops-ledger.prev.jsonl`）由 Sidecar 按 `2048`-key LRU 仅针对 `updatedMetaCids` 去重追加（`L-036`），严禁记录任何对话正文或代码。

```mermaid
flowchart TB
  subgraph Host["Antigravity 2.0 本地只读信号源"]
    Exec["Agent Executor<br/>(Main / Subagent / Swarm / Orchestrator)"]
    LS["LanguageServerService<br/>(127.0.0.1 Connect-RPC)"]
    Brain["只读元数据 (.system_generated)<br/>subagents / swarm / .pbtxt / BYOK stat-only"]
    CliIn["agy CLI /statusline stdin<br/>(300ms throttle, auto-compact ctx%)"]
  end

  subgraph Bus["PULSE_STATE_DIR 原子总线 (0700/0600, zero node:crypto)"]
    Ring["events.ring.jsonl (512 KiB)"]
    Snap["live-snapshot.json / model-map.json / quota-cache.json"]
    Ledger["finops-ledger.jsonl (1 MiB, metadata only)"]
    Cfg["config.json / stamp-dedup.json"]
  end

  subgraph Core["零依赖领域引擎 (src/core/*)"]
    Cat["model-catalog v2 (W1)"]
    Orch["orchestrator-detector (W2)"]
    Bill["billing-regime (W3, zero readFileSync)"]
    Fin["finops-calculator (W3, 2027 1.25x/0.05x)"]
    Base["quota / state-machine / topology / timeline / fleet / etag"]
  end

  subgraph Surfaces["双轨七产物交付表面"]
    Probe["dist/hook-probe.cjs (44,708 B)"]
    Sidecar["Track A Sidecar: server.mjs + ui.js<br/>(/hud AUX_PANE & /fleet SIDEBAR)"]
    McpApps["Track B/A MCP Apps (Option A):<br/>mcp.cjs + cockpit.html (147,898 B) + card.html (28,072 B)"]
    Cli["dist/cli.cjs (284,158 B):<br/>statusline / report / status / top / config / doctor"]
  end

  Exec -->|"stdin JSON"| Probe
  Probe -->|"O_APPEND"| Ring
  Ring --> Core
  LS -->|"5-method allowlist"| Core
  Brain --> Core
  Core -->|"tmp+renameSync"| Snap
  Fin -->|"updatedMetaCids LRU"| Ledger
  Core --> Sidecar
  Snap -->|"Bus-First <=2.5s / LS 1.5s"| McpApps
  CliIn --> Cli
  Snap --> Cli
  Ledger --> Cli
  Cfg <--> Core
  Cfg <--> McpApps
  Cfg <--> Cli
```

---

## 2. 7 个预构建产物与 `src/` 模块职责映射

### 2.1 Git 追踪的 7 个零运行时依赖产物（`D-005` / `D-015`）

| 产物路径 | 大小（`v1.0.0`） | 运行时约束 |
| :--- | ---: | :--- |
| `dist/hook-probe.cjs` | `44,708 B` | 零 `node:crypto`、零网络、JS `<= 8.0ms` |
| `dist/mcp.cjs` | `272,975 B` | 双帧 `NDJSON` + UTF-8 `Content-Length`、6 工具、Hybrid `Bus-First + LS 1.5s` |
| `dist/cli.cjs` | `284,158 B` | 零 `node:crypto`、`statusline`/`report`/`status`/`top`/`config`/`doctor` |
| `dist/mcp-app-cockpit.html` | `147,898 B` | `< 256,000 B`（`57.8%`），`default-src 'none'`，零 `fetch(`/eval/`new Function`/外网 URL |
| `dist/mcp-app-card.html` | `28,072 B` | `< 122,880 B`（`22.8%`），`scrollable: false`，`default-src 'none'` |
| `sidecars/pulse_cockpit/dist/server.mjs` | `221,119 B` | `external: ['sidecar_sdk']`，`Response` 显式封装 + `watchBundleForRestart` |
| `sidecars/pulse_cockpit/dist/ui.js` | `158,224 B` | 共享 `hud-view.ts` / `fleet-view.ts` / `state.ts` + `SidecarHttpTransport` |

*(注：Track B 打包脚本 `scripts/pack-marketplace.mjs` 输出 `.marketplace-dist/` 共 `12` 文件 / `529,544 B`，已加入 `.gitignore` 并剔除 `sidecars/`、`bin/`、`dist/cli.cjs`、`AGENTS.md`、`.agents/`、`rules/`。)*

### 2.2 核心源码分层

| 模块 | 核心职责 |
| :--- | :--- |
| `src/types/{telemetry,rpc,mcp-app,sidecar-sdk.d,index}.ts` | 冻结领域模型、Connect-RPC 线格式、SEP-1865 `ui://` / `PulseTransportAdapter` 契约 |
| `src/state/{state-dir,config-store}.ts` | 跨双轨 `$PULSE_STATE_DIR` 回退、零 `node:crypto` 原子写、`512 KiB` ring / `1 MiB` ledger 轮转、原型污染防护配置校验（含 booleans / `pricingOverrides`） |
| `src/rpc/ls-client.ts` | `ReadOnlyLsClient` 5 方法只读白名单（阻断一切写 RPC 与 `GetCascadeTrajectory`） |
| `src/core/model-catalog.ts` | `-4-` 代际归一化、`Neon`/`Carbon`/`Helium`/`Hydrogen`/`minimal` 分级、`argon` 废弃元数据、未映射 `^MODEL_PLACEHOLDER_` 路由信任（`L-021`） |
| `src/core/orchestrator-detector.ts` | 3 级 `PLAN ⇄ EXEC` 接力归因（显式工具边界 + 双模型签名 + `standalone`）、`OrchestratorSplitSummary`、`stepOffset` 提示（`L-030`） |
| `src/core/billing-regime.ts` | 五态零密钥计费识别（严格仅 `existsSync`/`statSync` 与布尔环境变量，零 `readFileSync`） |
| `src/core/finops-calculator.ts` | Gemini 4 / Claude 列表价 + `pricingOverrides`、`2027-01-12` `1.25x` 写 / `0.05x` 读、`ttl_cold_rewrite` vs `prefix_mutation_bust`、严格 apex Overthinking (`>= 80% && <= 500`) |
| `src/core/{quota-calculator,state-machine,topology-builder,timeline-builder,fleet-builder,etag,formatters}.ts` | 4 桶短板与 `remainingAmount`、7 态 FSM、三源拓扑（含 `orchestratorMeta`）、保留 `75%` 徽章同时叠加 `turnFinOps`、项目/Top 5 Shadow USD 聚合、`stripQuotaVolatileFields()` `34B` ETag（`L-028`）、XSS 转义 |
| `src/hook/hook-probe.ts` | 零 OpenSSL Hook、`smart` 模式屏蔽正常接力刷屏（`stampOnOrchestratorHandoff: false`） |
| `src/sidecar/{telemetry-engine,server}.ts` | 增量轮询、`updatedMetaCids` 账本落盘、`allowedPostKeys`、`Response` 封装与 `watchBundleForRestart` |
| `src/ui/{transport,transport-sidecar,transport-mcp-app,state,hud-view,fleet-view,main}.ts` | 传输解耦双实现（`transport-sidecar.ts` 仅 HTTP，`transport-mcp-app.ts` 零依赖 SEP-1865 `2026-01-26` `postMessage` 客户端，并发信号量 `<= 2`），保证 `dist/mcp-app-*.html` 零 `fetch(` |
| `src/apps/{mcp-cockpit-entry,mcp-card-entry}.ts` | 单文件 `ui://` 构建入口（`card` 内联超精简 `<style>`，仅 `28,072 B`） |
| `src/mcp/{server,app-resources,embed-card}.ts` | 6 工具、`resources/list` & `resources/read`、Hybrid `Bus-First <= 2500ms` + On-Demand LS `1500ms`（`L-035`）、`<agent-embed>` 降级卡 |
| `src/cli/{snapshot-reader,status-formatter,top-tui,statusline,report,main}.ts` | `Bus`/`--live`、`waybar`/`tmux`/`json`/`text`、CJK `top`（导出 `codePointDisplayWidth`/`displayWidth`）、`statusline`（`25ms` stdin、`two-line` 默认、`exit 0`）、`report`（无未来上限窗口过滤、`L-037`）、`config`/`doctor` |

---

## 3. 双通道实时遥测与 Track B 混合解析序列

```mermaid
sequenceDiagram
  participant Agent as Antigravity Executor
  participant Hook as dist/hook-probe.cjs (JS <= 8ms)
  participant Bus as PULSE_STATE_DIR Bus
  participant Sidecar as Track A Sidecar (server.mjs)
  participant Mcp as dist/mcp.cjs (Track A 与 B)
  participant LS as LanguageServerService (只读 RPC)
  participant App as SEP-1865 MCP App (ui://)

  Agent->>Hook: 1. PreInvocation 与 PreToolUse 与 PostInvocation (stdin JSON)
  Hook->>Bus: 2. O_APPEND 追加 events.ring.jsonl 与去重检查
  Hook-->>Agent: 3. PreToolUse 返回 allow / PostInvocation 注入 0-Token user_markdown
  Sidecar->>Bus: 4. 游标消费 + 按需更新 live-snapshot 与 finops-ledger
  App->>Mcp: 5. tools/call pulse_app_poll_snapshot (visibility: app, 并发 <= 2)
  Mcp->>Bus: 6. Bus-First 读取 live-snapshot (年龄 <= 2500ms 直接返回)
  alt 快照缺失或过期 > 2500ms (Track B 无 Sidecar)
    Mcp->>LS: 7. 单次只读增量刷新 (timeout 1500ms, RUNNING 才拉 Steps)
    LS-->>Mcp: 8. 返回实测元数据与配额 (元数据后判定 billingRegime)
  end
  Mcp-->>App: 9. 命中返回 34B unchanged, 变更返回精简快照 (< 1 MiB)
```

---

## 4. 关键工程边界与 Option A 协议桥（`D-010`–`D-016`）

1. **双指标与两态时钟校准 Hook 基准（`D-004`/`D-009`/`D-010`/`D-012`/`L-027`）**：
   - `Metric 1`（进程内 JS `n=100`）：`median/p95 <= 8.0ms`（`v1.0.0` 实测 `0.470ms`）。
   - `Metric 2`（配对 `bare node -e ''` vs `hook-probe.cjs` `n=10`）：正常态 `bare <= 60ms` 维持 `delta <= 20ms`、`<= max(50ms, bare+20ms)`、`<= 100ms`；降频态 `bare > 60ms`（`scale = bare/35`）校验 `norm_delta <= 20ms`、`ratio <= 1.65`、`<= 400ms`（`v1.0.0` 实测 `ratio=1.396x`, `norm_delta=10.315ms`）。
2. **Option A 零膨胀 SEP-1865 `2026-01-26` 客户端（`D-015` / `L-041`）**：
   - 实测直接打包 `@modelcontextprotocol/ext-apps@2.2.0` 仅 SDK 就高达 `225,403 B` 且 `./app-with-deps` 含 `new Function`。因此将其限定为 `devDependency` 用于 `import type` 与 Zod 线格式一致性测试（`tests/unit/mcp-app-transport.test.ts`），生产运行时采用零依赖 `src/ui/transport-mcp-app.ts`（`postMessage` JSON-RPC 2.0），通过 `src/ui/transport-sidecar.ts` 物理隔离保证 `dist/mcp-app-*.html` 零 `fetch(`。
3. **6 工具 MCP 表面与 64 字符前缀余量（`L-023`）**：
   - `mcp_config.json` 服务键统一为 `"pulse"`：Track A 前缀 `28` 字符（最长 `pulse_get_compute_budget` `24` 字符 → `52 <= 64`）；Track B 前缀 `22` 字符（最长 `46 <= 64`）。
   - `pulse_app_poll_snapshot` 与 `pulse_app_set_config` 声明 `_meta.ui.visibility: ["app"]`，对 LLM 完全隐藏（`0` Prompt Token）。
   - **双轨入口去重（`D-016` / `L-046`）**：`getMcpToolDefinitions()` 检测插件根目录是否存在 `sidecars/pulse_cockpit/sidecar.json`（优先于 `env.PLUGIN_ROOT`，支持 `ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS` 显式覆盖）——Track A 省略 `pulse_open_cockpit._meta['com.google.antigravity/ui']` 避免与 Sidecar 重复注册 `"Pulse Fleet"` / `"Model Pulse"`，保留 `_meta.ui` 与对话内调用；Track B 完整保留 `aux_pane` + `global` `entrypoints`。
4. **BYOK 零密钥与 Workspace 诚实守卫（`D-014` / `L-034`）**：
   - `tests/contracts/readonly-guard.test.ts` 同时执行静态 AST 禁用扫描与 `mock.method(require('node:fs'), ...)` 运行时非空洞 spy（断言 `existsSync >= 1`, `statSync >= 1`, `readFileSync === 0` 及哨兵密钥未泄露）。
