/**
 * Lightweight SEP-1865 MCP App inline status card entrypoint (dist/mcp-app-card.html).
 * Embeds compact Flexoki Light/Dark + SEP-1865 CSS directly so card.html stays
 * ultra-lean (<< 120 KiB), scrollable: false, zero external URLs, zero network I/O.
 */

import {
  escapeHtml,
  formatDeltaQuotaPct,
  formatPct,
  formatTokensCompact,
} from '../core/formatters';
import type { McpAppCardPayload } from '../types/mcp-app';
import type { BillingRegimeId, CascadeNodeView, ModelTier } from '../types/telemetry';
import {
  applyHostContextToDocument,
  createMcpAppClient,
  extractStructuredToolResult,
  setupSizeChangedNotifications,
  type McpAppToolResultNotification,
} from '../ui/transport-mcp-app';

const MAX_VISIBLE_NODES = 5;
const MAX_DIAGNOSTIC_CHARS = 580;

const VALID_TIERS = new Set<ModelTier>(['apex', 'workhorse', 'fast', 'orchestrator', 'alert']);

const BILLING_BADGE_LABELS: Record<BillingRegimeId, string> = {
  consumer_metered: 'Consumer',
  byok_gemini_api: 'BYOK',
  workspace_shared_team: 'Teams',
  workspace_or_gcp_payg: 'PAYG',
  count_metered_or_trial: 'Trial',
};

const BILLING_NOTICE_TEXT: Record<Exclude<BillingRegimeId, 'consumer_metered'>, string> = {
  byok_gemini_api: 'API Key 直连计费 · 不扣减计划配额 · 无自动回退 · 第三方 Claude 不可用',
  workspace_shared_team: 'Google Workspace 共享配额池（无滚动重置倒计时）',
  workspace_or_gcp_payg: 'PAYG / Vertex 按 Token 计费（Shadow USD 估算，非账单）',
  count_metered_or_trial: '计数型 / 试用配额 — 按剩余次数独立追踪',
};

