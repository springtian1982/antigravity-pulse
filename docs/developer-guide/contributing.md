# 本地开发、测试与贡献指南 (`v1.0.0`)

欢迎参与 **Model Pulse (`antigravity-pulse` Track A / `model-pulse` Track B / `agy-pulse` CLI)** 的开发与演进！本文档汇总本地研发环境、标准脚本、核心架构决策（`D-001`–`D-015`）、实证避坑台账摘要（`L-001`–`L-045`）以及提交 PR 前的强制门禁清单。

---

## 1. 开发环境准备

- **Node.js**：`>= 20.0.0`（推荐 Node 20 / 22 / 24 LTS；基线实测 `v24.21.0`）。
- **包管理器**：`npm`（仅安装 `devDependencies`：`typescript`、`esbuild`、`@types/node`、`@modelcontextprotocol/ext-apps@2.2.0`；`"dependencies"` 保持空值）。
- **校验工具**：
  - [`agy-pele`](https://github.com/springtian1982/antigravity-pele)：执行 `agy-pele check . --strict-mermaid` 校验全仓 Mermaid 12.1 语法。
  - `agy`（Google Antigravity CLI，基线 `1.6.1`）：执行 Track A 与 Track B 插件严格校验。

```bash
git clone https://github.com/springtian1982/antigravity-pulse.git
cd antigravity-pulse
npm install
```

---

## 2. 研发与构建脚本

| 命令 | 说明 |
| :--- | :--- |
| `npm run typecheck` | 运行 `tsc --noEmit` 严格静态类型检查 |
| `npm run build` | 运行 `scripts/build.mjs` 编译全部 **7 个**零运行时依赖预构建产物（`dist/{hook-probe,mcp,cli}.cjs`、`dist/mcp-app-{cockpit,card}.html`、`sidecars/pulse_cockpit/dist/{server.mjs,ui.js}`），注入 SPDX MIT 头并校验无 `node:crypto`/外网 URL |
| `npm test` | 先构建并扁平化编译测试至 `.test-dist/<subpath>--<name>.test.cjs`（`L-010`），随后并行执行 **`170` 项**功能/契约/E2E 测试（`37` suites），再独立顺序执行 **`2` 项**双指标校准 Hook 延迟基准测试（`D-009`/`D-010`/`D-012`） |
| `npm run pack:marketplace` | 运行 `scripts/pack-marketplace.mjs` 生成 gitignored `.marketplace-dist/`（Track B `12` 文件，`529,544 B`，剔除 `sidecars/`、`bin/`、`cli.cjs`、`rules/`）并自动执行 `--strict --json` 校验 |
| `npm run install:global` | 保 inode 原子安装 Track A 至 `~/.gemini/config/plugins/antigravity-pulse` 并链接 `agy-pulse`（`D-006`） |
| `npm run preview` | 启动 `scripts/preview-ui.mjs` 本地预览服务（支持 `--port 0`、`?scenario=...`、`?theme=light\|dark`，`L-012`/`L-015`） |
| `npm run verify:context` | 运行 `scripts/verify-context.mjs`（提交前请加 `--strict-paths`） |

---

## 3. 核心架构决策与工程红线（`D-001`–`D-015` & `L-001`–`L-045`）

### 3.1 非破坏性架构不变量（`D-001`–`D-015` 全部生效）

1. **契约冻结（`D-001`）**：跨模块契约集中在 `src/types/{telemetry,rpc,mcp-app}.ts` 与 `$PULSE_STATE_DIR` JSON 结构；任何修改须先在 [DECISION_LOG.md](../plans/DECISION_LOG.md) 记录 `[CONTRACT_CHANGE_REQUEST]`。
2. **标准 Sidecar URI 与双轨同源（`D-002`、`D-015`）**：Track A 统一深链 `sidecar://antigravity-pulse/pulse_cockpit/hud`（`/` 映射 `/hud`）；Track B 省略 `sidecars/`，通过 `PulseTransportAdapter` 共享同一 Flexoki UI 内核。
3. **`$PULSE_STATE_DIR` 回退与热重载（`D-003`、`D-011`、`D-015`）**：优先复用既有 `<appDataDir>/plugin_data/antigravity-pulse`，全新 Track B 回退 `model-pulse`；`server.mjs` 内置 `watchBundleForRestart`（`L-022`）。
4. **零 OpenSSL 热路径与两态时钟校准基准（`D-004`、`D-009`、`D-010`、`D-012`）**：`dist/hook-probe.cjs`、`dist/cli.cjs`、`src/state/state-dir.ts`、`dist/mcp-app-*.html` 严禁引入 `node:crypto`；正常态 `bare <= 60ms` 严守 `D-010`，降频态 `bare > 60ms` 校验 `norm_delta <= 20ms`、`ratio <= 1.65`、`<= 400ms`（`L-027`）。
5. **Git 追踪预构建产物（`D-005`）**：严禁把 `dist/` 或 `sidecars/pulse_cockpit/dist/` 加入 `.gitignore`；仅 `.marketplace-dist/`（Track B 暂存）与 `.stitch/exports/` 被忽略。
6. **零闲置 Token 插件卫生（`D-007`、`D-015`）**：Track A / Track B 均严禁包含插件根目录 `rules/`、`AGENTS.md` 或 `.agents/`；`pulse_app_poll_snapshot` / `pulse_app_set_config` 必须声明 `_meta.ui.visibility: ["app"]`。
7. **主题融合与无障碍对比度（`D-008`、`L-033`）**：SEP-1865 `--color-*` 优先于 Sidecar `--background`/`--foreground` 与 Flexoki 回退；保留 `body` `!important` 覆盖与 WCAG `>= 4.5:1` `*-ink` / `--pulse-subtle-ink`。
8. **安全与账本红线（`D-014`）**：`src/core/billing-regime.ts` 严禁 `readFileSync` `~/.config/antigravity/byok-secrets.json`；Workspace/PAYG 严禁消费者倒计时与 Credits 链接；`finops-ledger.jsonl`（`0600`，`1 MiB`）严禁存储对话正文或代码。

### 3.2 高频实证避坑速查（`L-001`–`L-045`）

完整台账见 [LESSONS_LEARNED.md](../plans/LESSONS_LEARNED.md)：
- **RPC/拓扑/Hook（`L-001`–`L-007`、`L-013`、`L-020`–`L-022`、`L-030`、`L-032`）**：Int64 转有限数、`cacheRead/(in+cacheRead)`、`retry=max(0,len-1)`、`stepOffset` 仅 `RUNNING`、`swarm/members.json` 为字典、`PreToolUse` 返回 `{"decision":"allow"}`、`SidecarApp` 用 `Response`、入口正则校验 `cli.cjs`/`mcp.cjs`/`hook-probe.cjs`（临时冒烟包须按原名命名）、未映射 `^MODEL_PLACEHOLDER_` 信任、`extractTurnStepSignals` 须扣减 `stepOffset`。
- **Wave 1–3 工程与 UI（`L-014`–`L-019`、`L-023`–`L-029`、`L-031`、`L-033`–`L-040`）**：`mcp_config.json` 用 `"pulse"`（`64`ch 上限）；异步 `spawn` 避免 `execFileSync` 饿死 mock HTTP；`stripQuotaVolatileFields` 保持 `34B` ETag；`buildConfigPatch` 布尔强转；`statusline` 默认 `two-line` 并剥离 `(Orchestrator)`/`·F`；`@container pulse-node (max-width:440px)` 与规范术语 `微章`；spy `require('node:fs')` 而非 `esbuild` ns；`billingRegime` 在元数据完成后判定；2048-LRU 账本仅扫 `updatedMetaCids`；`report` 复算 `tier` 且不设未来上限；豁免词与 `<style>` 切片隔离；`.pulse-billing-clause-list` 默认 `flex:0 0 auto`。
- **Wave 4 双轨、Chromium 与 Mermaid（`L-024`、`L-041`–`L-045`）**：**Mermaid 12.1 `sequenceDiagram` 消息严禁出现 `&amp;`/`&lt;`/`&gt;` 等含 `;` 的 HTML 实体（改用 `与`/`≤`/`≥`/`→`/`⇄`，`L-024`）**；`ext-apps@2.2.0` 仅作 `devDependency`（含 Apache-2.0/MIT 双协议，Option A，`L-041`）；沙盒 iframe QA 用 `deviceScaleFactor: 1`（`L-042`）；`Bus-First <= 2500ms` 测试需回拨 `updatedAt`（`L-044`）；避免在 JSDoc 写禁用 token 字面量且 `git check-ignore .marketplace-dist/` 加尾斜杠（`L-045`）。

---

## 4. 提交 PR 前的完整验证门禁

```bash
# 1. TypeScript 严格检查
npm run typecheck

# 2. 重新编译全部 7 个产物并确认零 node:crypto（Hook 与 CLI）
npm run build
! grep -q "node:crypto" dist/hook-probe.cjs && ! grep -q "node:crypto" dist/cli.cjs

# 3. 全量测试（170 项并行功能测试 + 2 项顺序校准 Hook 基准）
npm test

# 4. 上下文治理预算、链接与 Mermaid 12.1 严格语法校验
node scripts/verify-context.mjs --strict-paths
agy-pele check . --strict-mermaid

# 5. Track A + Track B 双轨插件校验（注意 agy 1.6.1 双清单行为，见 L-043）
# 5a. 仓库根目录：0 errors，components.rules === 0；因根 plugin.json 与 .antigravity-plugin/plugin.json 共存，
#     预期产生 2 条 warning（AGENTS.md + 被覆盖的 plugin.json，见 L-008 / L-043）
agy plugin validate . --json

# 5b. Track A 全局原子安装并执行严格校验（必须 findings: []，0 errors, 0 warnings）
npm run install:global
agy plugin validate ~/.gemini/config/plugins/antigravity-pulse --strict --json
agy-pulse doctor

# 5c. Track B Marketplace 打包并执行严格校验（必须 findings: []，sidecars=0, rules=0）
npm run pack:marketplace
agy plugin validate .marketplace-dist --strict --json
```

> **提示（`L-041` / `W4-F06`）**：若修改了 `THIRD_PARTY_NOTICES.md`、`README.md`、`skills/model-pulse/SKILL.md` 或任何打包进 `.marketplace-dist/` 的文件，请务必重新运行 `npm run pack:marketplace` 以保持 Track B 发行包最新。

---

## 5. 开源协议

向本项目提交贡献即表示同意你的贡献在 **[MIT License](../../LICENSE)** 下发布，并保留原作者版权声明（`Copyright (c) 2026 springtian <springtian@gmail.com>`）。第三方与开发期工具链声明见 [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)。
