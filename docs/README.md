# Model Pulse (`antigravity-pulse`) 文档中心 `v1.0.0`

欢迎查阅 **Model Pulse (`antigravity-pulse` Track A / `model-pulse` Track B / `agy-pulse` CLI)** 文档库。文档按读者角色分为**产品与用户指南**、**开发者与架构文档**、**工程实施蓝图与审计台账**以及**演进调研 RFC** 四条路径。

```mermaid
flowchart TD
  Hub["Model Pulse v1.0.0 文档中心"]
  Hub --> Product["产品规范、设计系统与用户指南"]
  Hub --> Devs["开发者与架构文档"]
  Hub --> Plans["工程蓝图、波次审计与决策台账"]
  Hub --> Roadmap["演进调研与架构 RFC"]

  Product --> U1["1. 快速上手与双轨全形态指南<br/>(user-guide/getting-started.md)"]
  Product --> P1["2. 产品设计与技术实证全案<br/>(PRODUCT_DESIGN.md)"]
  Product --> DS1["3. 视觉与交互设计系统<br/>(../DESIGN.md)"]

  Devs --> D1["1. 系统架构与内部原理<br/>(developer-guide/architecture.md)"]
  Devs --> D2["2. 本地开发、测试与贡献<br/>(developer-guide/contributing.md)"]

  Plans --> PL1["1. v1 & v2 总控蓝图<br/>(00_MASTER & 01_V2_MASTER)"]
  Plans --> PL2["2. Stage 0-3 与 Wave 1-4 计划及审计<br/>(STAGE_0..3 & WAVE_1..4 / V2_WAVE_1..4_AUDIT)"]
  Plans --> PL3["3. 决策与避坑台账<br/>(D-001..D-016 & L-001..L-046)"]

  Roadmap --> R1["1. 生态调研与七大演进提议<br/>(roadmap/ecosystem-analysis-and-proposals.md)"]
  Roadmap --> R2["2. 下一代架构升级设计 RFC<br/>(roadmap/architecture-v2-upgrade-design.md)"]
  Roadmap --> R3["3. 跨机 Pulse Fleet 与 Remote Control 提案<br/>(roadmap/cross-machine-fleet-proposals.md)"]
```

---

## 产品规范与普通用户指南（Product, Design & User Guide）

| 文档 | 内容摘要 | 适合场景 |
| :--- | :--- | :--- |
| [快速上手与双轨全形态指南](user-guide/getting-started.md) | Track A (`antigravity-pulse`) vs Track B (`model-pulse` Marketplace) 安装与打包、`/hud`+`/fleet`、`statusline`、`report`、`status`/`top`/`config`/`doctor`、6 工具 MCP 与 `config.json` 参考 | 安装部署、日常观测与 Waybar/tmux/`/statusline` 配置 |
| [产品设计与技术实证文档](PRODUCT_DESIGN.md) | 五大深层意图（JTBD）、Connect-RPC 与五层存储实证、UI/UX 详设与宿主安全边界 | 理解产品设计哲学与功能边界 |
| [视觉与交互设计系统 (`DESIGN.md`)](../DESIGN.md) | Flexoki 双极性色板、Wave 1–4 视觉演进（`PLAN ⇄ EXEC`、`--pulse-subtle-ink`、`@container pulse-node`、五态 Fuel Bar、`.pulse-finops-fold`、SEP-1865 `--color-*`、Stitch v2 IDs） | 查阅 UI Token、响应式与 WCAG AA 规范 |

---

## 面向开发者与贡献者（Developer Guide）

| 文档 | 内容摘要 | 适合场景 |
| :--- | :--- | :--- |
| [系统架构与内部原理](developer-guide/architecture.md) | 7 预构建产物、Track A/B 混合 `Bus-First ≤2.5s + LS 1.5s`、`resolveStateDir()` 回退、`finops-ledger.jsonl`（`1 MiB`）、Option A 零依赖 SEP-1865 客户端与 6 工具 MCP 矩阵 | 深入理解全部 `src/*` 模块职责与数据流 |
| [本地开发、测试与贡献指南](developer-guide/contributing.md) | 构建与 `171/171 + 2/2` 顺序基准流水线、`npm run pack:marketplace`、`agy 1.6.1` 双清单校验说明（`L-043`）、Mermaid 12.1 门禁（`L-024`）与 `D-001`–`D-016` / `L-001`–`L-046` | 本地开发、门禁验证与提交 PR |

---

## 工程实施蓝图、波次计划与独立审计档案（`docs/plans/`）

