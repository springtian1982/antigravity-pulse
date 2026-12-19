import {
  computeCacheHitPct,
  escapeHtml,
  formatDeltaQuotaPct,
  formatDurationCompact,
  formatPct,
  formatTokensCompact,
} from '../core/formatters';
import type {
  BillingRegimeId,
  BillingRegimeView,
  CascadeNodeView,
  FleetProjectGroup,
  FleetSnapshotResponse,
  FleetTreeSummary,
  LifecyclePhase,
  ModelTier,
  QuotaBucketView,
  QuotaBurnerEntry,
} from '../types/telemetry';

export interface FleetUiLocalState {
  expandedTreeIds: Set<string>;
  activeWorkspaceUris: string[];
  statusMessage: string | null;
  isLoading: boolean;
  burnerSortMode?: 'quota' | 'usd';
}

export interface FleetRenderBindings {
  onToggleTree(rootCascadeId: string): void;
  onJumpConversation(cid: string): void;
  onSetBurnerSortMode?: (mode: 'quota' | 'usd') => void;
  onSwitchView?: (view: 'hud' | 'fleet') => void;
  activeView?: 'hud' | 'fleet';
}

function renderFleetViewSwitcherHtml(activeView: 'hud' | 'fleet'): string {
  return `<div class="pulse-view-switcher" role="group" aria-label="View switch" data-testid="view-switcher">` +
    `<button type="button" class="pulse-view-switcher-btn" data-action="switch-view" data-view-target="hud" aria-pressed="${activeView === 'hud' ? 'true' : 'false'}">HUD</button>` +
    `<button type="button" class="pulse-view-switcher-btn" data-action="switch-view" data-view-target="fleet" aria-pressed="${activeView === 'fleet' ? 'true' : 'false'}">Fleet</button>` +
    `</div>`;
}

export interface FleetViewController {
  render(
    snapshot: FleetSnapshotResponse | null,
    uiState: FleetUiLocalState,
    snapshotReceivedAtMs: number
  ): void;
  tickTimers(nowMs: number, snapshotReceivedAtMs: number): void;
  showLoading(message?: string): void;
  showError(message: string): void;
  destroy(): void;
}

const UUID_RE = /^[0-9a-f-]{36}$/i;
const VALID_TIERS = new Set<ModelTier>(['apex', 'workhorse', 'fast', 'orchestrator', 'alert']);

const BILLING_BADGE_LABELS: Record<BillingRegimeId, string> = {
  consumer_metered: 'Consumer',
  byok_gemini_api: 'BYOK',
  workspace_shared_team: 'Teams',
  workspace_or_gcp_payg: 'PAYG',
  count_metered_or_trial: 'Trial',
};

const BILLING_NOTICE_TEXT: Record<Exclude<BillingRegimeId, 'consumer_metered'>, string> = {
  byok_gemini_api:
    '直接按 API Key 计费 · 不扣减计划配额 · 无自动回退至计划配额 · 第三方 Claude 不可用',
  workspace_shared_team: 'Google Workspace 共享配额池（无滚动重置倒计时）',
  workspace_or_gcp_payg: 'PAYG / Vertex 按 Token 实耗计费（估算 Shadow USD，非账单）',
  count_metered_or_trial: '计数型/试用配额 — 按剩余次数独立追踪，不视作配额耗尽',
};

function sanitizeTier(tier: string | undefined): ModelTier {
  return tier && VALID_TIERS.has(tier as ModelTier) ? (tier as ModelTier) : 'workhorse';
}

function formatUsdPlain(value: number): string {
  const safe = Number.isFinite(value) ? Math.abs(value) : 0;
  return `$${safe.toFixed(2)}`;
}

function renderBillingBadgeHtml(regime: BillingRegimeId): string {
  const shortLabel = BILLING_BADGE_LABELS[regime] ?? 'Plan';
  return `<span class="pulse-billing-badge" data-regime="${escapeHtml(regime)}">${escapeHtml(shortLabel)}</span>`;
}

function shouldShowConsumerCountdowns(snapshot: FleetSnapshotResponse): boolean {
  return snapshot.quota.billingRegime ? snapshot.quota.billingRegime.showConsumerCountdowns : true;
}