const CARD_CSS = `
:root {
  color-scheme: light dark;
  --pulse-font-sans: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --pulse-font-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  --pulse-paper: #fffcf0;
  --pulse-surface-base: #f2f0e5;
  --pulse-surface-raised: #e6e4d9;
  --pulse-line: #cecdc3;
  --pulse-ink: #100f0f;
  --pulse-ink-muted: #6f6e69;
  --pulse-ink-subtle: #575653;
  --pulse-tier-apex: #5e409d;
  --pulse-tier-workhorse: #205ea6;
  --pulse-tier-fast: #24837b;
  --pulse-tier-orchestrator: #ad8301;
  --pulse-tier-alert: #af3029;
  --pulse-tier-apex-ink: #4b3182;
  --pulse-tier-workhorse-ink: #184b85;
  --pulse-tier-fast-ink: #19635d;
  --pulse-tier-orchestrator-ink: #5c4500;
  --pulse-tier-alert-ink: #8f241f;
  --pulse-tier-apex-bg: rgba(94, 64, 157, 0.1);
  --pulse-tier-workhorse-bg: rgba(32, 94, 166, 0.1);
  --pulse-tier-fast-bg: rgba(36, 131, 123, 0.1);
  --pulse-tier-orchestrator-bg: rgba(173, 131, 1, 0.12);
  --pulse-tier-alert-bg: rgba(175, 48, 41, 0.11);
  --pulse-bg: var(--color-background-primary, var(--background, var(--pulse-paper)));
  --pulse-surface: var(--color-background-secondary, var(--card, var(--pulse-surface-base)));
  --pulse-surface-alt: var(--color-background-tertiary, var(--muted, var(--pulse-surface-raised)));
  --pulse-fg: var(--color-text-primary, var(--foreground, var(--pulse-ink)));
  --pulse-muted: var(--color-text-secondary, var(--muted-foreground, var(--pulse-ink-muted)));
  --pulse-subtle: var(--pulse-ink-subtle);
  --pulse-border: var(--color-border-primary, var(--border, var(--pulse-line)));
}
@media (prefers-color-scheme: dark) {
  :root {
    --pulse-paper: #100f0f;
    --pulse-surface-base: #1c1b1a;
    --pulse-surface-raised: #282726;
    --pulse-line: #403e3c;
    --pulse-ink: #cecdc3;
    --pulse-ink-muted: #878580;
    --pulse-ink-subtle: #a2a09a;
    --pulse-tier-apex: #8b7ec8;
    --pulse-tier-workhorse: #4385be;
    --pulse-tier-fast: #3aa99f;
    --pulse-tier-orchestrator: #d0a215;
    --pulse-tier-alert: #d14d41;
    --pulse-tier-apex-ink: #c2b9ea;
    --pulse-tier-workhorse-ink: #8cc0ec;
    --pulse-tier-fast-ink: #76d4cc;
    --pulse-tier-orchestrator-ink: #f3da8b;
    --pulse-tier-alert-ink: #f0958d;
    --pulse-tier-apex-bg: rgba(139, 126, 200, 0.16);
    --pulse-tier-workhorse-bg: rgba(67, 133, 190, 0.16);
    --pulse-tier-fast-bg: rgba(58, 169, 159, 0.16);
    --pulse-tier-orchestrator-bg: rgba(208, 162, 21, 0.16);
    --pulse-tier-alert-bg: rgba(209, 77, 65, 0.16);
  }
}
:root[data-resolved-theme="light"], [data-resolved-theme="light"] {
  color-scheme: light;
  --pulse-paper: #fffcf0;
  --pulse-surface-base: #f2f0e5;
  --pulse-surface-raised: #e6e4d9;
  --pulse-line: #cecdc3;
  --pulse-ink: #100f0f;
  --pulse-ink-muted: #6f6e69;
  --pulse-ink-subtle: #575653;
  --pulse-tier-apex: #5e409d;
  --pulse-tier-workhorse: #205ea6;
  --pulse-tier-fast: #24837b;
  --pulse-tier-orchestrator: #ad8301;
  --pulse-tier-alert: #af3029;
  --pulse-tier-apex-ink: #4b3182;
  --pulse-tier-workhorse-ink: #184b85;
  --pulse-tier-fast-ink: #19635d;
  --pulse-tier-orchestrator-ink: #5c4500;
  --pulse-tier-alert-ink: #8f241f;
  --pulse-tier-apex-bg: rgba(94, 64, 157, 0.1);
  --pulse-tier-workhorse-bg: rgba(32, 94, 166, 0.1);
  --pulse-tier-fast-bg: rgba(36, 131, 123, 0.1);
  --pulse-tier-orchestrator-bg: rgba(173, 131, 1, 0.12);
  --pulse-tier-alert-bg: rgba(175, 48, 41, 0.11);
  --pulse-bg: var(--color-background-primary, var(--background, var(--pulse-paper)));
  --pulse-surface: var(--color-background-secondary, var(--card, var(--pulse-surface-base)));
  --pulse-surface-alt: var(--color-background-tertiary, var(--muted, var(--pulse-surface-raised)));
  --pulse-fg: var(--color-text-primary, var(--foreground, var(--pulse-ink)));
  --pulse-muted: var(--color-text-secondary, var(--muted-foreground, var(--pulse-ink-muted)));
  --pulse-border: var(--color-border-primary, var(--border, var(--pulse-line)));
}
:root[data-resolved-theme="dark"], [data-resolved-theme="dark"] {
  color-scheme: dark;
  --pulse-paper: #100f0f;
  --pulse-surface-base: #1c1b1a;
  --pulse-surface-raised: #282726;
  --pulse-line: #403e3c;
  --pulse-ink: #cecdc3;
  --pulse-ink-muted: #878580;
  --pulse-ink-subtle: #a2a09a;
  --pulse-tier-apex: #8b7ec8;
  --pulse-tier-workhorse: #4385be;
  --pulse-tier-fast: #3aa99f;
  --pulse-tier-orchestrator: #d0a215;
  --pulse-tier-alert: #d14d41;
  --pulse-tier-apex-ink: #c2b9ea;
  --pulse-tier-workhorse-ink: #8cc0ec;
  --pulse-tier-fast-ink: #76d4cc;
  --pulse-tier-orchestrator-ink: #f3da8b;
  --pulse-tier-alert-ink: #f0958d;
  --pulse-tier-apex-bg: rgba(139, 126, 200, 0.16);
  --pulse-tier-workhorse-bg: rgba(67, 133, 190, 0.16);
  --pulse-tier-fast-bg: rgba(58, 169, 159, 0.16);
  --pulse-tier-orchestrator-bg: rgba(208, 162, 21, 0.16);
  --pulse-tier-alert-bg: rgba(209, 77, 65, 0.16);
  --pulse-bg: var(--color-background-primary, var(--background, var(--pulse-paper)));
  --pulse-surface: var(--color-background-secondary, var(--card, var(--pulse-surface-base)));
  --pulse-surface-alt: var(--color-background-tertiary, var(--muted, var(--pulse-surface-raised)));
  --pulse-fg: var(--color-text-primary, var(--foreground, var(--pulse-ink)));
  --pulse-muted: var(--color-text-secondary, var(--muted-foreground, var(--pulse-ink-muted)));
  --pulse-border: var(--color-border-primary, var(--border, var(--pulse-line)));
}
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  overflow: hidden;
  background: var(--pulse-bg) !important;
  color: var(--pulse-fg) !important;
  font-family: var(--pulse-font-sans);
  font-size: 12px;
  line-height: 1.35;
}
.tabular-nums { font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1; }
.card-shell {
  width: 100%;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--pulse-border);
  border-radius: 6px;
  background: var(--pulse-surface);
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 38px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--pulse-border);
  background: var(--pulse-bg);
}
.card-brand-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.card-brand {
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  color: var(--pulse-fg);
}
.card-status {
  font-size: 10.5px;
  color: var(--pulse-muted);
  white-space: nowrap;
}
.pill {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--pulse-border);
  background: var(--pulse-surface-alt);
  color: var(--pulse-fg);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.35;
  vertical-align: middle;
}
.pill-model { max-width: 165px; }
.pill[data-tier="apex"] { border-color: var(--pulse-tier-apex); background: var(--pulse-tier-apex-bg); color: var(--pulse-tier-apex-ink); }
.pill[data-tier="workhorse"] { border-color: var(--pulse-tier-workhorse); background: var(--pulse-tier-workhorse-bg); color: var(--pulse-tier-workhorse-ink); }
.pill[data-tier="fast"] { border-color: var(--pulse-tier-fast); background: var(--pulse-tier-fast-bg); color: var(--pulse-tier-fast-ink); }
.pill[data-tier="orchestrator"] { border-color: var(--pulse-tier-orchestrator); background: var(--pulse-tier-orchestrator-bg); color: var(--pulse-tier-orchestrator-ink); }
.pill[data-tier="alert"] { border-color: var(--pulse-tier-alert); background: var(--pulse-tier-alert-bg); color: var(--pulse-tier-alert-ink); }
.card-notice {
  padding: 5px 10px;
  font-size: 10.5px;
  border-bottom: 1px solid var(--pulse-border);
  background: var(--pulse-tier-orchestrator-bg);
  color: var(--pulse-tier-orchestrator-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.card-tree {
  list-style: none;
  margin: 0;
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.tree-row {
  padding: 5px 7px;
  border-radius: 5px;
  border: 1px solid var(--pulse-border);
  border-left: 3px solid var(--pulse-tier-workhorse);
  background: var(--pulse-bg);
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.tree-row[data-tier="apex"] { border-left-color: var(--pulse-tier-apex); }
.tree-row[data-tier="fast"] { border-left-color: var(--pulse-tier-fast); }
.tree-row[data-tier="orchestrator"] { border-left-color: var(--pulse-tier-orchestrator); }
.tree-row[data-tier="alert"] { border-left-color: var(--pulse-tier-alert); }
.tree-row-a, .tree-row-b {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.node-ident {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: 1 1 auto;
  min-width: 0;
}
.phase-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  flex: 0 0 auto;
  background: var(--pulse-muted);
}
.phase-dot[data-active="true"] { background: var(--pulse-tier-fast); }
.phase-dot[data-error="true"] { background: var(--pulse-tier-alert); }
.node-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--pulse-fg);
}
.node-badges {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}
.node-metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  min-width: 0;
  font-size: 10.5px;
  color: var(--pulse-subtle);
}
.diag-btn {
  flex: 0 0 auto;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid var(--pulse-tier-alert);
  background: var(--pulse-tier-alert-bg);
  color: var(--pulse-tier-alert-ink);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
.diag-btn[data-severity="warn"] {
  border-color: var(--pulse-tier-orchestrator);
  background: var(--pulse-tier-orchestrator-bg);
  color: var(--pulse-tier-orchestrator-ink);
}
.card-more {
  padding: 0 10px 6px;
  font-size: 10.5px;
  color: var(--pulse-muted);
}
.card-fuel-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  padding: 6px 8px;
  border-top: 1px solid var(--pulse-border);
  background: var(--pulse-bg);
}
.card-fuel-grid[data-cols="2"] {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.fuel-cell {
  min-width: 0;
  padding: 4px 6px;
  border-radius: 4px;
  border: 1px solid var(--pulse-border);
  background: var(--pulse-surface);
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.fuel-label {
  font-size: 10.5px;
  color: var(--pulse-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fuel-value {
  font-size: 11px;
  font-weight: 700;
  color: var(--pulse-fg);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fuel-cell[data-level="alert"] .fuel-value { color: var(--pulse-tier-alert-ink); }
.card-empty {
  padding: 12px 10px;
  font-size: 11.5px;
  color: var(--pulse-muted);
}
@media (max-width: 460px) {
  .card-fuel-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 380px) {
  .card-notice { white-space: normal; line-height: 1.35; }
  .card-fuel-hit { display: none; }
}
@media (forced-colors: active) {
  .card-shell, .tree-row, .fuel-cell, .pill, .diag-btn {
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
}
`;

