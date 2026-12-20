# 跨机 Pulse Fleet 可观测性调研与架构提案（Remote Control vs SSH / Streamable HTTP / Multi-Host Federation）

> **文档类型**：Roadmap Feasibility Analysis & Architecture Proposals（调研与演进提案 RFC）  
> **基准版本**：`v1.0.0`（Track A `antigravity-pulse` + Track B `model-pulse` + `agy-pulse` CLI，`D-001`–`D-016`、`L-001`–`L-046`）  
> **调研日期**：2026-12-20  
> **关联文档**：[系统架构与内部原理](../developer-guide/architecture.md) · [决策台账](../plans/DECISION_LOG.md) · [避坑台账](../plans/LESSONS_LEARNED.md) · [v2 升级蓝图](../plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md)

---

## 1. 问题背景与现象

在多机协作开发场景下（例如主力开发机为 **Linux**，另一侧使用 **Windows Antigravity App**）：

- 开启 Antigravity 的 **Remote Control** 后，在 Windows Antigravity App 中可以看到并操控 Linux 主机上的所有 Antigravity 会话。
- 然而，在 Windows Antigravity App 中打开左侧边栏的 **Pulse Fleet**（`antigravity-pulse`），却**无法看到 Linux 主机上的 Pulse Fleet 实时动态**（并发智能体拓扑、7 态思考归因、`Requested ➔ Served` 路由状态、Top 5 Quota / Shadow USD Burners）。

核心问题：**为什么会出现这种割裂？在严守零 `app.asar` 篡改、只读安全与零密钥红线的前提下，能否实现？有哪些工程上可落地的方案？**

---

## 2. 根因分析与三层架构边界实证