| 文档 | 状态 / 提交 | 核心范围 |
| :--- | :--- | :--- |
| [v1 总控蓝图](plans/00_MASTER_IMPLEMENTATION_BLUEPRINT.md) · [v1 终验报告](plans/FINAL_ACCEPTANCE_AUDIT_REPORT.md) | `v0.1.0` (`99fbaa3`) `APPROVED` | `Stage 0`–`Stage 3`、`RTM-01`–`RTM-28` 全量终验档案 |
| [v2 总控升级蓝图](plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md) · [M1.4 计划审计](plans/MISSION_1_V2_PLAN_AUDIT.md) · [v2 终验报告](plans/V2_FINAL_ACCEPTANCE_AUDIT_REPORT.md) | `v0.1.1` → `v1.0.0` `APPROVED` | 4 波次 DAG、Track A/B 矩阵、`D-012`–`D-015`、`RTM-01`–`RTM-56` 全量终验（`8/8` 门禁 PASS） |
| [Wave 1 计划](plans/WAVE_1_MODEL_QUOTA_PLAN.md) · [Wave 1 审计](plans/V2_WAVE_1_AUDIT.md) | `v0.1.1` (`e144b9a`) `APPROVED` | `Neon`/`Helium`/`minimal`/Argon、4 桶预算 v2、`"pulse"` 键（`L-023`）与 E2E 竞态修复 |
| [Wave 2 计划](plans/WAVE_2_CLI_ORCHESTRATOR_PLAN.md) · [Wave 2 审计](plans/V2_WAVE_2_AUDIT.md) | `v0.2.0` (`0b34f9c`) `APPROVED` | `agy-pulse statusline`（`≤1ms` 总线、CJK）与 `Orchestrator` `PLAN ⇄ EXEC` 接力及降噪 |
| [Wave 3 计划](plans/WAVE_3_BILLING_FINOPS_PLAN.md) · [Wave 3 审计](plans/V2_WAVE_3_AUDIT.md) | `v0.3.0` (`9c60b97`) `APPROVED` | 五态零密钥计费、2027 `1.25x`/`0.05x` FinOps 账本与 `agy-pulse report` |
| [Wave 4 计划](plans/WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md) · [Wave 4 审计](plans/V2_WAVE_4_AUDIT.md) | `v1.0.0` (`cb40370`) `APPROVED` | Option A SEP-1865 `MCP Apps (ui://)`、App-Only 工具与 Track B `.marketplace-dist/` |
| [Stage 0 计划](plans/STAGE_0_FOUNDATION_PLAN.md) · [审计](plans/STAGE_0_AUDIT.md) | `5ca47d4` `APPROVED` | 工程脚手架、`$PULSE_STATE_DIR`、`DESIGN.md` 与保 inode 安装器 |
| [Stage 1 计划](plans/STAGE_1_MVP_LOOP_PLAN.md) · [审计](plans/STAGE_1_AUDIT.md) | `bbf1a68` `APPROVED` | 只读 Connect-RPC、7 态状态机、三源拓扑、Hook 与 `/hud` |
| [Stage 2 计划](plans/STAGE_2_TIMELINE_FLEET_PLAN.md) · [审计](plans/STAGE_2_AUDIT.md) | `71a621f` `APPROVED` | `Timeline` 火焰轴与 `/fleet` 跨项目雷达 |
| [Stage 3 计划](plans/STAGE_3_CLI_MCP_GOVERNANCE_PLAN.md) · [审计](plans/STAGE_3_AUDIT.md) | `4064b48` `APPROVED` | `agy-pulse` CLI、双帧 MCP 服务与按需技能 `SKILL.md` |
| [架构决策日志 (`DECISION_LOG.md`)](plans/DECISION_LOG.md) | `D-001`–`D-016` 全部生效 | 只追加不删改的契约变更与权衡台账 |
| [实证避坑台账 (`LESSONS_LEARNED.md`)](plans/LESSONS_LEARNED.md) | `L-001`–`L-046` | 宿主 RPC、存储、窄栏 CSS、CJK、基准标定、SEP-1865、Chromium 与双轨入口去重实测陷阱 |

---

## 演进调研 RFC（`docs/roadmap/`）

| 文档 | 内容摘要 |
| :--- | :--- |
| [生态调研、平台演进分析与演进提议（2026-12）](roadmap/ecosystem-analysis-and-proposals.md) | `v0.1.0` 4 项代际漂移实证、Antigravity `v2.42` / `CLI v1.5.30` / `MCP Apps`、Gemini API `2027-01-12` 缓存新规、开源竞品矩阵与 `P0.1`–`P2.7` |
| [下一代架构升级设计蓝图 RFC](roadmap/architecture-v2-upgrade-design.md) | 六大设计不变量、Track A/B 双轨设计、`ComputeBudgetAdvice` v2 与 Wave 1–4 实施设计 |
| [跨机 Pulse Fleet 与 Remote Control 调研提案](roadmap/cross-machine-fleet-proposals.md) | Windows Remote Control 下跨机观测隔离根因实证、Connect over SSH / Streamable HTTP MCP App / 多机联邦 Peer Pull & 同步目录方案对比与 `D-017` 草案 |

---

## 相关链接

- **项目仓库**：[springtian1982/antigravity-pulse](https://github.com/springtian1982/antigravity-pulse)（Model Pulse — 与 `codavidgarcia/antigravity-pulse` 无关联）
- **姊妹插件**：[springtian1982/antigravity-pele](https://github.com/springtian1982/antigravity-pele)
- **配色体系**：[Flexoki by Steph Ango](https://stephango.com/flexoki)
- **开源协议**：[MIT License](../LICENSE) · [Third-Party Notices](../THIRD_PARTY_NOTICES.md)