function sanitizeTier(tier: string | undefined): ModelTier {
  return tier && VALID_TIERS.has(tier as ModelTier) ? (tier as ModelTier) : 'workhorse';
}

function isAbnormalCardNode(node: CascadeNodeView): boolean {
  return (
    node.phase === 'ERROR_OR_QUOTA' ||
    node.routingStatus === 'mismatch_or_fallback' ||
    node.retryCount > 0 ||
    node.contextWindow.level === 'critical_85'
  );
}

function formatCardDiagText(node: CascadeNodeView, payload: McpAppCardPayload): string {
  const label = node.role || node.title || node.cascadeId.slice(0, 8);
  const req = node.requestedModel.displayName || node.requestedModel.raw || 'unknown';
  const served = node.servedModel.displayName || node.servedModel.responseModel || 'unknown';
  const ctxPct = node.contextWindow.maxContextTokens > 0 ? Math.round(node.contextWindow.pct) : 0;
  const cachePct = Math.round(node.cacheHitPct);
  const regime = payload.quota?.billingRegime;
  const quotaClause =
    regime && !regime.showConsumerCountdowns
      ? `计费=${regime.label || regime.regime}`
      : payload.quota?.gemini5h && Number.isFinite(payload.quota.gemini5h.remainingPct)
        ? `5h余量=${payload.quota.gemini5h.remainingPct.toFixed(1)}%`
        : '5h余量=—';
  const raw = `Model Pulse 诊断 · ${label} (${node.cascadeId.slice(0, 8)}) · 阶段=${node.phase} · 请求=${req} -> 实返=${served} (${node.routingStatus}) · 重试=${node.retryCount} · CTX=${ctxPct}% · Cache=${cachePct}% · ${quotaClause}`;
  return raw.length > MAX_DIAGNOSTIC_CHARS ? raw.slice(0, MAX_DIAGNOSTIC_CHARS) : raw;
}