依据 Google Antigravity 官方文档（[Remote Control](https://antigravity.google/docs/remote-control/)、[Working Remotely](https://antigravity.google/docs/learn/working-remotely/)、[Sidecars](https://antigravity.google/docs/sidecars/)）以及本机实测，造成该现象的根本原因是**三层宿主隔离边界**：

```mermaid
flowchart LR
  subgraph LinuxHost["Linux 开发机（被控端）"]
    LS_L["Linux LanguageServer<br/>(127.0.0.1:portL)"]
    FS_L["Linux 本地总线<br/>(PULSE_STATE_DIR / brain / swarm)"]
    SC_L["Linux pulse_cockpit Sidecar<br/>(仅监听 127.0.0.1)"]
    RC_L["Remote Control 反向出站隧道"]
    LS_L --> RC_L
    LS_L --> SC_L
    FS_L --> SC_L
  end

  Cloud["Google Remote Control 中继<br/>(antigravity.google.com)"]
  RC_L -->|"仅中继对话流与审批"| Cloud

  subgraph WinHost["Windows 电脑（查看端）"]
    UI_W["Windows Antigravity App UI"]
    LS_W["Windows LanguageServer<br/>(127.0.0.1:portW)"]
    SC_W["Windows pulse_cockpit Sidecar<br/>(Pulse Fleet 面板)"]
    Cloud -->|"展示 Linux 会话列表与对话"| UI_W
    LS_W -->|"仅返回 Windows 本地会话"| SC_W
    SC_W -->|"只读本机快照"| UI_W
  end
```

1. **Remote Control 只中继对话 UI 流，不向查看端本地 `LanguageServerService` 注入远端会话**：
   - Remote Control 通过被控端发起的出站反向隧道连到 `antigravity.google.com`，使另一台设备的 UI 能浏览、继续对话和审批工具。
   - 但 Windows 端安装的 **Pulse Fleet**（[`src/sidecar/telemetry-engine.ts`](../../src/sidecar/telemetry-engine.ts) + [`src/rpc/ls-client.ts`](../../src/rpc/ls-client.ts)）只请求 **Windows 本地** `ANTIGRAVITY_LS_ADDRESS`（`127.0.0.1`）的 `GetAllCascadeTrajectories` / `GetCascadeTrajectoryGeneratorMetadata` / `GetCascadeTrajectorySteps`，并只读取 Windows 本地 `%USERPROFILE%\.gemini\antigravity\`（`brain/`、`annotations/`、`subagents/*.json`、`swarm/members.json`）。
   - **本机实测验证**：检查 Linux 本机 `$PULSE_STATE_DIR/live-snapshot.json`（由本机 `GetAllCascadeTrajectories` 汇总生成），仅包含当前主机的本地项目（`file:///home/springtian/...`），不包含其他 Remote Control 主机的会话。
2. **Sidecar 网关严格绑定本机回环**：
   - `sidecars/pulse_cockpit/dist/server.mjs` 的 HTTP 网关仅监听 `127.0.0.1`，Remote Control 云端中继不会代理或暴露被控端 Sidecar 的本地 HTTP 端口。
3. **本地状态总线不跨机同步**：
   - `$PULSE_STATE_DIR`（`live-snapshot.json`、`events.ring.jsonl`、`finops-ledger.jsonl`）在每台机器各自独立落盘，天然隔离。
4. **明确不采用“劫持/逆向宿主 Remote Control 隧道”路径**：
   - Antigravity 官方未开放 Remote Control 云端中继的第三方插件 API；反编译或 Hook 宿主私有隧道违背本项目 `D-001`（零 `app.asar` 篡改、100% 公开/只读接口）底线，且宿主升级即失效。

---

## 3. 可行方案提案（Proposals A / B / C1 / C2 + D）

结论：**完全可以实现**，但不能依赖 Remote Control 自身通道，必须通过 **官方 SSH 原生透传** 或由 `antigravity-pulse` 自身提供 **合规的跨机只读遥测通道**。以下按改动成本、网络前提与多机体验给出四条主方案及一条临时变通方案。

### 方案 A：官方 Connect over SSH（零代码改动、立即可用）

- **官方依据**：[Connect over SSH](https://antigravity.google/docs/ssh/) 明确说明：
  > *"Skills, rules, hooks, MCP servers, and plugins load from `~/.gemini/` and project folders on the host, with **sidecar panels** and plugin or MCP OAuth sign-ins relayed over SSH."*
- **工作方式**：
  1. 在 Windows Antigravity App 中打开命令面板（`Ctrl+Shift+P`）执行 **Connect to SSH Host…**（或侧边栏 **Create New Project → SSH Host…**），连接目标 Linux 主机。
  2. Antigravity 自动在 Linux 端拉起远端服务器并加载 Linux 端 `~/.gemini/config/plugins/antigravity-pulse`，将 **Pulse HUD (`/hud`)** 与 **Pulse Fleet (`/fleet`)** Sidecar 面板经 SSH 隧道原生透传到 Windows App 窗口。
- **前提条件**：Windows 与 Linux 间 SSH 可达（局域网、Tailscale、ZeroTier 或 `ProxyJump`），且 Linux `sshd_config` 允许 `AllowTcpForwarding yes`（或 `local`）。
- **优缺点**：
  - **优点**：零代码改造、今日即可使用；100% 完整体验（含点击 `[↗]` 直达子会话、`34B` ETag 实时轮询、2027 FinOps 账本）。
  - **局限**：该 SSH 窗口只聚焦单台远端 Linux 主机，不会将 Windows 本地会话与 Linux 会话合并在同一张 Fleet 表中；若两机仅隔公网且未配 SSH/Tailscale，则不如方案 B/C2 方便。

---

### 方案 B：远端 Streamable HTTP MCP App（`serverUrl` + SEP-1865 `ui://`）

- **官方依据**：[MCP Apps](https://antigravity.google/docs/mcp-apps/) 与 [MCP](https://antigravity.google/docs/mcp/) 原生支持在 `~/.gemini/config/mcp_config.json` 中通过 `serverUrl` + 自定义 `headers`（如 `Authorization: Bearer ...`）连接**远端 Streamable HTTP MCP 服务器**，并直接渲染 `ui://model-pulse/cockpit.html`（含 `global` / `aux_pane` entrypoints）与 `pulse_app_poll_snapshot` 轮询。
- **架构设计**：
  1. **Linux 端新增薄 HTTP 适配命令**（如 `agy-pulse serve-mcp-http --bind 127.0.0.1 --port 18790 --token-env PULSE_MCP_TOKEN`）：
     - 直接复用 [`src/mcp/server.ts`](../../src/mcp/server.ts) 的 `handleJsonRpcMessage()`、`listMcpAppResources()`、`readMcpAppResource()` 与已构建的 `dist/mcp-app-cockpit.html`（零 `fetch(`，全部走 `tools/call`）。
     - 仅封装极薄一层 MCP Streamable HTTP（`POST /mcp`）+ 强制 Bearer Token 恒定时间校验 + 可选只读白名单（仅开放只读查询与 `ui://` 资源，拒绝远端修改 `config.json`）。
     - 结合 **Tailscale Serve**、**Cloudflare Tunnel** 或 **`ssh -L 18790:127.0.0.1:18790`** 提供 TLS 加密传输，严禁无鉴权裸露公网。
  2. **Windows 端注册远端 MCP Server**（`%USERPROFILE%\.gemini\config\mcp_config.json`）：
     ```json
     {
       "mcpServers": {
         "pulse-linux": {
           "serverUrl": "https://<linux-tailscale-host>/mcp",
           "headers": {
             "Authorization": "Bearer <YOUR_READONLY_TOKEN>"
           }
         }
       }
     }
     ```
  3. **多机区分**：通过 `ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS=track-b`（已在 `D-016` 实现）与可配置的实例展示标题（如 `Pulse Fleet (Linux)`），Windows 左侧 Plugins 栏独立挂载一个远端舰队入口。
- **优缺点**：
  - **优点**：留在 Windows 本地窗口（或配合 Remote Control）即可实时看到 Linux 端完整的 `Pulse Fleet` + `Timeline` + `FinOps`；100% 遵循官方 SEP-1865 协议，零 `app.asar` 篡改，零第三方云中转。
  - **局限**：跨机点击 `[↗]` 无法驱动 Windows 窗口直接聚焦 Remote Control 内的会话，自动降级为复制 `cascadeId` UUID（与 Track B 行为一致）；Windows 本地与 Linux 远端分属两个独立面板入口，非单表合并。

---

### 方案 C1：多机联邦 Pulse Fleet — Peer HTTP Pull（LAN / Tailscale / `ssh -L`）

- **目标场景**：在 Windows 的**同一个 Pulse Fleet 页面**中，同时聚合展示 **Windows 本机 + 1..N 台 Linux 远端主机** 的活跃会话、并发柱状图与全局 Top 5 Quota / Shadow USD Burners。
- **架构设计**：
  1. **只读 Peer 快照端点**：Linux 端提供受 Bearer Token 保护的只读 `/api/fleet` 出口（复用现有 `34B` ETag 缓存与 `stripQuotaVolatileFields()`，带宽极低）。
  2. **Windows 端 `config.json` 扩展**（预留 **`D-017`**）：
     ```json
     {
       "remotePeers": [
         {
           "id": "surface-linux",
           "label": "Surface-Linux",
           "url": "https://<linux-tailscale-host>/api/fleet",
           "tokenEnv": "PULSE_PEER_LINUX_TOKEN",
           "pollIntervalMs": 2000
         }
       ]
     }
     ```
     *(遵循零密钥原则：配置文件只存 `tokenEnv` 环境变量名，绝不将明文 Token 写入 `config.json` 或快照文件。)*
  3. **联邦聚合器（`src/core/fleet-federator.ts`）**：
     - Windows `TelemetryEngine` 周期性增量拉取所有已配置 Peer 的 `FleetSnapshotResponse`，将单机 `FleetProjectGroup`、`FleetTreeSummary`、`QuotaBurnerEntry` 注入 `hostId` / `hostLabel` / `isRemote` 标签并合并。
     - 单台 Peer 离线/超时时仅将该 Peer 标记为 `stale/offline` 徽章，绝不阻塞本机遥测渲染。
  4. **UI 适配（`fleet-view.ts`）**：
     - 顶部增加主机筛选芯片（`All` / `Local` / `Surface-Linux`），项目组与 Burner 行显示主机微章；远端节点点击 `[↗]` 改为复制会话 UUID 并提示“远端会话 ID 已复制”。

---

### 方案 C2：多机联邦 Pulse Fleet — 目录同步脱敏 Peer JSON（纯公网、零开放端口）

- **目标场景**：Windows 与 Linux 位于不同公网/公司 NAT 后，**不便建立 Tailscale、Cloudflare Tunnel 或 SSH 端口转发**，但希望在 Windows 单面板内看到多机联邦态势。
- **架构设计**：
  1. **Linux 端脱敏快照导出**：`TelemetryEngine` 可选配置 `peerExportDir`（如指向 Syncthing / OneDrive / Nextcloud 同步目录），以 `tmp + renameSync` 原子写出 `peer-<hostId>.snapshot.json`（限频例如每 `3–5s` 仅在 ETag 变化时写入，避免网盘频繁触发同步）。
  2. **严格脱敏红线**：导出文件复用 `FleetSnapshotResponse` 精简子集，**严格零 prompt 正文、零响应文本、零代码片段、零 API Key、零 CSRF Token**，并可选截断敏感本地路径仅保留工作区 basename。
  3. **Windows 端只读监听聚合**：`TelemetryEngine` 监听 `peerImportDirs` 下的 `peer-*.snapshot.json`（超过 `30s` 标记 stale），复用与方案 C1 相同的 `fleet-federator.ts` 合并进 Pulse Fleet。
- **优缺点**：
  - **优点**：**零网络监听端口、零防火墙/NAT 配置**；天然支持多机同屏聚合。
  - **局限**：实时性取决于网盘/Syncthing 同步节流（典型 `5–15s` 准实时），不适合毫秒级读秒，但足以胜任跨机长任务巡检与算力监控。

---

### 补充方案 D：只读 Web 面板隧道直连（临时变通）

- 在 Linux 端启动一个绑定 `127.0.0.1` 的只读本地 Web 服务（类似 `scripts/preview-ui.mjs` 但接真实 `$PULSE_STATE_DIR/live-snapshot.json` + Token 鉴权），通过 `ssh -L` 或 Tailscale 在 Windows 浏览器打开查看。
- **评价**：开发量最小，但完全脱离 Antigravity App 侧边栏，体验割裂，仅建议作应急替代，不建议作为主力演进方向。

---

## 4. 方案 B 与方案 C1 跨机数据流对比

```mermaid
sequenceDiagram
  participant WinApp as Windows Antigravity App
  participant WinTE as Windows TelemetryEngine
  participant Tunnel as Tailscale / SSH -L / TLS
  participant LinMcp as Linux Streamable HTTP MCP (方案 B)
  participant LinPeer as Linux 只读 Peer 端点 (方案 C1)
  participant LinBus as Linux PULSE_STATE_DIR Bus

  Note over WinApp,LinBus: 方案 B: Windows App 通过官方 Streamable HTTP 直连 Linux MCP App
  WinApp->>Tunnel: POST /mcp (Bearer Token, tools/call pulse_app_poll_snapshot)
  Tunnel->>LinMcp: 转发加密 JSON-RPC 2.0 请求
  LinMcp->>LinBus: Bus-First 读取 live-snapshot (年龄 <= 2500ms)
  LinBus-->>LinMcp: 返回最新 Fleet 快照或 34B unchanged
  LinMcp-->>WinApp: 返回结构化快照，渲染独立侧栏 Pulse Fleet (Linux)

  Note over WinApp,LinBus: 方案 C1: Windows TelemetryEngine 拉取远端 Peer 合并进本地同一大盘
  WinTE->>Tunnel: GET /api/fleet?etag=... (Bearer Token)
  Tunnel->>LinPeer: 转发只读增量请求
  LinPeer->>LinBus: 读取最新 Fleet 视图与 ETag
  LinBus-->>LinPeer: 命中返回 34B unchanged, 变更返回精简 JSON
  LinPeer-->>WinTE: 返回远端主机快照
  WinTE-->>WinApp: 合并本机与远端主机，同一 Pulse Fleet 同屏展示
```

---

## 5. 方案横向对比与选型建议

| 维度 | 方案 A（SSH 原生透传） | 方案 B（Streamable HTTP MCP App） | 方案 C1（联邦 Peer HTTP Pull） | 方案 C2（同步目录 Peer JSON） | 方案 D（浏览器直连） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **代码改动量** | **0 改动** | 中（新增 HTTP MCP 包装） | 中高（`D-017` + 聚合器 + UI） | 中（脱敏导出 + 目录聚合） | 低 |
| **网络前提** | SSH 可达 | LAN / Tailscale / Tunnel / `ssh -L` | LAN / Tailscale / `ssh -L` | **任意公网、零开端口** | LAN / Tailscale / `ssh -L` |
| **实时性** | 实时（`~1s`） | 实时（`~1–2s`） | 实时（`~1–2s`） | 准实时（`~5–15s`） | 实时（`~1–2s`） |
| **多机同屏聚合** | 否（单远端窗口） | 否（侧栏独立入口） | **是（本机与远端同屏）** | **是（本机与远端同屏）** | 否（独立浏览器页） |
| **节点点击 `[↗]` 跳转** | **原生支持** | 降级复制 UUID | 本机原生 / 远端复制 UUID | 本机原生 / 远端复制 UUID | 复制 UUID |
| **符合官方插件规范** | 100% 原生 | 100% SEP-1865 规范 | 100% 本地只读扩展 | 100% 本地只读扩展 | 独立 Web 工具 |

### 推荐演进路线

1. **短期（今天立即可用）**：若 Windows 与 Linux 具备局域网 / Tailscale / SSH 条件，优先直接使用 **方案 A（Connect over SSH）** 验证全功能原生透传体验。
2. **中期（插件内官方协议解法）**：若希望留在 Windows 本地窗口（配合 Remote Control 使用），优先落地 **方案 B（Streamable HTTP MCP App）**——复用率最高，几乎不改动核心领域类型。
3. **长期（多机统一舰队大盘）**：若有“同时监控 2 台及以上开发机 / 服务器并发 Agent 与 Shadow USD”的刚需，按 **`D-017`** 引入 **方案 C1（HTTP Peer Pull）+ C2（同步目录 Peer JSON）双传输适配**，共享同一套 `fleet-federator.ts` 与主机筛选 UI。

---

## 6. 后续落地预留契约与安全红线（`D-017` 草案）

若决定实施 **方案 B** 或 **方案 C1/C2**，须在正式编码前通过 `[CONTRACT_CHANGE_REQUEST]` 写入 [`DECISION_LOG.md`](../plans/DECISION_LOG.md) 为 **`D-017`** 并严守以下红线：

1. **零明文密钥持久化**：远端鉴权 Token 仅通过环境变量名（`tokenEnv`）或系统密钥环读取，严禁写入 `config.json`、`live-snapshot.json` 或日志。
2. **默认拒绝与显式开启**：跨机服务（HTTP MCP / Peer 导出）默认**关闭**；默认绑定 `127.0.0.1`，非回环绑定必须强制启用高熵 Bearer Token，并建议配合 Tailscale Serve / SSH 隧道 / HTTPS 终止代理。
3. **跨机只读与零正文边界**：远端接口严禁暴露写配置（`POST /api/config`、`pulse_set_preference`、`pulse_app_set_config`）与任何 prompt/代码正文，仅暴露脱敏遥测摘要与 ETag。
4. **向后兼容类型扩展**：`FleetProjectGroup`、`FleetTreeSummary`、`QuotaBurnerEntry` 新增的 `hostId?: string`、`hostLabel?: string`、`isRemote?: boolean` 必须全为可选字段，保持现有单机快照 `v1.0.0` 100% 兼容。
5. **故障隔离**：任意远端 Peer 断连、超时或 JSON 损坏不得阻塞本机 `TelemetryEngine` 轮询或 `dist/hook-probe.cjs` 延迟门禁（`D-009`/`D-010`）。