function computeFleetTotals(snapshot: FleetSnapshotResponse): {
  totalTokens: number;
  cacheHitPct: number;
  totalShadowCostUsd: number;
  hasShadowCost: boolean;
} {
  let inputTokens = 0;
  let cacheReadTokens = 0;
  let outputTokens = 0;
  let projectShadowSum = 0;
  let hasProjectShadow = false;

  for (const project of snapshot.projects) {
    if (typeof project.shadowCostUsd === 'number' && Number.isFinite(project.shadowCostUsd)) {
      projectShadowSum += project.shadowCostUsd;
      hasProjectShadow = true;
    }
    for (const tree of project.trees) {
      for (const node of tree.nodes) {
        inputTokens += Number.isFinite(node.tokens.inputTokens) ? node.tokens.inputTokens : 0;
        cacheReadTokens += Number.isFinite(node.tokens.cacheReadTokens)
          ? node.tokens.cacheReadTokens
          : 0;
        outputTokens += Number.isFinite(node.tokens.outputTokens) ? node.tokens.outputTokens : 0;
      }
    }
  }

  const summary = snapshot.finOpsSummary;
  const totalShadowCostUsd =
    summary && Number.isFinite(summary.totalShadowCostUsd)
      ? summary.totalShadowCostUsd
      : projectShadowSum;
  const cacheHitPct =
    summary && Number.isFinite(summary.avgCacheHitPct)
      ? summary.avgCacheHitPct
      : computeCacheHitPct(inputTokens, cacheReadTokens);

  return {
    totalTokens: inputTokens + cacheReadTokens + outputTokens,
    cacheHitPct,
    totalShadowCostUsd,
    hasShadowCost: Boolean(summary) || hasProjectShadow,
  };
}