function collectVisibleNodes(payload: McpAppCardPayload): {
  visible: CascadeNodeView[];
  hiddenCount: number;
} {
  const ordered: CascadeNodeView[] = [];
  const seen = new Set<string>();
  if (payload.activeNode) {
    ordered.push(payload.activeNode);
    seen.add(payload.activeNode.cascadeId);
  }
  for (const node of payload.treeNodes ?? []) {
    if (!seen.has(node.cascadeId)) {
      ordered.push(node);
      seen.add(node.cascadeId);
    }
  }
  const visible = ordered.slice(0, MAX_VISIBLE_NODES);
  return {
    visible,
    hiddenCount: Math.max(0, ordered.length - visible.length),
  };
}

function computeTotalTreeTokens(nodes: CascadeNodeView[]): number {
  let total = 0;
  for (const node of nodes) {
    total +=
      (Number.isFinite(node.tokens.inputTokens) ? node.tokens.inputTokens : 0) +
      (Number.isFinite(node.tokens.cacheReadTokens) ? node.tokens.cacheReadTokens : 0) +
      (Number.isFinite(node.tokens.outputTokens) ? node.tokens.outputTokens : 0);
  }
  return total;
}

function renderFuelStripHtml(payload: McpAppCardPayload): string {
  const q = payload.quota;
  const regime = q?.billingRegime;
  const nodes = payload.treeNodes?.length ? payload.treeNodes : payload.activeNode ? [payload.activeNode] : [];

  if (regime && !regime.showConsumerCountdowns) {
    const totalTokens = computeTotalTreeTokens(nodes);
    let primaryLabel = 'Billing Regime';
    let primaryValue = regime.label;
    if (regime.regime === 'byok_gemini_api') {
      primaryLabel = 'API Key';
      primaryValue = '无计划回退';
    } else if (regime.regime === 'count_metered_or_trial') {
      const countBucket = q?.buckets?.find(
        (b) => typeof b.remainingAmount === 'number' && Number.isFinite(b.remainingAmount)
      );
      primaryLabel = 'Trial / Count';
      primaryValue = countBucket ? `${countBucket.remainingAmount} remaining` : 'Quota info unavailable';
    } else if (regime.regime === 'workspace_shared_team') {
      primaryLabel = 'Teams Pool';
      primaryValue = '共享配额';
    } else if (regime.regime === 'workspace_or_gcp_payg') {
      primaryLabel = 'PAYG / Vertex';
      primaryValue = '按量计费';
    }
    return `
      <div class="card-fuel-grid tabular-nums" data-cols="2" data-regime="${escapeHtml(regime.regime)}">
        <div class="fuel-cell">
          <span class="fuel-label">${escapeHtml(primaryLabel)}</span>
          <span class="fuel-value">${escapeHtml(primaryValue)}</span>
        </div>
        <div class="fuel-cell">
          <span class="fuel-label">Tree Tokens</span>
          <span class="fuel-value">${escapeHtml(formatTokensCompact(totalTokens))} tok</span>
        </div>
      </div>
    `;
  }

  const g5 = q?.gemini5h;
  const gw = q?.geminiWeekly;
  const tp = q?.thirdParty5h;
  const activeHit = payload.activeNode ? Math.round(payload.activeNode.cacheHitPct) : null;
  const treeDeltaText = formatDeltaQuotaPct(q?.treeNetDelta5hPct ?? null);

  return `
    <div class="card-fuel-grid tabular-nums" data-cols="4">
      <div class="fuel-cell" data-level="${g5?.isLowAlert ? 'alert' : 'normal'}">
        <span class="fuel-label">Gemini 5h</span>
        <span class="fuel-value">${escapeHtml(g5 ? `${formatPct(g5.remainingPct, 1)}` : '—')}</span>
      </div>
      <div class="fuel-cell" data-level="${gw?.isLowAlert ? 'alert' : 'normal'}">
        <span class="fuel-label">Gemini Wk</span>
        <span class="fuel-value">${escapeHtml(gw ? `${formatPct(gw.remainingPct, 1)}` : '—')}</span>
      </div>
      <div class="fuel-cell" data-level="${tp?.isLowAlert ? 'alert' : 'normal'}">
        <span class="fuel-label">Claude 5h</span>
        <span class="fuel-value">${escapeHtml(tp ? `${formatPct(tp.remainingPct, 1)}` : '—')}</span>
      </div>
      <div class="fuel-cell">
        <span class="fuel-label">Δ5h<span class="card-fuel-hit">${activeHit !== null ? ` · Hit ${activeHit}%` : ''}</span></span>
        <span class="fuel-value">${escapeHtml(treeDeltaText)}</span>
      </div>
    </div>
  `;
}

