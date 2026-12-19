import {
  computeCacheHitPct,
  escapeHtml,
  formatDeltaQuotaPct,
  formatDurationCompact,
  formatPct,
  formatTokensCompact,
} from '../core/formatters';
import { isOverthinkingTurn } from '../core/timeline-builder';
import type {
  BillingRegimeId,
  BillingRegimeView,
  CascadeNodeView,
  EffortTier,
  HudSnapshotResponse,
  InlineStampMode,
  LifecyclePhase,
  ModelTier,
  QuotaBucketView,
  TimelineSnapshotResponse,
  TimelineTurnItem,
} from '../types/telemetry';

export type HudTabId = 'overview' | 'timeline' | 'quota';

export interface HudUiLocalState {
  activeTab: HudTabId;
  expandedIdleGroup: boolean;
  openPopoverNodeId: string | null;
  isUpdatingConfig: boolean;
  statusMessage: string | null;
  timelineScope: 'conversation' | 'tree' | null;
  timelineSnapshot: TimelineSnapshotResponse | null;
  timelineLoading: boolean;
  timelineError: string | null;
}

export interface HudRenderBindings {
  onTabChange(tab: HudTabId): void;
  onSetSortMode(mode: 'active-first' | 'topology-tree'): void;
  onToggleIdleGroup(): void;
  onJumpConversation(cid: string): void;
  onInspectNode(nodeId: string | null): void;
  onCycleStampMode(): void;
  onSetStampMode(mode: InlineStampMode): void;
  onSetTimelineScope(scope: 'conversation' | 'tree'): void;
  onToggleHandoffStamp(): void;
  onToggle2027Pricing(): void;
  onAttachDiagnostics?: (payload: { label: string; summaryText: string }) => void;
  onSwitchView?: (view: 'hud' | 'fleet') => void;
  activeView?: 'hud' | 'fleet';
}

const MAX_DIAGNOSTIC_TEXT_CHARS = 580;

export function isAbnormalNode(node: CascadeNodeView): boolean {
  return (
    node.phase === 'ERROR_OR_QUOTA' ||
    node.routingStatus === 'mismatch_or_fallback' ||
    node.retryCount > 0 ||
    node.contextWindow.level === 'critical_85'
  );
}

function formatQuotaDiagnosticClause(snapshot: HudSnapshotResponse): string {
  const regime = snapshot.quota.billingRegime;
  if (regime && !regime.showConsumerCountdowns) {
    return `计费=${regime.label || regime.regime}`;
  }
  if (snapshot.quota.gemini5h && Number.isFinite(snapshot.quota.gemini5h.remainingPct)) {
    return `5h余量=${snapshot.quota.gemini5h.remainingPct.toFixed(1)}%`;
  }
  return '5h余量=—';
}

function clipDiagnosticText(text: string): string {
  return text.length > MAX_DIAGNOSTIC_TEXT_CHARS
    ? text.slice(0, MAX_DIAGNOSTIC_TEXT_CHARS)
    : text;
}

export function formatNodeDiagnosticText(
  node: CascadeNodeView,
  snapshot: HudSnapshotResponse
): string {
  const label = node.role || node.title || node.cascadeId.slice(0, 8);
  const cidShort = node.cascadeId.slice(0, 8);
  const req = node.requestedModel.displayName || node.requestedModel.raw || 'unknown';
  const served = node.servedModel.displayName || node.servedModel.responseModel || 'unknown';
  const ctxPct =
    node.contextWindow.maxContextTokens > 0 ? Math.round(node.contextWindow.pct) : 0;
  const cachePct = Math.round(node.cacheHitPct);
  const quotaClause = formatQuotaDiagnosticClause(snapshot);
  return clipDiagnosticText(
    `Model Pulse 诊断 · ${label} (${cidShort}) · 阶段=${node.phase} · 请求=${req} -> 实返=${served} (${node.routingStatus}) · 重试=${node.retryCount} · CTX=${ctxPct}% · Cache=${cachePct}% · ${quotaClause}`
  );
}

export function formatTurnDiagnosticText(
  turn: TimelineTurnItem,
  snapshot: HudSnapshotResponse
): string {
  const label = turn.role || turn.cascadeTitle || `Turn #${turn.turnIndex}`;
  const cidShort = (turn.cascadeId || '').slice(0, 8) || 'turn';
  const phase = turn.turnFinOps?.isStrictApexOverthinking
    ? 'OVERTHINKING_80'
    : 'OVERTHINKING';
  const req = turn.requestedLabel || 'unknown';
  const served = turn.servedModelDisplayName || turn.responseModel || 'unknown';
  const routing =
    turn.transitionKind && turn.transitionKind !== 'none'
      ? turn.transitionKind
      : turn.routingChangedFromPrevTurn
        ? 'routed'
        : 'matched';
  const ctxPct = turn.contextMaxTokens > 0 ? Math.round(turn.contextPct) : 0;
  const cachePct = Math.round(turn.cacheHitPct);
  const quotaClause = formatQuotaDiagnosticClause(snapshot);
  return clipDiagnosticText(
    `Model Pulse 诊断 · ${label} (${cidShort}) · 阶段=${phase} · 请求=${req} -> 实返=${served} (${routing}) · 重试=${turn.retryCount} · CTX=${ctxPct}% · Cache=${cachePct}% · ${quotaClause}`
  );
}

function renderViewSwitcherHtml(activeView: 'hud' | 'fleet'): string {
  return `<div class="pulse-view-switcher" role="group" aria-label="View switch" data-testid="view-switcher">` +
    `<button type="button" class="pulse-view-switcher-btn" data-action="switch-view" data-view-target="hud" aria-pressed="${activeView === 'hud' ? 'true' : 'false'}">HUD</button>` +
    `<button type="button" class="pulse-view-switcher-btn" data-action="switch-view" data-view-target="fleet" aria-pressed="${activeView === 'fleet' ? 'true' : 'false'}">Fleet</button>` +
    `</div>`;
}

export interface HudViewController {
  render(
    snapshot: HudSnapshotResponse | null,
    uiState: HudUiLocalState,
    snapshotReceivedAtMs: number
  ): void;
  tickTimers(nowMs: number, snapshotReceivedAtMs: number): void;
  showLoading(message?: string): void;
  showError(message: string): void;
  destroy(): void;
}

const UUID_RE = /^[0-9a-f-]{36}$/i;
const TAB_ORDER: readonly HudTabId[] = ['overview', 'timeline', 'quota'];

const ACTIVE_PHASES = new Set<LifecyclePhase>([
  'PRE_FLIGHT',
  'THINKING',
  'STREAMING',
  'TOOL_RUNNING',
  'BLOCKED_APPROVAL',
]);

const PHASE_PRIORITY: Record<LifecyclePhase, number> = {
  BLOCKED_APPROVAL: 0,
  ERROR_OR_QUOTA: 1,
  TOOL_RUNNING: 2,
  STREAMING: 3,
  THINKING: 4,
  PRE_FLIGHT: 5,
  IDLE: 6,
};

const VALID_TIERS = new Set<ModelTier>(['apex', 'workhorse', 'fast', 'orchestrator', 'alert']);

const BILLING_BADGE_LABELS: Record<BillingRegimeId, string> = {
  consumer_metered: 'Consumer',
  byok_gemini_api: 'BYOK',
  workspace_shared_team: 'Teams',
  workspace_or_gcp_payg: 'PAYG',
  count_metered_or_trial: 'Trial',
};

const BILLING_NOTICE_CLAUSES: Record<Exclude<BillingRegimeId, 'consumer_metered'>, readonly string[]> = {
  byok_gemini_api: [
    '直接按 API Key 计费',
    '不扣减计划配额',
    '无自动回退至计划配额',
    '第三方 Claude 不可用',
  ],
  workspace_shared_team: ['Google Workspace 共享配额池（无滚动重置倒计时）'],
  workspace_or_gcp_payg: ['PAYG / Vertex 按 Token 实耗计费（估算 Shadow USD，非账单）'],
  count_metered_or_trial: ['计数型/试用配额 — 按剩余次数独立追踪，不视作配额耗尽'],
};

function renderBillingNoticeHtml(regime: BillingRegimeView): string {
  const clauses =
    regime.regime !== 'consumer_metered' ? BILLING_NOTICE_CLAUSES[regime.regime] : [regime.reason];
  if (clauses.length === 1) {
    return `<p class="pulse-billing-status-note">${escapeHtml(clauses[0])}</p>`;
  }
  return `<ul class="pulse-billing-clause-list" role="list">${clauses
    .map((clause) => `<li class="pulse-billing-clause">${escapeHtml(clause)}</li>`)
    .join('')}</ul>`;
}

function sanitizeTier(tier: string | undefined): ModelTier {
  return tier && VALID_TIERS.has(tier as ModelTier) ? (tier as ModelTier) : 'workhorse';
}

function formatUsdPlain(value: number): string {
  const safe = Number.isFinite(value) ? Math.abs(value) : 0;
  return `$${safe.toFixed(2)}`;
}

function formatUsdSigned(value: number): string {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) {
    return '$0.00';
  }
  return value < 0 ? `-$${Math.abs(value).toFixed(2)}` : `$${value.toFixed(2)}`;
}

function renderBillingBadgeHtml(regime: BillingRegimeId): string {
  const shortLabel = BILLING_BADGE_LABELS[regime] ?? 'Plan';
  return `<span class="pulse-billing-badge" data-regime="${escapeHtml(regime)}">${escapeHtml(shortLabel)}</span>`;
}

function shouldShowConsumerCountdowns(snapshot: HudSnapshotResponse): boolean {
  return snapshot.quota.billingRegime ? snapshot.quota.billingRegime.showConsumerCountdowns : true;
}

function computeTreeTokensTotal(nodes: CascadeNodeView[]): number {
  let total = 0;
  for (const node of nodes) {
    total +=
      (Number.isFinite(node.tokens.inputTokens) ? node.tokens.inputTokens : 0) +
      (Number.isFinite(node.tokens.cacheReadTokens) ? node.tokens.cacheReadTokens : 0) +
      (Number.isFinite(node.tokens.outputTokens) ? node.tokens.outputTokens : 0);
  }
  return total;
}

function computeHudCacheHitPct(snapshot: HudSnapshotResponse): number {
  if (snapshot.activeNode && Number.isFinite(snapshot.activeNode.cacheHitPct)) {
    return snapshot.activeNode.cacheHitPct;
  }
  let inputTokens = 0;
  let cacheReadTokens = 0;
  for (const node of snapshot.treeNodes) {
    inputTokens += Number.isFinite(node.tokens.inputTokens) ? node.tokens.inputTokens : 0;
    cacheReadTokens += Number.isFinite(node.tokens.cacheReadTokens)
      ? node.tokens.cacheReadTokens
      : 0;
  }
  return computeCacheHitPct(inputTokens, cacheReadTokens);
}

function findFirstRemainingAmountLabel(snapshot: HudSnapshotResponse): string {
  for (const bucket of snapshot.quota.buckets) {
    if (typeof bucket.remainingAmount === 'number' && Number.isFinite(bucket.remainingAmount)) {
      return `${bucket.remainingAmount} remaining`;
    }
  }
  const regimeLabel = snapshot.quota.billingRegime?.label?.trim();
  if (regimeLabel && /remaining|unavailable/i.test(regimeLabel)) {
    return regimeLabel;
  }
  return 'Quota info unavailable';
}

interface HudFinOpsAggregate {
  hasTurnsWithFinOps: boolean;
  totalShadowCostUsd: number;
  totalCacheSavedUsd: number;
  ttlColdRewriteCount: number;
  prefixMutationBustCount: number;
  overthinkingTurnCount: number;
  estimatedHeliumSavingsUsd: number;
  hasEstimatedPricing: boolean;
  is2027Active: boolean;
  plannerShadowCostUsd: number;
  executorShadowCostUsd: number;
  hasSplitFinOps: boolean;
}

/**
 * Pure display rollup of backend-computed turnFinOps fields.
 * Zero token pricing math is performed in browser JS (D-014).
 */
