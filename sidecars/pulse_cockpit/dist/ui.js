/* SPDX-License-Identifier: MIT | Copyright (c) 2026 springtian <springtian@gmail.com> */
"use strict";
(() => {
  // src/core/formatters.ts
  function computeCacheHitPct(inputTokens, cacheReadTokens) {
    const safeIn = Number.isFinite(inputTokens) && inputTokens > 0 ? inputTokens : 0;
    const safeCache = Number.isFinite(cacheReadTokens) && cacheReadTokens > 0 ? cacheReadTokens : 0;
    const totalIn = safeIn + safeCache;
    return totalIn > 0 ? safeCache / totalIn * 100 : 0;
  }
  function formatDurationCompact(ms) {
    const safeMs = Number.isFinite(ms) && ms >= 0 ? ms : 0;
    const roundedMs = Math.round(safeMs);
    if (roundedMs < 1e3) {
      return `${roundedMs}ms`;
    }
    if (safeMs < 6e4) {
      return `${(safeMs / 1e3).toFixed(1)}s`;
    }
    if (safeMs < 36e5) {
      const mins2 = Math.floor(safeMs / 6e4);
      const secs = Math.floor(safeMs % 6e4 / 1e3);
      return `${mins2}m ${secs}s`;
    }
    const hours = Math.floor(safeMs / 36e5);
    const mins = Math.floor(safeMs % 36e5 / 6e4);
    return `${hours}h ${mins}m`;
  }
  function formatTokensCompact(tokens) {
    const safe = Number.isFinite(tokens) && tokens >= 0 ? tokens : 0;
    if (safe < 1e3) {
      return `${Math.round(safe)}`;
    }
    if (safe < 1e5) {
      const formatted = (safe / 1e3).toFixed(1).replace(/\.0$/, "");
      return `${formatted}k`;
    }
    if (safe < 1e6) {
      return `${Math.round(safe / 1e3)}k`;
    }
    return `${(safe / 1e6).toFixed(2)}M`;
  }
  function formatPct(pct, decimals = 1) {
    if (pct === null || pct === void 0 || !Number.isFinite(pct)) {
      return "\u2014";
    }
    return `${pct.toFixed(decimals)}%`;
  }
  function formatDeltaQuotaPct(consumedPct) {
    if (consumedPct === null || consumedPct === void 0 || !Number.isFinite(consumedPct)) {
      return "\u2014";
    }
    if (consumedPct <= 0) {
      return "0.00%";
    }
    const formatted = consumedPct.toFixed(2);
    return formatted === "0.00" ? "0.00%" : `-${formatted}%`;
  }
  function escapeHtml(raw) {
    const str = raw === null || raw === void 0 ? "" : String(raw);
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // src/ui/fleet-view.ts
  function renderFleetViewSwitcherHtml(activeView) {
    return `<div class="pulse-view-switcher" role="group" aria-label="View switch" data-testid="view-switcher"><button type="button" class="pulse-view-switcher-btn" data-action="switch-view" data-view-target="hud" aria-pressed="${activeView === "hud" ? "true" : "false"}">HUD</button><button type="button" class="pulse-view-switcher-btn" data-action="switch-view" data-view-target="fleet" aria-pressed="${activeView === "fleet" ? "true" : "false"}">Fleet</button></div>`;
  }
  var UUID_RE = /^[0-9a-f-]{36}$/i;
  var VALID_TIERS = /* @__PURE__ */ new Set(["apex", "workhorse", "fast", "orchestrator", "alert"]);
  var BILLING_BADGE_LABELS = {
    consumer_metered: "Consumer",
    byok_gemini_api: "BYOK",
    workspace_shared_team: "Teams",
    workspace_or_gcp_payg: "PAYG",
    count_metered_or_trial: "Trial"
  };
  var BILLING_NOTICE_TEXT = {
    byok_gemini_api: "\u76F4\u63A5\u6309 API Key \u8BA1\u8D39 \xB7 \u4E0D\u6263\u51CF\u8BA1\u5212\u914D\u989D \xB7 \u65E0\u81EA\u52A8\u56DE\u9000\u81F3\u8BA1\u5212\u914D\u989D \xB7 \u7B2C\u4E09\u65B9 Claude \u4E0D\u53EF\u7528",
    workspace_shared_team: "Google Workspace \u5171\u4EAB\u914D\u989D\u6C60\uFF08\u65E0\u6EDA\u52A8\u91CD\u7F6E\u5012\u8BA1\u65F6\uFF09",
    workspace_or_gcp_payg: "PAYG / Vertex \u6309 Token \u5B9E\u8017\u8BA1\u8D39\uFF08\u4F30\u7B97 Shadow USD\uFF0C\u975E\u8D26\u5355\uFF09",
    count_metered_or_trial: "\u8BA1\u6570\u578B/\u8BD5\u7528\u914D\u989D \u2014 \u6309\u5269\u4F59\u6B21\u6570\u72EC\u7ACB\u8FFD\u8E2A\uFF0C\u4E0D\u89C6\u4F5C\u914D\u989D\u8017\u5C3D"
  };
  function sanitizeTier(tier) {
    return tier && VALID_TIERS.has(tier) ? tier : "workhorse";
  }
  function formatUsdPlain(value) {
    const safe = Number.isFinite(value) ? Math.abs(value) : 0;
    return `$${safe.toFixed(2)}`;
  }
  function renderBillingBadgeHtml(regime) {
    const shortLabel = BILLING_BADGE_LABELS[regime] ?? "Plan";
    return `<span class="pulse-billing-badge" data-regime="${escapeHtml(regime)}">${escapeHtml(shortLabel)}</span>`;
  }
  function shouldShowConsumerCountdowns(snapshot) {
    return snapshot.quota.billingRegime ? snapshot.quota.billingRegime.showConsumerCountdowns : true;
  }
  function computeFleetTotals(snapshot) {
    let inputTokens = 0;
    let cacheReadTokens = 0;
    let outputTokens = 0;
    let projectShadowSum = 0;
    let hasProjectShadow = false;
    for (const project of snapshot.projects) {
      if (typeof project.shadowCostUsd === "number" && Number.isFinite(project.shadowCostUsd)) {
        projectShadowSum += project.shadowCostUsd;
        hasProjectShadow = true;
      }
      for (const tree of project.trees) {
        for (const node of tree.nodes) {
          inputTokens += Number.isFinite(node.tokens.inputTokens) ? node.tokens.inputTokens : 0;
          cacheReadTokens += Number.isFinite(node.tokens.cacheReadTokens) ? node.tokens.cacheReadTokens : 0;
          outputTokens += Number.isFinite(node.tokens.outputTokens) ? node.tokens.outputTokens : 0;
        }
      }
    }
    const summary = snapshot.finOpsSummary;
    const totalShadowCostUsd = summary && Number.isFinite(summary.totalShadowCostUsd) ? summary.totalShadowCostUsd : projectShadowSum;
    const cacheHitPct = summary && Number.isFinite(summary.avgCacheHitPct) ? summary.avgCacheHitPct : computeCacheHitPct(inputTokens, cacheReadTokens);
    return {
      totalTokens: inputTokens + cacheReadTokens + outputTokens,
      cacheHitPct,
      totalShadowCostUsd,
      hasShadowCost: Boolean(summary) || hasProjectShadow
    };
  }
  function findFirstRemainingAmountLabel(snapshot) {
    for (const bucket of snapshot.quota.buckets) {
      if (typeof bucket.remainingAmount === "number" && Number.isFinite(bucket.remainingAmount)) {
        return `${bucket.remainingAmount} remaining`;
      }
    }
    const regimeLabel = snapshot.quota.billingRegime?.label?.trim();
    if (regimeLabel && /remaining|unavailable/i.test(regimeLabel)) {
      return regimeLabel;
    }
    return "Quota info unavailable";
  }
  function mapPhaseToDotAttr(phase) {
    switch (phase) {
      case "PRE_FLIGHT":
        return "pre_flight";
      case "THINKING":
        return "thinking";
      case "STREAMING":
        return "streaming";
      case "TOOL_RUNNING":
        return "scanning";
      case "BLOCKED_APPROVAL":
        return "waiting";
      case "ERROR_OR_QUOTA":
        return "error";
      case "IDLE":
      default:
        return "idle";
    }
  }
  function formatPhaseCompactLabel(phase) {
    switch (phase) {
      case "PRE_FLIGHT":
        return "Pre-flight";
      case "THINKING":
        return "Thinking";
      case "STREAMING":
        return "Streaming";
      case "TOOL_RUNNING":
        return "Tool";
      case "BLOCKED_APPROVAL":
        return "Approval";
      case "ERROR_OR_QUOTA":
        return "Error";
      case "IDLE":
      default:
        return "Idle";
    }
  }
  function normalizeWorkspaceUri(raw) {
    return raw.trim().replace(/[\\/]+$/, "").toLowerCase();
  }
  function isProjectActiveWorkspace(projectUris, activeWorkspaceUris) {
    if (projectUris.length === 0 || activeWorkspaceUris.length === 0) {
      return false;
    }
    const activeSet = new Set(activeWorkspaceUris.map(normalizeWorkspaceUri).filter(Boolean));
    return projectUris.some((uri) => activeSet.has(normalizeWorkspaceUri(uri)));
  }
  function clampProgressPct(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return 0;
    }
    return Math.max(0, Math.min(100, value));
  }
  function computeLiveElapsedMs(serverElapsedMs, snapshotReceivedAtMs, nowMs) {
    const base = Number.isFinite(serverElapsedMs) && serverElapsedMs >= 0 ? serverElapsedMs : 0;
    const delta = Math.max(0, nowMs - snapshotReceivedAtMs);
    return base + delta;
  }
  function renderHeadlineHtml(snapshot, viewSwitcherHtml) {
    const { runningRoots, runningSubagents, totalRunningNodes, modelHistogram } = snapshot.activeHeadline;
    const isBusy = totalRunningNodes > 0;
    const headlineText = isBusy ? `\u{1F525} \u6D3B\u8DC3\u7B97\u529B: ${runningRoots} \u4E3B\u4F1A\u8BDD + ${runningSubagents} \u5B50\u4EE3\u7406` : "\u{1F4A4} \u5F53\u524D\u65E0\u8FD0\u884C\u4E2D\u4F1A\u8BDD";
    const countPillTier = isBusy ? "fast" : "workhorse";
    const billingRegime = snapshot.quota.billingRegime;
    const billingBadgeHtml = billingRegime && billingRegime.regime !== "consumer_metered" ? renderBillingBadgeHtml(billingRegime.regime) : "";
    const histogramHtml = modelHistogram.length > 0 ? modelHistogram.map((item) => {
      const tier = sanitizeTier(item.tier);
      return `<span class="pulse-pill pulse-tier-${tier}" data-tier="${tier}"><span class="pulse-fleet-tier-dot" aria-hidden="true"></span><span class="pulse-btn-label">${escapeHtml(item.label)} \xD7${item.count}</span></span>`;
    }).join("") : '<span class="pulse-empty-note">\u6682\u65E0\u6D3B\u8DC3\u6A21\u578B\u5206\u5E03</span>';
    return `
    <section class="pulse-hero pulse-fleet-headline" data-testid="fleet-headline">
      <div class="pulse-fleet-headline-top">
        <div class="pulse-fleet-headline-left">
          <h1 class="pulse-fleet-h1">Pulse Fleet</h1>
          ${billingBadgeHtml}
          <span class="pulse-phase-dot" data-phase="${isBusy ? "streaming" : "idle"}" aria-hidden="true"></span>
          <strong class="pulse-fleet-headline-text" data-testid="fleet-headline-summary">${escapeHtml(headlineText)}</strong>
        </div>
        <div class="pulse-fleet-headline-right tabular-nums">
          ${viewSwitcherHtml}
          <span class="pulse-pill ${isBusy ? `pulse-tier-${countPillTier}` : ""}" ${isBusy ? `data-tier="${countPillTier}"` : ""} data-testid="fleet-total-active">${totalRunningNodes} active</span>
          <span class="pulse-topbar-status" data-testid="fleet-connection-status">${snapshot.hostConnected ? "\u25CF LS Live" : "\u25CB Offline"}</span>
        </div>
      </div>
      <div class="pulse-fleet-histogram" data-testid="fleet-model-histogram">
        ${histogramHtml}
      </div>
    </section>
  `;
  }
  function renderDrawerNodeHtml(node) {
    const tier = sanitizeTier(node.servedModel.tier);
    const boundedDepth = Math.min(Math.max(0, node.depth), 3);
    const label = node.kind === "swarm_member" ? node.swarmState?.memberName || node.role || node.title : node.role ? `${node.role} \xB7 ${node.title}` : node.title;
    const kindLabel = node.kind === "root" ? "Root" : node.kind === "swarm_member" ? "Swarm" : node.kind === "workflow" ? "Workflow" : "Subagent";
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
        ${canJump ? `<button type="button" class="pulse-btn-compact" data-action="jump-node" data-cid="${escapeHtml(node.cascadeId)}" title="Focus ${escapeHtml(label)}" aria-label="Focus ${escapeHtml(label)}">\u2197</button>` : ""}
      </div>
    </li>
  `;
  }
  function renderTreeCardHtml(tree, isExpanded, nowMs, snapshotReceivedAtMs, showConsumerCountdowns) {
    const isRunning = tree.activeNodeCount > 0;
    const rootTier = sanitizeTier(tree.nodes[0]?.servedModel.tier);
    const canJumpRoot = UUID_RE.test(tree.rootCascadeId);
    const elapsedHtml = isRunning ? `<span class="pulse-live-timer tabular-nums" data-live-timer="true" data-running="true" data-server-elapsed-ms="${Math.max(0, Math.round(tree.elapsedMs))}">${escapeHtml(formatDurationCompact(computeLiveElapsedMs(tree.elapsedMs, snapshotReceivedAtMs, nowMs)))}</span>` : '<span class="pulse-empty-note">Idle</span>';
    const mixEntries = Object.entries(tree.modelMix ?? {});
    const mixHtml = mixEntries.length > 0 ? mixEntries.map(
      ([label, count]) => `<span class="pulse-fleet-mix-pill tabular-nums"><span class="pulse-btn-label">${escapeHtml(label)} \xD7${count}</span></span>`
    ).join("") : '<span class="pulse-empty-note">\u2014</span>';
    const drawerHtml = isExpanded ? `<ul class="pulse-fleet-drawer" role="list" data-testid="fleet-tree-drawer">${tree.nodes.map((node) => renderDrawerNodeHtml(node)).join("")}</ul>` : "";
    return `
    <li class="pulse-fleet-tree-item">
      <article class="pulse-fleet-tree-card pulse-tier-${rootTier}" data-tier="${rootTier}" data-active="${isRunning ? "true" : "false"}" data-testid="fleet-tree-card" data-root-cid="${escapeHtml(tree.rootCascadeId)}">
        <div class="pulse-fleet-tree-row-1">
          <div class="pulse-fleet-tree-ident">
            <span class="pulse-phase-dot" data-phase="${mapPhaseToDotAttr(tree.rootPhase)}" aria-hidden="true"></span>
            <span class="pulse-fleet-tree-title" title="${escapeHtml(tree.rootTitle)}">${escapeHtml(tree.rootTitle || tree.rootCascadeId)}</span>
          </div>
          ${canJumpRoot ? `<button type="button" class="pulse-btn-compact" data-action="jump-node" data-cid="${escapeHtml(tree.rootCascadeId)}" title="Focus ${escapeHtml(tree.rootTitle)}" aria-label="Focus ${escapeHtml(tree.rootTitle)}">\u2197</button>` : ""}
        </div>
        <div class="pulse-fleet-tree-meta tabular-nums">
          <span class="pulse-node-kind">${escapeHtml(formatPhaseCompactLabel(tree.rootPhase))}</span>
          <span>${tree.activeNodeCount}/${tree.totalNodeCount} nodes</span>
          ${elapsedHtml}
          ${showConsumerCountdowns && tree.treeDeltaQuota5hPct !== null ? `<span>\u03945h ${escapeHtml(formatDeltaQuotaPct(tree.treeDeltaQuota5hPct))}</span>` : ""}
          ${typeof tree.shadowCostUsd === "number" && Number.isFinite(tree.shadowCostUsd) && tree.shadowCostUsd > 0 ? `<span>${escapeHtml(formatUsdPlain(tree.shadowCostUsd))}</span>` : ""}
        </div>
        <div class="pulse-fleet-tree-controls">
          <div class="pulse-fleet-mix-strip">${mixHtml}</div>
          <button
            type="button"
            class="pulse-btn-compact pulse-fleet-toggle-btn"
            data-action="toggle-tree"
            data-root-cid="${escapeHtml(tree.rootCascadeId)}"
            aria-expanded="${isExpanded ? "true" : "false"}"
          ><span class="pulse-btn-label">${isExpanded ? "\u25BE" : "\u25B8"} \u8282\u70B9 (${tree.nodes.length})</span></button>
        </div>
        ${drawerHtml}
      </article>
    </li>
  `;
  }
  function renderProjectGroupHtml(project, uiState, nowMs, snapshotReceivedAtMs, showConsumerCountdowns) {
    const displayProjectName = project.projectName?.trim() || "Workspace Unavailable";
    const isActiveWs = isProjectActiveWorkspace(
      project.workspaceUris,
      uiState.activeWorkspaceUris
    );
    const projectCostHtml = typeof project.shadowCostUsd === "number" && Number.isFinite(project.shadowCostUsd) && project.shadowCostUsd > 0 ? `<span class="pulse-pill pulse-cost-badge tabular-nums" data-slot="project-shadow-cost">${escapeHtml(formatUsdPlain(project.shadowCostUsd))}</span>` : "";
    const treesHtml = project.trees.length > 0 ? `<ul class="pulse-fleet-tree-list" role="list">${project.trees.map(
      (tree) => renderTreeCardHtml(
        tree,
        uiState.expandedTreeIds.has(tree.rootCascadeId),
        nowMs,
        snapshotReceivedAtMs,
        showConsumerCountdowns
      )
    ).join("")}</ul>` : '<p class="pulse-empty-note">\u6682\u65E0\u8FD1\u671F\u4F1A\u8BDD\u6811\u3002</p>';
    return `
    <article class="pulse-fleet-project-card" data-testid="fleet-project-card" data-project-key="${escapeHtml(project.projectKey)}">
      <div class="pulse-fleet-project-head">
        <div class="pulse-fleet-project-ident">
          <h3 class="pulse-project-title" title="${escapeHtml(displayProjectName)}">${escapeHtml(displayProjectName)}</h3>
          ${isActiveWs ? '<span class="pulse-pill pulse-tier-fast" data-tier="fast" data-testid="fleet-active-workspace-badge"><span class="pulse-btn-label">\u5F53\u524D\u5DE5\u4F5C\u533A</span></span>' : ""}
        </div>
        <div class="pulse-fleet-project-right">
          ${projectCostHtml}
          <span class="pulse-pill ${project.runningCount > 0 ? "pulse-tier-workhorse" : ""} tabular-nums" ${project.runningCount > 0 ? 'data-tier="workhorse"' : ""}>${project.runningCount} running</span>
        </div>
      </div>
      ${treesHtml}
    </article>
  `;
  }
  function renderBurnerRowHtml(entry, displayRank, showConsumerCountdowns, hasEstimatedPricing) {
    const burnerTier = sanitizeTier(entry.dominantTier);
    const consumedPct = Math.max(
      0,
      Number.isFinite(entry.consumed5hPct) ? entry.consumed5hPct : entry.delta5hPct
    );
    const canJump = UUID_RE.test(entry.rootCascadeId);
    const projectLabel = entry.projectName?.trim() || "Workspace Unavailable";
    const quotaText = showConsumerCountdowns ? formatDeltaQuotaPct(consumedPct) : "N/A";
    const shadowCostHtml = typeof entry.shadowCostUsd === "number" && Number.isFinite(entry.shadowCostUsd) ? `<span class="pulse-burner-cost">~${escapeHtml(formatUsdPlain(entry.shadowCostUsd))}${hasEstimatedPricing ? " est." : ""}</span>` : "";
    return `
    <li class="pulse-burner-row pulse-tier-${burnerTier}" data-tier="${burnerTier}" data-testid="fleet-burner-row" data-rank="${displayRank}" data-root-cid="${escapeHtml(entry.rootCascadeId)}">
      <div class="pulse-burner-top">
        <div class="pulse-burner-ident">
          <span class="pulse-burner-rank tabular-nums">#${displayRank}</span>
          <span class="pulse-phase-dot" data-phase="${entry.isRunning ? "streaming" : "idle"}" aria-hidden="true"></span>
          <span class="pulse-burner-title" title="${escapeHtml(entry.title)}">${escapeHtml(entry.title || entry.rootCascadeId)}</span>
        </div>
        ${canJump ? `<button type="button" class="pulse-btn-compact" data-action="jump-node" data-cid="${escapeHtml(entry.rootCascadeId)}" title="Focus ${escapeHtml(entry.title)}" aria-label="Focus ${escapeHtml(entry.title)}">\u2197</button>` : ""}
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
  function renderFleetQuotaBucketHtml(label, bucket) {
    if (!bucket) {
      return `
      <div class="pulse-quota-card">
        <div class="pulse-health-meta">
          <span>${escapeHtml(label)}</span>
          <span class="tabular-nums">\u2014</span>
        </div>
        <progress class="pulse-progress" data-level="normal" max="100" value="0" aria-label="${escapeHtml(label)}"></progress>
        <span class="pulse-empty-note">\u6682\u65E0\u914D\u989D\u6570\u636E</span>
      </div>
    `;
    }
    const level = bucket.isLowAlert || bucket.remainingPct < 15 ? "critical_85" : bucket.remainingPct < 40 ? "warn_70" : "normal";
    return `
    <div class="pulse-quota-card">
      <div class="pulse-health-meta">
        <span>${escapeHtml(label)}</span>
        <span class="tabular-nums ${bucket.isLowAlert ? "pulse-quota-alert" : ""}">${escapeHtml(formatPct(bucket.remainingPct, 1))}</span>
      </div>
      <progress class="pulse-progress" data-level="${level}" max="100" value="${clampProgressPct(bucket.remainingPct).toFixed(1)}" aria-label="${escapeHtml(label)}"></progress>
      <div class="pulse-health-meta tabular-nums">
        <span>${escapeHtml(bucket.bucketId)}</span>
        <span>Reset: ${escapeHtml(bucket.resetInLabel)}</span>
      </div>
    </div>
  `;
  }
  function renderFleetBillingStatusCardHtml(regime, snapshot) {
    const noticeText = regime.regime !== "consumer_metered" ? BILLING_NOTICE_TEXT[regime.regime] : regime.reason;
    const totals = computeFleetTotals(snapshot);
    const countBuckets = snapshot.quota.buckets.filter(
      (b) => typeof b.remainingAmount === "number" && Number.isFinite(b.remainingAmount)
    );
    const countRowsHtml = regime.regime === "count_metered_or_trial" ? countBuckets.length > 0 ? countBuckets.map(
      (b) => `<div class="pulse-health-meta tabular-nums"><span>${escapeHtml(b.displayName || b.bucketId)}</span><span>${escapeHtml(`${b.remainingAmount} remaining`)}</span></div>`
    ).join("") : `<div class="pulse-health-meta tabular-nums"><span>\u914D\u989D\u72B6\u6001</span><span>Quota info unavailable</span></div>` : "";
    return `
    <div class="pulse-quota-card pulse-billing-status-card" data-testid="billing-notice-banner" data-regime="${escapeHtml(regime.regime)}">
      <div class="pulse-billing-status-head">
        ${renderBillingBadgeHtml(regime.regime)}
        <strong>${escapeHtml(regime.label)}</strong>
      </div>
      <p class="pulse-billing-status-note">${escapeHtml(noticeText)}</p>
      ${countRowsHtml}
      <div class="pulse-health-meta tabular-nums">
        <span>\u96C6\u7FA4 Token \u603B\u91CF</span>
        <span>${escapeHtml(formatTokensCompact(totals.totalTokens))} tok</span>
      </div>
      ${totals.hasShadowCost ? `<div class="pulse-health-meta tabular-nums">
              <span>Shadow USD \u4F30\u7B97</span>
              <span>${escapeHtml(formatUsdPlain(totals.totalShadowCostUsd))}${snapshot.finOpsSummary?.hasEstimatedPricing ? " est." : ""}</span>
            </div>` : ""}
    </div>
  `;
  }
  function renderFleetFuelFooterHtml(snapshot) {
    const q = snapshot.quota;
    const billingRegime = q.billingRegime;
    if (billingRegime && !billingRegime.showConsumerCountdowns) {
      const totals = computeFleetTotals(snapshot);
      const badgeHtml = renderBillingBadgeHtml(billingRegime.regime);
      const is2027Active = snapshot.finOpsSummary?.cachePolicy === "2027-01-12";
      let line1Html = "";
      let line2Html = "";
      switch (billingRegime.regime) {
        case "byok_gemini_api":
          line1Html = `${badgeHtml}<span>API Key \xB7 \u603B\u8BA1 ${escapeHtml(formatUsdPlain(totals.totalShadowCostUsd))}</span>`;
          line2Html = `<span>Cache ${escapeHtml(formatPct(totals.cacheHitPct, 1))}</span><span>\xB7 \u26A0 \u65E0\u8BA1\u5212\u56DE\u9000</span>`;
          break;
        case "workspace_shared_team":
          line1Html = `${badgeHtml}<span>Gemini Teams Quota\uFF08\u5171\u4EAB\u914D\u989D\uFF09</span>`;
          line2Html = `<span>\u603B\u8BA1 ${escapeHtml(formatUsdPlain(totals.totalShadowCostUsd))} / ${escapeHtml(formatTokensCompact(totals.totalTokens))} tok</span>`;
          break;
        case "workspace_or_gcp_payg":
          line1Html = `${badgeHtml}<span>\u6309\u91CF\u8BA1\u8D39 \xB7 \u9884\u4F30 ${escapeHtml(formatUsdPlain(totals.totalShadowCostUsd))}</span>`;
          line2Html = `<span>Cache ${escapeHtml(formatPct(totals.cacheHitPct, 1))}${is2027Active ? " \xB7 2027 1.25x" : ""} \xB7 Projects: ${snapshot.projects.length}</span>`;
          break;
        case "count_metered_or_trial":
        default: {
          const trialLabel = findFirstRemainingAmountLabel(snapshot);
          line1Html = `${badgeHtml}<span>${escapeHtml(trialLabel)}</span>`;
          line2Html = `<span>\u6309 Token \u8FFD\u8E2A \xB7 ${escapeHtml(formatTokensCompact(totals.totalTokens))} tok</span>`;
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
    const g5Text = q.gemini5h ? `${formatPct(q.gemini5h.remainingPct, 1)} (${q.gemini5h.resetInLabel})` : "\u2014";
    const gwText = q.geminiWeekly ? formatPct(q.geminiWeekly.remainingPct, 1) : "\u2014";
    const tp5Text = q.thirdParty5h ? `${formatPct(q.thirdParty5h.remainingPct, 1)} (${q.thirdParty5h.resetInLabel})` : "\u2014";
    const g5Low = Boolean(q.gemini5h?.isLowAlert);
    return `
    <footer class="pulse-fuel-bar" data-testid="fleet-fuel-bar">
      <div class="pulse-fuel-lines tabular-nums">
        <div class="pulse-fuel-line">
          <span class="${g5Low ? "pulse-quota-alert" : ""}">Gemini 5h: ${escapeHtml(g5Text)}</span>
          <span>\xB7 Weekly: ${escapeHtml(gwText)}</span>
        </div>
        <div class="pulse-fuel-line">
          <span>3P 5h: ${escapeHtml(tp5Text)}</span>
          <span>\xB7 Projects: ${snapshot.projects.length}</span>
        </div>
      </div>
    </footer>
  `;
  }
  function createFleetView(root, bindings) {
    root.innerHTML = `
    <div class="pulse-fleet-shell" data-testid="fleet-shell">
      <div class="pulse-fleet-scroll" data-testid="fleet-scroll">
        <div class="pulse-fleet-grid" data-testid="fleet-grid"></div>
      </div>
      <div data-slot="fleet-fuel"></div>
    </div>
  `;
    const scrollEl = root.querySelector(".pulse-fleet-scroll");
    const gridEl = root.querySelector(".pulse-fleet-grid");
    const fuelSlot = root.querySelector('[data-slot="fleet-fuel"]');
    const viewSwitcherHtml = bindings.onSwitchView ? renderFleetViewSwitcherHtml(bindings.activeView ?? "fleet") : "";
    const onRootClick = (ev) => {
      const actionEl = ev.target?.closest("[data-action]");
      if (!actionEl) {
        return;
      }
      const action = actionEl.getAttribute("data-action");
      if (action === "toggle-tree") {
        const rootCid = actionEl.getAttribute("data-root-cid");
        if (rootCid) {
          bindings.onToggleTree(rootCid);
        }
        return;
      }
      if (action === "jump-node") {
        const cid = actionEl.getAttribute("data-cid");
        if (cid) {
          bindings.onJumpConversation(cid);
        }
        return;
      }
      if (action === "set-fleet-burner-sort") {
        const sort = actionEl.getAttribute("data-sort");
        if (sort === "quota" || sort === "usd") {
          bindings.onSetBurnerSortMode?.(sort);
        }
        return;
      }
      if (action === "switch-view") {
        const targetView = actionEl.getAttribute("data-view-target");
        if (targetView === "hud" || targetView === "fleet") {
          bindings.onSwitchView?.(targetView);
        }
      }
    };
    root.addEventListener("click", onRootClick);
    return {
      render(snapshot, uiState, snapshotReceivedAtMs) {
        if (!snapshot) {
          gridEl.innerHTML = `
          <section class="pulse-hero pulse-fleet-headline" data-testid="fleet-headline">
            <h1 class="pulse-fleet-h1">Pulse Fleet</h1>
            <p class="pulse-empty-note">${uiState.isLoading ? "\u6B63\u5728\u52A0\u8F7D\u8DE8\u9879\u76EE\u7B97\u529B\u96F7\u8FBE\u2026" : "\u6682\u65E0\u53EF\u7528\u96C6\u7FA4\u9065\u6D4B\u6570\u636E\u3002"}</p>
          </section>
        `;
          fuelSlot.innerHTML = "";
          return;
        }
        const prevScrollTop = scrollEl.scrollTop ?? 0;
        const nowMs = Date.now();
        const billingRegime = snapshot.quota.billingRegime;
        const showConsumerCountdowns = shouldShowConsumerCountdowns(snapshot);
        const effectiveBurnerSort = uiState.burnerSortMode ?? (showConsumerCountdowns ? "quota" : "usd");
        const hasEstimatedPricing = Boolean(snapshot.finOpsSummary?.hasEstimatedPricing);
        const burnerSource = effectiveBurnerSort === "usd" ? snapshot.topCostBurners ?? snapshot.topQuotaBurners : snapshot.topQuotaBurners;
        const topBurners = burnerSource.slice(0, 5);
        const statusToastHtml = uiState.statusMessage ? `<p class="pulse-empty-note" role="status">${escapeHtml(uiState.statusMessage)}</p>` : "";
        const projectsHtml = snapshot.projects.length > 0 ? snapshot.projects.map(
          (proj) => renderProjectGroupHtml(
            proj,
            uiState,
            nowMs,
            snapshotReceivedAtMs,
            showConsumerCountdowns
          )
        ).join("") : '<div class="pulse-quota-card" data-testid="fleet-empty"><p class="pulse-empty-note">\u5F53\u524D\u6682\u65E0\u6D3B\u8DC3\u6216\u8FD1\u671F Cascade \u4F1A\u8BDD\u6811\u3002</p></div>';
        const burnersEmptyText = showConsumerCountdowns ? "5 \u5C0F\u65F6\u7A97\u53E3\u5185\u6682\u65E0\u663E\u8457\u914D\u989D\u6D88\u8017\u8BB0\u5F55" : "\u5F53\u524D\u7A97\u53E3\u6682\u65E0\u663E\u8457\u6D88\u8017\u8BB0\u5F55";
        const burnersHtml = topBurners.length > 0 ? `<ol class="pulse-burner-list" data-testid="fleet-burner-list">${topBurners.map(
          (entry, idx) => renderBurnerRowHtml(entry, idx + 1, showConsumerCountdowns, hasEstimatedPricing)
        ).join("")}</ol>${hasEstimatedPricing ? '<p class="pulse-empty-note pulse-finops-footnote">* Claude / 3P \u6309\u516C\u5F00\u5217\u8868\u4EF7\u4F30\u7B97\uFF0C\u975E\u5B9E\u9645\u8D26\u5355</p>' : ""}` : `<div class="pulse-quota-card" data-testid="fleet-burners-empty"><p class="pulse-empty-note">${escapeHtml(burnersEmptyText)}</p></div>`;
        const globalQuotaBodyHtml = showConsumerCountdowns ? `
          <div class="pulse-fleet-quota-grid">
            ${renderFleetQuotaBucketHtml("Gemini 5h", snapshot.quota.gemini5h)}
            ${renderFleetQuotaBucketHtml("Gemini Weekly", snapshot.quota.geminiWeekly)}
            ${renderFleetQuotaBucketHtml("Claude / 3P 5h", snapshot.quota.thirdParty5h)}
            ${renderFleetQuotaBucketHtml("Claude / 3P Weekly", snapshot.quota.thirdPartyWeekly)}
          </div>
        ` : renderFleetBillingStatusCardHtml(billingRegime, snapshot);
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
                <button type="button" class="pulse-btn-compact" data-action="set-fleet-burner-sort" data-sort="quota" aria-pressed="${effectiveBurnerSort === "quota" ? "true" : "false"}"><span class="pulse-btn-label">\u0394Quota%</span></button>
                <button type="button" class="pulse-btn-compact" data-action="set-fleet-burner-sort" data-sort="usd" aria-pressed="${effectiveBurnerSort === "usd" ? "true" : "false"}"><span class="pulse-btn-label">Shadow USD</span></button>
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
        const timerNodes = root.querySelectorAll('[data-live-timer="true"]');
        for (const el of timerNodes) {
          if (el.getAttribute("data-running") !== "true") {
            continue;
          }
          const serverMs = Number(el.getAttribute("data-server-elapsed-ms") ?? "0");
          const nextText = formatDurationCompact(
            computeLiveElapsedMs(serverMs, snapshotReceivedAtMs, nowMs)
          );
          if (el.textContent !== nextText) {
            el.textContent = nextText;
          }
        }
      },
      showLoading(message = "\u6B63\u5728\u52A0\u8F7D Pulse Fleet \u9065\u6D4B\u4FA7\u8F66\u2026") {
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
        root.removeEventListener("click", onRootClick);
      }
    };
  }

  // src/core/finops-calculator.ts
  var CACHE_POLICY_2027_EFFECTIVE_MS = Date.parse("2027-01-12T00:00:00Z");

  // src/core/model-catalog.ts
  var ARGON_DEPRECATION_INFO = {
    deprecated: true,
    sunsetDate: "2026-12-15",
    redirectTo: "gemini-4-carbon",
    note: "Deprecated 2026-12-15; legacy API calls redirect to gemini-4-carbon and bill at Carbon ($4.00/$20.00 per 1M tokens)."
  };
  var BUILTIN_ALIASES = {
    MODEL_PLACEHOLDER_M532: {
      modelEnum: "MODEL_PLACEHOLDER_M532",
      modelId: "gemini-4-neon-high",
      label: "Gemini Neon (High)",
      family: "gemini",
      effortTier: "high",
      tier: "apex",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M533: {
      modelEnum: "MODEL_PLACEHOLDER_M533",
      modelId: "gemini-4-neon-medium",
      label: "Gemini Neon (Medium)",
      family: "gemini",
      effortTier: "medium",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M534: {
      modelEnum: "MODEL_PLACEHOLDER_M534",
      modelId: "gemini-4-neon-low",
      label: "Gemini Neon (Low)",
      family: "gemini",
      effortTier: "low",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M535: {
      modelEnum: "MODEL_PLACEHOLDER_M535",
      modelId: "gemini-4-neon-xhigh",
      label: "Gemini Neon (XHigh)",
      family: "gemini",
      effortTier: "xhigh",
      tier: "apex",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M537: {
      modelEnum: "MODEL_PLACEHOLDER_M537",
      modelId: "gemini-pro-orchestrator-neon",
      label: "Orchestrator (Neon)",
      family: "auto",
      effortTier: "auto",
      tier: "orchestrator",
      isOrchestrator: true
    },
    MODEL_PLACEHOLDER_M556: {
      modelEnum: "MODEL_PLACEHOLDER_M556",
      modelId: "gemini-helium-high",
      label: "Gemini Helium (High)",
      family: "gemini",
      effortTier: "high",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M557: {
      modelEnum: "MODEL_PLACEHOLDER_M557",
      modelId: "gemini-helium-medium",
      label: "Gemini Helium (Medium)",
      family: "gemini",
      effortTier: "medium",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M558: {
      modelEnum: "MODEL_PLACEHOLDER_M558",
      modelId: "gemini-helium-low",
      label: "Gemini Helium (Low)",
      family: "gemini",
      effortTier: "low",
      tier: "fast",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M559: {
      modelEnum: "MODEL_PLACEHOLDER_M559",
      modelId: "gemini-helium-xhigh",
      label: "Gemini Helium (XHigh)",
      family: "gemini",
      effortTier: "xhigh",
      tier: "apex",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M525: {
      modelEnum: "MODEL_PLACEHOLDER_M525",
      modelId: "gemini-4-hydrogen-high",
      label: "Gemini Hydrogen (High)",
      family: "gemini",
      effortTier: "high",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M526: {
      modelEnum: "MODEL_PLACEHOLDER_M526",
      modelId: "gemini-4-hydrogen-medium",
      label: "Gemini Hydrogen (Medium)",
      family: "gemini",
      effortTier: "medium",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M527: {
      modelEnum: "MODEL_PLACEHOLDER_M527",
      modelId: "gemini-4-hydrogen-low",
      label: "Gemini Hydrogen (Low)",
      family: "gemini",
      effortTier: "low",
      tier: "fast",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M528: {
      modelEnum: "MODEL_PLACEHOLDER_M528",
      modelId: "gemini-4-hydrogen-xhigh",
      label: "Gemini Hydrogen (XHigh)",
      family: "gemini",
      effortTier: "xhigh",
      tier: "apex",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M427: {
      modelEnum: "MODEL_PLACEHOLDER_M427",
      modelId: "gemini-4-carbon-high",
      label: "Gemini 4 Carbon (High)",
      family: "gemini",
      effortTier: "high",
      tier: "apex",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M437: {
      modelEnum: "MODEL_PLACEHOLDER_M437",
      modelId: "gemini-4-carbon-medium",
      label: "Gemini Carbon (Medium)",
      family: "gemini",
      effortTier: "medium",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M438: {
      modelEnum: "MODEL_PLACEHOLDER_M438",
      modelId: "gemini-4-carbon-low",
      label: "Gemini Carbon (Low)",
      family: "gemini",
      effortTier: "low",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M400: {
      modelEnum: "MODEL_PLACEHOLDER_M400",
      modelId: "claude-opus-5-5-low",
      label: "Claude Opus 5.5 (Low)",
      family: "claude",
      effortTier: "low",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M401: {
      modelEnum: "MODEL_PLACEHOLDER_M401",
      modelId: "claude-opus-5-5-medium",
      label: "Claude Opus 5.5 (Medium)",
      family: "claude",
      effortTier: "medium",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M402: {
      modelEnum: "MODEL_PLACEHOLDER_M402",
      modelId: "claude-opus-5-5-high",
      label: "Claude Opus 5.5 (High)",
      family: "claude",
      effortTier: "high",
      tier: "apex",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M403: {
      modelEnum: "MODEL_PLACEHOLDER_M403",
      modelId: "claude-sonnet-5-5-low",
      label: "Claude Sonnet 5.5 (Low)",
      family: "claude",
      effortTier: "low",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M404: {
      modelEnum: "MODEL_PLACEHOLDER_M404",
      modelId: "claude-sonnet-5-5-medium",
      label: "Claude Sonnet 5.5 (Medium)",
      family: "claude",
      effortTier: "medium",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M405: {
      modelEnum: "MODEL_PLACEHOLDER_M405",
      modelId: "claude-sonnet-5-5-high",
      label: "Claude Sonnet 5.5 (High)",
      family: "claude",
      effortTier: "high",
      tier: "workhorse",
      isOrchestrator: false
    },
    MODEL_PLACEHOLDER_M418: {
      modelEnum: "MODEL_PLACEHOLDER_M418",
      modelId: "gemini-4-argon-medium",
      label: "Gemini 4 Argon (Medium)",
      family: "gemini",
      effortTier: "medium",
      tier: "apex",
      isOrchestrator: false,
      deprecationInfo: { ...ARGON_DEPRECATION_INFO }
    },
    MODEL_PLACEHOLDER_M667: {
      modelEnum: "MODEL_PLACEHOLDER_M667",
      modelId: "gemini-pro-orchestrator",
      label: "Orchestrator (Carbon)",
      family: "auto",
      effortTier: "auto",
      tier: "orchestrator",
      isOrchestrator: true
    },
    MODEL_PLACEHOLDER_M669: {
      modelEnum: "MODEL_PLACEHOLDER_M669",
      modelId: "gemini-plan-execute-orchestrator",
      label: "Orchestrator (Plan-Execute)",
      family: "auto",
      effortTier: "auto",
      tier: "orchestrator",
      isOrchestrator: true
    },
    MODEL_PLACEHOLDER_M681: {
      modelEnum: "MODEL_PLACEHOLDER_M681",
      modelId: "gemini-argon-orchestrator",
      label: "Orchestrator (Argon)",
      family: "auto",
      effortTier: "auto",
      tier: "orchestrator",
      isOrchestrator: true,
      deprecationInfo: { ...ARGON_DEPRECATION_INFO }
    },
    MODEL_PLACEHOLDER_M322: {
      modelEnum: "MODEL_PLACEHOLDER_M322",
      modelId: "gemini-flash",
      label: "Gemini Flash",
      family: "gemini",
      effortTier: "flash",
      tier: "fast",
      isOrchestrator: false
    },
    inherit: {
      modelEnum: "inherit",
      modelId: "inherit",
      label: "Inherit Parent",
      family: "auto",
      effortTier: "auto",
      tier: "orchestrator",
      isOrchestrator: true
    },
    auto: {
      modelEnum: "auto",
      modelId: "auto",
      label: "Auto",
      family: "auto",
      effortTier: "auto",
      tier: "orchestrator",
      isOrchestrator: true
    },
    pro: {
      modelEnum: "pro",
      modelId: "gemini-pro",
      label: "Gemini Pro (Auto)",
      family: "gemini",
      effortTier: "auto",
      tier: "workhorse",
      isOrchestrator: false
    },
    flash: {
      modelEnum: "flash",
      modelId: "gemini-flash",
      label: "Gemini Flash",
      family: "gemini",
      effortTier: "flash",
      tier: "fast",
      isOrchestrator: false
    },
    flash_lite: {
      modelEnum: "flash_lite",
      modelId: "gemini-flash-lite",
      label: "Gemini Flash Lite",
      family: "gemini",
      effortTier: "flash",
      tier: "fast",
      isOrchestrator: false
    }
  };

  // src/core/timeline-builder.ts
  var OVERTHINKING_RATIO_THRESHOLD_PCT = 75;
  var OVERTHINKING_SHORT_RESPONSE_MAX_TOKENS = 500;
  function isOverthinkingTurn(turn) {
    return turn.outputTokens > 0 && turn.thinkingRatioPct >= OVERTHINKING_RATIO_THRESHOLD_PCT && (turn.responseOutputTokens <= OVERTHINKING_SHORT_RESPONSE_MAX_TOKENS || turn.tier === "apex");
  }

  // src/ui/hud-view.ts
  var MAX_DIAGNOSTIC_TEXT_CHARS = 580;
  function isAbnormalNode(node) {
    return node.phase === "ERROR_OR_QUOTA" || node.routingStatus === "mismatch_or_fallback" || node.retryCount > 0 || node.contextWindow.level === "critical_85";
  }
  function formatQuotaDiagnosticClause(snapshot) {
    const regime = snapshot.quota.billingRegime;
    if (regime && !regime.showConsumerCountdowns) {
      return `\u8BA1\u8D39=${regime.label || regime.regime}`;
    }
    if (snapshot.quota.gemini5h && Number.isFinite(snapshot.quota.gemini5h.remainingPct)) {
      return `5h\u4F59\u91CF=${snapshot.quota.gemini5h.remainingPct.toFixed(1)}%`;
    }
    return "5h\u4F59\u91CF=\u2014";
  }
  function clipDiagnosticText(text) {
    return text.length > MAX_DIAGNOSTIC_TEXT_CHARS ? text.slice(0, MAX_DIAGNOSTIC_TEXT_CHARS) : text;
  }
  function formatNodeDiagnosticText(node, snapshot) {
    const label = node.role || node.title || node.cascadeId.slice(0, 8);
    const cidShort = node.cascadeId.slice(0, 8);
    const req = node.requestedModel.displayName || node.requestedModel.raw || "unknown";
    const served = node.servedModel.displayName || node.servedModel.responseModel || "unknown";
    const ctxPct = node.contextWindow.maxContextTokens > 0 ? Math.round(node.contextWindow.pct) : 0;
    const cachePct = Math.round(node.cacheHitPct);
    const quotaClause = formatQuotaDiagnosticClause(snapshot);
    return clipDiagnosticText(
      `Model Pulse \u8BCA\u65AD \xB7 ${label} (${cidShort}) \xB7 \u9636\u6BB5=${node.phase} \xB7 \u8BF7\u6C42=${req} -> \u5B9E\u8FD4=${served} (${node.routingStatus}) \xB7 \u91CD\u8BD5=${node.retryCount} \xB7 CTX=${ctxPct}% \xB7 Cache=${cachePct}% \xB7 ${quotaClause}`
    );
  }
  function formatTurnDiagnosticText(turn, snapshot) {
    const label = turn.role || turn.cascadeTitle || `Turn #${turn.turnIndex}`;
    const cidShort = (turn.cascadeId || "").slice(0, 8) || "turn";
    const phase = turn.turnFinOps?.isStrictApexOverthinking ? "OVERTHINKING_80" : "OVERTHINKING";
    const req = turn.requestedLabel || "unknown";
    const served = turn.servedModelDisplayName || turn.responseModel || "unknown";
    const routing = turn.transitionKind && turn.transitionKind !== "none" ? turn.transitionKind : turn.routingChangedFromPrevTurn ? "routed" : "matched";
    const ctxPct = turn.contextMaxTokens > 0 ? Math.round(turn.contextPct) : 0;
    const cachePct = Math.round(turn.cacheHitPct);
    const quotaClause = formatQuotaDiagnosticClause(snapshot);
    return clipDiagnosticText(
      `Model Pulse \u8BCA\u65AD \xB7 ${label} (${cidShort}) \xB7 \u9636\u6BB5=${phase} \xB7 \u8BF7\u6C42=${req} -> \u5B9E\u8FD4=${served} (${routing}) \xB7 \u91CD\u8BD5=${turn.retryCount} \xB7 CTX=${ctxPct}% \xB7 Cache=${cachePct}% \xB7 ${quotaClause}`
    );
  }
  function renderViewSwitcherHtml(activeView) {
    return `<div class="pulse-view-switcher" role="group" aria-label="View switch" data-testid="view-switcher"><button type="button" class="pulse-view-switcher-btn" data-action="switch-view" data-view-target="hud" aria-pressed="${activeView === "hud" ? "true" : "false"}">HUD</button><button type="button" class="pulse-view-switcher-btn" data-action="switch-view" data-view-target="fleet" aria-pressed="${activeView === "fleet" ? "true" : "false"}">Fleet</button></div>`;
  }
  var UUID_RE2 = /^[0-9a-f-]{36}$/i;
  var TAB_ORDER = ["overview", "timeline", "quota"];
  var ACTIVE_PHASES = /* @__PURE__ */ new Set([
    "PRE_FLIGHT",
    "THINKING",
    "STREAMING",
    "TOOL_RUNNING",
    "BLOCKED_APPROVAL"
  ]);
  var PHASE_PRIORITY = {
    BLOCKED_APPROVAL: 0,
    ERROR_OR_QUOTA: 1,
    TOOL_RUNNING: 2,
    STREAMING: 3,
    THINKING: 4,
    PRE_FLIGHT: 5,
    IDLE: 6
  };
  var VALID_TIERS2 = /* @__PURE__ */ new Set(["apex", "workhorse", "fast", "orchestrator", "alert"]);
  var BILLING_BADGE_LABELS2 = {
    consumer_metered: "Consumer",
    byok_gemini_api: "BYOK",
    workspace_shared_team: "Teams",
    workspace_or_gcp_payg: "PAYG",
    count_metered_or_trial: "Trial"
  };
  var BILLING_NOTICE_CLAUSES = {
    byok_gemini_api: [
      "\u76F4\u63A5\u6309 API Key \u8BA1\u8D39",
      "\u4E0D\u6263\u51CF\u8BA1\u5212\u914D\u989D",
      "\u65E0\u81EA\u52A8\u56DE\u9000\u81F3\u8BA1\u5212\u914D\u989D",
      "\u7B2C\u4E09\u65B9 Claude \u4E0D\u53EF\u7528"
    ],
    workspace_shared_team: ["Google Workspace \u5171\u4EAB\u914D\u989D\u6C60\uFF08\u65E0\u6EDA\u52A8\u91CD\u7F6E\u5012\u8BA1\u65F6\uFF09"],
    workspace_or_gcp_payg: ["PAYG / Vertex \u6309 Token \u5B9E\u8017\u8BA1\u8D39\uFF08\u4F30\u7B97 Shadow USD\uFF0C\u975E\u8D26\u5355\uFF09"],
    count_metered_or_trial: ["\u8BA1\u6570\u578B/\u8BD5\u7528\u914D\u989D \u2014 \u6309\u5269\u4F59\u6B21\u6570\u72EC\u7ACB\u8FFD\u8E2A\uFF0C\u4E0D\u89C6\u4F5C\u914D\u989D\u8017\u5C3D"]
  };
  function renderBillingNoticeHtml(regime) {
    const clauses = regime.regime !== "consumer_metered" ? BILLING_NOTICE_CLAUSES[regime.regime] : [regime.reason];
    if (clauses.length === 1) {
      return `<p class="pulse-billing-status-note">${escapeHtml(clauses[0])}</p>`;
    }
    return `<ul class="pulse-billing-clause-list" role="list">${clauses.map((clause) => `<li class="pulse-billing-clause">${escapeHtml(clause)}</li>`).join("")}</ul>`;
  }
  function sanitizeTier2(tier) {
    return tier && VALID_TIERS2.has(tier) ? tier : "workhorse";
  }
  function formatUsdPlain2(value) {
    const safe = Number.isFinite(value) ? Math.abs(value) : 0;
    return `$${safe.toFixed(2)}`;
  }
  function formatUsdSigned(value) {
    if (!Number.isFinite(value) || Math.abs(value) < 5e-3) {
      return "$0.00";
    }
    return value < 0 ? `-$${Math.abs(value).toFixed(2)}` : `$${value.toFixed(2)}`;
  }
  function renderBillingBadgeHtml2(regime) {
    const shortLabel = BILLING_BADGE_LABELS2[regime] ?? "Plan";
    return `<span class="pulse-billing-badge" data-regime="${escapeHtml(regime)}">${escapeHtml(shortLabel)}</span>`;
  }
  function shouldShowConsumerCountdowns2(snapshot) {
    return snapshot.quota.billingRegime ? snapshot.quota.billingRegime.showConsumerCountdowns : true;
  }
  function computeTreeTokensTotal(nodes) {
    let total = 0;
    for (const node of nodes) {
      total += (Number.isFinite(node.tokens.inputTokens) ? node.tokens.inputTokens : 0) + (Number.isFinite(node.tokens.cacheReadTokens) ? node.tokens.cacheReadTokens : 0) + (Number.isFinite(node.tokens.outputTokens) ? node.tokens.outputTokens : 0);
    }
    return total;
  }
  function computeHudCacheHitPct(snapshot) {
    if (snapshot.activeNode && Number.isFinite(snapshot.activeNode.cacheHitPct)) {
      return snapshot.activeNode.cacheHitPct;
    }
    let inputTokens = 0;
    let cacheReadTokens = 0;
    for (const node of snapshot.treeNodes) {
      inputTokens += Number.isFinite(node.tokens.inputTokens) ? node.tokens.inputTokens : 0;
      cacheReadTokens += Number.isFinite(node.tokens.cacheReadTokens) ? node.tokens.cacheReadTokens : 0;
    }
    return computeCacheHitPct(inputTokens, cacheReadTokens);
  }
  function findFirstRemainingAmountLabel2(snapshot) {
    for (const bucket of snapshot.quota.buckets) {
      if (typeof bucket.remainingAmount === "number" && Number.isFinite(bucket.remainingAmount)) {
        return `${bucket.remainingAmount} remaining`;
      }
    }
    const regimeLabel = snapshot.quota.billingRegime?.label?.trim();
    if (regimeLabel && /remaining|unavailable/i.test(regimeLabel)) {
      return regimeLabel;
    }
    return "Quota info unavailable";
  }
  function aggregateHudTurnFinOps(snapshot, turns) {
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
      if (f.cacheBustKind === "ttl_cold_rewrite") {
        ttlColdRewriteCount += 1;
      } else if (f.cacheBustKind === "prefix_mutation_bust") {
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
      if (f.cachePolicyApplied === "2027-01-12") {
        has2027Turn = true;
      }
      if (turn.orchestratorRole === "planner") {
        plannerShadowCostUsd += shadow;
        hasSplitFinOps = true;
      } else if (turn.orchestratorRole === "executor") {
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
      hasSplitFinOps
    };
  }
  function mapPhaseToDotAttr2(phase) {
    switch (phase) {
      case "PRE_FLIGHT":
        return "pre_flight";
      case "THINKING":
        return "thinking";
      case "STREAMING":
        return "streaming";
      case "TOOL_RUNNING":
        return "scanning";
      case "BLOCKED_APPROVAL":
        return "waiting";
      case "ERROR_OR_QUOTA":
        return "error";
      case "IDLE":
      default:
        return "idle";
    }
  }
  function formatEffortTag(effort) {
    switch (effort) {
      case "xhigh":
        return "XHIGH";
      case "high":
        return "HIGH";
      case "medium":
        return "MEDIUM";
      case "low":
        return "LOW";
      case "minimal":
        return "MINIMAL";
      case "flash":
        return "FLASH";
      case "auto":
        return "AUTO";
      case "unknown":
      default:
        return "MODEL";
    }
  }
  function getDeprecationInfo(item, ...modelHints) {
    const rec = item && typeof item === "object" ? item : null;
    const dep = rec?.deprecationInfo ?? rec?.servedModel?.deprecationInfo;
    if (dep?.deprecated === true) {
      const sunsetDate = dep.sunsetDate || "2026-12-15";
      const redirectTo = dep.redirectTo || "gemini-4-carbon";
      return {
        sunsetDate,
        redirectTo,
        note: dep.note || `Deprecated ${sunsetDate} \u2192 redirects to ${redirectTo} ($4/$20)`
      };
    }
    const combined = modelHints.filter(Boolean).join(" ");
    if (/gemini-4-argon|gemini-argon-orchestrator|\bMODEL_PLACEHOLDER_M418\b|\bMODEL_PLACEHOLDER_M681\b/i.test(combined)) {
      return {
        sunsetDate: "2026-12-15",
        redirectTo: "gemini-4-carbon",
        note: "Deprecated 2026-12-15 \u2192 redirects to gemini-4-carbon ($4/$20)"
      };
    }
    return null;
  }
  function renderDeprecationBadgeHtml(dep) {
    if (!dep) {
      return "";
    }
    return `<span class="pulse-pill pulse-tier-orchestrator pulse-deprecation-badge" data-tier="orchestrator" data-testid="deprecation-badge" title="${escapeHtml(dep.note)}"><span class="pulse-btn-label">\u26A0 Argon Sunset</span></span>`;
  }
  function isMinimalEffortTurn(turn) {
    const maybeEffort = turn.effortTier;
    if (maybeEffort === "minimal") {
      return true;
    }
    return /\bminimal\b/i.test(
      `${turn.requestedLabel || ""} ${turn.servedModelDisplayName || ""} ${turn.responseModel || ""}`
    );
  }
  function clampProgressPct2(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return 0;
    }
    return Math.max(0, Math.min(100, value));
  }
  function computeLivePhaseElapsed(serverElapsedMs, snapshotReceivedAtMs, nowMs) {
    const base = Number.isFinite(serverElapsedMs) && serverElapsedMs >= 0 ? serverElapsedMs : 0;
    const delta = Math.max(0, nowMs - snapshotReceivedAtMs);
    return base + delta;
  }
  function formatIdleAgeText(lastModifiedIso, nowMs) {
    if (!lastModifiedIso) {
      return "\u4E0A\u8F6E\u5DF2\u7ED3\u675F";
    }
    const ts = Date.parse(lastModifiedIso);
    if (!Number.isFinite(ts)) {
      return "\u4E0A\u8F6E\u5DF2\u7ED3\u675F";
    }
    const ageMs = Math.max(0, nowMs - ts);
    return `\u4E0A\u8F6E\u5B8C\u6210\u4E8E ${formatDurationCompact(ageMs)} \u524D`;
  }
  function formatHeroPhaseText(node, nowMs, snapshotReceivedAtMs) {
    const liveMs = computeLivePhaseElapsed(node.phaseElapsedMs, snapshotReceivedAtMs, nowMs);
    const timerAttrs = `data-live-timer="true" data-phase="${escapeHtml(node.phase)}" data-server-elapsed-ms="${Math.max(0, Math.round(node.phaseElapsedMs))}"`;
    switch (node.phase) {
      case "PRE_FLIGHT":
        return {
          labelHtml: '<span class="pulse-hero-phase-label">Pre-flight</span>',
          timerHtml: `<span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`
        };
      case "THINKING":
        return {
          labelHtml: '<span class="pulse-hero-phase-label">Thinking</span>',
          timerHtml: `<span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`
        };
      case "STREAMING": {
        const rateText = node.streamingTokPerSec !== null && Number.isFinite(node.streamingTokPerSec) ? ` \xB7 ${Math.round(node.streamingTokPerSec)} tok/s` : "";
        return {
          labelHtml: `<span class="pulse-hero-phase-label">Streaming${escapeHtml(rateText)}</span>`,
          timerHtml: `<span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`
        };
      }
      case "TOOL_RUNNING": {
        const toolName = node.lastTool?.name ? node.lastTool.name : "tool";
        return {
          labelHtml: `<span class="pulse-hero-phase-label">Tool: ${escapeHtml(toolName)}</span>`,
          timerHtml: `<span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`
        };
      }
      case "BLOCKED_APPROVAL":
        return {
          labelHtml: '<span class="pulse-hero-phase-label">\u7B49\u5F85\u5BA1\u6279</span>',
          timerHtml: `<span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`
        };
      case "ERROR_OR_QUOTA":
        return {
          labelHtml: '<span class="pulse-hero-phase-label">Error / Quota</span>',
          timerHtml: '<span class="pulse-live-timer tabular-nums">\u26A0</span>'
        };
      case "IDLE":
      default: {
        const lastMs = Date.parse(node.lastModifiedTime);
        const lastAttr = Number.isFinite(lastMs) ? `data-last-modified-ms="${lastMs}"` : "";
        return {
          labelHtml: '<span class="pulse-hero-phase-label">Idle</span>',
          timerHtml: `<span class="pulse-live-timer tabular-nums" data-idle-age="true" ${lastAttr}>${escapeHtml(formatIdleAgeText(node.lastModifiedTime, nowMs))}</span>`
        };
      }
    }
  }
  function formatCompactRelayLabel(fullLabel) {
    return fullLabel.replace(/^(?:Gemini|Claude|Google)\s+/i, "").replace(/\(\s*XHigh\s*\)/gi, "(XH)").replace(/\(\s*High\s*\)/gi, "(H)").replace(/\(\s*Medium\s*\)/gi, "(M)").replace(/\(\s*Low\s*\)/gi, "(L)").replace(/\(\s*Minimal\s*\)/gi, "(Min)").replace(/\(\s*Flash\s*\)/gi, "(F)").trim();
  }
  function renderHeroHtml(snapshot, uiState, nowMs, snapshotReceivedAtMs) {
    const activeNode = snapshot.activeNode;
    if (!activeNode) {
      const fallbackNote = snapshot.hostConnected ? "\u7B49\u5F85\u4F1A\u8BDD\u6D3B\u52A8" : "Language Server \u672A\u8FDE\u63A5";
      return `
      <section class="pulse-hero pulse-hud-hero" data-testid="hud-hero">
        <div class="pulse-hero-phase-row">
          <div class="pulse-hero-phase-left">
            <span class="pulse-phase-dot" data-phase="idle"></span>
            <span class="pulse-hero-phase-label">Idle \xB7 \u672A\u68C0\u6D4B\u5230\u6D3B\u8DC3\u4F1A\u8BDD</span>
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
    const parentCid = activeNode.parentCascadeId && UUID_RE2.test(activeNode.parentCascadeId) ? activeNode.parentCascadeId : snapshot.breadcrumb.length > 1 && UUID_RE2.test(snapshot.breadcrumb[0].cascadeId) ? snapshot.breadcrumb[0].cascadeId : null;
    const showBreadcrumb = Boolean(activeNode.parentCascadeId || snapshot.breadcrumb.length > 1);
    const breadcrumbText = snapshot.breadcrumb.length > 0 ? snapshot.breadcrumb.map((item) => item.role || item.title).filter(Boolean).join(" \u203A ") : `${activeNode.role ?? activeNode.title}`;
    const phaseParts = formatHeroPhaseText(activeNode, nowMs, snapshotReceivedAtMs);
    const showRouteArrow = activeNode.routingStatus === "routed" || activeNode.routingStatus === "mismatch_or_fallback" || activeNode.requestedModel.displayName && activeNode.requestedModel.displayName !== activeNode.servedModel.displayName;
    const nameplateText = showRouteArrow ? `${activeNode.requestedModel.displayName} \u2794 ${activeNode.servedModel.displayName}` : activeNode.servedModel.displayName;
    const heroTier = sanitizeTier2(activeNode.servedModel.tier);
    const effortBadgeTier = activeNode.servedModel.effortTier === "minimal" ? "fast" : heroTier;
    const heroDeprecation = getDeprecationInfo(
      activeNode,
      activeNode.servedModel.responseModel,
      activeNode.servedModel.modelEnum,
      activeNode.requestedModel.raw,
      activeNode.requestedModel.modelId
    );
    const heroDeprecationBadgeHtml = renderDeprecationBadgeHtml(heroDeprecation);
    const rightAlertHtml = activeNode.retryCount > 0 ? `<span class="pulse-pill pulse-tier-alert" data-tier="alert">\u26A0 Retried \xD7${activeNode.retryCount}</span>` : activeNode.routingStatus === "mismatch_or_fallback" ? `<span class="pulse-pill pulse-tier-alert" data-tier="alert">\u26A0 Fallback \u2794 ${escapeHtml(activeNode.servedModel.displayName)}</span>` : activeNode.routingStatus === "matched" ? `<span class="pulse-hero-model-id" title="${escapeHtml(activeNode.servedModel.responseModel)}">\u2713 ${escapeHtml(activeNode.servedModel.responseModel)}</span>` : `<span class="pulse-hero-model-id" title="${escapeHtml(activeNode.servedModel.responseModel)}">${escapeHtml(activeNode.servedModel.responseModel)}</span>`;
    const meta = activeNode.orchestratorMeta;
    const split = uiState.timelineSnapshot?.orchestratorSplit;
    const isOrchestratorRole = meta?.orchestratorRole === "planner" || meta?.orchestratorRole === "executor";
    const hasMetaPair = Boolean(meta?.plannerModelLabel && meta?.executorModelLabel);
    const isSplitSession = Boolean(split?.isOrchestratorSession);
    const showRelayBar = hasMetaPair || isOrchestratorRole || isSplitSession;
    const plannerLabel = meta?.plannerModelLabel || split?.plannerModel || "Planner";
    const executorLabel = meta?.executorModelLabel || split?.executorModel || "Executor";
    const plannerCompactLabel = formatCompactRelayLabel(plannerLabel);
    const executorCompactLabel = formatCompactRelayLabel(executorLabel);
    const activeRole = meta?.orchestratorRole === "planner" || meta?.orchestratorRole === "executor" ? meta.orchestratorRole : split?.activeRole === "planner" || split?.activeRole === "executor" ? split.activeRole : "none";
    const heroEffortPillHtml = activeNode.servedModel.effortTier === "minimal" ? `<span class="pulse-pill pulse-tier-fast" data-tier="fast">${escapeHtml(formatEffortTag(activeNode.servedModel.effortTier))}</span>` : `<span class="pulse-pill pulse-tier-${effortBadgeTier}" data-tier="${effortBadgeTier}">${escapeHtml(formatEffortTag(activeNode.servedModel.effortTier))}</span>`;
    const heroModelRowHtml = showRelayBar ? `<div class="pulse-hero-model-row pulse-hero-relay-row" data-testid="hero-nameplate">
        <div class="pulse-relay-bar" role="group" data-testid="hero-relay-bar" data-active-role="${escapeHtml(activeRole)}" aria-label="${escapeHtml(`Orchestrator dual-model relay: Plan ${plannerLabel}, Exec ${executorLabel}`)}">
          <span class="pulse-relay-slot" data-role="planner" data-active="${activeRole === "planner" ? "true" : "false"}" title="${escapeHtml(`Plan: ${plannerLabel}`)}" aria-label="${escapeHtml(`Plan: ${plannerLabel}`)}">
            <span class="pulse-relay-dot" aria-hidden="true"></span>
            <span class="pulse-btn-label">Plan: ${escapeHtml(plannerCompactLabel)}</span>
          </span>
          <span class="pulse-relay-arrow" aria-hidden="true">\u21C4</span>
          <span class="pulse-relay-slot" data-role="executor" data-active="${activeRole === "executor" ? "true" : "false"}" title="${escapeHtml(`Exec: ${executorLabel}`)}" aria-label="${escapeHtml(`Exec: ${executorLabel}`)}">
            <span class="pulse-relay-dot" aria-hidden="true"></span>
            <span class="pulse-btn-label">Exec: ${escapeHtml(executorCompactLabel)}</span>
          </span>
        </div>
        ${activeNode.servedModel.effortTier === "minimal" || heroDeprecation || activeNode.retryCount > 0 || activeNode.routingStatus === "mismatch_or_fallback" ? `<div class="pulse-hero-relay-meta">${activeNode.servedModel.effortTier === "minimal" ? heroEffortPillHtml : ""}${heroDeprecationBadgeHtml}${activeNode.retryCount > 0 || activeNode.routingStatus === "mismatch_or_fallback" ? rightAlertHtml : ""}</div>` : ""}
      </div>` : `<div class="pulse-hero-model-row" data-testid="hero-nameplate">
        <div class="pulse-hero-model-left">
          <strong class="pulse-hero-model-name" title="${escapeHtml(nameplateText)}">${escapeHtml(nameplateText)}</strong>
          ${heroEffortPillHtml}
          ${heroDeprecationBadgeHtml}
        </div>
        ${rightAlertHtml}
      </div>`;
    const ctx = activeNode.contextWindow;
    const ctxSummary = ctx.maxContextTokens > 0 ? `${formatTokensCompact(ctx.estimatedTokensUsed)} / ${formatTokensCompact(ctx.maxContextTokens)}` : `${formatTokensCompact(ctx.estimatedTokensUsed)} / \u2014`;
    const ctxPctText = ctx.maxContextTokens > 0 ? formatPct(ctx.pct, 1) : "\u2014";
    return `
    <section class="pulse-hero pulse-hud-hero" data-testid="hud-hero">
      ${showBreadcrumb ? `<div class="pulse-breadcrumb-row" data-testid="hero-breadcrumb">
              <span class="pulse-breadcrumb-path" title="${escapeHtml(breadcrumbText)}">${escapeHtml(breadcrumbText)}</span>
              ${parentCid ? `<button type="button" class="pulse-btn-compact" data-action="jump-node" data-cid="${escapeHtml(parentCid)}">\u2190 \u7236\u4F1A\u8BDD</button>` : ""}
            </div>` : ""}
      <div class="pulse-hero-phase-row">
        <div class="pulse-hero-phase-left">
          <span class="pulse-phase-dot" data-phase="${mapPhaseToDotAttr2(activeNode.phase)}"></span>
          ${phaseParts.labelHtml}
          ${ACTIVE_PHASES.has(activeNode.phase) ? '<span class="pulse-hero-sep" aria-hidden="true">\u2022</span>' : ""}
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
          <progress class="pulse-progress" data-level="${escapeHtml(ctx.level)}" max="100" value="${clampProgressPct2(ctx.pct).toFixed(1)}" aria-label="Context window usage"></progress>
        </div>
        <div class="pulse-health-cell">
          <div class="pulse-health-meta tabular-nums">
            <span>Cache Hit</span>
            <span>${escapeHtml(formatPct(activeNode.cacheHitPct, 1))}</span>
          </div>
          <progress class="pulse-progress" data-level="normal" max="100" value="${clampProgressPct2(activeNode.cacheHitPct).toFixed(1)}" aria-label="Prompt cache hit ratio"></progress>
        </div>
      </div>
    </section>
  `;
  }
  function sortNodesForMode(nodes, sortMode, activeCid) {
    if (sortMode === "topology-tree") {
      const byId = /* @__PURE__ */ new Map();
      for (const node of nodes) {
        byId.set(node.cascadeId, node);
      }
      const childrenByParent = /* @__PURE__ */ new Map();
      const roots = [];
      for (const node of nodes) {
        if (node.parentCascadeId && byId.has(node.parentCascadeId)) {
          const list = childrenByParent.get(node.parentCascadeId) ?? [];
          list.push(node);
          childrenByParent.set(node.parentCascadeId, list);
        } else {
          roots.push(node);
        }
      }
      const sortSiblings = (list) => list.sort((a, b) => {
        if (a.spawnStepIndex !== null && b.spawnStepIndex !== null && a.spawnStepIndex !== b.spawnStepIndex) {
          return a.spawnStepIndex - b.spawnStepIndex;
        }
        return Date.parse(b.lastModifiedTime) - Date.parse(a.lastModifiedTime);
      });
      sortSiblings(roots);
      const ordered = [];
      const visited = /* @__PURE__ */ new Set();
      const visit = (node) => {
        if (visited.has(node.cascadeId)) {
          return;
        }
        visited.add(node.cascadeId);
        ordered.push(node);
        const children = sortSiblings([...childrenByParent.get(node.cascadeId) ?? []]);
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
  function formatNodeRow2Html(node, nowMs, snapshotReceivedAtMs) {
    const liveMs = computeLivePhaseElapsed(node.phaseElapsedMs, snapshotReceivedAtMs, nowMs);
    const timerAttrs = `data-live-timer="true" data-phase="${escapeHtml(node.phase)}" data-server-elapsed-ms="${Math.max(0, Math.round(node.phaseElapsedMs))}"`;
    let actionSummary = "";
    if (node.phase === "TOOL_RUNNING" && node.lastTool) {
      const summaryPart = node.lastTool.summary ? ` (${node.lastTool.summary})` : "";
      actionSummary = `\u{1F527} ${escapeHtml(node.lastTool.name)}${escapeHtml(summaryPart)} \xB7 <span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`;
    } else if (node.phase === "THINKING" || node.phase === "PRE_FLIGHT") {
      const label = node.phase === "PRE_FLIGHT" ? "\u{1F680} Pre-flight" : "\u{1F9E0} Thinking";
      actionSummary = `${label} \xB7 Step ${node.stepCount} \xB7 <span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`;
    } else if (node.phase === "STREAMING") {
      const rate = node.streamingTokPerSec !== null && Number.isFinite(node.streamingTokPerSec) ? ` \xB7 ${Math.round(node.streamingTokPerSec)} tok/s` : "";
      actionSummary = `\u{1F7E2} Streaming${escapeHtml(rate)} \xB7 <span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`;
    } else if (node.phase === "BLOCKED_APPROVAL") {
      const toolPart = node.lastTool?.name ? ` (${node.lastTool.name})` : "";
      actionSummary = `\u23F8\uFE0F \u7B49\u5F85\u5BA1\u6279${escapeHtml(toolPart)} \xB7 <span class="pulse-live-timer tabular-nums" ${timerAttrs}>${escapeHtml(formatDurationCompact(liveMs))}</span>`;
    } else if (node.phase === "ERROR_OR_QUOTA") {
      actionSummary = "\u26A0 Error / Quota";
    } else {
      actionSummary = `\u26AA Idle \xB7 ${escapeHtml(formatIdleAgeText(node.lastModifiedTime, nowMs))}`;
    }
    const alertBadge = node.retryCount > 0 ? `<span class="pulse-pill pulse-tier-alert" data-tier="alert">\u26A0 Retried \xD7${node.retryCount}</span>` : node.routingStatus === "mismatch_or_fallback" ? '<span class="pulse-pill pulse-tier-alert" data-tier="alert">\u26A0 Fallback</span>' : "";
    return `
    <div class="pulse-node-row-2">
      <div class="pulse-node-action-text">${actionSummary}</div>
      ${alertBadge}
    </div>
  `;
  }
  function renderNodeCardHtml(node, sortMode, openPopoverNodeId, nowMs, snapshotReceivedAtMs, showConsumerCountdowns, canAttachDiag) {
    const boundedDepth = sortMode === "topology-tree" ? Math.min(Math.max(0, node.depth), 3) : 0;
    const isSelectedPopover = openPopoverNodeId === node.cascadeId;
    const nodeTier = sanitizeTier2(node.servedModel.tier);
    const primaryName = node.kind === "swarm_member" ? node.swarmState?.memberName || node.role || node.title : node.role ? `${node.role} \xB7 ${node.title}` : node.title;
    const kindPill = node.kind === "swarm_member" ? "Swarm" : node.kind === "workflow" ? "Workflow" : node.typeName || (node.kind === "subagent" ? "Subagent" : "");
    const totalIn = node.tokens.inputTokens + node.tokens.cacheReadTokens;
    const canJump = UUID_RE2.test(node.cascadeId);
    const diagBtnHtml = canAttachDiag && isAbnormalNode(node) ? `<div class="pulse-node-diag-row"><button type="button" class="pulse-btn-compact pulse-attach-diag-btn" data-action="attach-diagnostics" data-diag-kind="node" data-node-id="${escapeHtml(node.cascadeId)}" data-severity="${node.phase === "ERROR_OR_QUOTA" || node.routingStatus === "mismatch_or_fallback" ? "alert" : "warn"}" title="\u9644\u52A0\u8282\u70B9\u8BCA\u65AD\u5230\u4E0B\u4E00\u6761\u6D88\u606F"><span class="pulse-btn-label">+ \u9644\u52A0\u8BCA\u65AD</span></button></div>` : "";
    return `
    <article class="pulse-node-card pulse-tier-${nodeTier}" data-tier="${nodeTier}" data-node-id="${escapeHtml(node.cascadeId)}" style="--pulse-depth: ${boundedDepth}">
      <div class="pulse-node-row-1">
        <div class="pulse-node-identity">
          <span class="pulse-phase-dot" data-phase="${mapPhaseToDotAttr2(node.phase)}"></span>
          <span class="pulse-node-title" title="${escapeHtml(primaryName)}">${escapeHtml(primaryName)}</span>
          ${kindPill ? `<span class="pulse-node-kind">${escapeHtml(kindPill)}</span>` : ""}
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
            aria-expanded="${isSelectedPopover ? "true" : "false"}"
            ${isSelectedPopover ? 'data-popover-anchor="true"' : ""}
            title="${escapeHtml(node.servedModel.displayName)}"
          ><span class="pulse-btn-label">${escapeHtml(node.servedModel.displayName)}</span></button>
          ${canJump ? `<button type="button" class="pulse-btn-compact" data-action="jump-node" data-cid="${escapeHtml(node.cascadeId)}" title="Switch to conversation" aria-label="Switch to conversation">\u2197</button>` : ""}
        </div>
      </div>
      ${formatNodeRow2Html(node, nowMs, snapshotReceivedAtMs)}
      <div class="pulse-node-row-3 tabular-nums">
        <span>Steps: ${node.stepCount}</span>
        <span>In ${escapeHtml(formatTokensCompact(totalIn))} (Cache ${escapeHtml(formatPct(node.cacheHitPct, 0))})</span>
        <span>Out ${escapeHtml(formatTokensCompact(node.tokens.outputTokens))} (Think ${escapeHtml(formatTokensCompact(node.tokens.thinkingOutputTokens))})</span>
        ${showConsumerCountdowns ? `<span>\u0394Quota ${escapeHtml(formatDeltaQuotaPct(node.deltaQuota5hPct))}</span>` : ""}
      </div>
      ${diagBtnHtml}
    </article>
  `;
  }
  function renderOverviewPanelHtml(snapshot, uiState, nowMs, snapshotReceivedAtMs, canAttachDiag) {
    const showConsumerCountdowns = shouldShowConsumerCountdowns2(snapshot);
    const billingRegime = snapshot.quota.billingRegime;
    const overviewBillingNoticeHtml = billingRegime && billingRegime.regime === "byok_gemini_api" ? `<aside class="pulse-banner pulse-tier-orchestrator pulse-billing-overview-banner" data-tier="orchestrator" data-testid="overview-billing-notice" role="status">${renderBillingBadgeHtml2("byok_gemini_api")}${renderBillingNoticeHtml(billingRegime)}</aside>` : "";
    const banner = snapshot.smartGovernanceBanner;
    const bannerTier = banner.gemini5hRemainingPct !== null && banner.gemini5hRemainingPct < 15 ? "alert" : "orchestrator";
    const bannerHtml = showConsumerCountdowns && banner.active ? `
      <aside class="pulse-banner pulse-tier-${bannerTier}" data-tier="${bannerTier}" role="status" data-testid="smart-governance-banner">
        <strong>\u26A0 \u7B97\u529B\u6CBB\u7406\u89E3\u6790</strong> \xB7
        <span>${banner.heavyConcurrentCount} \u4E2A\u9AD8\u914D\u91CD\u8282\u70B9\u5E76\u53D1</span> \xB7
        <span>5h \u4F59\u91CF ${escapeHtml(formatPct(banner.gemini5hRemainingPct, 1))}</span>
        ${banner.estimatedBurnPctPerMin !== null ? ` \xB7 <span>\u6D88\u8017\u901F\u7387 ${banner.estimatedBurnPctPerMin.toFixed(2)}%/min</span>` : ""}
        ${banner.message ? `<div>${escapeHtml(banner.message)}</div>` : ""}
      </aside>
    ` : "";
    const sortMode = snapshot.config.hudSortMode;
    const activeOnly = snapshot.treeNodes.filter((n) => n.phase !== "IDLE");
    const idleOnly = snapshot.treeNodes.filter((n) => n.phase === "IDLE");
    const orderedActive = sortNodesForMode(activeOnly, sortMode, snapshot.activeConversationId);
    const orderedIdle = sortNodesForMode(idleOnly, sortMode, snapshot.activeConversationId);
    const activeCardsHtml = orderedActive.length > 0 ? `<div class="pulse-matrix" data-sort-mode="${escapeHtml(sortMode)}">${orderedActive.map(
      (n) => renderNodeCardHtml(
        n,
        sortMode,
        uiState.openPopoverNodeId,
        nowMs,
        snapshotReceivedAtMs,
        showConsumerCountdowns,
        canAttachDiag
      )
    ).join("")}</div>` : snapshot.treeNodes.length === 0 ? '<p class="pulse-empty-note">\u5F53\u524D\u65E0\u6811\u8282\u70B9\u5FEB\u7167\u3002</p>' : '<p class="pulse-empty-note">\u5F53\u524D\u65E0\u6D3B\u8DC3\u4E2D\u8282\u70B9\uFF0C\u6811\u5185\u4F1A\u8BDD\u5904\u4E8E\u7A7A\u95F2\u72B6\u6001\u3002</p>';
    const idleDrawerHtml = orderedIdle.length > 0 ? `
        <div class="pulse-idle-drawer">
          <button
            type="button"
            class="pulse-btn-compact"
            data-action="toggle-idle-group"
            data-testid="idle-group-toggle"
            aria-expanded="${uiState.expandedIdleGroup ? "true" : "false"}"
          >\u5DF2\u5B8C\u6210 / \u7A7A\u95F2\u8282\u70B9 (${orderedIdle.length}) ${uiState.expandedIdleGroup ? "\u25BE" : "\u25B8"}</button>
          ${uiState.expandedIdleGroup ? `<div class="pulse-matrix" data-sort-mode="${escapeHtml(sortMode)}" style="margin-top: 6px;">${orderedIdle.map(
      (n) => renderNodeCardHtml(
        n,
        sortMode,
        uiState.openPopoverNodeId,
        nowMs,
        snapshotReceivedAtMs,
        showConsumerCountdowns,
        canAttachDiag
      )
    ).join("")}</div>` : ""}
        </div>
      ` : "";
    const warningsHtml = !snapshot.hostConnected && snapshot.warnings.length > 0 ? `<p class="pulse-empty-note">${escapeHtml(snapshot.warnings[0])}</p>` : "";
    const toastHtml = uiState.statusMessage ? `<p class="pulse-empty-note" role="status">${escapeHtml(uiState.statusMessage)}</p>` : "";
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
          aria-pressed="${sortMode === "active-first" ? "true" : "false"}"
        >\u6D3B\u8DC3\u7F6E\u9876</button>
        <button
          type="button"
          class="pulse-btn-compact"
          data-action="set-sort"
          data-sort="topology-tree"
          aria-pressed="${sortMode === "topology-tree" ? "true" : "false"}"
        >\u62D3\u6251\u7F29\u8FDB</button>
      </div>
    </div>
    ${activeCardsHtml}
    ${idleDrawerHtml}
  `;
  }
  function formatStepRangeLabel(stepIndices) {
    if (!Array.isArray(stepIndices) || stepIndices.length === 0) {
      return "Steps \u2014";
    }
    const finite = stepIndices.filter((n) => typeof n === "number" && Number.isFinite(n));
    if (finite.length === 0) {
      return "Steps \u2014";
    }
    const minStep = Math.min(...finite);
    const maxStep = Math.max(...finite);
    return minStep === maxStep ? `Step ${minStep}` : `Steps ${minStep}\u2013${maxStep}`;
  }
  function renderTimelineTurnCardHtml(turn, maxTurnMs, effectiveScope, activeConversationId, showConsumerCountdowns, canAttachDiag) {
    const turnTier = sanitizeTier2(turn.tier);
    const stepLabel = formatStepRangeLabel(turn.stepIndices);
    const ttftMs = Math.max(0, Number.isFinite(turn.ttftMs) ? turn.ttftMs : 0);
    const streamingMs = Math.max(0, Number.isFinite(turn.streamingMs) ? turn.streamingMs : 0);
    const totalMs = Math.max(
      0,
      Number.isFinite(turn.totalMs) && turn.totalMs > 0 ? turn.totalMs : ttftMs + streamingMs
    );
    const denomMs = Math.max(1, ttftMs + streamingMs, totalMs);
    const trackPct = totalMs > 0 ? Math.max(4, Math.min(100, totalMs / maxTurnMs * 100)) : 0;
    const ttftPct = totalMs > 0 ? Math.max(0, Math.min(100, ttftMs / denomMs * 100)) : 0;
    const streamPct = totalMs > 0 ? Math.max(0, Math.min(100 - ttftPct, streamingMs / denomMs * 100)) : 0;
    const tokPerSec = streamingMs > 0 && turn.outputTokens > 0 ? Math.round(turn.outputTokens * 1e3 / streamingMs) : null;
    const showNodeChip = effectiveScope === "tree" && Boolean(turn.cascadeId) && turn.cascadeId !== activeConversationId;
    const nodeChipLabel = turn.role || turn.cascadeTitle || turn.cascadeId.slice(0, 8);
    const nodeChipHtml = showNodeChip ? UUID_RE2.test(turn.cascadeId) ? `<button type="button" class="pulse-btn-compact pulse-timeline-node-chip" data-action="jump-node" data-cid="${escapeHtml(turn.cascadeId)}" title="Switch to ${escapeHtml(nodeChipLabel)}" aria-label="Switch to ${escapeHtml(nodeChipLabel)}"><span class="pulse-btn-label">${escapeHtml(nodeChipLabel)}</span></button>` : `<span class="pulse-node-kind"><span class="pulse-btn-label">${escapeHtml(nodeChipLabel)}</span></span>` : "";
    const modelLabel = turn.servedModelDisplayName || turn.responseModel || "Unknown Model";
    const modelTooltip = turn.responseModel && turn.responseModel !== modelLabel ? `${modelLabel} (${turn.responseModel})` : modelLabel;
    const hasRouteShift = Boolean(turn.routingChangedFromPrevTurn);
    const requestedLabel = turn.requestedLabel || "";
    const roleBadgeHtml = turn.orchestratorRole === "planner" ? '<span class="pulse-pill pulse-role-badge" data-role="planner" data-testid="timeline-role-badge">PLAN</span>' : turn.orchestratorRole === "executor" ? '<span class="pulse-pill pulse-role-badge" data-role="executor" data-testid="timeline-role-badge">EXEC</span>' : "";
    const isNormalRelay = turn.transitionKind === "orchestrator_handoff" || turn.transitionKind === "orchestrator_review";
    const isFallbackDowngrade = turn.transitionKind === "fallback_downgrade";
    const transitionChipHtml = turn.transitionKind === "orchestrator_handoff" ? '<span class="pulse-transition-chip" data-transition="handoff">\u2192 Exec</span>' : turn.transitionKind === "orchestrator_review" ? '<span class="pulse-transition-chip" data-transition="review">\u2192 Plan</span>' : "";
    const fallbackBadgeHtml = isFallbackDowngrade ? '<span class="pulse-pill pulse-tier-alert" data-tier="alert" data-testid="timeline-fallback-badge">\u26A0 Fallback</span>' : "";
    const isAutoRouted = !hasRouteShift && /auto|orchestrator/i.test(requestedLabel);
    const routeBadgeHtml = isNormalRelay || isFallbackDowngrade ? "" : hasRouteShift ? `<span class="pulse-pill pulse-tier-orchestrator pulse-timeline-shift-pill" data-tier="orchestrator" data-testid="timeline-route-shift" title="${escapeHtml(`${requestedLabel || "Prev"} \u2794 ${modelLabel}`)}"><span class="pulse-btn-label">\u26A1 ${escapeHtml(requestedLabel || "Prev")} \u2794 ${escapeHtml(modelLabel)}</span></span>` : isAutoRouted ? `<span class="pulse-pill pulse-tier-orchestrator pulse-timeline-auto-pill" data-tier="orchestrator" title="${escapeHtml(`${requestedLabel} \u2794 ${modelLabel}`)}"><span class="pulse-btn-label">${escapeHtml(requestedLabel)} \u2794 ${escapeHtml(modelLabel)}</span></span>` : "";
    const minimalEffortBadgeHtml = isMinimalEffortTurn(turn) ? '<span class="pulse-pill pulse-tier-fast" data-tier="fast">MINIMAL</span>' : "";
    const turnDeprecationBadgeHtml = renderDeprecationBadgeHtml(
      getDeprecationInfo(turn, turn.responseModel, turn.requestedLabel, turn.servedModelDisplayName)
    );
    const retryBadgeHtml = turn.retryCount > 0 ? `<span class="pulse-pill pulse-tier-alert" data-tier="alert" data-testid="timeline-retry-badge">\u26A0 Retried \xD7${turn.retryCount}</span>` : "";
    const overthinkingBadgeHtml = isOverthinkingTurn(turn) ? `<span class="pulse-pill pulse-tier-orchestrator" data-tier="orchestrator" data-testid="timeline-overthinking-badge">\u{1F4A1} Overthinking</span>` : "";
    const totalIn = turn.inputTokens + turn.cacheReadTokens;
    const ctxText = turn.contextMaxTokens > 0 ? `${Math.round(turn.contextPct)}%` : "\u2014";
    const deltaText = formatDeltaQuotaPct(turn.deltaQuota5hPct);
    const finOps = turn.turnFinOps;
    const bustPillHtml = finOps?.cacheBustKind === "ttl_cold_rewrite" ? ' <span class="pulse-pill pulse-tier-orchestrator" data-tier="orchestrator" data-testid="turn-cache-bust" data-bust="ttl_cold_rewrite">\u23F1 TTL \u51B7\u91CD\u5199</span>' : finOps?.cacheBustKind === "prefix_mutation_bust" ? ' <span class="pulse-pill pulse-tier-alert" data-tier="alert" data-testid="turn-cache-bust" data-bust="prefix_mutation_bust">\u26A0 \u524D\u7F00\u5931\u6548</span>' : "";
    const finOpsChipHtml = finOps ? `<span class="pulse-turn-finops" data-slot="finops-turn-summary">Shadow ${escapeHtml(formatUsdPlain2(finOps.shadowCostUsd))}${finOps.pricingEstimated ? " est." : ""}${bustPillHtml}</span>` : "";
    const turnDiagBtnHtml = canAttachDiag && (Boolean(finOps?.isStrictApexOverthinking) || isOverthinkingTurn(turn)) ? `<div class="pulse-node-diag-row"><button type="button" class="pulse-btn-compact pulse-attach-diag-btn" data-action="attach-diagnostics" data-diag-kind="turn" data-turn-index="${turn.turnIndex}" data-cascade-id="${escapeHtml(turn.cascadeId)}" data-severity="orchestrator" title="\u9644\u52A0\u8F6E\u6B21\u8BCA\u65AD\u5230\u4E0B\u4E00\u6761\u6D88\u606F"><span class="pulse-btn-label">+ \u9644\u52A0\u8BCA\u65AD</span></button></div>` : "";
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
            <span>Stream <strong>${escapeHtml(formatDurationCompact(streamingMs))}</strong>${tokPerSec !== null ? ` \xB7 ${tokPerSec} tok/s` : ""}</span>
            <span class="pulse-timeline-total">\u03A3 <strong>${escapeHtml(formatDurationCompact(totalMs))}</strong></span>
          </div>
        </div>
        <div class="pulse-timeline-meta-row tabular-nums">
          <span>Think ${escapeHtml(formatTokensCompact(turn.thinkingOutputTokens))} / ${escapeHtml(formatTokensCompact(turn.outputTokens))} (${Math.round(turn.thinkingRatioPct)}%)</span>
          <span>In ${escapeHtml(formatTokensCompact(totalIn))} \xB7 Cache ${escapeHtml(formatPct(turn.cacheHitPct, 1))}</span>
          <span>CTX ${escapeHtml(ctxText)}</span>
          ${showConsumerCountdowns ? `<span>\u03945h ${escapeHtml(deltaText)}</span>` : ""}
          ${finOpsChipHtml}
        </div>
        ${turnDiagBtnHtml}
      </article>
    </li>
  `;
  }
  function renderTimelinePanelHtml(snapshot, uiState, canAttachDiag) {
    const showConsumerCountdowns = shouldShowConsumerCountdowns2(snapshot);
    const effectiveScope = uiState.timelineScope ?? uiState.timelineSnapshot?.scope ?? snapshot.config.timelineScope ?? "tree";
    const timelineSnap = uiState.timelineSnapshot;
    const turns = timelineSnap?.turns ?? [];
    const finOps = aggregateHudTurnFinOps(snapshot, turns);
    const maxTurnMs = Math.max(
      1,
      ...turns.map(
        (t) => Number.isFinite(t.totalMs) && t.totalMs > 0 ? t.totalMs : t.ttftMs + t.streamingMs
      )
    );
    const errorBannerHtml = uiState.timelineError ? `<aside class="pulse-banner pulse-tier-alert" data-tier="alert" role="alert">${escapeHtml(uiState.timelineError)}</aside>` : "";
    const split = timelineSnap?.orchestratorSplit;
    let splitLedgerHtml = "";
    if (split?.isOrchestratorSession) {
      const plannerMs = Number.isFinite(split.plannerMs) && split.plannerMs > 0 ? split.plannerMs : 0;
      const executorMs = Number.isFinite(split.executorMs) && split.executorMs > 0 ? split.executorMs : 0;
      const totalSplitMs = plannerMs + executorMs;
      const plannerTimePct = totalSplitMs > 0 ? Math.round(plannerMs / totalSplitMs * 100) : 0;
      const executorTimePct = totalSplitMs > 0 ? 100 - plannerTimePct : 0;
      const plannerCostSpanHtml = finOps.hasSplitFinOps ? `<span data-slot="split-cost-planner"> \xB7 ${escapeHtml(formatUsdPlain2(finOps.plannerShadowCostUsd))}</span>` : "";
      const executorCostSpanHtml = finOps.hasSplitFinOps ? `<span data-slot="split-cost-executor"> \xB7 ${escapeHtml(formatUsdPlain2(finOps.executorShadowCostUsd))}</span>` : "";
      splitLedgerHtml = `
      <div class="pulse-split-ledger tabular-nums" data-testid="timeline-split-ledger">
        <div class="pulse-split-ledger-row" data-slot="orchestrator-split">
          <span class="pulse-split-item" data-role="planner">
            <strong>Plan</strong> ${split.plannerTurns}\u8F6E \xB7 ${plannerTimePct}%\u8017\u65F6 \xB7 ${escapeHtml(formatTokensCompact(split.plannerTokens))} tok${plannerCostSpanHtml}
          </span>
          <span class="pulse-split-sep" aria-hidden="true">|</span>
          <span class="pulse-split-item" data-role="executor">
            <strong>Exec</strong> ${split.executorTurns}\u8F6E \xB7 ${executorTimePct}%\u8017\u65F6 \xB7 ${escapeHtml(formatTokensCompact(split.executorTokens))} tok${executorCostSpanHtml}
          </span>
          <span class="pulse-split-meta">\u21C4 ${split.handoffCount} handoffs \xB7 ${split.reviewCount} reviews</span>
        </div>
      </div>
    `;
    }
    const bodyHtml = uiState.timelineLoading && !timelineSnap ? '<div class="pulse-quota-card" data-testid="timeline-loading"><p class="pulse-empty-note">\u6B63\u5728\u52A0\u8F7D\u9010\u8F6E\u8C03\u7528\u706B\u7130\u8F74\u2026</p></div>' : turns.length === 0 ? `<div class="pulse-quota-card" data-testid="timeline-empty"><p class="pulse-empty-note">\u5F53\u524D${effectiveScope === "tree" ? "\u4F1A\u8BDD\u6811" : "\u4F1A\u8BDD"}\u6682\u65E0\u53EF\u5C55\u793A\u7684\u6A21\u578B\u8C03\u7528\u8F6E\u6B21\u3002</p></div>` : `${splitLedgerHtml}<ol class="pulse-timeline-list" data-testid="timeline-turns">${turns.map(
      (t) => renderTimelineTurnCardHtml(
        t,
        maxTurnMs,
        effectiveScope,
        snapshot.activeConversationId,
        showConsumerCountdowns,
        canAttachDiag
      )
    ).join("")}</ol>`;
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
            aria-pressed="${effectiveScope === "conversation" ? "true" : "false"}"
          ><span class="pulse-btn-label">\u5F53\u524D\u4F1A\u8BDD</span></button>
          <button
            type="button"
            class="pulse-btn-compact"
            data-action="set-timeline-scope"
            data-scope="tree"
            data-testid="timeline-scope-tree"
            aria-pressed="${effectiveScope === "tree" ? "true" : "false"}"
          ><span class="pulse-btn-label">\u6574\u68F5\u4F1A\u8BDD\u6811</span></button>
        </div>
        <span class="pulse-section-title tabular-nums" data-testid="timeline-turn-count">${turns.length} turns</span>
      </div>
      <div class="pulse-timeline-legend tabular-nums" aria-label="Flame bar legend">
        <span class="pulse-legend-item"><span class="pulse-legend-swatch" data-segment="ttft" aria-hidden="true"></span>TTFT</span>
        <span class="pulse-legend-item"><span class="pulse-legend-swatch" data-segment="stream" aria-hidden="true"></span>Streaming</span>
        <span class="pulse-timeline-legend-note">${uiState.timelineLoading ? "\u540C\u6B65\u4E2D\u2026" : "\u6700\u65B0\u8C03\u7528\u7F6E\u9876"}</span>
      </div>
      ${errorBannerHtml}
      ${bodyHtml}
    </div>
  `;
  }
  function renderQuotaBucketCardHtml(label, bucket) {
    if (!bucket) {
      return `
      <div class="pulse-quota-card">
        <div class="pulse-health-meta">
          <span>${escapeHtml(label)}</span>
          <span class="tabular-nums">\u2014</span>
        </div>
        <progress class="pulse-progress" data-level="normal" max="100" value="0" aria-label="${escapeHtml(label)}"></progress>
        <span class="pulse-empty-note">\u6682\u65E0\u5BBF\u4E3B\u914D\u989D\u6570\u636E</span>
      </div>
    `;
    }
    const level = bucket.isLowAlert || bucket.remainingPct < 15 ? "critical_85" : bucket.remainingPct < 40 ? "warn_70" : "normal";
    return `
    <div class="pulse-quota-card">
      <div class="pulse-health-meta">
        <span>${escapeHtml(label)}</span>
        <span class="tabular-nums ${bucket.isLowAlert ? "pulse-quota-alert" : ""}">${escapeHtml(formatPct(bucket.remainingPct, 1))}</span>
      </div>
      <progress class="pulse-progress" data-level="${level}" max="100" value="${clampProgressPct2(bucket.remainingPct).toFixed(1)}" aria-label="${escapeHtml(label)}"></progress>
      <div class="pulse-health-meta tabular-nums">
        <span>${escapeHtml(bucket.bucketId)}</span>
        <span>Reset: ${escapeHtml(bucket.resetInLabel)}</span>
      </div>
    </div>
  `;
  }
  function renderBillingStatusCardHtml(regime, snapshot, finOps) {
    const treeTokens = computeTreeTokensTotal(snapshot.treeNodes);
    const countBuckets = snapshot.quota.buckets.filter(
      (b) => typeof b.remainingAmount === "number" && Number.isFinite(b.remainingAmount)
    );
    const countRowsHtml = regime.regime === "count_metered_or_trial" ? countBuckets.length > 0 ? countBuckets.map(
      (b) => `<div class="pulse-health-meta tabular-nums"><span>${escapeHtml(b.displayName || b.bucketId)}</span><span>${escapeHtml(`${b.remainingAmount} remaining`)}</span></div>`
    ).join("") : `<div class="pulse-health-meta tabular-nums"><span>\u914D\u989D\u72B6\u6001</span><span>Quota info unavailable</span></div>` : "";
    return `
    <div class="pulse-quota-card pulse-billing-status-card" data-testid="billing-notice-banner" data-regime="${escapeHtml(regime.regime)}">
      <div class="pulse-billing-status-head">
        ${renderBillingBadgeHtml2(regime.regime)}
        <strong>${escapeHtml(regime.label)}</strong>
      </div>
      ${renderBillingNoticeHtml(regime)}
      ${countRowsHtml}
      <div class="pulse-health-meta tabular-nums">
        <span>\u672C\u6811 Token \u603B\u91CF</span>
        <span>${escapeHtml(formatTokensCompact(treeTokens))} tok</span>
      </div>
      ${finOps.hasTurnsWithFinOps ? `<div class="pulse-health-meta tabular-nums">
              <span>Shadow USD \u4F30\u7B97</span>
              <span>${escapeHtml(formatUsdPlain2(finOps.totalShadowCostUsd))}${finOps.hasEstimatedPricing ? " est." : ""}</span>
            </div>` : ""}
    </div>
  `;
  }
  function renderFinOpsFoldHtml(snapshot, uiState, finOps) {
    const isNegativeSaved = finOps.totalCacheSavedUsd <= -5e-3;
    const summaryTitleText = finOps.hasTurnsWithFinOps ? `FinOps \u7CBE\u7B97 \xB7 Shadow ${formatUsdPlain2(finOps.totalShadowCostUsd)}` : "FinOps \u7CBE\u7B97";
    const summaryCacheText = finOps.hasTurnsWithFinOps ? isNegativeSaved ? `Cache ${formatUsdSigned(finOps.totalCacheSavedUsd)} (\u51B7\u5199\u6EA2\u4EF7)` : `Cache \u7701 ${formatUsdPlain2(finOps.totalCacheSavedUsd)}` : "\u6682\u65E0\u5DF2\u843D\u8D26\u8C03\u7528";
    const policyBadgeHtml = finOps.is2027Active ? '<span class="pulse-pill pulse-tier-orchestrator" data-tier="orchestrator">2027 1.25x</span>' : "";
    const bodyStateHtml = uiState.timelineLoading && !uiState.timelineSnapshot ? '<p class="pulse-empty-note">\u6B63\u5728\u8BFB\u53D6\u8BA1\u8D39\u6001\u4E0E\u7CBE\u7B97\u6570\u636E\u2026</p>' : !finOps.hasTurnsWithFinOps ? '<p class="pulse-empty-note">\u5F53\u524D\u7A97\u53E3\u6682\u65E0\u5DF2\u843D\u8D26\u8C03\u7528</p>' : `
          <div class="pulse-finops-grid">
            <div class="pulse-finops-cell">
              <span class="pulse-finops-cell-label">Shadow USD</span>
              <span class="pulse-finops-cell-value">${escapeHtml(formatUsdPlain2(finOps.totalShadowCostUsd))}${finOps.hasEstimatedPricing ? " est." : ""}</span>
            </div>
            <div class="pulse-finops-cell">
              <span class="pulse-finops-cell-label">\u51C0 Cache \u8282\u7701</span>
              <span class="pulse-finops-cell-value${isNegativeSaved ? " pulse-cost-negative" : ""}">${escapeHtml(formatUsdSigned(finOps.totalCacheSavedUsd))}${isNegativeSaved ? " (\u51B7\u5199\u6EA2\u4EF7)" : ""}</span>
            </div>
            <div class="pulse-finops-cell">
              <span class="pulse-finops-cell-label">\u23F1 TTL \u51B7\u91CD\u5199</span>
              <span class="pulse-finops-cell-value">${finOps.ttlColdRewriteCount} \u6B21</span>
            </div>
            <div class="pulse-finops-cell">
              <span class="pulse-finops-cell-label">\u26A0 \u524D\u7F00\u5931\u6548</span>
              <span class="pulse-finops-cell-value">${finOps.prefixMutationBustCount} \u6B21</span>
            </div>
          </div>
          <div class="pulse-health-meta pulse-finops-overthinking-row tabular-nums">
            <span>Apex \u8FC7\u5EA6\u601D\u8003 (\u226580%)</span>
            <span>${finOps.overthinkingTurnCount} \u6B21 \xB7 Helium \u9884\u8BA1\u7701 ${escapeHtml(formatUsdPlain2(finOps.estimatedHeliumSavingsUsd))}</span>
          </div>
          ${finOps.hasEstimatedPricing ? '<p class="pulse-empty-note pulse-finops-footnote">* Claude / 3P \u6309\u516C\u5F00\u5217\u8868\u4EF7\u4F30\u7B97\uFF0C\u975E\u5B9E\u9645\u8D26\u5355</p>' : ""}
        `;
    return `
    <details class="pulse-finops-fold" data-testid="hud-finops-summary">
      <summary class="pulse-finops-summary-head tabular-nums">
        <span class="pulse-finops-summary-copy">
          <span class="pulse-finops-summary-top">
            <span class="pulse-finops-summary-title">${escapeHtml(summaryTitleText)}</span>
            ${policyBadgeHtml}
          </span>
          <span class="pulse-finops-summary-cache${isNegativeSaved ? " pulse-cost-negative" : ""}">${escapeHtml(summaryCacheText)}</span>
        </span>
      </summary>
      <div class="pulse-finops-fold-body tabular-nums">
        ${bodyStateHtml}
        <div class="pulse-health-meta pulse-finops-toggle-row">
          <span>\u9884\u89C8 2027-01-12 \u7F13\u5B58\u8BA1\u4EF7 (1.25x)</span>
          <button
            type="button"
            class="pulse-btn-compact"
            data-action="toggle-2027-pricing"
            data-testid="toggle-2027-pricing"
            aria-pressed="${snapshot.config.preview2027CachePricing ? "true" : "false"}"
          ><span class="pulse-btn-label">${snapshot.config.preview2027CachePricing ? "\u5DF2\u5F00\u542F 1.25x" : "\u672A\u5F00\u542F"}</span></button>
        </div>
      </div>
    </details>
  `;
  }
  function renderQuotaPanelHtml(snapshot, uiState) {
    const q = snapshot.quota;
    const billingRegime = q.billingRegime;
    const showConsumerCountdowns = shouldShowConsumerCountdowns2(snapshot);
    const finOps = aggregateHudTurnFinOps(snapshot, uiState.timelineSnapshot?.turns ?? []);
    const stampMode = snapshot.config.inlineStampMode;
    const burnText = q.burnRate5hPctPerMin !== null && Number.isFinite(q.burnRate5hPctPerMin) ? `${q.burnRate5hPctPerMin.toFixed(2)}%/min` : "\u2014";
    const quotaCardsHtml = showConsumerCountdowns ? `
      ${renderQuotaBucketCardHtml("Gemini 5h", q.gemini5h)}
      ${renderQuotaBucketCardHtml("Gemini Weekly", q.geminiWeekly)}
      ${renderQuotaBucketCardHtml("Claude / 3P 5h", q.thirdParty5h)}
      ${renderQuotaBucketCardHtml("Claude / 3P Weekly", q.thirdPartyWeekly)}
      <div class="pulse-quota-card tabular-nums">
        <div class="pulse-health-meta">
          <span>\u672C\u6811 5h \u51C0\u6D88\u8017 (\u0394Quota)</span>
          <span>${escapeHtml(formatDeltaQuotaPct(q.treeNetDelta5hPct))}</span>
        </div>
        <div class="pulse-health-meta">
          <span>\u8FD1\u671F 5h \u6D88\u8017\u901F\u7387</span>
          <span>${escapeHtml(burnText)}</span>
        </div>
      </div>
    ` : renderBillingStatusCardHtml(billingRegime, snapshot, finOps);
    return `
    <section class="pulse-quota-grid" data-testid="quota-tab-panel">
      ${quotaCardsHtml}
      ${renderFinOpsFoldHtml(snapshot, uiState, finOps)}
      <div class="pulse-quota-card" data-slot="stamp-settings">
        <div class="pulse-health-meta">
          <span>Inline Zero-Token Stamp \u6A21\u5F0F</span>
          <span>${uiState.isUpdatingConfig ? "\u4FDD\u5B58\u4E2D\u2026" : escapeHtml(stampMode)}</span>
        </div>
        <div class="pulse-stamp-group" role="group" aria-label="Inline stamp mode">
          <button type="button" class="pulse-btn-compact" data-action="set-stamp" data-mode="smart" aria-pressed="${stampMode === "smart" ? "true" : "false"}">smart</button>
          <button type="button" class="pulse-btn-compact" data-action="set-stamp" data-mode="every-turn" aria-pressed="${stampMode === "every-turn" ? "true" : "false"}">every-turn</button>
          <button type="button" class="pulse-btn-compact" data-action="set-stamp" data-mode="off" aria-pressed="${stampMode === "off" ? "true" : "false"}">off</button>
        </div>
        <div class="pulse-health-meta pulse-stamp-handoff-row">
          <span>\u6B63\u5E38 Plan \u21C4 Exec \u63A5\u529B\u65F6\u8F93\u51FA\u5FAE\u7AE0</span>
          <button
            type="button"
            class="pulse-btn-compact"
            data-action="toggle-handoff-stamp"
            data-testid="toggle-handoff-stamp"
            aria-pressed="${snapshot.config.stampOnOrchestratorHandoff ? "true" : "false"}"
          ><span class="pulse-btn-label">${snapshot.config.stampOnOrchestratorHandoff ? "\u5DF2\u5F00\u542F" : "\u5DF2\u5C4F\u853D\uFF08\u63A8\u8350\uFF09"}</span></button>
        </div>
        ${uiState.statusMessage ? `<p class="pulse-empty-note" role="status">${escapeHtml(uiState.statusMessage)}</p>` : ""}
      </div>
    </section>
  `;
  }
  function renderFuelBarHtml(snapshot, uiState) {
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
      const badgeHtml = renderBillingBadgeHtml2(billingRegime.regime);
      let line1Html = "";
      let line2Html = "";
      switch (billingRegime.regime) {
        case "byok_gemini_api":
          line1Html = `${badgeHtml}<span>API Key \xB7 \u672C\u6811 ${escapeHtml(formatUsdPlain2(finOps.totalShadowCostUsd))}</span>`;
          line2Html = `<span>Cache ${escapeHtml(formatPct(cacheHitPct, 1))}</span><span>\xB7 \u26A0 \u65E0\u8BA1\u5212\u56DE\u9000</span>`;
          break;
        case "workspace_shared_team":
          line1Html = `${badgeHtml}<span>Gemini Teams Quota\uFF08\u5171\u4EAB\u914D\u989D\uFF09</span>`;
          line2Html = `<span>\u672C\u6811 ${escapeHtml(formatUsdPlain2(finOps.totalShadowCostUsd))} / ${escapeHtml(formatTokensCompact(treeTokens))} tok</span>`;
          break;
        case "workspace_or_gcp_payg":
          line1Html = `${badgeHtml}<span>\u6309\u91CF\u8BA1\u8D39 \xB7 \u672C\u6811\u9884\u4F30 ${escapeHtml(formatUsdPlain2(finOps.totalShadowCostUsd))}</span>`;
          line2Html = `<span>Cache ${escapeHtml(formatPct(cacheHitPct, 1))}${finOps.is2027Active ? " \xB7 2027 1.25x" : ""}</span>`;
          break;
        case "count_metered_or_trial":
        default: {
          const trialLabel = findFirstRemainingAmountLabel2(snapshot);
          line1Html = `${badgeHtml}<span>${escapeHtml(trialLabel)}</span>`;
          line2Html = `<span>\u6309 Token \u8FFD\u8E2A \xB7 \u672C\u6811 ${escapeHtml(formatTokensCompact(treeTokens))} tok</span>`;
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
    const g5Text = q.gemini5h ? `${formatPct(q.gemini5h.remainingPct, 1)} (${q.gemini5h.resetInLabel})` : "\u2014";
    const gwText = q.geminiWeekly ? formatPct(q.geminiWeekly.remainingPct, 1) : "\u2014";
    const tp5Text = q.thirdParty5h ? formatPct(q.thirdParty5h.remainingPct, 1) : "\u2014";
    const g5Low = Boolean(q.gemini5h?.isLowAlert);
    return `
    <footer class="pulse-fuel-bar" data-testid="fuel-bar">
      <div class="pulse-fuel-lines tabular-nums">
        <div class="pulse-fuel-line">
          <span class="${g5Low ? "pulse-quota-alert" : ""}" data-testid="fuel-gemini-5h">Gemini 5h: ${escapeHtml(g5Text)}</span>
          <span>\xB7 W: ${escapeHtml(gwText)}</span>
        </div>
        <div class="pulse-fuel-line">
          <span>Claude 5h: ${escapeHtml(tp5Text)}</span>
          <span>\xB7 \u672C\u6811 ${escapeHtml(formatDeltaQuotaPct(q.treeNetDelta5hPct))}</span>
        </div>
      </div>
      ${stampBtnHtml}
    </footer>
  `;
  }
  function renderNodePopoverHtml(node) {
    const dep = getDeprecationInfo(
      node,
      node.servedModel.responseModel,
      node.servedModel.modelEnum,
      node.requestedModel.raw,
      node.requestedModel.modelId
    );
    const depRowHtml = dep ? `<div class="pulse-popover-row pulse-popover-deprecation">${renderDeprecationBadgeHtml(dep)} <span>Sunset ${escapeHtml(dep.sunsetDate)} \u2192 <code>${escapeHtml(dep.redirectTo)}</code></span></div>` : "";
    return `
    <div class="pulse-popover-title">${escapeHtml(node.servedModel.displayName)}</div>
    ${depRowHtml}
    <div class="pulse-popover-row">Requested: <code>${escapeHtml(node.requestedModel.raw || node.requestedModel.displayName)}</code> (${escapeHtml(node.requestedModel.source)})</div>
    <div class="pulse-popover-row">Model Enum: <code>${escapeHtml(node.servedModel.modelEnum || "\u2014")}</code></div>
    <div class="pulse-popover-row">Response: <code>${escapeHtml(node.servedModel.responseModel || "\u2014")}</code></div>
    <div class="pulse-popover-row">Routing: <code>${escapeHtml(node.routingStatus)}</code> \xB7 Retries: ${node.retryCount}</div>
    <div class="pulse-popover-row">TTFT: ${node.lastTtftMs !== null ? escapeHtml(formatDurationCompact(node.lastTtftMs)) : "\u2014"} \xB7 Stream: ${node.lastStreamingMs !== null ? escapeHtml(formatDurationCompact(node.lastStreamingMs)) : "\u2014"}</div>
  `;
  }
  function createHudView(root, bindings) {
    const hasViewSwitcher = Boolean(bindings.onSwitchView);
    const canAttachDiag = Boolean(bindings.onAttachDiagnostics);
    const overviewTabText = hasViewSwitcher ? "Overview" : "Overview \u5B9E\u65F6\u6001";
    const timelineTabText = hasViewSwitcher ? "Timeline" : "Timeline \u8C03\u7528\u8F74";
    const quotaTabText = hasViewSwitcher ? "Quota" : "Quota \u914D\u989D\u7CBE\u7B97";
    const viewSwitcherHtml = hasViewSwitcher ? renderViewSwitcherHtml(bindings.activeView ?? "hud") : "";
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
          <div class="pulse-topbar-status tabular-nums" data-testid="connection-status">\u2026</div>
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
    const tablistEl = root.querySelector('[role="tablist"]');
    const tabEls = /* @__PURE__ */ new Map();
    for (const tabId of TAB_ORDER) {
      const btn = root.querySelector(`#pulse-tab-${tabId}`);
      if (btn) tabEls.set(tabId, btn);
    }
    const statusEl = root.querySelector('[data-testid="connection-status"]');
    const heroSlot = root.querySelector('[data-slot="hero"]');
    const overviewPanel = root.querySelector("#pulse-panel-overview");
    const timelinePanel = root.querySelector("#pulse-panel-timeline");
    const quotaPanel = root.querySelector("#pulse-panel-quota");
    const fuelSlot = root.querySelector('[data-slot="fuel"]');
    const popoverEl = root.querySelector("#pulse-node-popover");
    const scrollEl = root.querySelector(".pulse-hud-scroll");
    let lastSnapshot = null;
    let lastTimelineSnapshot = null;
    let lastActiveNodeId = null;
    let lastRenderedTab = "overview";
    let closeTimer = null;
    const clearCloseTimer = () => {
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
    };
    const clearAnchorAttr = () => {
      const prev = root.querySelector('[data-popover-anchor="true"]');
      if (prev) {
        prev.removeAttribute("data-popover-anchor");
      }
    };
    const closePopover = () => {
      clearCloseTimer();
      clearAnchorAttr();
      popoverEl.style.removeProperty("position");
      popoverEl.style.removeProperty("left");
      popoverEl.style.removeProperty("top");
      popoverEl.style.removeProperty("right");
      popoverEl.style.removeProperty("bottom");
      const api = popoverEl;
      if (typeof api.hidePopover === "function") {
        try {
          if (popoverEl.matches(":popover-open")) {
            api.hidePopover();
          }
        } catch {
        }
      }
      popoverEl.removeAttribute("data-open");
      if (lastActiveNodeId !== null) {
        lastActiveNodeId = null;
        bindings.onInspectNode(null);
      }
    };
    const clampPopoverBounds = (anchorBtn) => {
      window.requestAnimationFrame(() => {
        const rect = popoverEl.getBoundingClientRect();
        const vw = window.innerWidth || document.documentElement.clientWidth || 360;
        const vh = window.innerHeight || document.documentElement.clientHeight || 820;
        const anchorRect = anchorBtn.getBoundingClientRect();
        const outOfBounds = rect.width === 0 || rect.right > vw - 8 || rect.left < 8 || rect.bottom > vh - 8 || rect.top < 4;
        if (!outOfBounds) {
          return;
        }
        const maxWidth = Math.max(160, Math.min(312, vw - 16));
        const estWidth = rect.width > 0 ? Math.min(rect.width, maxWidth) : maxWidth;
        const estHeight = rect.height > 0 ? rect.height : 120;
        const clampedLeft = Math.max(8, Math.min(vw - estWidth - 8, anchorRect.right - estWidth));
        const fitsBelow = anchorRect.bottom + 6 + estHeight <= vh - 8;
        const clampedTop = fitsBelow ? anchorRect.bottom + 6 : Math.max(8, anchorRect.top - estHeight - 6);
        popoverEl.style.position = "fixed";
        popoverEl.style.left = `${Math.round(clampedLeft)}px`;
        popoverEl.style.top = `${Math.round(clampedTop)}px`;
        popoverEl.style.right = "auto";
        popoverEl.style.bottom = "auto";
      });
    };
    const openPopoverForButton = (btn) => {
      clearCloseTimer();
      const nodeId = btn.getAttribute("data-node-id");
      if (!nodeId || !lastSnapshot) {
        return;
      }
      const node = lastSnapshot.treeNodes.find((n) => n.cascadeId === nodeId);
      if (!node) {
        return;
      }
      popoverEl.style.removeProperty("position");
      popoverEl.style.removeProperty("left");
      popoverEl.style.removeProperty("top");
      popoverEl.style.removeProperty("right");
      popoverEl.style.removeProperty("bottom");
      clearAnchorAttr();
      btn.setAttribute("data-popover-anchor", "true");
      lastActiveNodeId = nodeId;
      bindings.onInspectNode(nodeId);
      popoverEl.innerHTML = renderNodePopoverHtml(node);
      const api = popoverEl;
      if (typeof api.showPopover === "function") {
        try {
          if (!popoverEl.matches(":popover-open")) {
            api.showPopover();
          }
        } catch {
          popoverEl.setAttribute("data-open", "true");
        }
      } else {
        popoverEl.setAttribute("data-open", "true");
      }
      clampPopoverBounds(btn);
    };
    const schedulePopoverClose = () => {
      clearCloseTimer();
      closeTimer = window.setTimeout(() => {
        closePopover();
      }, 120);
    };
    const onTablistClick = (ev) => {
      const target = ev.target?.closest('[role="tab"]');
      const tabId = target?.getAttribute("data-tab");
      if (tabId && TAB_ORDER.includes(tabId)) {
        bindings.onTabChange(tabId);
      }
    };
    const onTablistKeyDown = (ev) => {
      const currentBtn = ev.target?.closest('[role="tab"]');
      const currentId = currentBtn?.getAttribute("data-tab");
      if (!currentId) {
        return;
      }
      const currentIndex = TAB_ORDER.indexOf(currentId);
      if (currentIndex === -1) {
        return;
      }
      let nextIndex = -1;
      if (ev.key === "ArrowRight") {
        nextIndex = (currentIndex + 1) % TAB_ORDER.length;
      } else if (ev.key === "ArrowLeft") {
        nextIndex = (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length;
      } else if (ev.key === "Home") {
        nextIndex = 0;
      } else if (ev.key === "End") {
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
        nextBtn.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      }
      bindings.onTabChange(nextId);
    };
    const onRootClick = (ev) => {
      const actionEl = ev.target?.closest("[data-action]");
      if (!actionEl) {
        return;
      }
      const action = actionEl.getAttribute("data-action");
      switch (action) {
        case "set-sort": {
          const sort = actionEl.getAttribute("data-sort");
          if (sort === "active-first" || sort === "topology-tree") {
            bindings.onSetSortMode(sort);
          }
          break;
        }
        case "toggle-idle-group":
          bindings.onToggleIdleGroup();
          break;
        case "jump-node": {
          const cid = actionEl.getAttribute("data-cid");
          if (cid) {
            bindings.onJumpConversation(cid);
          }
          break;
        }
        case "inspect-node":
          openPopoverForButton(actionEl);
          break;
        case "cycle-stamp":
          bindings.onCycleStampMode();
          break;
        case "set-stamp": {
          const mode = actionEl.getAttribute("data-mode");
          if (mode === "smart" || mode === "every-turn" || mode === "off") {
            bindings.onSetStampMode(mode);
          }
          break;
        }
        case "set-timeline-scope": {
          const scope = actionEl.getAttribute("data-scope");
          if (scope === "conversation" || scope === "tree") {
            bindings.onSetTimelineScope(scope);
          }
          break;
        }
        case "toggle-handoff-stamp":
          bindings.onToggleHandoffStamp();
          break;
        case "toggle-2027-pricing":
          bindings.onToggle2027Pricing();
          break;
        case "switch-view": {
          const targetView = actionEl.getAttribute("data-view-target");
          if (targetView === "hud" || targetView === "fleet") {
            bindings.onSwitchView?.(targetView);
          }
          break;
        }
        case "attach-diagnostics": {
          if (!bindings.onAttachDiagnostics || !lastSnapshot) {
            break;
          }
          const diagKind = actionEl.getAttribute("data-diag-kind");
          if (diagKind === "node") {
            const nodeId = actionEl.getAttribute("data-node-id");
            const node = nodeId ? lastSnapshot.treeNodes.find((n) => n.cascadeId === nodeId) : void 0;
            if (node) {
              bindings.onAttachDiagnostics({
                label: node.role || node.title || node.cascadeId.slice(0, 8),
                summaryText: formatNodeDiagnosticText(node, lastSnapshot)
              });
            }
          } else if (diagKind === "turn") {
            const turnIndex = Number(actionEl.getAttribute("data-turn-index"));
            const cid = actionEl.getAttribute("data-cascade-id") ?? "";
            const turn = lastTimelineSnapshot?.turns.find(
              (t) => t.turnIndex === turnIndex && (!cid || t.cascadeId === cid)
            );
            if (turn) {
              bindings.onAttachDiagnostics({
                label: `Turn #${turn.turnIndex}`,
                summaryText: formatTurnDiagnosticText(turn, lastSnapshot)
              });
            }
          }
          break;
        }
        default:
          break;
      }
    };
    const onRootMouseOver = (ev) => {
      const btn = ev.target?.closest('[data-action="inspect-node"]');
      if (btn) {
        openPopoverForButton(btn);
        return;
      }
      if (ev.target?.closest("#pulse-node-popover")) {
        clearCloseTimer();
      }
    };
    const onRootMouseOut = (ev) => {
      const fromBtn = ev.target?.closest('[data-action="inspect-node"]');
      const fromPopover = ev.target?.closest("#pulse-node-popover");
      if (!fromBtn && !fromPopover) {
        return;
      }
      const related = ev.relatedTarget;
      if (related?.closest('[data-action="inspect-node"]') || related?.closest("#pulse-node-popover")) {
        return;
      }
      schedulePopoverClose();
    };
    const onRootFocusIn = (ev) => {
      const btn = ev.target?.closest('[data-action="inspect-node"]');
      if (btn) {
        openPopoverForButton(btn);
      }
    };
    const onRootFocusOut = (ev) => {
      const fromBtn = ev.target?.closest('[data-action="inspect-node"]');
      if (!fromBtn) {
        return;
      }
      const nextFocus = ev.relatedTarget;
      if (nextFocus?.closest('[data-action="inspect-node"]') || nextFocus?.closest("#pulse-node-popover")) {
        return;
      }
      schedulePopoverClose();
    };
    const onPopoverToggle = (ev) => {
      const toggleEv = ev;
      if (toggleEv.newState === "closed") {
        clearAnchorAttr();
        if (lastActiveNodeId !== null) {
          lastActiveNodeId = null;
          bindings.onInspectNode(null);
        }
      }
    };
    const onRootKeyDown = (ev) => {
      if (ev.key === "Escape" && lastActiveNodeId !== null) {
        closePopover();
      }
    };
    tablistEl.addEventListener("click", onTablistClick);
    tablistEl.addEventListener("keydown", onTablistKeyDown);
    root.addEventListener("click", onRootClick);
    root.addEventListener("mouseover", onRootMouseOver);
    root.addEventListener("mouseout", onRootMouseOut);
    root.addEventListener("focusin", onRootFocusIn);
    root.addEventListener("focusout", onRootFocusOut);
    root.addEventListener("keydown", onRootKeyDown);
    popoverEl.addEventListener("toggle", onPopoverToggle);
    const syncTabs = (activeTab) => {
      for (const tabId of TAB_ORDER) {
        const btn = tabEls.get(tabId);
        const selected = tabId === activeTab;
        if (btn) {
          btn.setAttribute("aria-selected", selected ? "true" : "false");
          btn.tabIndex = selected ? 0 : -1;
        }
      }
      overviewPanel.hidden = activeTab !== "overview";
      timelinePanel.hidden = activeTab !== "timeline";
      quotaPanel.hidden = activeTab !== "quota";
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
          statusEl.textContent = "Connecting";
          heroSlot.innerHTML = "";
          overviewPanel.innerHTML = '<p class="pulse-empty-note">\u6B63\u5728\u8FDE\u63A5 Model Pulse\u2026</p>';
          timelinePanel.innerHTML = '<p class="pulse-empty-note">\u6B63\u5728\u8FDE\u63A5 Model Pulse\u2026</p>';
          fuelSlot.innerHTML = "";
          return;
        }
        const nowMs = Date.now();
        statusEl.textContent = snapshot.hostConnected ? "\u25CF Live" : "\u25CB Offline";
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
        const timerNodes = root.querySelectorAll('[data-live-timer="true"]');
        for (const el of timerNodes) {
          const phase = el.getAttribute("data-phase");
          if (!phase || !ACTIVE_PHASES.has(phase)) {
            continue;
          }
          const serverMs = Number(el.getAttribute("data-server-elapsed-ms") ?? "0");
          const nextText = formatDurationCompact(
            computeLivePhaseElapsed(serverMs, snapshotReceivedAtMs, nowMs)
          );
          if (el.textContent !== nextText) {
            el.textContent = nextText;
          }
        }
        const idleNodes = root.querySelectorAll('[data-idle-age="true"]');
        for (const el of idleNodes) {
          const lastMs = Number(el.getAttribute("data-last-modified-ms") ?? "");
          if (!Number.isFinite(lastMs) || lastMs <= 0) {
            continue;
          }
          const nextText = `\u4E0A\u8F6E\u5B8C\u6210\u4E8E ${formatDurationCompact(Math.max(0, nowMs - lastMs))} \u524D`;
          if (el.textContent !== nextText) {
            el.textContent = nextText;
          }
        }
      },
      showLoading(message = "\u6B63\u5728\u8FDE\u63A5 Model Pulse Sidecar\u2026") {
        statusEl.textContent = "Connecting";
        overviewPanel.innerHTML = `<p class="pulse-empty-note">${escapeHtml(message)}</p>`;
      },
      showError(message) {
        statusEl.textContent = "Error";
        overviewPanel.innerHTML = `<aside class="pulse-banner pulse-tier-alert" data-tier="alert" role="alert">${escapeHtml(message)}</aside>`;
      },
      destroy() {
        clearCloseTimer();
        tablistEl.removeEventListener("click", onTablistClick);
        tablistEl.removeEventListener("keydown", onTablistKeyDown);
        root.removeEventListener("click", onRootClick);
        root.removeEventListener("mouseover", onRootMouseOver);
        root.removeEventListener("mouseout", onRootMouseOut);
        root.removeEventListener("focusin", onRootFocusIn);
        root.removeEventListener("focusout", onRootFocusOut);
        root.removeEventListener("keydown", onRootKeyDown);
        popoverEl.removeEventListener("toggle", onPopoverToggle);
      }
    };
  }

  // src/ui/state.ts
  var UUID_RE3 = /^[0-9a-f-]{36}$/i;
  var STAMP_CYCLE = ["smart", "every-turn", "off"];
  var ACTIVE_PHASES2 = /* @__PURE__ */ new Set([
    "PRE_FLIGHT",
    "THINKING",
    "STREAMING",
    "TOOL_RUNNING",
    "BLOCKED_APPROVAL"
  ]);
  function resolvePulseViewMode() {
    const path = window.location.pathname;
    const search = new URLSearchParams(window.location.search);
    if (path === "/fleet" || path.startsWith("/fleet/") || search.get("view") === "fleet") {
      return "fleet";
    }
    return "hud";
  }
  function resolveRequestedConversationId() {
    const fromQuery = new URLSearchParams(window.location.search).get("conversationId")?.trim() ?? "";
    if (UUID_RE3.test(fromQuery)) {
      return fromQuery;
    }
    const fromHost = window.sidecar?.conversationId?.trim() ?? "";
    if (UUID_RE3.test(fromHost)) {
      return fromHost;
    }
    return null;
  }
  function isDocumentInitiallyHidden() {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return true;
    }
    try {
      const entries = performance.getEntriesByType?.("visibility-state");
      if (entries && entries.length > 0 && entries[entries.length - 1]?.name === "hidden") {
        return true;
      }
    } catch {
    }
    return false;
  }
  function computeAdaptivePollMs(snapshot) {
    if (!snapshot) {
      return 1500;
    }
    const hasRunning = snapshot.activeNode && ACTIVE_PHASES2.has(snapshot.activeNode.phase) || snapshot.treeNodes.some((node) => ACTIVE_PHASES2.has(node.phase));
    return hasRunning ? 1e3 : 2500;
  }
  function computeFleetAdaptivePollMs(snapshot) {
    if (!snapshot) {
      return 1500;
    }
    return snapshot.activeHeadline.totalRunningNodes > 0 ? 1e3 : 2500;
  }
  function handleOpenConversation(transport, cid, isDisposed, onFallback) {
    if (!UUID_RE3.test(cid)) {
      return;
    }
    void transport.openConversation(cid).then((handled) => {
      if (handled || isDisposed()) {
        return;
      }
      if (transport.mode === "mcp-app-bridge") {
        onFallback("\u5DF2\u590D\u5236\u4F1A\u8BDD ID \u2014 \u8BF7\u5728\u4FA7\u8FB9\u680F\u5207\u6362");
      } else {
        onFallback(`\u5BBF\u4E3B\u9762\u677F\u672A\u6302\u8F7D\uFF0C\u65E0\u6CD5\u5207\u6362\u81F3\u4F1A\u8BDD ${cid.slice(0, 8)}`);
      }
    }).catch(() => {
      if (!isDisposed()) {
        onFallback(`\u65E0\u6CD5\u5207\u6362\u81F3\u4F1A\u8BDD ${cid.slice(0, 8)}`);
      }
    });
  }
  function mountFleetUi(root, transport, initialSnapshot, onSnapshot, onSwitchView) {
    let disposed = false;
    let paused = isDocumentInitiallyHidden();
    let lastSnapshot = initialSnapshot;
    let snapshotReceivedAtMs = Date.now();
    let currentEtag = initialSnapshot?.etag ?? null;
    let pollTimer = null;
    let stopwatchTimer = null;
    let requestSeq = 0;
    const uiState = {
      expandedTreeIds: /* @__PURE__ */ new Set(),
      activeWorkspaceUris: [],
      statusMessage: null,
      isLoading: !initialSnapshot,
      burnerSortMode: void 0
    };
    let view;
    const renderCurrent = () => {
      if (!disposed) {
        view.render(lastSnapshot, uiState, snapshotReceivedAtMs);
      }
    };
    const clearTimers = () => {
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (stopwatchTimer !== null) {
        window.clearInterval(stopwatchTimer);
        stopwatchTimer = null;
      }
    };
    const scheduleNextPoll = () => {
      if (disposed || paused) {
        return;
      }
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
      const delayMs = computeFleetAdaptivePollMs(lastSnapshot);
      pollTimer = window.setTimeout(() => {
        void pollOnce();
      }, delayMs);
    };
    const startStopwatch = () => {
      if (disposed || paused || stopwatchTimer !== null) {
        return;
      }
      stopwatchTimer = window.setInterval(() => {
        if (!disposed && !paused && lastSnapshot) {
          view.tickTimers(Date.now(), snapshotReceivedAtMs);
        }
      }, 100);
    };
    const pollOnce = async () => {
      if (disposed || paused) {
        return;
      }
      const seq = ++requestSeq;
      try {
        const payload = await transport.fetchFleet({ etag: currentEtag });
        if (disposed || seq !== requestSeq) {
          return;
        }
        if ("unchanged" in payload && payload.unchanged === true) {
          currentEtag = payload.etag;
          uiState.isLoading = false;
          return;
        }
        lastSnapshot = payload;
        onSnapshot(payload);
        currentEtag = payload.etag;
        snapshotReceivedAtMs = Date.now();
        uiState.isLoading = false;
        uiState.statusMessage = null;
        renderCurrent();
      } catch (err) {
        if (disposed || seq !== requestSeq) {
          return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        uiState.isLoading = false;
        if (!lastSnapshot) {
          view.showError(`\u65E0\u6CD5\u8BFB\u53D6 Fleet \u72B6\u6001\uFF1A${msg}`);
        } else {
          uiState.statusMessage = `\u96C6\u7FA4\u5237\u65B0\u6682\u4E0D\u53EF\u7528 (${msg})`;
          renderCurrent();
        }
      } finally {
        scheduleNextPoll();
      }
    };
    view = createFleetView(root, {
      onToggleTree(rootCascadeId) {
        if (uiState.expandedTreeIds.has(rootCascadeId)) {
          uiState.expandedTreeIds.delete(rootCascadeId);
        } else {
          uiState.expandedTreeIds.add(rootCascadeId);
        }
        renderCurrent();
      },
      onJumpConversation(cid) {
        handleOpenConversation(
          transport,
          cid,
          () => disposed,
          (fallbackMsg) => {
            uiState.statusMessage = fallbackMsg;
            renderCurrent();
          }
        );
      },
      onSetBurnerSortMode(mode) {
        if (uiState.burnerSortMode === mode) {
          return;
        }
        uiState.burnerSortMode = mode;
        renderCurrent();
      },
      onSwitchView,
      activeView: "fleet"
    });
    if (transport.mode === "sidecar-http" && typeof window.sidecar?.getWorkspaceUris === "function") {
      void window.sidecar.getWorkspaceUris().then((uris) => {
        if (!disposed && Array.isArray(uris)) {
          uiState.activeWorkspaceUris = uris;
          if (lastSnapshot) {
            renderCurrent();
          }
        }
      }).catch(() => {
      });
    }
    const unsubscribeWorkspace = transport.mode === "sidecar-http" && typeof window.sidecar?.onWorkspaceChange === "function" ? window.sidecar.onWorkspaceChange((uris) => {
      if (!disposed && Array.isArray(uris)) {
        uiState.activeWorkspaceUris = uris;
        if (lastSnapshot) {
          renderCurrent();
        }
      }
    }) : null;
    const onVisibilityChange = () => {
      const nowHidden = document.visibilityState === "hidden";
      if (nowHidden) {
        paused = true;
        clearTimers();
        return;
      }
      if (paused) {
        paused = false;
        startStopwatch();
        void pollOnce();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    if (lastSnapshot) {
      renderCurrent();
    } else {
      view.showLoading(
        transport.mode === "mcp-app-bridge" ? "\u6B63\u5728\u52A0\u8F7D Pulse Fleet \u9065\u6D4B\u2026" : "\u6B63\u5728\u52A0\u8F7D Pulse Fleet \u9065\u6D4B\u4FA7\u8F66\u2026"
      );
    }
    if (!paused) {
      startStopwatch();
      if (lastSnapshot) {
        scheduleNextPoll();
      } else {
        void pollOnce();
      }
    }
    return () => {
      disposed = true;
      clearTimers();
      unsubscribeWorkspace?.();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      view.destroy();
    };
  }
  function mountHudUi(root, transport, initialSnapshot, onSnapshot, onSwitchView, onDiagnosticAttached) {
    let disposed = false;
    let paused = isDocumentInitiallyHidden();
    let lastSnapshot = initialSnapshot;
    let snapshotReceivedAtMs = Date.now();
    let currentEtag = initialSnapshot?.etag ?? null;
    let pollTimer = null;
    let stopwatchTimer = null;
    let requestSeq = 0;
    let timelineEtag = null;
    let timelinePollTimer = null;
    let timelineEpoch = 0;
    let lastTimelineCid = null;
    const uiState = {
      activeTab: "overview",
      expandedIdleGroup: false,
      openPopoverNodeId: null,
      isUpdatingConfig: false,
      statusMessage: null,
      timelineScope: null,
      timelineSnapshot: null,
      timelineLoading: false,
      timelineError: null
    };
    let view;
    const renderCurrent = () => {
      if (!disposed) {
        view.render(lastSnapshot, uiState, snapshotReceivedAtMs);
      }
    };
    const clearTimelineTimerAndBump = () => {
      if (timelinePollTimer !== null) {
        window.clearTimeout(timelinePollTimer);
        timelinePollTimer = null;
      }
      uiState.timelineLoading = false;
      timelineEpoch += 1;
    };
    const clearTimers = () => {
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (timelinePollTimer !== null) {
        window.clearTimeout(timelinePollTimer);
        timelinePollTimer = null;
      }
      if (stopwatchTimer !== null) {
        window.clearInterval(stopwatchTimer);
        stopwatchTimer = null;
      }
    };
    const scheduleNextPoll = () => {
      if (disposed || paused) {
        return;
      }
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
      const delayMs = computeAdaptivePollMs(lastSnapshot);
      pollTimer = window.setTimeout(() => {
        void pollOnce();
      }, delayMs);
    };
    const scheduleNextTimelinePoll = () => {
      if (disposed || paused || uiState.activeTab !== "timeline") {
        return;
      }
      if (timelinePollTimer !== null) {
        window.clearTimeout(timelinePollTimer);
      }
      const delayMs = computeAdaptivePollMs(lastSnapshot);
      timelinePollTimer = window.setTimeout(() => {
        void pollTimelineOnce();
      }, delayMs);
    };
    const startStopwatch = () => {
      if (disposed || paused || stopwatchTimer !== null) {
        return;
      }
      stopwatchTimer = window.setInterval(() => {
        if (!disposed && !paused && lastSnapshot) {
          view.tickTimers(Date.now(), snapshotReceivedAtMs);
        }
      }, 100);
    };
    const resolveEffectiveTimelineCid = () => {
      return resolveRequestedConversationId() ?? lastSnapshot?.activeConversationId ?? null;
    };
    const resolveEffectiveTimelineScope = () => {
      return uiState.timelineScope ?? lastSnapshot?.config.timelineScope ?? "tree";
    };
    const pollTimelineOnce = async (opts) => {
      const forceOneShot = Boolean(opts?.forceOneShot);
      if (disposed || paused || !forceOneShot && uiState.activeTab !== "timeline") {
        return;
      }
      if (timelinePollTimer !== null) {
        window.clearTimeout(timelinePollTimer);
        timelinePollTimer = null;
      }
      const epoch = ++timelineEpoch;
      const effectiveCid = resolveEffectiveTimelineCid();
      const effectiveScope = resolveEffectiveTimelineScope();
      lastTimelineCid = effectiveCid;
      try {
        const payload = await transport.fetchTimeline({
          conversationId: effectiveCid,
          scope: effectiveScope,
          etag: timelineEtag
        });
        if (disposed || epoch !== timelineEpoch || !forceOneShot && uiState.activeTab !== "timeline") {
          return;
        }
        if ("unchanged" in payload && payload.unchanged === true) {
          timelineEtag = payload.etag;
          if (uiState.timelineLoading) {
            uiState.timelineLoading = false;
            renderCurrent();
          }
          return;
        }
        uiState.timelineSnapshot = payload;
        timelineEtag = payload.etag;
        uiState.timelineLoading = false;
        uiState.timelineError = null;
        if (!uiState.timelineScope) {
          uiState.timelineScope = payload.scope;
        }
        renderCurrent();
      } catch (err) {
        if (disposed || epoch !== timelineEpoch || !forceOneShot && uiState.activeTab !== "timeline") {
          return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        uiState.timelineLoading = false;
        uiState.timelineError = `\u65E0\u6CD5\u8BFB\u53D6\u8C03\u7528\u65F6\u95F4\u8F74 (${msg})`;
        renderCurrent();
      } finally {
        if (!forceOneShot) {
          scheduleNextTimelinePoll();
        }
      }
    };
    const pollOnce = async () => {
      if (disposed || paused) {
        return;
      }
      const seq = ++requestSeq;
      try {
        const requestedCid = resolveRequestedConversationId();
        const payload = await transport.fetchHud({
          conversationId: requestedCid,
          etag: currentEtag
        });
        if (disposed || seq !== requestSeq) {
          return;
        }
        if ("unchanged" in payload && payload.unchanged === true) {
          currentEtag = payload.etag;
          return;
        }
        lastSnapshot = payload;
        onSnapshot(payload);
        currentEtag = payload.etag;
        snapshotReceivedAtMs = Date.now();
        uiState.statusMessage = null;
        renderCurrent();
        if (uiState.activeTab === "timeline") {
          const nextTimelineCid = resolveEffectiveTimelineCid();
          if (nextTimelineCid !== lastTimelineCid) {
            timelineEtag = null;
            uiState.timelineLoading = true;
            void pollTimelineOnce();
          }
        } else if (payload.quota.billingRegime && !payload.quota.billingRegime.showConsumerCountdowns && !uiState.timelineSnapshot && !uiState.timelineLoading) {
          uiState.timelineLoading = true;
          void pollTimelineOnce({ forceOneShot: true });
        }
      } catch (err) {
        if (disposed || seq !== requestSeq) {
          return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        if (!lastSnapshot) {
          view.showError(`\u65E0\u6CD5\u8BFB\u53D6 HUD \u72B6\u6001\uFF1A${msg}`);
        } else {
          uiState.statusMessage = `\u5237\u65B0\u6682\u4E0D\u53EF\u7528 (${msg})`;
          renderCurrent();
        }
      } finally {
        scheduleNextPoll();
      }
    };
    const applyConfigPatch = async (patch) => {
      if (disposed) {
        return;
      }
      const previousConfig = lastSnapshot ? { ...lastSnapshot.config } : null;
      if (lastSnapshot) {
        lastSnapshot = {
          ...lastSnapshot,
          config: {
            ...lastSnapshot.config,
            ...patch
          }
        };
      }
      currentEtag = null;
      if ("preview2027CachePricing" in patch) {
        timelineEtag = null;
      }
      uiState.isUpdatingConfig = true;
      uiState.statusMessage = null;
      renderCurrent();
      try {
        const updatedConfig = await transport.updateConfig(patch);
        if (disposed) {
          return;
        }
        if (lastSnapshot) {
          lastSnapshot = {
            ...lastSnapshot,
            config: updatedConfig
          };
          onSnapshot(lastSnapshot);
        }
        uiState.isUpdatingConfig = false;
        renderCurrent();
        void pollOnce();
        if ("preview2027CachePricing" in patch && !paused) {
          void pollTimelineOnce({ forceOneShot: uiState.activeTab !== "timeline" });
        }
      } catch (err) {
        if (disposed) {
          return;
        }
        if (lastSnapshot && previousConfig) {
          lastSnapshot = {
            ...lastSnapshot,
            config: previousConfig
          };
        }
        uiState.isUpdatingConfig = false;
        uiState.statusMessage = `\u914D\u7F6E\u4FDD\u5B58\u5931\u8D25: ${err instanceof Error ? err.message : String(err)}`;
        renderCurrent();
      }
    };
    const applyTimelineScope = async (nextScope) => {
      if (disposed) {
        return;
      }
      const currentEffective = uiState.timelineScope ?? lastSnapshot?.config.timelineScope ?? "tree";
      if (currentEffective === nextScope && uiState.timelineSnapshot?.scope === nextScope) {
        return;
      }
      uiState.timelineScope = nextScope;
      if (lastSnapshot) {
        lastSnapshot = {
          ...lastSnapshot,
          config: {
            ...lastSnapshot.config,
            timelineScope: nextScope
          }
        };
      }
      timelineEtag = null;
      currentEtag = null;
      uiState.timelineLoading = true;
      uiState.timelineError = null;
      renderCurrent();
      if (uiState.activeTab === "timeline" && !paused) {
        void pollTimelineOnce();
      }
      try {
        const updatedConfig = await transport.updateConfig({ timelineScope: nextScope });
        if (!disposed && lastSnapshot) {
          lastSnapshot = {
            ...lastSnapshot,
            config: updatedConfig
          };
          onSnapshot(lastSnapshot);
          renderCurrent();
        }
      } catch {
      }
    };
    const attachDiagnosticsFn = transport.attachNodeDiagnostics;
    view = createHudView(root, {
      onTabChange(tab) {
        if (uiState.activeTab !== tab) {
          uiState.activeTab = tab;
          if (tab === "timeline") {
            timelineEtag = null;
            uiState.timelineLoading = true;
            uiState.timelineError = null;
            renderCurrent();
            if (!paused) {
              void pollTimelineOnce();
            }
          } else if (tab === "quota") {
            clearTimelineTimerAndBump();
            if (!uiState.timelineSnapshot && !uiState.timelineLoading && !paused) {
              uiState.timelineLoading = true;
              renderCurrent();
              void pollTimelineOnce({ forceOneShot: true });
            } else {
              renderCurrent();
            }
          } else {
            clearTimelineTimerAndBump();
            renderCurrent();
          }
        }
      },
      onSetSortMode(mode) {
        if (lastSnapshot?.config.hudSortMode === mode) {
          return;
        }
        void applyConfigPatch({ hudSortMode: mode });
      },
      onToggleIdleGroup() {
        uiState.expandedIdleGroup = !uiState.expandedIdleGroup;
        renderCurrent();
      },
      onJumpConversation(cid) {
        handleOpenConversation(
          transport,
          cid,
          () => disposed,
          (fallbackMsg) => {
            uiState.statusMessage = fallbackMsg;
            renderCurrent();
          }
        );
      },
      onInspectNode(nodeId) {
        uiState.openPopoverNodeId = nodeId;
      },
      onCycleStampMode() {
        const currentMode = lastSnapshot?.config.inlineStampMode ?? "smart";
        const idx = STAMP_CYCLE.indexOf(currentMode);
        const nextMode = STAMP_CYCLE[(idx + 1) % STAMP_CYCLE.length];
        void applyConfigPatch({ inlineStampMode: nextMode });
      },
      onSetStampMode(mode) {
        if (lastSnapshot?.config.inlineStampMode === mode) {
          return;
        }
        void applyConfigPatch({ inlineStampMode: mode });
      },
      onSetTimelineScope(scope) {
        void applyTimelineScope(scope);
      },
      onToggleHandoffStamp() {
        const current = Boolean(lastSnapshot?.config.stampOnOrchestratorHandoff);
        void applyConfigPatch({ stampOnOrchestratorHandoff: !current });
      },
      onToggle2027Pricing() {
        const current = Boolean(lastSnapshot?.config.preview2027CachePricing);
        void applyConfigPatch({ preview2027CachePricing: !current });
      },
      onAttachDiagnostics: attachDiagnosticsFn ? ({ label, summaryText }) => {
        void attachDiagnosticsFn(summaryText, label).then(() => {
          if (!disposed) {
            uiState.statusMessage = "\u5DF2\u9644\u52A0\u8BCA\u65AD\u5230\u4E0B\u4E00\u6761\u6D88\u606F";
            onDiagnosticAttached?.(label);
            renderCurrent();
          }
        }).catch((err) => {
          if (!disposed) {
            uiState.statusMessage = `\u8BCA\u65AD\u9644\u52A0\u5931\u8D25: ${err instanceof Error ? err.message : String(err)}`;
            renderCurrent();
          }
        });
      } : void 0,
      onSwitchView,
      activeView: "hud"
    });
    const onVisibilityChange = () => {
      const nowHidden = document.visibilityState === "hidden";
      if (nowHidden) {
        paused = true;
        clearTimers();
        return;
      }
      if (paused) {
        paused = false;
        startStopwatch();
        void pollOnce();
        if (uiState.activeTab === "timeline") {
          void pollTimelineOnce();
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    if (lastSnapshot) {
      renderCurrent();
    } else {
      view.showLoading(
        transport.mode === "mcp-app-bridge" ? "\u6B63\u5728\u8FDE\u63A5 Model Pulse\u2026" : "\u6B63\u5728\u8FDE\u63A5 Model Pulse Sidecar\u2026"
      );
    }
    if (!paused) {
      startStopwatch();
      if (lastSnapshot) {
        scheduleNextPoll();
      } else {
        void pollOnce();
      }
    }
    return () => {
      disposed = true;
      clearTimers();
      clearTimelineTimerAndBump();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      view.destroy();
    };
  }
  function mountPulseUi(root, options) {
    const { transport, allowViewSwitch = false, onDiagnosticAttached } = options;
    let disposed = false;
    let currentView = options.initialView ?? resolvePulseViewMode();
    let cachedHudSnapshot = options.initialHudSnapshot ?? null;
    let cachedFleetSnapshot = options.initialFleetSnapshot ?? null;
    let activeUnmount = null;
    const setRootViewAttr = (viewMode) => {
      const rootWrapper = typeof document !== "undefined" ? document.getElementById("pulse-app") : null;
      if (rootWrapper) {
        rootWrapper.setAttribute("data-view", viewMode);
      }
    };
    const mountActive = (viewMode) => {
      activeUnmount?.();
      activeUnmount = null;
      currentView = viewMode;
      setRootViewAttr(viewMode);
      const onSwitchView = allowViewSwitch ? (nextView) => {
        if (!disposed && nextView !== currentView) {
          mountActive(nextView);
        }
      } : void 0;
      if (viewMode === "fleet") {
        activeUnmount = mountFleetUi(
          root,
          transport,
          cachedFleetSnapshot,
          (snap) => {
            cachedFleetSnapshot = snap;
          },
          onSwitchView
        );
      } else {
        activeUnmount = mountHudUi(
          root,
          transport,
          cachedHudSnapshot,
          (snap) => {
            cachedHudSnapshot = snap;
          },
          onSwitchView,
          onDiagnosticAttached
        );
      }
    };
    mountActive(currentView);
    return () => {
      disposed = true;
      activeUnmount?.();
      activeUnmount = null;
    };
  }

  // src/ui/transport-sidecar.ts
  var UUID_RE4 = /^[0-9a-f-]{36}$/i;
  function parseColorLuminance(colorValue) {
    const trimmed = colorValue.trim();
    const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
    if (hexMatch) {
      const hex = hexMatch[1];
      const full = hex.length === 3 ? hex.split("").map((ch) => ch + ch).join("") : hex;
      const r = Number.parseInt(full.slice(0, 2), 16) / 255;
      const g = Number.parseInt(full.slice(2, 4), 16) / 255;
      const b = Number.parseInt(full.slice(4, 6), 16) / 255;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
    if (rgbMatch) {
      const r = Number(rgbMatch[1]) / 255;
      const g = Number(rgbMatch[2]) / 255;
      const b = Number(rgbMatch[3]) / 255;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    return null;
  }
  function getThemeQueryOverride() {
    try {
      const raw = new URLSearchParams(window.location.search).get("theme")?.trim().toLowerCase();
      if (raw === "dark" || raw === "light") {
        return raw;
      }
    } catch {
    }
    return void 0;
  }
  function detectResolvedTheme(mediaDark, hostBg, queryOverride) {
    if (queryOverride === "dark" || queryOverride === "light") {
      return queryOverride;
    }
    if (hostBg) {
      const lum = parseColorLuminance(hostBg);
      if (lum !== null) {
        return lum < 0.45 ? "dark" : "light";
      }
    }
    return mediaDark ? "dark" : "light";
  }
  async function sidecarFetch(url, init) {
    if (window.sidecar && typeof window.sidecar.fetch === "function") {
      return window.sidecar.fetch(url, init);
    }
    return window.fetch(url, init);
  }
  function createSidecarHttpTransport(options) {
    const baseUrl = options?.baseUrl ? options.baseUrl.replace(/\/+$/, "") : "";
    const buildUrl = (route, query) => `${baseUrl}${route}${query ? `?${query}` : ""}`;
    return {
      mode: "sidecar-http",
      async fetchHud(params) {
        const sp = new URLSearchParams();
        if (params.conversationId) {
          sp.set("conversationId", params.conversationId);
        }
        if (params.etag) {
          sp.set("etag", params.etag);
        }
        const response = await sidecarFetch(buildUrl("/api/hud", sp.toString()), {
          method: "GET"
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
      },
      async fetchTimeline(params) {
        const sp = new URLSearchParams();
        if (params.conversationId) {
          sp.set("conversationId", params.conversationId);
        }
        if (params.scope) {
          sp.set("scope", params.scope);
        }
        if (params.etag) {
          sp.set("etag", params.etag);
        }
        const response = await sidecarFetch(buildUrl("/api/timeline", sp.toString()), {
          method: "GET"
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
      },
      async fetchFleet(params) {
        const sp = new URLSearchParams();
        if (params.etag) {
          sp.set("etag", params.etag);
        }
        const response = await sidecarFetch(buildUrl("/api/fleet", sp.toString()), {
          method: "GET"
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
      },
      async updateConfig(patch) {
        const response = await sidecarFetch(buildUrl("/api/config", ""), {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(patch)
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
      },
      async openConversation(cascadeId) {
        if (!UUID_RE4.test(cascadeId)) {
          return false;
        }
        const bridge = window.sidecar;
        if (typeof bridge?.focusConversation === "function") {
          bridge.focusConversation(cascadeId);
          return true;
        }
        if (typeof bridge?.ui?.toggleConversation === "function") {
          bridge.ui.toggleConversation(cascadeId);
          return true;
        }
        return false;
      },
      onThemeChange(cb) {
        const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
        let lastHostBg;
        let lastVars;
        const emit = () => {
          const resolved = detectResolvedTheme(
            darkMedia.matches,
            lastHostBg,
            getThemeQueryOverride()
          );
          cb(resolved, lastVars);
        };
        const onMessage = (event) => {
          const payload = event.data;
          if (payload?.type === "theme-change") {
            const cssVariables = payload.payload?.cssVariables;
            if (cssVariables && typeof cssVariables === "object") {
              lastVars = cssVariables;
              const bg = cssVariables["--background"];
              if (typeof bg === "string" && bg.trim()) {
                lastHostBg = bg;
              }
            }
            emit();
          }
        };
        darkMedia.addEventListener("change", emit);
        window.addEventListener("message", onMessage);
        return () => {
          darkMedia.removeEventListener("change", emit);
          window.removeEventListener("message", onMessage);
        };
      }
    };
  }

  // src/ui/main.ts
  function applyResolvedTheme(theme, view) {
    document.documentElement.setAttribute("data-resolved-theme", theme);
    const rootWrapper = document.getElementById("pulse-app");
    if (rootWrapper) {
      rootWrapper.setAttribute("data-resolved-theme", theme);
      rootWrapper.setAttribute("data-view", view);
    }
  }
  function bootstrap() {
    const view = resolvePulseViewMode();
    const transport = createSidecarHttpTransport();
    const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
    const initialTheme = detectResolvedTheme(
      darkMedia.matches,
      void 0,
      getThemeQueryOverride()
    );
    applyResolvedTheme(initialTheme, view);
    transport.onThemeChange((resolvedTheme) => {
      applyResolvedTheme(resolvedTheme, view);
    });
    const mountRoot = document.getElementById("app") ?? document.body;
    mountPulseUi(mountRoot, { transport, initialView: view });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})();