function renderCardHtml(payload: McpAppCardPayload | null, statusMsg: string | null): string {
  if (!payload) {
    return `
      <div class="card-shell">
        <header class="card-head">
          <div class="card-brand-wrap"><span class="card-brand">Model Pulse</span></div>
          <span class="card-status">Waiting…</span>
        </header>
        <div class="card-empty">等待模型遥测快照…</div>
      </div>
    `;
  }

  const regime = payload.quota?.billingRegime;
  const regimeBadgeHtml =
    regime && regime.regime !== 'consumer_metered'
      ? `<span class="pill" data-tier="orchestrator" data-regime="${escapeHtml(regime.regime)}">${escapeHtml(BILLING_BADGE_LABELS[regime.regime] ?? 'Plan')}</span>`
      : '';

  const showConsumer = regime ? regime.showConsumerCountdowns : true;
  const activeTier = sanitizeTier(payload.activeNode?.servedModel.tier);
  const headModelText =
    payload.activeNode?.servedModel.displayName || (payload.hostConnected ? 'Idle' : 'Offline');

  const noticeHtml =
    regime && regime.regime !== 'consumer_metered'
      ? `<div class="card-notice" data-regime="${escapeHtml(regime.regime)}">${escapeHtml(BILLING_NOTICE_TEXT[regime.regime])}</div>`
      : '';

  const { visible, hiddenCount } = collectVisibleNodes(payload);
  const rowsHtml =
    visible.length > 0
      ? `<ul class="card-tree">${visible
          .map((node) => {
            const tier = sanitizeTier(node.servedModel.tier);
            const title = node.role || node.title || node.cascadeId.slice(0, 8);
            const isActive = node.phase !== 'IDLE' && node.phase !== 'ERROR_OR_QUOTA';
            const isError = node.phase === 'ERROR_OR_QUOTA';
            const alertPill =
              node.retryCount > 0
                ? `<span class="pill" data-tier="alert">Retry ×${node.retryCount}</span>`
                : node.routingStatus === 'mismatch_or_fallback'
                  ? '<span class="pill" data-tier="alert">Fallback</span>'
                  : '';
            const ctxText =
              node.contextWindow.maxContextTokens > 0 ? `${Math.round(node.contextWindow.pct)}%` : '—';
            const diagHtml = isAbnormalCardNode(node)
              ? `<button type="button" class="diag-btn" data-action="card-attach-diag" data-node-id="${escapeHtml(node.cascadeId)}" data-severity="${node.phase === 'ERROR_OR_QUOTA' || node.routingStatus === 'mismatch_or_fallback' ? 'alert' : 'warn'}">+ 附加诊断</button>`
              : '';
            return `
              <li class="tree-row" data-tier="${tier}">
                <div class="tree-row-a">
                  <div class="node-ident">
                    <span class="phase-dot" data-active="${isActive ? 'true' : 'false'}" data-error="${isError ? 'true' : 'false'}"></span>
                    <span class="node-title" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
                  </div>
                  <div class="node-badges">
                    <span class="pill pill-model" data-tier="${tier}" title="${escapeHtml(node.servedModel.displayName)}">${escapeHtml(node.servedModel.displayName)}</span>
                    ${alertPill}
                  </div>
                </div>
                <div class="tree-row-b tabular-nums">
                  <div class="node-metrics">
                    <span>CTX ${escapeHtml(ctxText)}</span>
                    <span>Cache ${Math.round(node.cacheHitPct)}%</span>
                    <span>Out ${escapeHtml(formatTokensCompact(node.tokens.outputTokens))}</span>
                    ${showConsumer && node.deltaQuota5hPct !== null ? `<span>${escapeHtml(formatDeltaQuotaPct(node.deltaQuota5hPct))}</span>` : ''}
                  </div>
                  ${diagHtml}
                </div>
              </li>
            `;
          })
          .join('')}</ul>`
      : `<div class="card-empty">${escapeHtml(payload.summary || '当前无活跃会话节点。')}</div>`;

  const moreParts: string[] = [];
  if (hiddenCount > 0) {
    moreParts.push(`+${hiddenCount} more`);
  }
  if (statusMsg) {
    moreParts.push(statusMsg);
  }
  const moreHtml =
    moreParts.length > 0 ? `<div class="card-more">${escapeHtml(moreParts.join(' · '))}</div>` : '';

  return `
    <div class="card-shell" data-testid="mcp-app-card">
      <header class="card-head">
        <div class="card-brand-wrap">
          <span class="card-brand">Model Pulse</span>
          ${regimeBadgeHtml}
          <span class="card-status">${payload.hostConnected ? '● Live' : '○ Offline'}</span>
        </div>
        <span class="pill pill-model" data-tier="${activeTier}" title="${escapeHtml(headModelText)}">${escapeHtml(headModelText)}</span>
      </header>
      ${noticeHtml}
      ${rowsHtml}
      ${moreHtml}
      ${renderFuelStripHtml(payload)}
    </div>
  `;
}