function aggregateHudTurnFinOps(
  snapshot: HudSnapshotResponse,
  turns: TimelineTurnItem[]
): HudFinOpsAggregate {
  let hasTurnsWithFinOps = false;
  let totalShadowCostUsd = 0;
  let totalCacheSavedUsd = 0;
  let ttlColdRewriteCount = 0;
  let prefixMutationBustCount = 0;
  let overthinkingTurnCount = 0;
  let estimatedHeliumSavingsUsd = 0;
  let hasEstimatedPricing = false;
  let has2027Turn = false;
  let plannerShadowCostUsd = 0;
  let executorShadowCostUsd = 0;
  let hasSplitFinOps = false;

  for (const turn of turns) {
    const f = turn.turnFinOps;
    if (!f) {
      continue;
    }
    hasTurnsWithFinOps = true;
    const shadow = Number.isFinite(f.shadowCostUsd) ? f.shadowCostUsd : 0;
    const saved = Number.isFinite(f.cacheSavedUsd) ? f.cacheSavedUsd : 0;
    totalShadowCostUsd += shadow;
    totalCacheSavedUsd += saved;
    if (f.cacheBustKind === 'ttl_cold_rewrite') {
      ttlColdRewriteCount += 1;
    } else if (f.cacheBustKind === 'prefix_mutation_bust') {
      prefixMutationBustCount += 1;
    }
    if (f.isStrictApexOverthinking) {
      overthinkingTurnCount += 1;
      if (Number.isFinite(f.estimatedHeliumSavingsUsd) && f.estimatedHeliumSavingsUsd > 0) {
        estimatedHeliumSavingsUsd += f.estimatedHeliumSavingsUsd;
      }
    }
    if (f.pricingEstimated) {
      hasEstimatedPricing = true;
    }
    if (f.cachePolicyApplied === '2027-01-12') {
      has2027Turn = true;
    }
    if (turn.orchestratorRole === 'planner') {
      plannerShadowCostUsd += shadow;
      hasSplitFinOps = true;
    } else if (turn.orchestratorRole === 'executor') {
      executorShadowCostUsd += shadow;
      hasSplitFinOps = true;
    }
  }

  return {
    hasTurnsWithFinOps,
    totalShadowCostUsd,
    totalCacheSavedUsd,
    ttlColdRewriteCount,
    prefixMutationBustCount,
    overthinkingTurnCount,
    estimatedHeliumSavingsUsd,
    hasEstimatedPricing,
    is2027Active: Boolean(snapshot.config.preview2027CachePricing) || has2027Turn,
    plannerShadowCostUsd,
    executorShadowCostUsd,
    hasSplitFinOps,
  };
}

function mapPhaseToDotAttr(
  phase: LifecyclePhase
): 'idle' | 'pre_flight' | 'thinking' | 'streaming' | 'scanning' | 'waiting' | 'error' {
  switch (phase) {
    case 'PRE_FLIGHT':
      return 'pre_flight';
    case 'THINKING':
      return 'thinking';
    case 'STREAMING':
      return 'streaming';
    case 'TOOL_RUNNING':
      return 'scanning';
    case 'BLOCKED_APPROVAL':
      return 'waiting';
    case 'ERROR_OR_QUOTA':
      return 'error';
    case 'IDLE':
    default:
      return 'idle';
  }
}

function formatEffortTag(effort: EffortTier): string {
  switch (effort) {
    case 'xhigh':
      return 'XHIGH';
    case 'high':
      return 'HIGH';
    case 'medium':
      return 'MEDIUM';
    case 'low':
      return 'LOW';
    case 'minimal':
      return 'MINIMAL';
    case 'flash':
      return 'FLASH';
    case 'auto':
      return 'AUTO';
    case 'unknown':
    default:
      return 'MODEL';
  }
}

interface DeprecationDisplayInfo {
  sunsetDate: string;
  redirectTo: string;
  note: string;
}

function getDeprecationInfo(
  item: unknown,
  ...modelHints: Array<string | null | undefined>
): DeprecationDisplayInfo | null {
  const rec =
    item && typeof item === 'object'
      ? (item as {
          deprecationInfo?: {
            deprecated?: boolean;
            sunsetDate?: string;
            redirectTo?: string;
            note?: string;
          };
          servedModel?: {
            deprecationInfo?: {
              deprecated?: boolean;
              sunsetDate?: string;
              redirectTo?: string;
              note?: string;
            };
          };
        })
      : null;
  const dep = rec?.deprecationInfo ?? rec?.servedModel?.deprecationInfo;
  if (dep?.deprecated === true) {
    const sunsetDate = dep.sunsetDate || '2026-12-15';
    const redirectTo = dep.redirectTo || 'gemini-4-carbon';
    return {
      sunsetDate,
      redirectTo,
      note: dep.note || `Deprecated ${sunsetDate} → redirects to ${redirectTo} ($4/$20)`,
    };
  }
  const combined = modelHints.filter(Boolean).join(' ');
  if (/gemini-4-argon|gemini-argon-orchestrator|\bMODEL_PLACEHOLDER_M418\b|\bMODEL_PLACEHOLDER_M681\b/i.test(combined)) {
    return {
      sunsetDate: '2026-12-15',
      redirectTo: 'gemini-4-carbon',
      note: 'Deprecated 2026-12-15 → redirects to gemini-4-carbon ($4/$20)',
    };
  }
  return null;
}

function renderDeprecationBadgeHtml(dep: DeprecationDisplayInfo | null): string {
  if (!dep) {
    return '';
  }
  return `<span class="pulse-pill pulse-tier-orchestrator pulse-deprecation-badge" data-tier="orchestrator" data-testid="deprecation-badge" title="${escapeHtml(dep.note)}"><span class="pulse-btn-label">⚠ Argon Sunset</span></span>`;
}

function isMinimalEffortTurn(turn: TimelineTurnItem): boolean {
  const maybeEffort = (turn as { effortTier?: EffortTier }).effortTier;
  if (maybeEffort === 'minimal') {
    return true;
  }
  return /\bminimal\b/i.test(
    `${turn.requestedLabel || ''} ${turn.servedModelDisplayName || ''} ${turn.responseModel || ''}`
  );
}

function clampProgressPct(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}

function computeLivePhaseElapsed(
  serverElapsedMs: number,
  snapshotReceivedAtMs: number,
  nowMs: number
): number {
  const base = Number.isFinite(serverElapsedMs) && serverElapsedMs >= 0 ? serverElapsedMs : 0;
  const delta = Math.max(0, nowMs - snapshotReceivedAtMs);
  return base + delta;
}

function formatIdleAgeText(lastModifiedIso: string | null | undefined, nowMs: number): string {
  if (!lastModifiedIso) {
    return '上轮已结束';
  }
  const ts = Date.parse(lastModifiedIso);
  if (!Number.isFinite(ts)) {
    return '上轮已结束';
  }
  const ageMs = Math.max(0, nowMs - ts);
  return `上轮完成于 ${formatDurationCompact(ageMs)} 前`;
}

function formatHeroPhaseText(node: CascadeNodeView, nowMs: number, snapshotReceivedAtMs: number): {
  labelHtml: string;
  timerHtml: string;
} {
  const liveMs = computeLivePhaseElapsed(node.phaseElapsedMs, snapshotReceivedAtMs, nowMs);
  const timerAttrs =
    `data-live-timer="true" data-phase="${escapeHtml(node.phase)}" ` +
    `data-server-elapsed-ms="${Math.max(0, Math.round(node.phaseElapsedMs))}"`;

  switch (node.phase) {
    case 'PRE_FLIGHT':
      return {
        labelHtml: '<span class="pulse-hero-phase-label">Pre-flight</span>',
        timerHtml: `<span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`,
      };
    case 'THINKING':
      return {
        labelHtml: '<span class="pulse-hero-phase-label">Thinking</span>',
        timerHtml: `<span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`,
      };
    case 'STREAMING': {
      const rateText =
        node.streamingTokPerSec !== null && Number.isFinite(node.streamingTokPerSec)
          ? ` · ${Math.round(node.streamingTokPerSec)} tok/s`
          : '';
      return {
        labelHtml: `<span class="pulse-hero-phase-label">Streaming${escapeHtml(rateText)}</span>`,
        timerHtml: `<span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`,
      };
    }
    case 'TOOL_RUNNING': {
      const toolName = node.lastTool?.name ? node.lastTool.name : 'tool';
      return {
        labelHtml: `<span class="pulse-hero-phase-label">Tool: ${escapeHtml(toolName)}</span>`,
        timerHtml: `<span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`,
      };
    }
    case 'BLOCKED_APPROVAL':
      return {
        labelHtml: '<span class="pulse-hero-phase-label">等待审批</span>',
        timerHtml: `<span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`,
      };
    case 'ERROR_OR_QUOTA':
      return {
        labelHtml: '<span class="pulse-hero-phase-label">Error / Quota</span>',
        timerHtml: '<span class="pulse-live-timer tabular-nums">⚠</span>',
      };
    case 'IDLE':
    default: {
      const lastMs = Date.parse(node.lastModifiedTime);
      const lastAttr = Number.isFinite(lastMs) ? `data-last-modified-ms="${lastMs}"` : '';
      return {
        labelHtml: '<span class="pulse-hero-phase-label">Idle</span>',
        timerHtml: `<span class="pulse-live-timer tabular-nums" data-idle-age="true" ${lastAttr}>${escapeHtml(formatIdleAgeText(node.lastModifiedTime, nowMs))}</span>`,
      };
    }
  }
}

function formatCompactRelayLabel(fullLabel: string): string {
  return fullLabel
    .replace(/^(?:Gemini|Claude|Google)\s+/i, '')
    .replace(/\(\s*XHigh\s*\)/gi, '(XH)')
    .replace(/\(\s*High\s*\)/gi, '(H)')
    .replace(/\(\s*Medium\s*\)/gi, '(M)')
    .replace(/\(\s*Low\s*\)/gi, '(L)')
    .replace(/\(\s*Minimal\s*\)/gi, '(Min)')
    .replace(/\(\s*Flash\s*\)/gi, '(F)')
    .trim();
}