function findFirstRemainingAmountLabel(snapshot: FleetSnapshotResponse): string {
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

function formatPhaseCompactLabel(phase: LifecyclePhase): string {
  switch (phase) {
    case 'PRE_FLIGHT':
      return 'Pre-flight';
    case 'THINKING':
      return 'Thinking';
    case 'STREAMING':
      return 'Streaming';
    case 'TOOL_RUNNING':
      return 'Tool';
    case 'BLOCKED_APPROVAL':
      return 'Approval';
    case 'ERROR_OR_QUOTA':
      return 'Error';
    case 'IDLE':
    default:
      return 'Idle';
  }
}

function normalizeWorkspaceUri(raw: string): string {
  return raw.trim().replace(/[\\/]+$/, '').toLowerCase();
}

function isProjectActiveWorkspace(
  projectUris: string[],
  activeWorkspaceUris: string[]
): boolean {
  if (projectUris.length === 0 || activeWorkspaceUris.length === 0) {
    return false;
  }
  const activeSet = new Set(activeWorkspaceUris.map(normalizeWorkspaceUri).filter(Boolean));
  return projectUris.some((uri) => activeSet.has(normalizeWorkspaceUri(uri)));
}

function clampProgressPct(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}

function computeLiveElapsedMs(
  serverElapsedMs: number,
  snapshotReceivedAtMs: number,
  nowMs: number
): number {
  const base = Number.isFinite(serverElapsedMs) && serverElapsedMs >= 0 ? serverElapsedMs : 0;
  const delta = Math.max(0, nowMs - snapshotReceivedAtMs);
  return base + delta;
}

function renderHeadlineHtml(
  snapshot: FleetSnapshotResponse,
  viewSwitcherHtml: string
): string {
  const { runningRoots, runningSubagents, totalRunningNodes, modelHistogram } =
    snapshot.activeHeadline;
  const isBusy = totalRunningNodes > 0;
  const headlineText = isBusy
    ? `🔥 活跃算力: ${runningRoots} 主会话 + ${runningSubagents} 子代理`
    : '💤 当前无运行中会话';
  const countPillTier: ModelTier = isBusy ? 'fast' : 'workhorse';
  const billingRegime = snapshot.quota.billingRegime;
  const billingBadgeHtml =
    billingRegime && billingRegime.regime !== 'consumer_metered'
      ? renderBillingBadgeHtml(billingRegime.regime)
      : '';

  const histogramHtml =
    modelHistogram.length > 0
      ? modelHistogram
          .map((item) => {
            const tier = sanitizeTier(item.tier);
            return `<span class="pulse-pill pulse-tier-${tier}" data-tier="${tier}"><span class="pulse-fleet-tier-dot" aria-hidden="true"></span><span class="pulse-btn-label">${escapeHtml(item.label)} ×${item.count}</span></span>`;
          })
          .join('')
      : '<span class="pulse-empty-note">暂无活跃模型分布</span>';

  return `
    <section class="pulse-hero pulse-fleet-headline" data-testid="fleet-headline">
      <div class="pulse-fleet-headline-top">
        <div class="pulse-fleet-headline-left">
          <h1 class="pulse-fleet-h1">Pulse Fleet</h1>
          ${billingBadgeHtml}
          <span class="pulse-phase-dot" data-phase="${isBusy ? 'streaming' : 'idle'}" aria-hidden="true"></span>
          <strong class="pulse-fleet-headline-text" data-testid="fleet-headline-summary">${escapeHtml(headlineText)}</strong>
        </div>
        <div class="pulse-fleet-headline-right tabular-nums">
          ${viewSwitcherHtml}
          <span class="pulse-pill ${isBusy ? `pulse-tier-${countPillTier}` : ''}" ${isBusy ? `data-tier="${countPillTier}"` : ''} data-testid="fleet-total-active">${totalRunningNodes} active</span>
          <span class="pulse-topbar-status" data-testid="fleet-connection-status">${snapshot.hostConnected ? '● LS Live' : '○ Offline'}</span>
        </div>
      </div>
      <div class="pulse-fleet-histogram" data-testid="fleet-model-histogram">
        ${histogramHtml}
      </div>
    </section>
  `;
}

function renderDrawerNodeHtml(node: CascadeNodeView): string {
  const tier = sanitizeTier(node.servedModel.tier);
  const boundedDepth = Math.min(Math.max(0, node.depth), 3);
  const label =
    node.kind === 'swarm_member'
      ? node.swarmState?.memberName || node.role || node.title
      : node.role
        ? `${node.role} · ${node.title}`
        : node.title;
  const kindLabel =
    node.kind === 'root'
      ? 'Root'
      : node.kind === 'swarm_member'
        ? 'Swarm'
        : node.kind === 'workflow'
          ? 'Workflow'
          : 'Subagent';
  const canJump = UUID_RE.test(node.cascadeId);

  return `
    <li class="pulse-fleet-drawer-item" style="--pulse-depth: ${boundedDepth}">
      <div class="pulse-fleet-drawer-left">
        <span class="pulse-phase-dot" data-phase="${mapPhaseToDotAttr(node.phase)}" aria-hidden="true"></span>
        <span class="pulse-node-kind">${escapeHtml(kindLabel)}</span>
        <span class="pulse-fleet-drawer-title" title="${escapeHtml(label)}">${escapeHtml(label || node.cascadeId)}</span>
      </div>
      <div class="pulse-fleet-drawer-right">
        <span class="pulse-pill pulse-tier-${tier}" data-tier="${tier}" title="${escapeHtml(node.servedModel.displayName)}"><span class="pulse-btn-label">${escapeHtml(node.servedModel.displayName)}</span></span>
        ${
          canJump
            ? `<button type="button" class="pulse-btn-compact" data-action="jump-node" data-cid="${escapeHtml(node.cascadeId)}" title="Focus ${escapeHtml(label)}" aria-label="Focus ${escapeHtml(label)}">↗</button>`
            : ''
        }
      </div>
    </li>
  `;
}

function renderTreeCardHtml(
  tree: FleetTreeSummary,
  isExpanded: boolean,
  nowMs: number,
  snapshotReceivedAtMs: number,
  showConsumerCountdowns: boolean
): string {
  const isRunning = tree.activeNodeCount > 0;
  const rootTier = sanitizeTier(tree.nodes[0]?.servedModel.tier);
  const canJumpRoot = UUID_RE.test(tree.rootCascadeId);
  const elapsedHtml = isRunning
    ? `<span class="pulse-live-timer tabular-nums" data-live-timer="true" data-running="true" data-server-elapsed-ms="${Math.max(0, Math.round(tree.elapsedMs))}">${escapeHtml(formatDurationCompact(computeLiveElapsedMs(tree.elapsedMs, snapshotReceivedAtMs, nowMs)))}</span>`
    : '<span class="pulse-empty-note">Idle</span>';

  const mixEntries = Object.entries(tree.modelMix ?? {});
  const mixHtml =
    mixEntries.length > 0
      ? mixEntries
          .map(
            ([label, count]) =>
              `<span class="pulse-fleet-mix-pill tabular-nums"><span class="pulse-btn-label">${escapeHtml(label)} ×${count}</span></span>`
          )
          .join('')
      : '<span class="pulse-empty-note">—</span>';

  const drawerHtml = isExpanded
    ? `<ul class="pulse-fleet-drawer" role="list" data-testid="fleet-tree-drawer">${tree.nodes
        .map((node) => renderDrawerNodeHtml(node))
        .join('')}</ul>`
    : '';

  return `
    <li class="pulse-fleet-tree-item">
      <article class="pulse-fleet-tree-card pulse-tier-${rootTier}" data-tier="${rootTier}" data-active="${isRunning ? 'true' : 'false'}" data-testid="fleet-tree-card" data-root-cid="${escapeHtml(tree.rootCascadeId)}">
        <div class="pulse-fleet-tree-row-1">
          <div class="pulse-fleet-tree-ident">
            <span class="pulse-phase-dot" data-phase="${mapPhaseToDotAttr(tree.rootPhase)}" aria-hidden="true"></span>
            <span class="pulse-fleet-tree-title" title="${escapeHtml(tree.rootTitle)}">${escapeHtml(tree.rootTitle || tree.rootCascadeId)}</span>
          </div>
          ${
            canJumpRoot
              ? `<button type="button" class="pulse-btn-compact" data-action="jump-node" data-cid="${escapeHtml(tree.rootCascadeId)}" title="Focus ${escapeHtml(tree.rootTitle)}" aria-label="Focus ${escapeHtml(tree.rootTitle)}">↗</button>`
              : ''
          }
        </div>
        <div class="pulse-fleet-tree-meta tabular-nums">
          <span class="pulse-node-kind">${escapeHtml(formatPhaseCompactLabel(tree.rootPhase))}</span>
          <span>${tree.activeNodeCount}/${tree.totalNodeCount} nodes</span>
          ${elapsedHtml}
          ${
            showConsumerCountdowns && tree.treeDeltaQuota5hPct !== null
              ? `<span>Δ5h ${escapeHtml(formatDeltaQuotaPct(tree.treeDeltaQuota5hPct))}</span>`
              : ''
          }
          ${
            typeof tree.shadowCostUsd === 'number' &&
            Number.isFinite(tree.shadowCostUsd) &&
            tree.shadowCostUsd > 0
              ? `<span>${escapeHtml(formatUsdPlain(tree.shadowCostUsd))}</span>`
              : ''
          }
        </div>
        <div class="pulse-fleet-tree-controls">
          <div class="pulse-fleet-mix-strip">${mixHtml}</div>
          <button
            type="button"
            class="pulse-btn-compact pulse-fleet-toggle-btn"
            data-action="toggle-tree"
            data-root-cid="${escapeHtml(tree.rootCascadeId)}"
            aria-expanded="${isExpanded ? 'true' : 'false'}"
          ><span class="pulse-btn-label">${isExpanded ? '▾' : '▸'} 节点 (${tree.nodes.length})</span></button>
        </div>
        ${drawerHtml}
      </article>
    </li>
  `;
}

function renderProjectGroupHtml(
  project: FleetProjectGroup,
  uiState: FleetUiLocalState,
  nowMs: number,
  snapshotReceivedAtMs: number,
  showConsumerCountdowns: boolean
): string {
  const displayProjectName = project.projectName?.trim() || 'Workspace Unavailable';
  const isActiveWs = isProjectActiveWorkspace(
    project.workspaceUris,
    uiState.activeWorkspaceUris
  );
  const projectCostHtml =
    typeof project.shadowCostUsd === 'number' &&
    Number.isFinite(project.shadowCostUsd) &&
    project.shadowCostUsd > 0
      ? `<span class="pulse-pill pulse-cost-badge tabular-nums" data-slot="project-shadow-cost">${escapeHtml(formatUsdPlain(project.shadowCostUsd))}</span>`
      : '';
  const treesHtml =
    project.trees.length > 0
      ? `<ul class="pulse-fleet-tree-list" role="list">${project.trees
          .map((tree) =>
            renderTreeCardHtml(
              tree,
              uiState.expandedTreeIds.has(tree.rootCascadeId),
              nowMs,
              snapshotReceivedAtMs,
              showConsumerCountdowns
            )
          )
          .join('')}</ul>`
      : '<p class="pulse-empty-note">暂无近期会话树。</p>';

  return `
    <article class="pulse-fleet-project-card" data-testid="fleet-project-card" data-project-key="${escapeHtml(project.projectKey)}">
      <div class="pulse-fleet-project-head">
        <div class="pulse-fleet-project-ident">
          <h3 class="pulse-project-title" title="${escapeHtml(displayProjectName)}">${escapeHtml(displayProjectName)}</h3>
          ${
            isActiveWs
              ? '<span class="pulse-pill pulse-tier-fast" data-tier="fast" data-testid="fleet-active-workspace-badge"><span class="pulse-btn-label">当前工作区</span></span>'
              : ''
          }
        </div>
        <div class="pulse-fleet-project-right">
          ${projectCostHtml}
          <span class="pulse-pill ${project.runningCount > 0 ? 'pulse-tier-workhorse' : ''} tabular-nums" ${project.runningCount > 0 ? 'data-tier="workhorse"' : ''}>${project.runningCount} running</span>
        </div>
      </div>
      ${treesHtml}
    </article>
  `;
}

function renderBurnerRowHtml(
  entry: QuotaBurnerEntry,
  displayRank: number,
  showConsumerCountdowns: boolean,
  hasEstimatedPricing: boolean
): string {
  const burnerTier = sanitizeTier(entry.dominantTier);
  const consumedPct = Math.max(
    0,
    Number.isFinite(entry.consumed5hPct) ? entry.consumed5hPct : entry.delta5hPct
  );
  const canJump = UUID_RE.test(entry.rootCascadeId);
  const projectLabel = entry.projectName?.trim() || 'Workspace Unavailable';
  const quotaText = showConsumerCountdowns ? formatDeltaQuotaPct(consumedPct) : 'N/A';
  const shadowCostHtml =
    typeof entry.shadowCostUsd === 'number' && Number.isFinite(entry.shadowCostUsd)
      ? `<span class="pulse-burner-cost">~${escapeHtml(formatUsdPlain(entry.shadowCostUsd))}${hasEstimatedPricing ? ' est.' : ''}</span>`
      : '';

  return `
    <li class="pulse-burner-row pulse-tier-${burnerTier}" data-tier="${burnerTier}" data-testid="fleet-burner-row" data-rank="${displayRank}" data-root-cid="${escapeHtml(entry.rootCascadeId)}">
      <div class="pulse-burner-top">
        <div class="pulse-burner-ident">
          <span class="pulse-burner-rank tabular-nums">#${displayRank}</span>
          <span class="pulse-phase-dot" data-phase="${entry.isRunning ? 'streaming' : 'idle'}" aria-hidden="true"></span>
          <span class="pulse-burner-title" title="${escapeHtml(entry.title)}">${escapeHtml(entry.title || entry.rootCascadeId)}</span>
        </div>
        ${
          canJump
            ? `<button type="button" class="pulse-btn-compact" data-action="jump-node" data-cid="${escapeHtml(entry.rootCascadeId)}" title="Focus ${escapeHtml(entry.title)}" aria-label="Focus ${escapeHtml(entry.title)}">↗</button>`
            : ''
        }
      </div>
      <div class="pulse-burner-meta tabular-nums">
        <span class="pulse-node-kind"><span class="pulse-btn-label">${escapeHtml(projectLabel)}</span></span>
        <span class="pulse-pill pulse-tier-${burnerTier}" data-tier="${burnerTier}" title="${escapeHtml(entry.dominantModel)}"><span class="pulse-btn-label">${escapeHtml(entry.dominantModel)}</span></span>
        <span class="pulse-burner-delta">${escapeHtml(quotaText)}</span>
        ${shadowCostHtml}
        <span class="pulse-burner-tokens">${escapeHtml(formatTokensCompact(entry.totalTokens))} tok</span>
      </div>
    </li>
  `;
}

function renderFleetQuotaBucketHtml(label: string, bucket: QuotaBucketView | null): string {
  if (!bucket) {
    return `
      <div class="pulse-quota-card">
        <div class="pulse-health-meta">
          <span>${escapeHtml(label)}</span>
          <span class="tabular-nums">—</span>
        </div>
        <progress class="pulse-progress" data-level="normal" max="100" value="0" aria-label="${escapeHtml(label)}"></progress>
        <span class="pulse-empty-note">暂无配额数据</span>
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

function renderFleetBillingStatusCardHtml(
  regime: BillingRegimeView,
  snapshot: FleetSnapshotResponse
): string {
  const noticeText =
    regime.regime !== 'consumer_metered' ? BILLING_NOTICE_TEXT[regime.regime] : regime.reason;
  const totals = computeFleetTotals(snapshot);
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
      <p class="pulse-billing-status-note">${escapeHtml(noticeText)}</p>
      ${countRowsHtml}
      <div class="pulse-health-meta tabular-nums">
        <span>集群 Token 总量</span>
        <span>${escapeHtml(formatTokensCompact(totals.totalTokens))} tok</span>
      </div>
      ${
        totals.hasShadowCost
          ? `<div class="pulse-health-meta tabular-nums">
              <span>Shadow USD 估算</span>
              <span>${escapeHtml(formatUsdPlain(totals.totalShadowCostUsd))}${snapshot.finOpsSummary?.hasEstimatedPricing ? ' est.' : ''}</span>
            </div>`
          : ''
      }
    </div>
  `;
}

function renderFleetFuelFooterHtml(snapshot: FleetSnapshotResponse): string {
  const q = snapshot.quota;
  const billingRegime = q.billingRegime;

  if (billingRegime && !billingRegime.showConsumerCountdowns) {
    const totals = computeFleetTotals(snapshot);
    const badgeHtml = renderBillingBadgeHtml(billingRegime.regime);
    const is2027Active = snapshot.finOpsSummary?.cachePolicy === '2027-01-12';
    let line1Html = '';
    let line2Html = '';

    switch (billingRegime.regime) {
      case 'byok_gemini_api':
        line1Html = `${badgeHtml}<span>API Key · 总计 ${escapeHtml(formatUsdPlain(totals.totalShadowCostUsd))}</span>`;
        line2Html = `<span>Cache ${escapeHtml(formatPct(totals.cacheHitPct, 1))}</span><span>· ⚠ 无计划回退</span>`;
        break;
      case 'workspace_shared_team':
        line1Html = `${badgeHtml}<span>Gemini Teams Quota（共享配额）</span>`;
        line2Html = `<span>总计 ${escapeHtml(formatUsdPlain(totals.totalShadowCostUsd))} / ${escapeHtml(formatTokensCompact(totals.totalTokens))} tok</span>`;
        break;
      case 'workspace_or_gcp_payg':
        line1Html = `${badgeHtml}<span>按量计费 · 预估 ${escapeHtml(formatUsdPlain(totals.totalShadowCostUsd))}</span>`;
        line2Html = `<span>Cache ${escapeHtml(formatPct(totals.cacheHitPct, 1))}${is2027Active ? ' · 2027 1.25x' : ''} · Projects: ${snapshot.projects.length}</span>`;
        break;
      case 'count_metered_or_trial':
      default: {
        const trialLabel = findFirstRemainingAmountLabel(snapshot);
        line1Html = `${badgeHtml}<span>${escapeHtml(trialLabel)}</span>`;
        line2Html = `<span>按 Token 追踪 · ${escapeHtml(formatTokensCompact(totals.totalTokens))} tok</span>`;
        break;
      }
    }

    return `
      <footer class="pulse-fuel-bar" data-testid="fleet-fuel-bar" data-regime="${escapeHtml(billingRegime.regime)}">
        <div class="pulse-fuel-lines tabular-nums">
          <div class="pulse-fuel-line">${line1Html}</div>
          <div class="pulse-fuel-line">${line2Html}</div>
        </div>
      </footer>
    `;
  }

  const g5Text = q.gemini5h
    ? `${formatPct(q.gemini5h.remainingPct, 1)} (${q.gemini5h.resetInLabel})`
    : '—';
  const gwText = q.geminiWeekly ? formatPct(q.geminiWeekly.remainingPct, 1) : '—';
  const tp5Text = q.thirdParty5h
    ? `${formatPct(q.thirdParty5h.remainingPct, 1)} (${q.thirdParty5h.resetInLabel})`
    : '—';
  const g5Low = Boolean(q.gemini5h?.isLowAlert);

  return `
    <footer class="pulse-fuel-bar" data-testid="fleet-fuel-bar">
      <div class="pulse-fuel-lines tabular-nums">
        <div class="pulse-fuel-line">
          <span class="${g5Low ? 'pulse-quota-alert' : ''}">Gemini 5h: ${escapeHtml(g5Text)}</span>
          <span>· Weekly: ${escapeHtml(gwText)}</span>
        </div>
        <div class="pulse-fuel-line">
          <span>3P 5h: ${escapeHtml(tp5Text)}</span>
          <span>· Projects: ${snapshot.projects.length}</span>
        </div>
      </div>
    </footer>
  `;
}

export function createFleetView(
  root: HTMLElement,
  bindings: FleetRenderBindings
): FleetViewController {
  root.innerHTML = `
    <div class="pulse-fleet-shell" data-testid="fleet-shell">
      <div class="pulse-fleet-scroll" data-testid="fleet-scroll">
        <div class="pulse-fleet-grid" data-testid="fleet-grid"></div>
      </div>
      <div data-slot="fleet-fuel"></div>
    </div>
  `;

  const scrollEl = root.querySelector<HTMLElement>('.pulse-fleet-scroll')!;
  const gridEl = root.querySelector<HTMLElement>('.pulse-fleet-grid')!;
  const fuelSlot = root.querySelector<HTMLElement>('[data-slot="fleet-fuel"]')!;

  const viewSwitcherHtml = bindings.onSwitchView
    ? renderFleetViewSwitcherHtml(bindings.activeView ?? 'fleet')
    : '';

  const onRootClick = (ev: MouseEvent) => {
    const actionEl = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
    if (!actionEl) {
      return;
    }
    const action = actionEl.getAttribute('data-action');
    if (action === 'toggle-tree') {
      const rootCid = actionEl.getAttribute('data-root-cid');
      if (rootCid) {
        bindings.onToggleTree(rootCid);
      }
      return;
    }
    if (action === 'jump-node') {
      const cid = actionEl.getAttribute('data-cid');
      if (cid) {
        bindings.onJumpConversation(cid);
      }
      return;
    }
    if (action === 'set-fleet-burner-sort') {
      const sort = actionEl.getAttribute('data-sort');
      if (sort === 'quota' || sort === 'usd') {
        bindings.onSetBurnerSortMode?.(sort);
      }
      return;
    }
    if (action === 'switch-view') {
      const targetView = actionEl.getAttribute('data-view-target');
      if (targetView === 'hud' || targetView === 'fleet') {
        bindings.onSwitchView?.(targetView);
      }
    }
  };

  root.addEventListener('click', onRootClick);

  return {
    render(snapshot, uiState, snapshotReceivedAtMs) {
      if (!snapshot) {
        gridEl.innerHTML = `
          <section class="pulse-hero pulse-fleet-headline" data-testid="fleet-headline">
            <h1 class="pulse-fleet-h1">Pulse Fleet</h1>
            <p class="pulse-empty-note">${uiState.isLoading ? '正在加载跨项目算力雷达…' : '暂无可用集群遥测数据。'}</p>
          </section>
        `;
        fuelSlot.innerHTML = '';
        return;
      }

      const prevScrollTop = scrollEl.scrollTop ?? 0;
      const nowMs = Date.now();
      const billingRegime = snapshot.quota.billingRegime;
      const showConsumerCountdowns = shouldShowConsumerCountdowns(snapshot);
      const effectiveBurnerSort: 'quota' | 'usd' =
        uiState.burnerSortMode ?? (showConsumerCountdowns ? 'quota' : 'usd');
      const hasEstimatedPricing = Boolean(snapshot.finOpsSummary?.hasEstimatedPricing);
      const burnerSource =
        effectiveBurnerSort === 'usd'
          ? (snapshot.topCostBurners ?? snapshot.topQuotaBurners)
          : snapshot.topQuotaBurners;
      const topBurners = burnerSource.slice(0, 5);

      const statusToastHtml = uiState.statusMessage
        ? `<p class="pulse-empty-note" role="status">${escapeHtml(uiState.statusMessage)}</p>`
        : '';

      const projectsHtml =
        snapshot.projects.length > 0
          ? snapshot.projects
              .map((proj) =>
                renderProjectGroupHtml(
                  proj,
                  uiState,
                  nowMs,
                  snapshotReceivedAtMs,
                  showConsumerCountdowns
                )
              )
              .join('')
          : '<div class="pulse-quota-card" data-testid="fleet-empty"><p class="pulse-empty-note">当前暂无活跃或近期 Cascade 会话树。</p></div>';

      const burnersEmptyText = showConsumerCountdowns
        ? '5 小时窗口内暂无显著配额消耗记录'
        : '当前窗口暂无显著消耗记录';
      const burnersHtml =
        topBurners.length > 0
          ? `<ol class="pulse-burner-list" data-testid="fleet-burner-list">${topBurners
              .map((entry, idx) =>
                renderBurnerRowHtml(entry, idx + 1, showConsumerCountdowns, hasEstimatedPricing)
              )
              .join('')}</ol>${
              hasEstimatedPricing
                ? '<p class="pulse-empty-note pulse-finops-footnote">* Claude / 3P 按公开列表价估算，非实际账单</p>'
                : ''
            }`
          : `<div class="pulse-quota-card" data-testid="fleet-burners-empty"><p class="pulse-empty-note">${escapeHtml(burnersEmptyText)}</p></div>`;

      const globalQuotaBodyHtml = showConsumerCountdowns
        ? `
          <div class="pulse-fleet-quota-grid">
            ${renderFleetQuotaBucketHtml('Gemini 5h', snapshot.quota.gemini5h)}
            ${renderFleetQuotaBucketHtml('Gemini Weekly', snapshot.quota.geminiWeekly)}
            ${renderFleetQuotaBucketHtml('Claude / 3P 5h', snapshot.quota.thirdParty5h)}
            ${renderFleetQuotaBucketHtml('Claude / 3P Weekly', snapshot.quota.thirdPartyWeekly)}
          </div>
        `
        : renderFleetBillingStatusCardHtml(billingRegime!, snapshot);

      gridEl.innerHTML = `
        ${renderHeadlineHtml(snapshot, viewSwitcherHtml)}
        <section class="pulse-fleet-col-projects" data-testid="fleet-projects">
          <div class="pulse-section-head">
            <h2 class="pulse-section-title">Cross-Project Matrix (${snapshot.projects.length})</h2>
          </div>
          ${statusToastHtml}
          ${projectsHtml}
        </section>
        <div class="pulse-fleet-col-sidebar">
          <section class="pulse-fleet-burners" data-testid="fleet-burners">
            <div class="pulse-section-head pulse-fleet-burners-head">
              <h2 class="pulse-section-title">Top 5 Burners</h2>
              <div class="pulse-fleet-sort-group" role="group" aria-label="Burner sort mode" data-testid="fleet-burners-sort">
                <button type="button" class="pulse-btn-compact" data-action="set-fleet-burner-sort" data-sort="quota" aria-pressed="${effectiveBurnerSort === 'quota' ? 'true' : 'false'}"><span class="pulse-btn-label">ΔQuota%</span></button>
                <button type="button" class="pulse-btn-compact" data-action="set-fleet-burner-sort" data-sort="usd" aria-pressed="${effectiveBurnerSort === 'usd' ? 'true' : 'false'}"><span class="pulse-btn-label">Shadow USD</span></button>
              </div>
            </div>
            ${burnersHtml}
          </section>
          <section class="pulse-fleet-quota" data-testid="fleet-quota">
            <div class="pulse-section-head">
              <h2 class="pulse-section-title">Global Quota</h2>
            </div>
            ${globalQuotaBodyHtml}
          </section>
        </div>
      `;

      fuelSlot.innerHTML = renderFleetFuelFooterHtml(snapshot);
      scrollEl.scrollTop = prevScrollTop;
    },

    tickTimers(nowMs, snapshotReceivedAtMs) {
      const timerNodes = root.querySelectorAll<HTMLElement>('[data-live-timer="true"]');
      for (const el of timerNodes) {
        if (el.getAttribute('data-running') !== 'true') {
          continue;
        }
        const serverMs = Number(el.getAttribute('data-server-elapsed-ms') ?? '0');
        const nextText = formatDurationCompact(
          computeLiveElapsedMs(serverMs, snapshotReceivedAtMs, nowMs)
        );
        if (el.textContent !== nextText) {
          el.textContent = nextText;
        }
      }
    },

    showLoading(message = '正在加载 Pulse Fleet 遥测侧车…') {
      gridEl.innerHTML = `
        <section class="pulse-hero pulse-fleet-headline" data-testid="fleet-headline">
          <div class="pulse-fleet-headline-top">
            <h1 class="pulse-fleet-h1">Pulse Fleet</h1>
            ${viewSwitcherHtml}
          </div>
          <p class="pulse-empty-note">${escapeHtml(message)}</p>
        </section>
      `;
    },

    showError(message) {
      gridEl.innerHTML = `
        <section class="pulse-hero pulse-fleet-headline" data-testid="fleet-headline">
          <div class="pulse-fleet-headline-top">
            <h1 class="pulse-fleet-h1">Pulse Fleet</h1>
            ${viewSwitcherHtml}
          </div>
          <aside class="pulse-banner pulse-tier-alert" data-tier="alert" role="alert">${escapeHtml(message)}</aside>
        </section>
      `;
    },

    destroy() {
      root.removeEventListener('click', onRootClick);
    },
  };
}