function injectCardStyle(): void {
  if (document.getElementById('pulse-card-style')) {
    return;
  }
  const styleEl = document.createElement('style');
  styleEl.id = 'pulse-card-style';
  styleEl.textContent = CARD_CSS;
  document.head.appendChild(styleEl);
}

function parseCardPayload(result: McpAppToolResultNotification | null): McpAppCardPayload | null {
  if (!result) {
    return null;
  }
  try {
    const parsed = extractStructuredToolResult<unknown>(result);
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as { kind?: unknown }).kind === 'pulse_status_card'
    ) {
      return parsed as McpAppCardPayload;
    }
  } catch {
    // Ignore malformed tool payload
  }
  return null;
}

function bootstrapCard(): void {
  injectCardStyle();
  const mountRoot = document.getElementById('app') ?? document.body;
  const mediaDark =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false;
  document.documentElement.setAttribute('data-resolved-theme', mediaDark ? 'dark' : 'light');

  let currentPayload: McpAppCardPayload | null = null;
  let statusMsg: string | null = null;

  const client = createMcpAppClient({
    appName: 'model-pulse-card',
    appVersion: '1.0.0',
  });

  const render = () => {
    mountRoot.innerHTML = renderCardHtml(currentPayload, statusMsg);
  };

  mountRoot.addEventListener('click', (ev: MouseEvent) => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>(
      '[data-action="card-attach-diag"]'
    );
    if (!btn || !currentPayload) {
      return;
    }
    const cid = btn.getAttribute('data-node-id');
    const nodes = currentPayload.activeNode
      ? [currentPayload.activeNode, ...(currentPayload.treeNodes ?? [])]
      : [...(currentPayload.treeNodes ?? [])];
    const node = cid ? nodes.find((n) => n.cascadeId === cid) : undefined;
    if (!node) {
      return;
    }
    const label = node.role || node.title || node.cascadeId.slice(0, 8);
    const text = `[${label}] ${formatCardDiagText(node, currentPayload)}`;
    void client
      .updateModelContext(text)
      .then(() => {
        statusMsg = '已附加诊断';
        render();
      })
      .catch(() => {
        statusMsg = '诊断附加失败';
        render();
      });
  });

  client.onHostContextChanged((ctx) => {
    applyHostContextToDocument(ctx, document);
  });

  client.onToolResult((result) => {
    const next = parseCardPayload(result);
    if (next) {
      currentPayload = next;
      statusMsg = null;
      if (next.theme === 'light' || next.theme === 'dark') {
        document.documentElement.setAttribute('data-resolved-theme', next.theme);
      }
      render();
    }
  });

  render();
  setupSizeChangedNotifications(client, mountRoot);

  void client.connect().catch(() => {
    // Wait passively for host tool-result push
  });
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrapCard);
  } else {
    bootstrapCard();
  }
}