function renderHeroHtml(
  snapshot: HudSnapshotResponse,
  uiState: HudUiLocalState,
  nowMs: number,
  snapshotReceivedAtMs: number
): string {
  const activeNode = snapshot.activeNode;
  if (!activeNode) {
    const fallbackNote = snapshot.hostConnected ? '等待会话活动' : 'Language Server 未连接';
    return `
      <section class="pulse-hero pulse-hud-hero" data-testid="hud-hero">
        <div class="pulse-hero-phase-row">
          <div class="pulse-hero-phase-left">
            <span class="pulse-phase-dot" data-phase="idle"></span>
            <span class="pulse-hero-phase-label">Idle · 未检测到活跃会话</span>
          </div>
          <span class="pulse-empty-note">${escapeHtml(fallbackNote)}</span>
        </div>
        <div class="pulse-hero-model-row" data-testid="hero-nameplate">
          <div class="pulse-hero-model-left">
            <span class="pulse-hero-model-name">Model Pulse Ready</span>
          </div>
          <span class="pulse-hero-model-id">${escapeHtml(snapshot.config.inlineStampMode)}</span>
        </div>
      </section>
    `;
  }

  const parentCid =
    activeNode.parentCascadeId && UUID_RE.test(activeNode.parentCascadeId)
      ? activeNode.parentCascadeId
      : snapshot.breadcrumb.length > 1 && UUID_RE.test(snapshot.breadcrumb[0].cascadeId)
        ? snapshot.breadcrumb[0].cascadeId
        : null;
  const showBreadcrumb = Boolean(activeNode.parentCascadeId || snapshot.breadcrumb.length > 1);
  const breadcrumbText =
    snapshot.breadcrumb.length > 0
      ? snapshot.breadcrumb
          .map((item) => item.role || item.title)
          .filter(Boolean)
          .join(' › ')
      : `${activeNode.role ?? activeNode.title}`;

  const phaseParts = formatHeroPhaseText(activeNode, nowMs, snapshotReceivedAtMs);
  const showRouteArrow =
    activeNode.routingStatus === 'routed' ||
    activeNode.routingStatus === 'mismatch_or_fallback' ||
    (activeNode.requestedModel.displayName &&
      activeNode.requestedModel.displayName !== activeNode.servedModel.displayName);

  const nameplateText = showRouteArrow
    ? `${activeNode.requestedModel.displayName} ➔ ${activeNode.servedModel.displayName}`
    : activeNode.servedModel.displayName;

  const heroTier = sanitizeTier(activeNode.servedModel.tier);
  const effortBadgeTier: ModelTier =
    activeNode.servedModel.effortTier === 'minimal' ? 'fast' : heroTier;
  const heroDeprecation = getDeprecationInfo(
    activeNode,
    activeNode.servedModel.responseModel,
    activeNode.servedModel.modelEnum,
    activeNode.requestedModel.raw,
    activeNode.requestedModel.modelId
  );
  const heroDeprecationBadgeHtml = renderDeprecationBadgeHtml(heroDeprecation);

  const rightAlertHtml =
    activeNode.retryCount > 0
      ? `<span class="pulse-pill pulse-tier-alert" data-tier="alert">⚠ Retried ×${activeNode.retryCount}</span>`
      : activeNode.routingStatus === 'mismatch_or_fallback'
        ? `<span class="pulse-pill pulse-tier-alert" data-tier="alert">⚠ Fallback ➔ ${escapeHtml(activeNode.servedModel.displayName)}</span>`
        : activeNode.routingStatus === 'matched'
          ? `<span class="pulse-hero-model-id" title="${escapeHtml(activeNode.servedModel.responseModel)}">✓ ${escapeHtml(activeNode.servedModel.responseModel)}</span>`
          : `<span class="pulse-hero-model-id" title="${escapeHtml(activeNode.servedModel.responseModel)}">${escapeHtml(activeNode.servedModel.responseModel)}</span>`;

  const meta = activeNode.orchestratorMeta;
  const split = uiState.timelineSnapshot?.orchestratorSplit;
  const isOrchestratorRole =
    meta?.orchestratorRole === 'planner' || meta?.orchestratorRole === 'executor';
  const hasMetaPair = Boolean(meta?.plannerModelLabel && meta?.executorModelLabel);
  const isSplitSession = Boolean(split?.isOrchestratorSession);
  const showRelayBar = hasMetaPair || isOrchestratorRole || isSplitSession;
  const plannerLabel = meta?.plannerModelLabel || split?.plannerModel || 'Planner';
  const executorLabel = meta?.executorModelLabel || split?.executorModel || 'Executor';
  const plannerCompactLabel = formatCompactRelayLabel(plannerLabel);
  const executorCompactLabel = formatCompactRelayLabel(executorLabel);
  const activeRole: 'planner' | 'executor' | 'none' =
    meta?.orchestratorRole === 'planner' || meta?.orchestratorRole === 'executor'
      ? meta.orchestratorRole
      : split?.activeRole === 'planner' || split?.activeRole === 'executor'
        ? split.activeRole
        : 'none';
  const heroEffortPillHtml =
    activeNode.servedModel.effortTier === 'minimal'
      ? `<span class="pulse-pill pulse-tier-fast" data-tier="fast">${escapeHtml(formatEffortTag(activeNode.servedModel.effortTier))}</span>`
      : `<span class="pulse-pill pulse-tier-${effortBadgeTier}" data-tier="${effortBadgeTier}">${escapeHtml(formatEffortTag(activeNode.servedModel.effortTier))}</span>`;
  const heroModelRowHtml = showRelayBar
    ? `<div class="pulse-hero-model-row pulse-hero-relay-row" data-testid="hero-nameplate">
        <div class="pulse-relay-bar" role="group" data-testid="hero-relay-bar" data-active-role="${escapeHtml(activeRole)}" aria-label="${escapeHtml(`Orchestrator dual-model relay: Plan ${plannerLabel}, Exec ${executorLabel}`)}">
          <span class="pulse-relay-slot" data-role="planner" data-active="${activeRole === 'planner' ? 'true' : 'false'}" title="${escapeHtml(`Plan: ${plannerLabel}`)}" aria-label="${escapeHtml(`Plan: ${plannerLabel}`)}">
            <span class="pulse-relay-dot" aria-hidden="true"></span>
            <span class="pulse-btn-label">Plan: ${escapeHtml(plannerCompactLabel)}</span>
          </span>
          <span class="pulse-relay-arrow" aria-hidden="true">⇄</span>
          <span class="pulse-relay-slot" data-role="executor" data-active="${activeRole === 'executor' ? 'true' : 'false'}" title="${escapeHtml(`Exec: ${executorLabel}`)}" aria-label="${escapeHtml(`Exec: ${executorLabel}`)}">
            <span class="pulse-relay-dot" aria-hidden="true"></span>
            <span class="pulse-btn-label">Exec: ${escapeHtml(executorCompactLabel)}</span>
          </span>
        </div>
        ${
          activeNode.servedModel.effortTier === 'minimal' ||
          heroDeprecation ||
          activeNode.retryCount > 0 ||
          activeNode.routingStatus === 'mismatch_or_fallback'
            ? `<div class="pulse-hero-relay-meta">${activeNode.servedModel.effortTier === 'minimal' ? heroEffortPillHtml : ''}${heroDeprecationBadgeHtml}${activeNode.retryCount > 0 || activeNode.routingStatus === 'mismatch_or_fallback' ? rightAlertHtml : ''}</div>`
            : ''
        }
      </div>`
    : `<div class="pulse-hero-model-row" data-testid="hero-nameplate">
        <div class="pulse-hero-model-left">
          <strong class="pulse-hero-model-name" title="${escapeHtml(nameplateText)}">${escapeHtml(nameplateText)}</strong>
          ${heroEffortPillHtml}
          ${heroDeprecationBadgeHtml}
        </div>
        ${rightAlertHtml}
      </div>`;

  const ctx = activeNode.contextWindow;
  const ctxSummary =
    ctx.maxContextTokens > 0
      ? `${formatTokensCompact(ctx.estimatedTokensUsed)} / ${formatTokensCompact(ctx.maxContextTokens)}`
      : `${formatTokensCompact(ctx.estimatedTokensUsed)} / —`;
  const ctxPctText = ctx.maxContextTokens > 0 ? formatPct(ctx.pct, 1) : '—';

  return `
    <section class="pulse-hero pulse-hud-hero" data-testid="hud-hero">
      ${
        showBreadcrumb
          ? `<div class="pulse-breadcrumb-row" data-testid="hero-breadcrumb">
              <span class="pulse-breadcrumb-path" title="${escapeHtml(breadcrumbText)}">${escapeHtml(breadcrumbText)}</span>
              ${
                parentCid
                  ? `<button type="button" class="pulse-btn-compact" data-action="jump-node" data-cid="${escapeHtml(parentCid)}">← 父会话</button>`
                  : ''
              }
            </div>`
          : ''
      }
      <div class="pulse-hero-phase-row">
        <div class="pulse-hero-phase-left">
          <span class="pulse-phase-dot" data-phase="${mapPhaseToDotAttr(activeNode.phase)}"></span>
          ${phaseParts.labelHtml}
          ${ACTIVE_PHASES.has(activeNode.phase) ? '<span class="pulse-hero-sep" aria-hidden="true">•</span>' : ''}
          ${phaseParts.timerHtml}
        </div>
        <span class="pulse-empty-note tabular-nums">Step ${activeNode.stepCount}</span>
      </div>
      ${heroModelRowHtml}
      <div class="pulse-hero-health-grid">
        <div class="pulse-health-cell">
          <div class="pulse-health-meta tabular-nums">
            <span>CTX ${escapeHtml(ctxSummary)}</span>
            <span>${escapeHtml(ctxPctText)}</span>
          </div>
          <progress class="pulse-progress" data-level="${escapeHtml(ctx.level)}" max="100" value="${clampProgressPct(ctx.pct).toFixed(1)}" aria-label="Context window usage"></progress>
        </div>
        <div class="pulse-health-cell">
          <div class="pulse-health-meta tabular-nums">
            <span>Cache Hit</span>
            <span>${escapeHtml(formatPct(activeNode.cacheHitPct, 1))}</span>
          </div>
          <progress class="pulse-progress" data-level="normal" max="100" value="${clampProgressPct(activeNode.cacheHitPct).toFixed(1)}" aria-label="Prompt cache hit ratio"></progress>
        </div>
      </div>
    </section>
  `;
}

function sortNodesForMode(
  nodes: CascadeNodeView[],
  sortMode: 'active-first' | 'topology-tree',
  activeCid: string | null
): CascadeNodeView[] {
  if (sortMode === 'topology-tree') {
    const byId = new Map<string, CascadeNodeView>();
    for (const node of nodes) {
      byId.set(node.cascadeId, node);
    }
    const childrenByParent = new Map<string, CascadeNodeView[]>();
    const roots: CascadeNodeView[] = [];
    for (const node of nodes) {
      if (node.parentCascadeId && byId.has(node.parentCascadeId)) {
        const list = childrenByParent.get(node.parentCascadeId) ?? [];
        list.push(node);
        childrenByParent.set(node.parentCascadeId, list);
      } else {
        roots.push(node);
      }
    }
    const sortSiblings = (list: CascadeNodeView[]) =>
      list.sort((a, b) => {
        if (a.spawnStepIndex !== null && b.spawnStepIndex !== null && a.spawnStepIndex !== b.spawnStepIndex) {
          return a.spawnStepIndex - b.spawnStepIndex;
        }
        return Date.parse(b.lastModifiedTime) - Date.parse(a.lastModifiedTime);
      });
    sortSiblings(roots);
    const ordered: CascadeNodeView[] = [];
    const visited = new Set<string>();
    const visit = (node: CascadeNodeView) => {
      if (visited.has(node.cascadeId)) {
        return;
      }
      visited.add(node.cascadeId);
      ordered.push(node);
      const children = sortSiblings([...(childrenByParent.get(node.cascadeId) ?? [])]);
      for (const child of children) {
        visit(child);
      }
    };
    for (const root of roots) {
      visit(root);
    }
    for (const node of nodes) {
      visit(node);
    }
    return ordered;
  }

  return [...nodes].sort((a, b) => {
    const pa = PHASE_PRIORITY[a.phase] ?? 9;
    const pb = PHASE_PRIORITY[b.phase] ?? 9;
    if (pa !== pb) {
      return pa - pb;
    }
    if (activeCid) {
      if (a.cascadeId === activeCid && b.cascadeId !== activeCid) return -1;
      if (b.cascadeId === activeCid && a.cascadeId !== activeCid) return 1;
    }
    if (a.depth !== b.depth) {
      return a.depth - b.depth;
    }
    return Date.parse(b.lastModifiedTime) - Date.parse(a.lastModifiedTime);
  });
}

function formatNodeRow2Html(
  node: CascadeNodeView,
  nowMs: number,
  snapshotReceivedAtMs: number
): string {
  const liveMs = computeLivePhaseElapsed(node.phaseElapsedMs, snapshotReceivedAtMs, nowMs);
  const timerAttrs =
    `data-live-timer="true" data-phase="${escapeHtml(node.phase)}" ` +
    `data-server-elapsed-ms="${Math.max(0, Math.round(node.phaseElapsedMs))}"`;

  let actionSummary = '';
  if (node.phase === 'TOOL_RUNNING' && node.lastTool) {
    const summaryPart = node.lastTool.summary ? ` (${node.lastTool.summary})` : '';
    actionSummary = `🔧 ${escapeHtml(node.lastTool.name)}${escapeHtml(summaryPart)} · <span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`;
  } else if (node.phase === 'THINKING' || node.phase === 'PRE_FLIGHT') {
    const label = node.phase === 'PRE_FLIGHT' ? '🚀 Pre-flight' : '🧠 Thinking';
    actionSummary = `${label} · Step ${node.stepCount} · <span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`;
  } else if (node.phase === 'STREAMING') {
    const rate =
      node.streamingTokPerSec !== null && Number.isFinite(node.streamingTokPerSec)
        ? ` · ${Math.round(node.streamingTokPerSec)} tok/s`
        : '';
    actionSummary = `🟢 Streaming${escapeHtml(rate)} · <span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`;
  } else if (node.phase === 'BLOCKED_APPROVAL') {
    const toolPart = node.lastTool?.name ? ` (${node.lastTool.name})` : '';
    actionSummary = `⏸️ 等待审批${escapeHtml(toolPart)} · <span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`;
  } else if (node.phase === 'ERROR_OR_QUOTA') {
    actionSummary = '⚠ Error / Quota';
  } else {
    actionSummary = `⚪ Idle · ${escapeHtml(formatIdleAgeText(node.lastModifiedTime, nowMs))}`;
  }

  const alertBadge =
    node.retryCount > 0
      ? `<span class="pulse-pill pulse-tier-alert" data-tier="alert">⚠ Retried ×${node.retryCount}</span>`
      : node.routingStatus === 'mismatch_or_fallback'
        ? '<span class="pulse-pill pulse-tier-alert" data-tier="alert">⚠ Fallback</span>'
        : '';

  return `
    <div class="pulse-node-row-2">
      <div class="pulse-node-action-text">${actionSummary}</div>
      ${alertBadge}
    </div>
  `;
}

