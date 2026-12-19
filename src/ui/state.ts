import type { PulseTransportAdapter } from '../types/mcp-app';
import type {
  FleetSnapshotResponse,
  HudSnapshotResponse,
  InlineStampMode,
  LifecyclePhase,
  PulseUserConfig,
  TimelineSnapshotResponse,
} from '../types/telemetry';
import {
  createFleetView,
  type FleetUiLocalState,
  type FleetViewController,
} from './fleet-view';
import {
  createHudView,
  type HudTabId,
  type HudUiLocalState,
  type HudViewController,
} from './hud-view';

const UUID_RE = /^[0-9a-f-]{36}$/i;
const STAMP_CYCLE: readonly InlineStampMode[] = ['smart', 'every-turn', 'off'];
const ACTIVE_PHASES = new Set<LifecyclePhase>([
  'PRE_FLIGHT',
  'THINKING',
  'STREAMING',
  'TOOL_RUNNING',
  'BLOCKED_APPROVAL',
]);

export type PulseViewMode = 'hud' | 'fleet';

export interface MountPulseUiOptions {
  transport: PulseTransportAdapter;
  initialView?: PulseViewMode;
  initialHudSnapshot?: HudSnapshotResponse | null;
  initialFleetSnapshot?: FleetSnapshotResponse | null;
  allowViewSwitch?: boolean;
  onDiagnosticAttached?: (label: string) => void;
}

export function resolvePulseViewMode(): PulseViewMode {
  const path = window.location.pathname;
  const search = new URLSearchParams(window.location.search);
  if (path === '/fleet' || path.startsWith('/fleet/') || search.get('view') === 'fleet') {
    return 'fleet';
  }
  return 'hud';
}

function resolveRequestedConversationId(): string | null {
  const fromQuery = new URLSearchParams(window.location.search).get('conversationId')?.trim() ?? '';
  if (UUID_RE.test(fromQuery)) {
    return fromQuery;
  }
  const fromHost = window.sidecar?.conversationId?.trim() ?? '';
  if (UUID_RE.test(fromHost)) {
    return fromHost;
  }
  return null;
}

function isDocumentInitiallyHidden(): boolean {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return true;
  }
  try {
    const entries = performance.getEntriesByType?.('visibility-state') as
      | Array<{ name?: string }>
      | undefined;
    if (entries && entries.length > 0 && entries[entries.length - 1]?.name === 'hidden') {
      return true;
    }
  } catch {
    // Ignore unsupported PerformanceVisibilityStateEntry implementations
  }
  return false;
}

function computeAdaptivePollMs(snapshot: HudSnapshotResponse | null): number {
  if (!snapshot) {
    return 1500;
  }
  const hasRunning =
    (snapshot.activeNode && ACTIVE_PHASES.has(snapshot.activeNode.phase)) ||
    snapshot.treeNodes.some((node) => ACTIVE_PHASES.has(node.phase));
  return hasRunning ? 1000 : 2500;
}

function computeFleetAdaptivePollMs(snapshot: FleetSnapshotResponse | null): number {
  if (!snapshot) {
    return 1500;
  }
  return snapshot.activeHeadline.totalRunningNodes > 0 ? 1000 : 2500;
}

function handleOpenConversation(
  transport: PulseTransportAdapter,
  cid: string,
  isDisposed: () => boolean,
  onFallback: (msg: string) => void
): void {
  if (!UUID_RE.test(cid)) {
    return;
  }
  void transport
    .openConversation(cid)
    .then((handled) => {
      if (handled || isDisposed()) {
        return;
      }
      if (transport.mode === 'mcp-app-bridge') {
        onFallback('已复制会话 ID — 请在侧边栏切换');
      } else {
        onFallback(`宿主面板未挂载，无法切换至会话 ${cid.slice(0, 8)}`);
      }
    })
    .catch(() => {
      if (!isDisposed()) {
        onFallback(`无法切换至会话 ${cid.slice(0, 8)}`);
      }
    });
}