function renderNodeCardHtml(
  node: CascadeNodeView,
  sortMode: 'active-first' | 'topology-tree',
  openPopoverNodeId: string | null,
  nowMs: number,
  snapshotReceivedAtMs: number,
  showConsumerCountdowns: boolean,
  canAttachDiag: boolean
): string {
  const boundedDepth = sortMode === 'topology-tree' ? Math.min(Math.max(0, node.depth), 3) : 0;
  const isSelectedPopover = openPopoverNodeId === node.cascadeId;
  const nodeTier = sanitizeTier(node.servedModel.tier);
  const primaryName =
    node.kind === 'swarm_member'
      ? node.swarmState?.memberName || node.role || node.title
      : node.role
        ? `${node.role} · ${node.title}`
        : node.title;

  const kindPill =
    node.kind === 'swarm_member'
      ? 'Swarm'
      : node.kind === 'workflow'
        ? 'Workflow'
        : node.typeName || (node.kind === 'subagent' ? 'Subagent' : '');

  const totalIn = node.tokens.inputTokens + node.tokens.cacheReadTokens;
  const canJump = UUID_RE.test(node.cascadeId);
  const diagBtnHtml =
    canAttachDiag && isAbnormalNode(node)
      ? `<div class="pulse-node-diag-row"><button type="button" class="pulse-btn-compact pulse-attach-diag-btn" data-action="attach-diagnostics" data-diag-kind="node" data-node-id="${escapeHtml(node.cascadeId)}" data-severity="${node.phase === 'ERROR_OR_QUOTA' || node.routingStatus === 'mismatch_or_fallback' ? 'alert' : 'warn'}" title="附加节点诊断到下一条消息"><span class="pulse-btn-label">+ 附加诊断</span></button></div>`
      : '';

  return `
    <article class="pulse-node-card pulse-tier-${nodeTier}" data-tier="${nodeTier}" data-node-id="${escapeHtml(node.cascadeId)}" style="--pulse-depth: ${boundedDepth}">
      <div class="pulse-node-row-1">
        <div class="pulse-node-identity">
          <span class="pulse-phase-dot" data-phase="${mapPhaseToDotAttr(node.phase)}"></span>
          <span class="pulse-node-title" title="${escapeHtml(primaryName)}">${escapeHtml(primaryName)}</span>
          ${kindPill ? `<span class="pulse-node-kind">${escapeHtml(kindPill)}</span>` : ''}
        </div>
        <div class="pulse-node-actions">
          <button
            type="button"
            class="pulse-pill pulse-tier-${nodeTier} pulse-node-model-btn"
            data-tier="${nodeTier}"
            data-action="inspect-node"
            data-node-id="${escapeHtml(node.cascadeId)}"
            popovertarget="pulse-node-popover"
            popovertargetaction="show"
            aria-expanded="${isSelectedPopover ? 'true' : 'false'}"
            ${isSelectedPopover ? 'data-popover-anchor="true"' : ''}
            title="${escapeHtml(node.servedModel.displayName)}"
          ><span class="pulse-btn-label">${escapeHtml(node.servedModel.displayName)}</span></button>
          ${
            canJump
              ? `<button type="button" class="pulse-btn-compact" data-action="jump-node" data-cid="${escapeHtml(node.cascadeId)}" title="Switch to conversation" aria-label="Switch to conversation">↗</button>`
              : ''
          }
        </div>
      </div>
      ${formatNodeRow2Html(node, nowMs, snapshotReceivedAtMs)}
      <div class="pulse-node-row-3 tabular-nums">
        <span>Steps: ${node.stepCount}</span>
        <span>In ${escapeHtml(formatTokensCompact(totalIn))} (Cache ${escapeHtml(formatPct(node.cacheHitPct, 0))})</span>
        <span>Out ${escapeHtml(formatTokensCompact(node.tokens.outputTokens))} (Think ${escapeHtml(formatTokensCompact(node.tokens.thinkingOutputTokens))})</span>
        ${showConsumerCountdowns ? `<span>ΔQuota ${escapeHtml(formatDeltaQuotaPct(node.deltaQuota5hPct))}</span>` : ''}
      </div>
      ${diagBtnHtml}
    </article>
  `;
}

function renderOverviewPanelHtml(
  snapshot: HudSnapshotResponse,
  uiState: HudUiLocalState,
  nowMs: number,
  snapshotReceivedAtMs: number,
  canAttachDiag: boolean
): string {
  const showConsumerCountdowns = shouldShowConsumerCountdowns(snapshot);
  const billingRegime = snapshot.quota.billingRegime;
  const overviewBillingNoticeHtml =
    billingRegime && billingRegime.regime === 'byok_gemini_api'
      ? `<aside class="pulse-banner pulse-tier-orchestrator pulse-billing-overview-banner" data-tier="orchestrator" data-testid="overview-billing-notice" role="status">${renderBillingBadgeHtml('byok_gemini_api')}${renderBillingNoticeHtml(billingRegime)}</aside>`
      : '';

  const banner = snapshot.smartGovernanceBanner;
  const bannerTier: ModelTier =
    banner.gemini5hRemainingPct !== null && banner.gemini5hRemainingPct < 15
      ? 'alert'
      : 'orchestrator';
  const bannerHtml =
    showConsumerCountdowns && banner.active
      ? `
      <aside class="pulse-banner pulse-tier-${bannerTier}" data-tier="${bannerTier}" role="status" data-testid="smart-governance-banner">
        <strong>⚠ 算力治理解析</strong> ·
        <span>${banner.heavyConcurrentCount} 个高配重节点并发</span> ·
        <span>5h 余量 ${escapeHtml(formatPct(banner.gemini5hRemainingPct, 1))}</span>
        ${
          banner.estimatedBurnPctPerMin !== null
            ? ` · <span>消耗速率 ${banner.estimatedBurnPctPerMin.toFixed(2)}%/min</span>`
            : ''
        }
        ${banner.message ? `<div>${escapeHtml(banner.message)}</div>` : ''}
      </aside>
    `
      : '';

  const sortMode = snapshot.config.hudSortMode;
  const activeOnly = snapshot.treeNodes.filter((n) => n.phase !== 'IDLE');
  const idleOnly = snapshot.treeNodes.filter((n) => n.phase === 'IDLE');

  const orderedActive = sortNodesForMode(activeOnly, sortMode, snapshot.activeConversationId);
  const orderedIdle = sortNodesForMode(idleOnly, sortMode, snapshot.activeConversationId);

  const activeCardsHtml =
    orderedActive.length > 0
      ? `<div class="pulse-matrix" data-sort-mode="${escapeHtml(sortMode)}">${orderedActive
          .map((n) =>
            renderNodeCardHtml(
              n,
              sortMode,
              uiState.openPopoverNodeId,
              nowMs,
              snapshotReceivedAtMs,
              showConsumerCountdowns,
              canAttachDiag
            )
          )
          .join('')}</div>`
      : snapshot.treeNodes.length === 0
        ? '<p class="pulse-empty-note">当前无树节点快照。</p>'
        : '<p class="pulse-empty-note">当前无活跃中节点，树内会话处于空闲状态。</p>';

  const idleDrawerHtml =
    orderedIdle.length > 0
      ? `
        <div class="pulse-idle-drawer">
          <button
            type="button"
            class="pulse-btn-compact"
            data-action="toggle-idle-group"
            data-testid="idle-group-toggle"
            aria-expanded="${uiState.expandedIdleGroup ? 'true' : 'false'}"
          >已完成 / 空闲节点 (${orderedIdle.length}) ${uiState.expandedIdleGroup ? '▾' : '▸'}</button>
          ${
            uiState.expandedIdleGroup
              ? `<div class="pulse-matrix" data-sort-mode="${escapeHtml(sortMode)}" style="margin-top: 6px;">${orderedIdle
                  .map((n) =>
                    renderNodeCardHtml(
                      n,
                      sortMode,
                      uiState.openPopoverNodeId,
                      nowMs,
                      snapshotReceivedAtMs,
                      showConsumerCountdowns,
                      canAttachDiag
                    )
                  )
                  .join('')}</div>`
              : ''
          }
        </div>
      `
      : '';

  const warningsHtml =
    !snapshot.hostConnected && snapshot.warnings.length > 0
      ? `<p class="pulse-empty-note">${escapeHtml(snapshot.warnings[0])}</p>`
      : '';

  const toastHtml = uiState.statusMessage
    ? `<p class="pulse-empty-note" role="status">${escapeHtml(uiState.statusMessage)}</p>`
    : '';

  return `
    ${overviewBillingNoticeHtml}
    ${bannerHtml}
    ${warningsHtml}
    ${toastHtml}
    <div class="pulse-section-head">
      <h2 class="pulse-section-title">Agent Matrix (${orderedActive.length} active / ${snapshot.treeNodes.length})</h2>
      <div class="pulse-topbar-controls" role="group" aria-label="Matrix sort mode" data-testid="sort-toggle-group">
        <button
          type="button"
          class="pulse-btn-compact"
          data-action="set-sort"
          data-sort="active-first"
          aria-pressed="${sortMode === 'active-first' ? 'true' : 'false'}"
        >活跃置顶</button>
        <button
          type="button"
          class="pulse-btn-compact"
          data-action="set-sort"
          data-sort="topology-tree"
          aria-pressed="${sortMode === 'topology-tree' ? 'true' : 'false'}"
        >拓扑缩进</button>
      </div>
    </div>
    ${activeCardsHtml}
    ${idleDrawerHtml}
  `;
}

function formatStepRangeLabel(stepIndices: number[]): string {
  if (!Array.isArray(stepIndices) || stepIndices.length === 0) {
    return 'Steps —';
  }
  const finite = stepIndices.filter((n) => typeof n === 'number' && Number.isFinite(n));
  if (finite.length === 0) {
    return 'Steps —';
  }
  const minStep = Math.min(...finite);
  const maxStep = Math.max(...finite);
  return minStep === maxStep ? `Step ${minStep}` : `Steps ${minStep}–${maxStep}`;
}

function renderTimelineTurnCardHtml(
  turn: TimelineTurnItem,
  maxTurnMs: number,
  effectiveScope: 'conversation' | 'tree',
  activeConversationId: string | null,
  showConsumerCountdowns: boolean,
  canAttachDiag: boolean
): string {
  const turnTier = sanitizeTier(turn.tier);
  const stepLabel = formatStepRangeLabel(turn.stepIndices);
  const ttftMs = Math.max(0, Number.isFinite(turn.ttftMs) ? turn.ttftMs : 0);
  const streamingMs = Math.max(0, Number.isFinite(turn.streamingMs) ? turn.streamingMs : 0);
  const totalMs = Math.max(
    0,
    Number.isFinite(turn.totalMs) && turn.totalMs > 0 ? turn.totalMs : ttftMs + streamingMs
  );
  const denomMs = Math.max(1, ttftMs + streamingMs, totalMs);
  const trackPct = totalMs > 0 ? Math.max(4, Math.min(100, (totalMs / maxTurnMs) * 100)) : 0;
  const ttftPct = totalMs > 0 ? Math.max(0, Math.min(100, (ttftMs / denomMs) * 100)) : 0;
  const streamPct =
    totalMs > 0 ? Math.max(0, Math.min(100 - ttftPct, (streamingMs / denomMs) * 100)) : 0;

  const tokPerSec =
    streamingMs > 0 && turn.outputTokens > 0
      ? Math.round((turn.outputTokens * 1000) / streamingMs)
      : null;

  const showNodeChip =
    effectiveScope === 'tree' && Boolean(turn.cascadeId) && turn.cascadeId !== activeConversationId;
  const nodeChipLabel = turn.role || turn.cascadeTitle || turn.cascadeId.slice(0, 8);
  const nodeChipHtml = showNodeChip
    ? UUID_RE.test(turn.cascadeId)
      ? `<button type="button" class="pulse-btn-compact pulse-timeline-node-chip" data-action="jump-node" data-cid="${escapeHtml(turn.cascadeId)}" title="Switch to ${escapeHtml(nodeChipLabel)}" aria-label="Switch to ${escapeHtml(nodeChipLabel)}"><span class="pulse-btn-label">${escapeHtml(nodeChipLabel)}</span></button>`
      : `<span class="pulse-node-kind"><span class="pulse-btn-label">${escapeHtml(nodeChipLabel)}</span></span>`
    : '';

  const modelLabel = turn.servedModelDisplayName || turn.responseModel || 'Unknown Model';
  const modelTooltip =
    turn.responseModel && turn.responseModel !== modelLabel
      ? `${modelLabel} (${turn.responseModel})`
      : modelLabel;

  const hasRouteShift = Boolean(turn.routingChangedFromPrevTurn);
  const requestedLabel = turn.requestedLabel || '';
  const roleBadgeHtml =
    turn.orchestratorRole === 'planner'
      ? '<span class="pulse-pill pulse-role-badge" data-role="planner" data-testid="timeline-role-badge">PLAN</span>'
      : turn.orchestratorRole === 'executor'
        ? '<span class="pulse-pill pulse-role-badge" data-role="executor" data-testid="timeline-role-badge">EXEC</span>'
        : '';

  const isNormalRelay =
    turn.transitionKind === 'orchestrator_handoff' ||
    turn.transitionKind === 'orchestrator_review';
  const isFallbackDowngrade = turn.transitionKind === 'fallback_downgrade';
  const transitionChipHtml =
    turn.transitionKind === 'orchestrator_handoff'
      ? '<span class="pulse-transition-chip" data-transition="handoff">→ Exec</span>'
      : turn.transitionKind === 'orchestrator_review'
        ? '<span class="pulse-transition-chip" data-transition="review">→ Plan</span>'
        : '';
  const fallbackBadgeHtml = isFallbackDowngrade
    ? '<span class="pulse-pill pulse-tier-alert" data-tier="alert" data-testid="timeline-fallback-badge">⚠ Fallback</span>'
    : '';

  const isAutoRouted = !hasRouteShift && /auto|orchestrator/i.test(requestedLabel);
  const routeBadgeHtml =
    isNormalRelay || isFallbackDowngrade
      ? ''
      : hasRouteShift
        ? `<span class="pulse-pill pulse-tier-orchestrator pulse-timeline-shift-pill" data-tier="orchestrator" data-testid="timeline-route-shift" title="${escapeHtml(`${requestedLabel || 'Prev'} ➔ ${modelLabel}`)}"><span class="pulse-btn-label">⚡ ${escapeHtml(requestedLabel || 'Prev')} ➔ ${escapeHtml(modelLabel)}</span></span>`
        : isAutoRouted
          ? `<span class="pulse-pill pulse-tier-orchestrator pulse-timeline-auto-pill" data-tier="orchestrator" title="${escapeHtml(`${requestedLabel} ➔ ${modelLabel}`)}"><span class="pulse-btn-label">${escapeHtml(requestedLabel)} ➔ ${escapeHtml(modelLabel)}</span></span>`
          : '';

  const minimalEffortBadgeHtml = isMinimalEffortTurn(turn)
    ? '<span class="pulse-pill pulse-tier-fast" data-tier="fast">MINIMAL</span>'
    : '';
  const turnDeprecationBadgeHtml = renderDeprecationBadgeHtml(
    getDeprecationInfo(turn, turn.responseModel, turn.requestedLabel, turn.servedModelDisplayName)
  );

  // L-003: retryCount is already (retryInfos.length - 1); badge strictly when > 0
  const retryBadgeHtml =
    turn.retryCount > 0
      ? `<span class="pulse-pill pulse-tier-alert" data-tier="alert" data-testid="timeline-retry-badge">⚠ Retried ×${turn.retryCount}</span>`
      : '';

  const overthinkingBadgeHtml = isOverthinkingTurn(turn)
    ? `<span class="pulse-pill pulse-tier-orchestrator" data-tier="orchestrator" data-testid="timeline-overthinking-badge">💡 Overthinking</span>`
    : '';

  const totalIn = turn.inputTokens + turn.cacheReadTokens;
  const ctxText = turn.contextMaxTokens > 0 ? `${Math.round(turn.contextPct)}%` : '—';
  const deltaText = formatDeltaQuotaPct(turn.deltaQuota5hPct);

  const finOps = turn.turnFinOps;
  const bustPillHtml =
    finOps?.cacheBustKind === 'ttl_cold_rewrite'
      ? ' <span class="pulse-pill pulse-tier-orchestrator" data-tier="orchestrator" data-testid="turn-cache-bust" data-bust="ttl_cold_rewrite">⏱ TTL 冷重写</span>'
      : finOps?.cacheBustKind === 'prefix_mutation_bust'
        ? ' <span class="pulse-pill pulse-tier-alert" data-tier="alert" data-testid="turn-cache-bust" data-bust="prefix_mutation_bust">⚠ 前缀失效</span>'
        : '';
  const finOpsChipHtml = finOps
    ? `<span class="pulse-turn-finops" data-slot="finops-turn-summary">Shadow ${escapeHtml(formatUsdPlain(finOps.shadowCostUsd))}${finOps.pricingEstimated ? ' est.' : ''}${bustPillHtml}</span>`
    : '';

  const turnDiagBtnHtml =
    canAttachDiag && (Boolean(finOps?.isStrictApexOverthinking) || isOverthinkingTurn(turn))
      ? `<div class="pulse-node-diag-row"><button type="button" class="pulse-btn-compact pulse-attach-diag-btn" data-action="attach-diagnostics" data-diag-kind="turn" data-turn-index="${turn.turnIndex}" data-cascade-id="${escapeHtml(turn.cascadeId)}" data-severity="orchestrator" title="附加轮次诊断到下一条消息"><span class="pulse-btn-label">+ 附加诊断</span></button></div>`
      : '';

  return `
    <li class="pulse-timeline-item">
      <article class="pulse-timeline-card pulse-tier-${turnTier}" data-tier="${turnTier}" data-testid="timeline-turn-card" data-turn-index="${turn.turnIndex}">
        <div class="pulse-timeline-turn-head">
          <div class="pulse-timeline-turn-left">
            <span class="pulse-timeline-turn-id tabular-nums">Turn #${turn.turnIndex}</span>
            ${roleBadgeHtml}
            <span class="pulse-timeline-steps tabular-nums">${escapeHtml(stepLabel)}</span>
            ${nodeChipHtml}
          </div>
          <div class="pulse-timeline-badges">
            <span class="pulse-pill pulse-tier-${turnTier}" data-tier="${turnTier}" title="${escapeHtml(modelTooltip)}"><span class="pulse-btn-label">${escapeHtml(modelLabel)}</span></span>
            ${minimalEffortBadgeHtml}
            ${turnDeprecationBadgeHtml}
            ${transitionChipHtml}
            ${routeBadgeHtml}
            ${fallbackBadgeHtml}
            ${retryBadgeHtml}
            ${overthinkingBadgeHtml}
          </div>
        </div>
        <div class="pulse-timeline-flame-wrap">
          <div
            class="pulse-timeline-bar"
            role="img"
            aria-label="Turn ${turn.turnIndex} flame: TTFT ${escapeHtml(formatDurationCompact(ttftMs))}, Streaming ${escapeHtml(formatDurationCompact(streamingMs))}, Total ${escapeHtml(formatDurationCompact(totalMs))}"
          >
            <div class="pulse-timeline-bar-fill" style="width: ${trackPct.toFixed(1)}%;">
              <span class="pulse-timeline-seg pulse-timeline-seg-ttft" data-segment="ttft" style="width: ${ttftPct.toFixed(1)}%;"></span>
              <span class="pulse-timeline-seg pulse-timeline-seg-stream" data-segment="stream" style="width: ${streamPct.toFixed(1)}%;"></span>
            </div>
          </div>
          <div class="pulse-timeline-timing-row tabular-nums">
            <span>TTFT <strong>${escapeHtml(formatDurationCompact(ttftMs))}</strong></span>
            <span>Stream <strong>${escapeHtml(formatDurationCompact(streamingMs))}</strong>${tokPerSec !== null ? ` · ${tokPerSec} tok/s` : ''}</span>
            <span class="pulse-timeline-total">Σ <strong>${escapeHtml(formatDurationCompact(totalMs))}</strong></span>
          </div>
        </div>
        <div class="pulse-timeline-meta-row tabular-nums">
          <span>Think ${escapeHtml(formatTokensCompact(turn.thinkingOutputTokens))} / ${escapeHtml(formatTokensCompact(turn.outputTokens))} (${Math.round(turn.thinkingRatioPct)}%)</span>
          <span>In ${escapeHtml(formatTokensCompact(totalIn))} · Cache ${escapeHtml(formatPct(turn.cacheHitPct, 1))}</span>
          <span>CTX ${escapeHtml(ctxText)}</span>
          ${showConsumerCountdowns ? `<span>Δ5h ${escapeHtml(deltaText)}</span>` : ''}
          ${finOpsChipHtml}
        </div>
        ${turnDiagBtnHtml}
      </article>
    </li>
  `;
}

function renderTimelinePanelHtml(
  snapshot: HudSnapshotResponse,
  uiState: HudUiLocalState,
  canAttachDiag: boolean
): string {
  const showConsumerCountdowns = shouldShowConsumerCountdowns(snapshot);
  const effectiveScope: 'conversation' | 'tree' =
    uiState.timelineScope ?? uiState.timelineSnapshot?.scope ?? snapshot.config.timelineScope ?? 'tree';
  const timelineSnap = uiState.timelineSnapshot;
  // Backend buildTimelineTurns already returns reverse-chronological turns (Turn #N -> Turn #1); do NOT double-reverse.
  const turns = timelineSnap?.turns ?? [];
  const finOps = aggregateHudTurnFinOps(snapshot, turns);
  const maxTurnMs = Math.max(
    1,
    ...turns.map((t) =>
      Number.isFinite(t.totalMs) && t.totalMs > 0 ? t.totalMs : t.ttftMs + t.streamingMs
    )
  );

  const errorBannerHtml = uiState.timelineError
    ? `<aside class="pulse-banner pulse-tier-alert" data-tier="alert" role="alert">${escapeHtml(uiState.timelineError)}</aside>`
    : '';

  const split = timelineSnap?.orchestratorSplit;
  let splitLedgerHtml = '';
  if (split?.isOrchestratorSession) {
    const plannerMs = Number.isFinite(split.plannerMs) && split.plannerMs > 0 ? split.plannerMs : 0;
    const executorMs = Number.isFinite(split.executorMs) && split.executorMs > 0 ? split.executorMs : 0;
    const totalSplitMs = plannerMs + executorMs;
    const plannerTimePct = totalSplitMs > 0 ? Math.round((plannerMs / totalSplitMs) * 100) : 0;
    const executorTimePct = totalSplitMs > 0 ? 100 - plannerTimePct : 0;
    const plannerCostSpanHtml = finOps.hasSplitFinOps
      ? `<span data-slot="split-cost-planner"> · ${escapeHtml(formatUsdPlain(finOps.plannerShadowCostUsd))}</span>`
      : '';
    const executorCostSpanHtml = finOps.hasSplitFinOps
      ? `<span data-slot="split-cost-executor"> · ${escapeHtml(formatUsdPlain(finOps.executorShadowCostUsd))}</span>`
      : '';
    splitLedgerHtml = `
      <div class="pulse-split-ledger tabular-nums" data-testid="timeline-split-ledger">
        <div class="pulse-split-ledger-row" data-slot="orchestrator-split">
          <span class="pulse-split-item" data-role="planner">
            <strong>Plan</strong> ${split.plannerTurns}轮 · ${plannerTimePct}%耗时 · ${escapeHtml(formatTokensCompact(split.plannerTokens))} tok${plannerCostSpanHtml}
          </span>
          <span class="pulse-split-sep" aria-hidden="true">|</span>
          <span class="pulse-split-item" data-role="executor">
            <strong>Exec</strong> ${split.executorTurns}轮 · ${executorTimePct}%耗时 · ${escapeHtml(formatTokensCompact(split.executorTokens))} tok${executorCostSpanHtml}
          </span>
          <span class="pulse-split-meta">⇄ ${split.handoffCount} handoffs · ${split.reviewCount} reviews</span>
        </div>
      </div>
    `;
  }

  const bodyHtml =
    uiState.timelineLoading && !timelineSnap
      ? '<div class="pulse-quota-card" data-testid="timeline-loading"><p class="pulse-empty-note">正在加载逐轮调用火焰轴…</p></div>'
      : turns.length === 0
        ? `<div class="pulse-quota-card" data-testid="timeline-empty"><p class="pulse-empty-note">当前${effectiveScope === 'tree' ? '会话树' : '会话'}暂无可展示的模型调用轮次。</p></div>`
        : `${splitLedgerHtml}<ol class="pulse-timeline-list" data-testid="timeline-turns">${turns
            .map((t) =>
              renderTimelineTurnCardHtml(
                t,
                maxTurnMs,
                effectiveScope,
                snapshot.activeConversationId,
                showConsumerCountdowns,
                canAttachDiag
              )
            )
            .join('')}</ol>`;

  return `
    <div class="pulse-timeline-panel" data-testid="timeline-tab-panel">
      <div class="pulse-section-head pulse-timeline-header">
        <div class="pulse-topbar-controls" role="group" aria-label="Timeline scope" data-testid="timeline-scope-group">
          <button
            type="button"
            class="pulse-btn-compact"
            data-action="set-timeline-scope"
            data-scope="conversation"
            data-testid="timeline-scope-conversation"
            aria-pressed="${effectiveScope === 'conversation' ? 'true' : 'false'}"
          ><span class="pulse-btn-label">当前会话</span></button>
          <button
            type="button"
            class="pulse-btn-compact"
            data-action="set-timeline-scope"
            data-scope="tree"
            data-testid="timeline-scope-tree"
            aria-pressed="${effectiveScope === 'tree' ? 'true' : 'false'}"
          ><span class="pulse-btn-label">整棵会话树</span></button>
        </div>
        <span class="pulse-section-title tabular-nums" data-testid="timeline-turn-count">${turns.length} turns</span>
      </div>
      <div class="pulse-timeline-legend tabular-nums" aria-label="Flame bar legend">
        <span class="pulse-legend-item"><span class="pulse-legend-swatch" data-segment="ttft" aria-hidden="true"></span>TTFT</span>
        <span class="pulse-legend-item"><span class="pulse-legend-swatch" data-segment="stream" aria-hidden="true"></span>Streaming</span>
        <span class="pulse-timeline-legend-note">${uiState.timelineLoading ? '同步中…' : '最新调用置顶'}</span>
      </div>
      ${errorBannerHtml}
      ${bodyHtml}
    </div>
  `;
}