function mountFleetUi(
  root: HTMLElement,
  transport: PulseTransportAdapter,
  initialSnapshot: FleetSnapshotResponse | null,
  onSnapshot: (snap: FleetSnapshotResponse) => void,
  onSwitchView?: (view: PulseViewMode) => void
): () => void {
  let disposed = false;
  let paused = isDocumentInitiallyHidden();
  let lastSnapshot: FleetSnapshotResponse | null = initialSnapshot;
  let snapshotReceivedAtMs = Date.now();
  let currentEtag: string | null = initialSnapshot?.etag ?? null;
  let pollTimer: number | null = null;
  let stopwatchTimer: number | null = null;
  let requestSeq = 0;

  const uiState: FleetUiLocalState = {
    expandedTreeIds: new Set<string>(),
    activeWorkspaceUris: [],
    statusMessage: null,
    isLoading: !initialSnapshot,
    burnerSortMode: undefined,
  };

  let view: FleetViewController;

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
      if ('unchanged' in payload && payload.unchanged === true) {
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
        view.showError(`无法读取 Fleet 状态：${msg}`);
      } else {
        uiState.statusMessage = `集群刷新暂不可用 (${msg})`;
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
    activeView: 'fleet',
  });

  if (transport.mode === 'sidecar-http' && typeof window.sidecar?.getWorkspaceUris === 'function') {
    void window.sidecar
      .getWorkspaceUris()
      .then((uris) => {
        if (!disposed && Array.isArray(uris)) {
          uiState.activeWorkspaceUris = uris;
          if (lastSnapshot) {
            renderCurrent();
          }
        }
      })
      .catch(() => {
        // Ignore host workspace lookup failure outside Antigravity iframe
      });
  }

  const unsubscribeWorkspace =
    transport.mode === 'sidecar-http' && typeof window.sidecar?.onWorkspaceChange === 'function'
      ? window.sidecar.onWorkspaceChange((uris) => {
          if (!disposed && Array.isArray(uris)) {
            uiState.activeWorkspaceUris = uris;
            if (lastSnapshot) {
              renderCurrent();
            }
          }
        })
      : null;

  const onVisibilityChange = () => {
    const nowHidden = document.visibilityState === 'hidden';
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

  document.addEventListener('visibilitychange', onVisibilityChange);
  if (lastSnapshot) {
    renderCurrent();
  } else {
    view.showLoading(
      transport.mode === 'mcp-app-bridge'
        ? '正在加载 Pulse Fleet 遥测…'
        : '正在加载 Pulse Fleet 遥测侧车…'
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
    document.removeEventListener('visibilitychange', onVisibilityChange);
    view.destroy();
  };
}

function mountHudUi(
  root: HTMLElement,
  transport: PulseTransportAdapter,
  initialSnapshot: HudSnapshotResponse | null,
  onSnapshot: (snap: HudSnapshotResponse) => void,
  onSwitchView?: (view: PulseViewMode) => void,
  onDiagnosticAttached?: (label: string) => void
): () => void {
  let disposed = false;
  let paused = isDocumentInitiallyHidden();
  let lastSnapshot: HudSnapshotResponse | null = initialSnapshot;
  let snapshotReceivedAtMs = Date.now();
  let currentEtag: string | null = initialSnapshot?.etag ?? null;
  let pollTimer: number | null = null;
  let stopwatchTimer: number | null = null;
  let requestSeq = 0;

  let timelineEtag: string | null = null;
  let timelinePollTimer: number | null = null;
  let timelineEpoch = 0;
  let lastTimelineCid: string | null = null;

  const uiState: HudUiLocalState = {
    activeTab: 'overview',
    expandedIdleGroup: false,
    openPopoverNodeId: null,
    isUpdatingConfig: false,
    statusMessage: null,
    timelineScope: null,
    timelineSnapshot: null,
    timelineLoading: false,
    timelineError: null,
  };

  let view: HudViewController;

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
    if (disposed || paused || uiState.activeTab !== 'timeline') {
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

  const resolveEffectiveTimelineCid = (): string | null => {
    return resolveRequestedConversationId() ?? lastSnapshot?.activeConversationId ?? null;
  };

  const resolveEffectiveTimelineScope = (): 'conversation' | 'tree' => {
    return uiState.timelineScope ?? lastSnapshot?.config.timelineScope ?? 'tree';
  };

  const pollTimelineOnce = async (opts?: { forceOneShot?: boolean }) => {
    const forceOneShot = Boolean(opts?.forceOneShot);
    if (disposed || paused || (!forceOneShot && uiState.activeTab !== 'timeline')) {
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
      const payload = (await transport.fetchTimeline({
        conversationId: effectiveCid,
        scope: effectiveScope,
        etag: timelineEtag,
      })) as TimelineSnapshotResponse | { unchanged: true; etag: string };
      if (
        disposed ||
        epoch !== timelineEpoch ||
        (!forceOneShot && uiState.activeTab !== 'timeline')
      ) {
        return;
      }
      if ('unchanged' in payload && payload.unchanged === true) {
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
      if (
        disposed ||
        epoch !== timelineEpoch ||
        (!forceOneShot && uiState.activeTab !== 'timeline')
      ) {
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      uiState.timelineLoading = false;
      uiState.timelineError = `无法读取调用时间轴 (${msg})`;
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
        etag: currentEtag,
      });
      if (disposed || seq !== requestSeq) {
        return;
      }
      if ('unchanged' in payload && payload.unchanged === true) {
        currentEtag = payload.etag;
        return;
      }
      lastSnapshot = payload;
      onSnapshot(payload);
      currentEtag = payload.etag;
      snapshotReceivedAtMs = Date.now();
      uiState.statusMessage = null;
      renderCurrent();

      if (uiState.activeTab === 'timeline') {
        const nextTimelineCid = resolveEffectiveTimelineCid();
        if (nextTimelineCid !== lastTimelineCid) {
          timelineEtag = null;
          uiState.timelineLoading = true;
          void pollTimelineOnce();
        }
      } else if (
        payload.quota.billingRegime &&
        !payload.quota.billingRegime.showConsumerCountdowns &&
        !uiState.timelineSnapshot &&
        !uiState.timelineLoading
      ) {
        uiState.timelineLoading = true;
        void pollTimelineOnce({ forceOneShot: true });
      }
    } catch (err) {
      if (disposed || seq !== requestSeq) {
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (!lastSnapshot) {
        view.showError(`无法读取 HUD 状态：${msg}`);
      } else {
        uiState.statusMessage = `刷新暂不可用 (${msg})`;
        renderCurrent();
      }
    } finally {
      scheduleNextPoll();
    }
  };

  const applyConfigPatch = async (
    patch: Partial<
      Pick<
        PulseUserConfig,
        | 'hudSortMode'
        | 'inlineStampMode'
        | 'timelineScope'
        | 'stampOnOrchestratorHandoff'
        | 'preview2027CachePricing'
      >
    >
  ) => {
    if (disposed) {
      return;
    }
    const previousConfig = lastSnapshot ? { ...lastSnapshot.config } : null;
    if (lastSnapshot) {
      lastSnapshot = {
        ...lastSnapshot,
        config: {
          ...lastSnapshot.config,
          ...patch,
        },
      };
    }
    currentEtag = null;
    if ('preview2027CachePricing' in patch) {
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
          config: updatedConfig,
        };
        onSnapshot(lastSnapshot);
      }
      uiState.isUpdatingConfig = false;
      renderCurrent();
      void pollOnce();
      if ('preview2027CachePricing' in patch && !paused) {
        void pollTimelineOnce({ forceOneShot: uiState.activeTab !== 'timeline' });
      }
    } catch (err) {
      if (disposed) {
        return;
      }
      if (lastSnapshot && previousConfig) {
        lastSnapshot = {
          ...lastSnapshot,
          config: previousConfig,
        };
      }
      uiState.isUpdatingConfig = false;
      uiState.statusMessage = `配置保存失败: ${err instanceof Error ? err.message : String(err)}`;
      renderCurrent();
    }
  };

  const applyTimelineScope = async (nextScope: 'conversation' | 'tree') => {
    if (disposed) {
      return;
    }
    const currentEffective = uiState.timelineScope ?? lastSnapshot?.config.timelineScope ?? 'tree';
    if (currentEffective === nextScope && uiState.timelineSnapshot?.scope === nextScope) {
      return;
    }
    uiState.timelineScope = nextScope;
    if (lastSnapshot) {
      lastSnapshot = {
        ...lastSnapshot,
        config: {
          ...lastSnapshot.config,
          timelineScope: nextScope,
        },
      };
    }
    timelineEtag = null;
    currentEtag = null;
    uiState.timelineLoading = true;
    uiState.timelineError = null;
    renderCurrent();

    if (uiState.activeTab === 'timeline' && !paused) {
      void pollTimelineOnce();
    }

    try {
      const updatedConfig = await transport.updateConfig({ timelineScope: nextScope });
      if (!disposed && lastSnapshot) {
        lastSnapshot = {
          ...lastSnapshot,
          config: updatedConfig,
        };
        onSnapshot(lastSnapshot);
        renderCurrent();
      }
    } catch {
      // Keep local scope toggle responsive in standalone browser preview without token
    }
  };

  const attachDiagnosticsFn = transport.attachNodeDiagnostics;

  view = createHudView(root, {
    onTabChange(tab: HudTabId) {
      if (uiState.activeTab !== tab) {
        uiState.activeTab = tab;
        if (tab === 'timeline') {
          timelineEtag = null;
          uiState.timelineLoading = true;
          uiState.timelineError = null;
          renderCurrent();
          if (!paused) {
            void pollTimelineOnce();
          }
        } else if (tab === 'quota') {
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
      const currentMode = lastSnapshot?.config.inlineStampMode ?? 'smart';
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
    onAttachDiagnostics: attachDiagnosticsFn
      ? ({ label, summaryText }) => {
          void attachDiagnosticsFn(summaryText, label)
            .then(() => {
              if (!disposed) {
                uiState.statusMessage = '已附加诊断到下一条消息';
                onDiagnosticAttached?.(label);
                renderCurrent();
              }
            })
            .catch((err) => {
              if (!disposed) {
                uiState.statusMessage = `诊断附加失败: ${err instanceof Error ? err.message : String(err)}`;
                renderCurrent();
              }
            });
        }
      : undefined,
    onSwitchView,
    activeView: 'hud',
  });

  const onVisibilityChange = () => {
    const nowHidden = document.visibilityState === 'hidden';
    if (nowHidden) {
      paused = true;
      clearTimers();
      return;
    }
    if (paused) {
      paused = false;
      startStopwatch();
      void pollOnce();
      if (uiState.activeTab === 'timeline') {
        void pollTimelineOnce();
      }
    }
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  if (lastSnapshot) {
    renderCurrent();
  } else {
    view.showLoading(
      transport.mode === 'mcp-app-bridge'
        ? '正在连接 Model Pulse…'
        : '正在连接 Model Pulse Sidecar…'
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
    document.removeEventListener('visibilitychange', onVisibilityChange);
    view.destroy();
  };
}

export function mountPulseUi(root: HTMLElement, options: MountPulseUiOptions): () => void {
  const { transport, allowViewSwitch = false, onDiagnosticAttached } = options;
  let disposed = false;
  let currentView: PulseViewMode = options.initialView ?? resolvePulseViewMode();
  let cachedHudSnapshot: HudSnapshotResponse | null = options.initialHudSnapshot ?? null;
  let cachedFleetSnapshot: FleetSnapshotResponse | null = options.initialFleetSnapshot ?? null;
  let activeUnmount: (() => void) | null = null;

  const setRootViewAttr = (viewMode: PulseViewMode) => {
    const rootWrapper =
      typeof document !== 'undefined' ? document.getElementById('pulse-app') : null;
    if (rootWrapper) {
      rootWrapper.setAttribute('data-view', viewMode);
    }
  };

  const mountActive = (viewMode: PulseViewMode) => {
    activeUnmount?.();
    activeUnmount = null;
    currentView = viewMode;
    setRootViewAttr(viewMode);

    const onSwitchView = allowViewSwitch
      ? (nextView: PulseViewMode) => {
          if (!disposed && nextView !== currentView) {
            mountActive(nextView);
          }
        }
      : undefined;

    if (viewMode === 'fleet') {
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