function renderQuotaBucketCardHtml(label: string, bucket: QuotaBucketView | null): string {
  if (!bucket) {
    return `
      <div class="pulse-quota-card">
        <div class="pulse-health-meta">
          <span>${escapeHtml(label)}</span>
          <span class="tabular-nums">—</span>
        </div>
        <progress class="pulse-progress" data-level="normal" max="100" value="0" aria-label="${escapeHtml(label)}"></progress>
        <span class="pulse-empty-note">暂无宿主配额数据</span>
      </div>
    `;
  }
  const level =
    bucket.isLowAlert || bucket.remainingPct < 15
      ? 'critical_85'
      : bucket.remainingPct < 40
        ? 'warn_70'
        : 'normal';
  return `
    <div class="pulse-quota-card">
      <div class="pulse-health-meta">
        <span>${escapeHtml(label)}</span>
        <span class="tabular-nums ${bucket.isLowAlert ? 'pulse-quota-alert' : ''}">${escapeHtml(formatPct(bucket.remainingPct, 1))}</span>
      </div>
      <progress class="pulse-progress" data-level="${level}" max="100" value="${clampProgressPct(bucket.remainingPct).toFixed(1)}" aria-label="${escapeHtml(label)}"></progress>
      <div class="pulse-health-meta tabular-nums">
        <span>${escapeHtml(bucket.bucketId)}</span>
        <span>Reset: ${escapeHtml(bucket.resetInLabel)}</span>
      </div>
    </div>
  `;
}

function renderBillingStatusCardHtml(
  regime: BillingRegimeView,
  snapshot: HudSnapshotResponse,
  finOps: HudFinOpsAggregate
): string {
  const treeTokens = computeTreeTokensTotal(snapshot.treeNodes);
  const countBuckets = snapshot.quota.buckets.filter(
    (b) => typeof b.remainingAmount === 'number' && Number.isFinite(b.remainingAmount)
  );
  const countRowsHtml =
    regime.regime === 'count_metered_or_trial'
      ? countBuckets.length > 0
        ? countBuckets
            .map(
              (b) =>
                `<div class="pulse-health-meta tabular-nums"><span>${escapeHtml(b.displayName || b.bucketId)}</span><span>${escapeHtml(`${b.remainingAmount} remaining`)}</span></div>`
            )
            .join('')
        : `<div class="pulse-health-meta tabular-nums"><span>配额状态</span><span>Quota info unavailable</span></div>`
      : '';

  return `
    <div class="pulse-quota-card pulse-billing-status-card" data-testid="billing-notice-banner" data-regime="${escapeHtml(regime.regime)}">
      <div class="pulse-billing-status-head">
        ${renderBillingBadgeHtml(regime.regime)}
        <strong>${escapeHtml(regime.label)}</strong>
      </div>
      ${renderBillingNoticeHtml(regime)}
      ${countRowsHtml}
      <div class="pulse-health-meta tabular-nums">
        <span>本树 Token 总量</span>
        <span>${escapeHtml(formatTokensCompact(treeTokens))} tok</span>
      </div>
      ${
        finOps.hasTurnsWithFinOps
          ? `<div class="pulse-health-meta tabular-nums">
              <span>Shadow USD 估算</span>
              <span>${escapeHtml(formatUsdPlain(finOps.totalShadowCostUsd))}${finOps.hasEstimatedPricing ? ' est.' : ''}</span>
            </div>`
          : ''
      }
    </div>
  `;
}

function renderFinOpsFoldHtml(
  snapshot: HudSnapshotResponse,
  uiState: HudUiLocalState,
  finOps: HudFinOpsAggregate
): string {
  const isNegativeSaved = finOps.totalCacheSavedUsd <= -0.005;
  const summaryTitleText = finOps.hasTurnsWithFinOps
    ? `FinOps 精算 · Shadow ${formatUsdPlain(finOps.totalShadowCostUsd)}`
    : 'FinOps 精算';
  const summaryCacheText = finOps.hasTurnsWithFinOps
    ? isNegativeSaved
      ? `Cache ${formatUsdSigned(finOps.totalCacheSavedUsd)} (冷写溢价)`
      : `Cache 省 ${formatUsdPlain(finOps.totalCacheSavedUsd)}`
    : '暂无已落账调用';
  const policyBadgeHtml = finOps.is2027Active
    ? '<span class="pulse-pill pulse-tier-orchestrator" data-tier="orchestrator">2027 1.25x</span>'
    : '';
  const bodyStateHtml =
    uiState.timelineLoading && !uiState.timelineSnapshot
      ? '<p class="pulse-empty-note">正在读取计费态与精算数据…</p>'
      : !finOps.hasTurnsWithFinOps
        ? '<p class="pulse-empty-note">当前窗口暂无已落账调用</p>'
        : `
          <div class="pulse-finops-grid">
            <div class="pulse-finops-cell">
              <span class="pulse-finops-cell-label">Shadow USD</span>
              <span class="pulse-finops-cell-value">${escapeHtml(formatUsdPlain(finOps.totalShadowCostUsd))}${finOps.hasEstimatedPricing ? ' est.' : ''}</span>
            </div>
            <div class="pulse-finops-cell">
              <span class="pulse-finops-cell-label">净 Cache 节省</span>
              <span class="pulse-finops-cell-value${isNegativeSaved ? ' pulse-cost-negative' : ''}">${escapeHtml(formatUsdSigned(finOps.totalCacheSavedUsd))}${isNegativeSaved ? ' (冷写溢价)' : ''}</span>
            </div>
            <div class="pulse-finops-cell">
              <span class="pulse-finops-cell-label">⏱ TTL 冷重写</span>
              <span class="pulse-finops-cell-value">${finOps.ttlColdRewriteCount} 次</span>
            </div>
            <div class="pulse-finops-cell">
              <span class="pulse-finops-cell-label">⚠ 前缀失效</span>
              <span class="pulse-finops-cell-value">${finOps.prefixMutationBustCount} 次</span>
            </div>
          </div>
          <div class="pulse-health-meta pulse-finops-overthinking-row tabular-nums">
            <span>Apex 过度思考 (≥80%)</span>
            <span>${finOps.overthinkingTurnCount} 次 · Helium 预计省 ${escapeHtml(formatUsdPlain(finOps.estimatedHeliumSavingsUsd))}</span>
          </div>
          ${
            finOps.hasEstimatedPricing
              ? '<p class="pulse-empty-note pulse-finops-footnote">* Claude / 3P 按公开列表价估算，非实际账单</p>'
              : ''
          }
        `;

  return `
    <details class="pulse-finops-fold" data-testid="hud-finops-summary">
      <summary class="pulse-finops-summary-head tabular-nums">
        <span class="pulse-finops-summary-copy">
          <span class="pulse-finops-summary-top">
            <span class="pulse-finops-summary-title">${escapeHtml(summaryTitleText)}</span>
            ${policyBadgeHtml}
          </span>
          <span class="pulse-finops-summary-cache${isNegativeSaved ? ' pulse-cost-negative' : ''}">${escapeHtml(summaryCacheText)}</span>
        </span>
      </summary>
      <div class="pulse-finops-fold-body tabular-nums">
        ${bodyStateHtml}
        <div class="pulse-health-meta pulse-finops-toggle-row">
          <span>预览 2027-01-12 缓存计价 (1.25x)</span>
          <button
            type="button"
            class="pulse-btn-compact"
            data-action="toggle-2027-pricing"
            data-testid="toggle-2027-pricing"
            aria-pressed="${snapshot.config.preview2027CachePricing ? 'true' : 'false'}"
          ><span class="pulse-btn-label">${snapshot.config.preview2027CachePricing ? '已开启 1.25x' : '未开启'}</span></button>
        </div>
      </div>
    </details>
  `;
}

function renderQuotaPanelHtml(snapshot: HudSnapshotResponse, uiState: HudUiLocalState): string {
  const q = snapshot.quota;
  const billingRegime = q.billingRegime;
  const showConsumerCountdowns = shouldShowConsumerCountdowns(snapshot);
  const finOps = aggregateHudTurnFinOps(snapshot, uiState.timelineSnapshot?.turns ?? []);
  const stampMode = snapshot.config.inlineStampMode;
  const burnText =
    q.burnRate5hPctPerMin !== null && Number.isFinite(q.burnRate5hPctPerMin)
      ? `${q.burnRate5hPctPerMin.toFixed(2)}%/min`
      : '—';

  const quotaCardsHtml = showConsumerCountdowns
    ? `
      ${renderQuotaBucketCardHtml('Gemini 5h', q.gemini5h)}
      ${renderQuotaBucketCardHtml('Gemini Weekly', q.geminiWeekly)}
      ${renderQuotaBucketCardHtml('Claude / 3P 5h', q.thirdParty5h)}
      ${renderQuotaBucketCardHtml('Claude / 3P Weekly', q.thirdPartyWeekly)}
      <div class="pulse-quota-card tabular-nums">
        <div class="pulse-health-meta">
          <span>本树 5h 净消耗 (ΔQuota)</span>
          <span>${escapeHtml(formatDeltaQuotaPct(q.treeNetDelta5hPct))}</span>
        </div>
        <div class="pulse-health-meta">
          <span>近期 5h 消耗速率</span>
          <span>${escapeHtml(burnText)}</span>
        </div>
      </div>
    `
    : renderBillingStatusCardHtml(billingRegime!, snapshot, finOps);

  return `
    <section class="pulse-quota-grid" data-testid="quota-tab-panel">
      ${quotaCardsHtml}
      ${renderFinOpsFoldHtml(snapshot, uiState, finOps)}
      <div class="pulse-quota-card" data-slot="stamp-settings">
        <div class="pulse-health-meta">
          <span>Inline Zero-Token Stamp 模式</span>
          <span>${uiState.isUpdatingConfig ? '保存中…' : escapeHtml(stampMode)}</span>
        </div>
        <div class="pulse-stamp-group" role="group" aria-label="Inline stamp mode">
          <button type="button" class="pulse-btn-compact" data-action="set-stamp" data-mode="smart" aria-pressed="${stampMode === 'smart' ? 'true' : 'false'}">smart</button>
          <button type="button" class="pulse-btn-compact" data-action="set-stamp" data-mode="every-turn" aria-pressed="${stampMode === 'every-turn' ? 'true' : 'false'}">every-turn</button>
          <button type="button" class="pulse-btn-compact" data-action="set-stamp" data-mode="off" aria-pressed="${stampMode === 'off' ? 'true' : 'false'}">off</button>
        </div>
        <div class="pulse-health-meta pulse-stamp-handoff-row">
          <span>正常 Plan ⇄ Exec 接力时输出微章</span>
          <button
            type="button"
            class="pulse-btn-compact"
            data-action="toggle-handoff-stamp"
            data-testid="toggle-handoff-stamp"
            aria-pressed="${snapshot.config.stampOnOrchestratorHandoff ? 'true' : 'false'}"
          ><span class="pulse-btn-label">${snapshot.config.stampOnOrchestratorHandoff ? '已开启' : '已屏蔽（推荐）'}</span></button>
        </div>
        ${uiState.statusMessage ? `<p class="pulse-empty-note" role="status">${escapeHtml(uiState.statusMessage)}</p>` : ''}
      </div>
    </section>
  `;
}

function renderFuelBarHtml(snapshot: HudSnapshotResponse, uiState: HudUiLocalState): string {
  const q = snapshot.quota;
  const billingRegime = q.billingRegime;
  const stampBtnHtml = `
      <button
        type="button"
        class="pulse-btn-compact tabular-nums"
        data-action="cycle-stamp"
        data-testid="fuel-stamp-btn"
        title="Cycle inline stamp mode (smart / every-turn / off)"
      >Stamp: ${escapeHtml(snapshot.config.inlineStampMode)}</button>`;

  if (billingRegime && !billingRegime.showConsumerCountdowns) {
    const finOps = aggregateHudTurnFinOps(snapshot, uiState.timelineSnapshot?.turns ?? []);
    const treeTokens = computeTreeTokensTotal(snapshot.treeNodes);
    const cacheHitPct = computeHudCacheHitPct(snapshot);
    const badgeHtml = renderBillingBadgeHtml(billingRegime.regime);
    let line1Html = '';
    let line2Html = '';

    switch (billingRegime.regime) {
      case 'byok_gemini_api':
        line1Html = `${badgeHtml}<span>API Key · 本树 ${escapeHtml(formatUsdPlain(finOps.totalShadowCostUsd))}</span>`;
        line2Html = `<span>Cache ${escapeHtml(formatPct(cacheHitPct, 1))}</span><span>· ⚠ 无计划回退</span>`;
        break;
      case 'workspace_shared_team':
        line1Html = `${badgeHtml}<span>Gemini Teams Quota（共享配额）</span>`;
        line2Html = `<span>本树 ${escapeHtml(formatUsdPlain(finOps.totalShadowCostUsd))} / ${escapeHtml(formatTokensCompact(treeTokens))} tok</span>`;
        break;
      case 'workspace_or_gcp_payg':
        line1Html = `${badgeHtml}<span>按量计费 · 本树预估 ${escapeHtml(formatUsdPlain(finOps.totalShadowCostUsd))}</span>`;
        line2Html = `<span>Cache ${escapeHtml(formatPct(cacheHitPct, 1))}${finOps.is2027Active ? ' · 2027 1.25x' : ''}</span>`;
        break;
      case 'count_metered_or_trial':
      default: {
        const trialLabel = findFirstRemainingAmountLabel(snapshot);
        line1Html = `${badgeHtml}<span>${escapeHtml(trialLabel)}</span>`;
        line2Html = `<span>按 Token 追踪 · 本树 ${escapeHtml(formatTokensCompact(treeTokens))} tok</span>`;
        break;
      }
    }

    return `
      <footer class="pulse-fuel-bar" data-testid="fuel-bar" data-regime="${escapeHtml(billingRegime.regime)}">
        <div class="pulse-fuel-lines tabular-nums">
          <div class="pulse-fuel-line">${line1Html}</div>
          <div class="pulse-fuel-line">${line2Html}</div>
        </div>
        ${stampBtnHtml}
      </footer>
    `;
  }

  const g5Text = q.gemini5h
    ? `${formatPct(q.gemini5h.remainingPct, 1)} (${q.gemini5h.resetInLabel})`
    : '—';
  const gwText = q.geminiWeekly ? formatPct(q.geminiWeekly.remainingPct, 1) : '—';
  const tp5Text = q.thirdParty5h ? formatPct(q.thirdParty5h.remainingPct, 1) : '—';
  const g5Low = Boolean(q.gemini5h?.isLowAlert);

  return `
    <footer class="pulse-fuel-bar" data-testid="fuel-bar">
      <div class="pulse-fuel-lines tabular-nums">
        <div class="pulse-fuel-line">
          <span class="${g5Low ? 'pulse-quota-alert' : ''}" data-testid="fuel-gemini-5h">Gemini 5h: ${escapeHtml(g5Text)}</span>
          <span>· W: ${escapeHtml(gwText)}</span>
        </div>
        <div class="pulse-fuel-line">
          <span>Claude 5h: ${escapeHtml(tp5Text)}</span>
          <span>· 本树 ${escapeHtml(formatDeltaQuotaPct(q.treeNetDelta5hPct))}</span>
        </div>
      </div>
      ${stampBtnHtml}
    </footer>
  `;
}

function renderNodePopoverHtml(node: CascadeNodeView): string {
  const dep = getDeprecationInfo(
    node,
    node.servedModel.responseModel,
    node.servedModel.modelEnum,
    node.requestedModel.raw,
    node.requestedModel.modelId
  );
  const depRowHtml = dep
    ? `<div class="pulse-popover-row pulse-popover-deprecation">${renderDeprecationBadgeHtml(dep)} <span>Sunset ${escapeHtml(dep.sunsetDate)} → <code>${escapeHtml(dep.redirectTo)}</code></span></div>`
    : '';
  return `
    <div class="pulse-popover-title">${escapeHtml(node.servedModel.displayName)}</div>
    ${depRowHtml}
    <div class="pulse-popover-row">Requested: <code>${escapeHtml(node.requestedModel.raw || node.requestedModel.displayName)}</code> (${escapeHtml(node.requestedModel.source)})</div>
    <div class="pulse-popover-row">Model Enum: <code>${escapeHtml(node.servedModel.modelEnum || '—')}</code></div>
    <div class="pulse-popover-row">Response: <code>${escapeHtml(node.servedModel.responseModel || '—')}</code></div>
    <div class="pulse-popover-row">Routing: <code>${escapeHtml(node.routingStatus)}</code> · Retries: ${node.retryCount}</div>
    <div class="pulse-popover-row">TTFT: ${node.lastTtftMs !== null ? escapeHtml(formatDurationCompact(node.lastTtftMs)) : '—'} · Stream: ${node.lastStreamingMs !== null ? escapeHtml(formatDurationCompact(node.lastStreamingMs)) : '—'}</div>
  `;
}

export function createHudView(
  root: HTMLElement,
  bindings: HudRenderBindings
): HudViewController {
  const hasViewSwitcher = Boolean(bindings.onSwitchView);
  const canAttachDiag = Boolean(bindings.onAttachDiagnostics);
  const overviewTabText = hasViewSwitcher ? 'Overview' : 'Overview 实时态';
  const timelineTabText = hasViewSwitcher ? 'Timeline' : 'Timeline 调用轴';
  const quotaTabText = hasViewSwitcher ? 'Quota' : 'Quota 配额精算';
  const viewSwitcherHtml = hasViewSwitcher
    ? renderViewSwitcherHtml(bindings.activeView ?? 'hud')
    : '';

  root.innerHTML = `
    <div class="pulse-hud-shell">
      <header class="pulse-hud-header">
        <div class="pulse-topbar">
          <div role="tablist" aria-label="Model Pulse HUD views" class="pulse-tabs">
            <button role="tab" type="button" id="pulse-tab-overview" class="pulse-tab" data-tab="overview" aria-selected="true" tabindex="0">${overviewTabText}</button>
            <button role="tab" type="button" id="pulse-tab-timeline" class="pulse-tab" data-tab="timeline" aria-selected="false" tabindex="-1">${timelineTabText}</button>
            <button role="tab" type="button" id="pulse-tab-quota" class="pulse-tab" data-tab="quota" aria-selected="false" tabindex="-1">${quotaTabText}</button>
          </div>
          ${viewSwitcherHtml}
          <div class="pulse-topbar-status tabular-nums" data-testid="connection-status">…</div>
        </div>
        <div data-slot="hero"></div>
      </header>
      <div class="pulse-hud-scroll">
        <section role="tabpanel" id="pulse-panel-overview" aria-labelledby="pulse-tab-overview" data-panel="overview"></section>
        <section role="tabpanel" id="pulse-panel-timeline" aria-labelledby="pulse-tab-timeline" data-panel="timeline" hidden></section>
        <section role="tabpanel" id="pulse-panel-quota" aria-labelledby="pulse-tab-quota" data-panel="quota" hidden></section>
      </div>
      <div data-slot="fuel"></div>
      <div id="pulse-node-popover" class="pulse-popover" popover="auto" role="tooltip"></div>
    </div>
  `;

  const tablistEl = root.querySelector<HTMLElement>('[role="tablist"]')!;
  const tabEls = new Map<HudTabId, HTMLButtonElement>();
  for (const tabId of TAB_ORDER) {
    const btn = root.querySelector<HTMLButtonElement>(`#pulse-tab-${tabId}`);
    if (btn) tabEls.set(tabId, btn);
  }
  const statusEl = root.querySelector<HTMLElement>('[data-testid="connection-status"]')!;
  const heroSlot = root.querySelector<HTMLElement>('[data-slot="hero"]')!;
  const overviewPanel = root.querySelector<HTMLElement>('#pulse-panel-overview')!;
  const timelinePanel = root.querySelector<HTMLElement>('#pulse-panel-timeline')!;
  const quotaPanel = root.querySelector<HTMLElement>('#pulse-panel-quota')!;
  const fuelSlot = root.querySelector<HTMLElement>('[data-slot="fuel"]')!;
  const popoverEl = root.querySelector<HTMLElement>('#pulse-node-popover')!;

  const scrollEl = root.querySelector<HTMLElement>('.pulse-hud-scroll');
  let lastSnapshot: HudSnapshotResponse | null = null;
  let lastTimelineSnapshot: TimelineSnapshotResponse | null = null;
  let lastActiveNodeId: string | null = null;
  let lastRenderedTab: HudTabId = 'overview';
  let closeTimer: number | null = null;

  const clearCloseTimer = () => {
    if (closeTimer !== null) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }
  };

  const clearAnchorAttr = () => {
    const prev = root.querySelector<HTMLElement>('[data-popover-anchor="true"]');
    if (prev) {
      prev.removeAttribute('data-popover-anchor');
    }
  };

  const closePopover = () => {
    clearCloseTimer();
    clearAnchorAttr();
    popoverEl.style.removeProperty('position');
    popoverEl.style.removeProperty('left');
    popoverEl.style.removeProperty('top');
    popoverEl.style.removeProperty('right');
    popoverEl.style.removeProperty('bottom');
    const api = popoverEl as HTMLElement & { hidePopover?: () => void };
    if (typeof api.hidePopover === 'function') {
      try {
        if (popoverEl.matches(':popover-open')) {
          api.hidePopover();
        }
      } catch {
        // Ignore if not open
      }
    }
    popoverEl.removeAttribute('data-open');
    if (lastActiveNodeId !== null) {
      lastActiveNodeId = null;
      bindings.onInspectNode(null);
    }
  };

  const clampPopoverBounds = (anchorBtn: HTMLElement) => {
    window.requestAnimationFrame(() => {
      const rect = popoverEl.getBoundingClientRect();
      const vw = window.innerWidth || document.documentElement.clientWidth || 360;
      const vh = window.innerHeight || document.documentElement.clientHeight || 820;
      const anchorRect = anchorBtn.getBoundingClientRect();

      const outOfBounds =
        rect.width === 0 ||
        rect.right > vw - 8 ||
        rect.left < 8 ||
        rect.bottom > vh - 8 ||
        rect.top < 4;
      if (!outOfBounds) {
        return;
      }

      const maxWidth = Math.max(160, Math.min(312, vw - 16));
      const estWidth = rect.width > 0 ? Math.min(rect.width, maxWidth) : maxWidth;
      const estHeight = rect.height > 0 ? rect.height : 120;
      const clampedLeft = Math.max(8, Math.min(vw - estWidth - 8, anchorRect.right - estWidth));
      const fitsBelow = anchorRect.bottom + 6 + estHeight <= vh - 8;
      const clampedTop = fitsBelow
        ? anchorRect.bottom + 6
        : Math.max(8, anchorRect.top - estHeight - 6);

      popoverEl.style.position = 'fixed';
      popoverEl.style.left = `${Math.round(clampedLeft)}px`;
      popoverEl.style.top = `${Math.round(clampedTop)}px`;
      popoverEl.style.right = 'auto';
      popoverEl.style.bottom = 'auto';
    });
  };

  const openPopoverForButton = (btn: HTMLElement) => {
    clearCloseTimer();
    const nodeId = btn.getAttribute('data-node-id');
    if (!nodeId || !lastSnapshot) {
      return;
    }
    const node = lastSnapshot.treeNodes.find((n) => n.cascadeId === nodeId);
    if (!node) {
      return;
    }

    popoverEl.style.removeProperty('position');
    popoverEl.style.removeProperty('left');
    popoverEl.style.removeProperty('top');
    popoverEl.style.removeProperty('right');
    popoverEl.style.removeProperty('bottom');

    clearAnchorAttr();
    btn.setAttribute('data-popover-anchor', 'true');
    lastActiveNodeId = nodeId;
    bindings.onInspectNode(nodeId);
    popoverEl.innerHTML = renderNodePopoverHtml(node);

    const api = popoverEl as HTMLElement & { showPopover?: () => void };
    if (typeof api.showPopover === 'function') {
      try {
        if (!popoverEl.matches(':popover-open')) {
          api.showPopover();
        }
      } catch {
        popoverEl.setAttribute('data-open', 'true');
      }
    } else {
      popoverEl.setAttribute('data-open', 'true');
    }

    clampPopoverBounds(btn);
  };

  const schedulePopoverClose = () => {
    clearCloseTimer();
    closeTimer = window.setTimeout(() => {
      closePopover();
    }, 120);
  };

  const onTablistClick = (ev: MouseEvent) => {
    const target = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('[role="tab"]');
    const tabId = target?.getAttribute('data-tab') as HudTabId | null;
    if (tabId && TAB_ORDER.includes(tabId)) {
      bindings.onTabChange(tabId);
    }
  };

  const onTablistKeyDown = (ev: KeyboardEvent) => {
    const currentBtn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('[role="tab"]');
    const currentId = currentBtn?.getAttribute('data-tab') as HudTabId | null;
    if (!currentId) {
      return;
    }
    const currentIndex = TAB_ORDER.indexOf(currentId);
    if (currentIndex === -1) {
      return;
    }

    let nextIndex = -1;
    if (ev.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % TAB_ORDER.length;
    } else if (ev.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    } else if (ev.key === 'Home') {
      nextIndex = 0;
    } else if (ev.key === 'End') {
      nextIndex = TAB_ORDER.length - 1;
    }
    if (nextIndex === -1) {
      return;
    }

    ev.preventDefault();
    const nextId = TAB_ORDER[nextIndex];
    const nextBtn = tabEls.get(nextId);
    if (nextBtn) {
      nextBtn.focus();
      nextBtn.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
    bindings.onTabChange(nextId);
  };

  const onRootClick = (ev: MouseEvent) => {
    const actionEl = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
    if (!actionEl) {
      return;
    }
    const action = actionEl.getAttribute('data-action');
    switch (action) {
      case 'set-sort': {
        const sort = actionEl.getAttribute('data-sort');
        if (sort === 'active-first' || sort === 'topology-tree') {
          bindings.onSetSortMode(sort);
        }
        break;
      }
      case 'toggle-idle-group':
        bindings.onToggleIdleGroup();
        break;
      case 'jump-node': {
        const cid = actionEl.getAttribute('data-cid');
        if (cid) {
          bindings.onJumpConversation(cid);
        }
        break;
      }
      case 'inspect-node':
        openPopoverForButton(actionEl);
        break;
      case 'cycle-stamp':
        bindings.onCycleStampMode();
        break;
      case 'set-stamp': {
        const mode = actionEl.getAttribute('data-mode') as InlineStampMode | null;
        if (mode === 'smart' || mode === 'every-turn' || mode === 'off') {
          bindings.onSetStampMode(mode);
        }
        break;
      }
      case 'set-timeline-scope': {
        const scope = actionEl.getAttribute('data-scope');
        if (scope === 'conversation' || scope === 'tree') {
          bindings.onSetTimelineScope(scope);
        }
        break;
      }
      case 'toggle-handoff-stamp':
        bindings.onToggleHandoffStamp();
        break;
      case 'toggle-2027-pricing':
        bindings.onToggle2027Pricing();
        break;
      case 'switch-view': {
        const targetView = actionEl.getAttribute('data-view-target');
        if (targetView === 'hud' || targetView === 'fleet') {
          bindings.onSwitchView?.(targetView);
        }
        break;
      }
      case 'attach-diagnostics': {
        if (!bindings.onAttachDiagnostics || !lastSnapshot) {
          break;
        }
        const diagKind = actionEl.getAttribute('data-diag-kind');
        if (diagKind === 'node') {
          const nodeId = actionEl.getAttribute('data-node-id');
          const node = nodeId
            ? lastSnapshot.treeNodes.find((n) => n.cascadeId === nodeId)
            : undefined;
          if (node) {
            bindings.onAttachDiagnostics({
              label: node.role || node.title || node.cascadeId.slice(0, 8),
              summaryText: formatNodeDiagnosticText(node, lastSnapshot),
            });
          }
        } else if (diagKind === 'turn') {
          const turnIndex = Number(actionEl.getAttribute('data-turn-index'));
          const cid = actionEl.getAttribute('data-cascade-id') ?? '';
          const turn = lastTimelineSnapshot?.turns.find(
            (t) => t.turnIndex === turnIndex && (!cid || t.cascadeId === cid)
          );
          if (turn) {
            bindings.onAttachDiagnostics({
              label: `Turn #${turn.turnIndex}`,
              summaryText: formatTurnDiagnosticText(turn, lastSnapshot),
            });
          }
        }
        break;
      }
      default:
        break;
    }
  };

  const onRootMouseOver = (ev: MouseEvent) => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-action="inspect-node"]');
    if (btn) {
      openPopoverForButton(btn);
      return;
    }
    if ((ev.target as HTMLElement | null)?.closest('#pulse-node-popover')) {
      clearCloseTimer();
    }
  };

  const onRootMouseOut = (ev: MouseEvent) => {
    const fromBtn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-action="inspect-node"]');
    const fromPopover = (ev.target as HTMLElement | null)?.closest<HTMLElement>('#pulse-node-popover');
    if (!fromBtn && !fromPopover) {
      return;
    }
    const related = ev.relatedTarget as HTMLElement | null;
    if (related?.closest('[data-action="inspect-node"]') || related?.closest('#pulse-node-popover')) {
      return;
    }
    schedulePopoverClose();
  };

  const onRootFocusIn = (ev: FocusEvent) => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-action="inspect-node"]');
    if (btn) {
      openPopoverForButton(btn);
    }
  };

  const onRootFocusOut = (ev: FocusEvent) => {
    const fromBtn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-action="inspect-node"]');
    if (!fromBtn) {
      return;
    }
    const nextFocus = ev.relatedTarget as HTMLElement | null;
    if (nextFocus?.closest('[data-action="inspect-node"]') || nextFocus?.closest('#pulse-node-popover')) {
      return;
    }
    schedulePopoverClose();
  };

  const onPopoverToggle = (ev: Event) => {
    const toggleEv = ev as ToggleEvent;
    if (toggleEv.newState === 'closed') {
      clearAnchorAttr();
      if (lastActiveNodeId !== null) {
        lastActiveNodeId = null;
        bindings.onInspectNode(null);
      }
    }
  };

  const onRootKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && lastActiveNodeId !== null) {
      closePopover();
    }
  };

  tablistEl.addEventListener('click', onTablistClick);
  tablistEl.addEventListener('keydown', onTablistKeyDown);
  root.addEventListener('click', onRootClick);
  root.addEventListener('mouseover', onRootMouseOver);
  root.addEventListener('mouseout', onRootMouseOut);
  root.addEventListener('focusin', onRootFocusIn);
  root.addEventListener('focusout', onRootFocusOut);
  root.addEventListener('keydown', onRootKeyDown);
  popoverEl.addEventListener('toggle', onPopoverToggle);

  const syncTabs = (activeTab: HudTabId) => {
    for (const tabId of TAB_ORDER) {
      const btn = tabEls.get(tabId);
      const selected = tabId === activeTab;
      if (btn) {
        btn.setAttribute('aria-selected', selected ? 'true' : 'false');
        btn.tabIndex = selected ? 0 : -1;
      }
    }
    overviewPanel.hidden = activeTab !== 'overview';
    timelinePanel.hidden = activeTab !== 'timeline';
    quotaPanel.hidden = activeTab !== 'quota';
  };

  return {
    render(snapshot, uiState, snapshotReceivedAtMs) {
      lastSnapshot = snapshot;
      lastTimelineSnapshot = uiState.timelineSnapshot;
      lastActiveNodeId = uiState.openPopoverNodeId;
      const tabChanged = lastRenderedTab !== uiState.activeTab;
      lastRenderedTab = uiState.activeTab;
      const prevScrollTop = !tabChanged && scrollEl ? scrollEl.scrollTop : 0;
      syncTabs(uiState.activeTab);

      if (!snapshot) {
        statusEl.textContent = 'Connecting';
        heroSlot.innerHTML = '';
        overviewPanel.innerHTML = '<p class="pulse-empty-note">正在连接 Model Pulse…</p>';
        timelinePanel.innerHTML = '<p class="pulse-empty-note">正在连接 Model Pulse…</p>';
        fuelSlot.innerHTML = '';
        return;
      }

      const nowMs = Date.now();
      statusEl.textContent = snapshot.hostConnected ? '● Live' : '○ Offline';
      heroSlot.innerHTML = renderHeroHtml(snapshot, uiState, nowMs, snapshotReceivedAtMs);
      overviewPanel.innerHTML = renderOverviewPanelHtml(
        snapshot,
        uiState,
        nowMs,
        snapshotReceivedAtMs,
        canAttachDiag
      );
      timelinePanel.innerHTML = renderTimelinePanelHtml(snapshot, uiState, canAttachDiag);
      quotaPanel.innerHTML = renderQuotaPanelHtml(snapshot, uiState);
      fuelSlot.innerHTML = renderFuelBarHtml(snapshot, uiState);
      if (scrollEl) {
        scrollEl.scrollTop = prevScrollTop;
      }

      if (uiState.openPopoverNodeId) {
        const node = snapshot.treeNodes.find((n) => n.cascadeId === uiState.openPopoverNodeId);
        if (node) {
          popoverEl.innerHTML = renderNodePopoverHtml(node);
        } else {
          closePopover();
        }
      }
    },

    tickTimers(nowMs, snapshotReceivedAtMs) {
      const timerNodes = root.querySelectorAll<HTMLElement>('[data-live-timer="true"]');
      for (const el of timerNodes) {
        const phase = el.getAttribute('data-phase') as LifecyclePhase | null;
        if (!phase || !ACTIVE_PHASES.has(phase)) {
          continue;
        }
        const serverMs = Number(el.getAttribute('data-server-elapsed-ms') ?? '0');
        const nextText = formatDurationCompact(
          computeLivePhaseElapsed(serverMs, snapshotReceivedAtMs, nowMs)
        );
        if (el.textContent !== nextText) {
          el.textContent = nextText;
        }
      }

      const idleNodes = root.querySelectorAll<HTMLElement>('[data-idle-age="true"]');
      for (const el of idleNodes) {
        const lastMs = Number(el.getAttribute('data-last-modified-ms') ?? '');
        if (!Number.isFinite(lastMs) || lastMs <= 0) {
          continue;
        }
        const nextText = `上轮完成于 ${formatDurationCompact(Math.max(0, nowMs - lastMs))} 前`;
        if (el.textContent !== nextText) {
          el.textContent = nextText;
        }
      }
    },

    showLoading(message = '正在连接 Model Pulse Sidecar…') {
      statusEl.textContent = 'Connecting';
      overviewPanel.innerHTML = `<p class="pulse-empty-note">${escapeHtml(message)}</p>`;
    },

    showError(message) {
      statusEl.textContent = 'Error';
      overviewPanel.innerHTML = `<aside class="pulse-banner pulse-tier-alert" data-tier="alert" role="alert">${escapeHtml(message)}</aside>`;
    },

    destroy() {
      clearCloseTimer();
      tablistEl.removeEventListener('click', onTablistClick);
      tablistEl.removeEventListener('keydown', onTablistKeyDown);
      root.removeEventListener('click', onRootClick);
      root.removeEventListener('mouseover', onRootMouseOver);
      root.removeEventListener('mouseout', onRootMouseOut);
      root.removeEventListener('focusin', onRootFocusIn);
      root.removeEventListener('focusout', onRootFocusOut);
      root.removeEventListener('keydown', onRootKeyDown);
      popoverEl.removeEventListener('toggle', onPopoverToggle);
    },
  };
}
