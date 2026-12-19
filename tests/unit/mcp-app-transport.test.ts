import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  McpUiInitializedNotificationSchema,
  McpUiInitializeRequestSchema,
  McpUiSizeChangedNotificationSchema,
  McpUiUpdateModelContextRequestSchema,
} from '@modelcontextprotocol/ext-apps';
import { MCP_APP_MAX_CLIENT_CONCURRENCY } from '../../src/types/mcp-app';
import type {
  CascadeNodeView,
  HudSnapshotResponse,
  PulseUserConfig,
} from '../../src/types/telemetry';
import {
  formatNodeDiagnosticText,
  formatTurnDiagnosticText,
  isAbnormalNode,
} from '../../src/ui/hud-view';
import {
  applyHostContextToDocument,
  createMcpAppBridgeTransport,
  createMcpAppClient,
  MCP_APP_PROTOCOL_VERSION,
  sanitizeCssVariables,
  setupSizeChangedNotifications,
  type McpAppMessageTarget,
  type McpAppMessageWindow,
} from '../../src/ui/transport-mcp-app';

interface PostedFrame {
  jsonrpc: string;
  id?: number | string;
  method?: string;
  params?: Record<string, unknown>;
}

function createMockHostHarness() {
  const posted: PostedFrame[] = [];
  const listeners = new Set<(ev: MessageEvent) => void>();

  const parent: McpAppMessageTarget = {
    postMessage(message: unknown) {
      posted.push(message as PostedFrame);
    },
  };

  const eventWindow: McpAppMessageWindow = {
    parent,
    addEventListener(type, listener) {
      if (type === 'message') {
        listeners.add(listener);
      }
    },
    removeEventListener(type, listener) {
      if (type === 'message') {
        listeners.delete(listener);
      }
    },
  };

  const emitFromHost = (data: unknown, source: unknown = parent) => {
    const ev = { data, source } as MessageEvent;
    for (const listener of [...listeners]) {
      listener(ev);
    }
  };

  return { posted, parent, eventWindow, emitFromHost, listenerCount: () => listeners.size };
}

function createMockDocument() {
  const attrs = new Map<string, string>();
  const styleProps = new Map<string, string>();
  const appAttrs = new Map<string, string>();
  const headChildren: Array<{ id: string; textContent: string }> = [];

  const doc = {
    documentElement: {
      setAttribute(name: string, value: string) {
        attrs.set(name, value);
      },
      getAttribute(name: string) {
        return attrs.get(name) ?? null;
      },
      style: {
        colorScheme: '',
        setProperty(name: string, value: string) {
          styleProps.set(name, value);
        },
      },
    },
    head: {
      appendChild(node: { id: string; textContent: string }) {
        headChildren.push(node);
      },
    },
    getElementById(id: string) {
      if (id === 'pulse-app') {
        return {
          setAttribute(name: string, value: string) {
            appAttrs.set(name, value);
          },
          getAttribute(name: string) {
            return appAttrs.get(name) ?? null;
          },
        };
      }
      return headChildren.find((c) => c.id === id) ?? null;
    },
    createElement() {
      return { id: '', textContent: '' };
    },
  };

  return {
    doc: doc as unknown as Document,
    attrs,
    styleProps,
    appAttrs,
    headChildren,
  };
}

function makeSampleNode(overrides?: Partial<CascadeNodeView>): CascadeNodeView {
  return {
    cascadeId: '11111111-2222-3333-4444-555555555555',
    rootCascadeId: '11111111-2222-3333-4444-555555555555',
    parentCascadeId: null,
    kind: 'root',
    title: 'Sample Root Session',
    role: 'orchestrator',
    typeName: null,
    depth: 0,
    status: 'CASCADE_RUN_STATUS_RUNNING',
    phase: 'ERROR_OR_QUOTA',
    phaseStartedAt: '2026-12-19T00:00:00.000Z',
    phaseElapsedMs: 1200,
    requestedModel: {
      raw: 'MODEL_PLACEHOLDER_M532',
      displayName: 'Gemini Neon (High)',
      modelId: 'gemini-4-neon',
      source: 'user',
    },
    servedModel: {
      responseModel: 'gemini-helium',
      displayName: 'Gemini Helium (High)',
      modelEnum: 'MODEL_PLACEHOLDER_M525',
      family: 'gemini',
      effortTier: 'high',
      tier: 'workhorse',
    },
    routingStatus: 'mismatch_or_fallback',
    retryCount: 2,
    lastTool: null,
    stepCount: 12,
    turnCount: 4,
    streamingTokPerSec: null,
    contextWindow: {
      estimatedTokensUsed: 180_000,
      maxContextTokens: 200_000,
      pct: 90,
      level: 'critical_85',
    },
    cacheHitPct: 82.4,
    tokens: {
      inputTokens: 1000,
      cacheReadTokens: 4680,
      outputTokens: 600,
      thinkingOutputTokens: 200,
      responseOutputTokens: 400,
    },
    deltaQuota5hPct: 1.25,
    lastTtftMs: 420,
    lastStreamingMs: 850,
    lastModifiedTime: '2026-12-19T00:00:00.000Z',
    spawnStepIndex: null,
    childrenIds: [],
    ...overrides,
  };
}

function makeSampleHudSnapshot(overrides?: Partial<HudSnapshotResponse>): HudSnapshotResponse {
  const node = makeSampleNode();
  return {
    etag: 'etag-hud-1',
    generatedAt: '2026-12-19T00:00:00.000Z',
    hostConnected: true,
    activeConversationId: node.cascadeId,
    rootCascadeId: node.cascadeId,
    breadcrumb: [],
    activeNode: node,
    treeNodes: [node],
    smartGovernanceBanner: {
      active: false,
      heavyConcurrentCount: 0,
      gemini5hRemainingPct: 72.5,
      estimatedBurnPctPerMin: null,
      message: null,
    },
    quota: {
      fetchedAt: '2026-12-19T00:00:00.000Z',
      buckets: [],
      gemini5h: {
        bucketId: 'gemini-5h',
        displayName: 'Gemini 5h',
        window: '5h',
        remainingFraction: 0.725,
        remainingPct: 72.5,
        resetTime: '2026-12-19T04:00:00.000Z',
        resetInSeconds: 14400,
        resetInLabel: '4h 0m',
        isLowAlert: false,
      },
      geminiWeekly: null,
      thirdParty5h: null,
      thirdPartyWeekly: null,
      treeNetDelta5hPct: 1.25,
      burnRate5hPctPerMin: null,
    },
    config: {
      version: 1,
      inlineStampMode: 'smart',
      hudSortMode: 'active-first',
      timelineScope: 'tree',
      stampOnOrchestratorHandoff: false,
      preview2027CachePricing: false,
      pricingOverrides: {},
      smartThresholds: {
        contextWarnPct: 70,
        contextCriticalPct: 85,
        stampContextTriggerPct: 75,
        quotaLowTriggerPct: 20,
        heavyConcurrentAlertCount: 3,
        heavyQuotaThresholdPct: 40,
      },
      pollIntervalsMs: { active: 1000, idle: 2500, quota: 15000, modelConfig: 60000 },
      updatedAt: '2026-12-19T00:00:00.000Z',
    },
    warnings: [],
    ...overrides,
  };
}

describe('SEP-1865 zero-dep MCP App transport (wire-conformance)', () => {
  it('completes ui/initialize -> ui/notifications/initialized matching official Zod schemas', async () => {
    const harness = createMockHostHarness();
    const client = createMcpAppClient({
      eventWindow: harness.eventWindow,
      applyHostStyles: false,
      requestTimeoutMs: 2000,
    });

    const connectPromise = client.connect();
    assert.equal(harness.posted.length, 1);

    const initFrame = harness.posted[0];
    assert.equal(initFrame.jsonrpc, '2.0');
    assert.equal(initFrame.method, 'ui/initialize');
    assert.equal(initFrame.params?.protocolVersion, MCP_APP_PROTOCOL_VERSION);
    assert.equal(McpUiInitializeRequestSchema.safeParse(initFrame).success, true);

    // Spoofed message from non-parent source must be ignored
    harness.emitFromHost(
      {
        jsonrpc: '2.0',
        id: initFrame.id,
        result: { protocolVersion: MCP_APP_PROTOCOL_VERSION, hostContext: { theme: 'light' } },
      },
      { spoofed: true }
    );
    assert.equal(harness.posted.length, 1);

    // Valid response from host parent
    harness.emitFromHost({
      jsonrpc: '2.0',
      id: initFrame.id,
      result: {
        protocolVersion: MCP_APP_PROTOCOL_VERSION,
        hostInfo: { name: 'antigravity-mock', version: '2.0.0' },
        hostContext: {
          theme: 'dark',
          styles: {
            variables: {
              '--color-background-primary': '#100f0f',
              'unsafe-prop': 'red',
            },
          },
        },
      },
    });

    const result = await connectPromise;
    assert.equal(result.protocolVersion, MCP_APP_PROTOCOL_VERSION);
    assert.equal(harness.posted.length, 2);

    const initializedFrame = harness.posted[1];
    assert.equal(initializedFrame.jsonrpc, '2.0');
    assert.equal(initializedFrame.method, 'ui/notifications/initialized');
    assert.equal(McpUiInitializedNotificationSchema.safeParse(initializedFrame).success, true);

    // Non-custom CSS vars are stripped
    assert.deepEqual(sanitizeCssVariables(client.getHostContext()?.styles?.variables), {
      '--color-background-primary': '#100f0f',
    });

    client.dispose();
    assert.equal(harness.listenerCount(), 0);
  });

  it('applies hostContext theme, CSS vars, and font style element cleanly', () => {
    const mockDoc = createMockDocument();
    const resolved = applyHostContextToDocument(
      {
        styles: {
          variables: {
            '--color-background-primary': '#100f0f',
            '--color-text-primary': '#cecdc3',
            color: 'red',
          },
          css: {
            fonts: '@font-face { font-family: "TestHost"; src: local("sans-serif"); }',
          },
        },
      },
      mockDoc.doc
    );

    assert.equal(resolved, 'dark');
    assert.equal(mockDoc.attrs.get('data-resolved-theme'), 'dark');
    assert.equal(mockDoc.appAttrs.get('data-resolved-theme'), 'dark');
    assert.equal(mockDoc.styleProps.get('--color-background-primary'), '#100f0f');
    assert.equal(mockDoc.styleProps.has('color'), false);
    assert.equal(mockDoc.headChildren.length, 1);
    assert.equal(mockDoc.headChildren[0].id, '__mcp-host-fonts');
  });

  it('enforces FIFO <= 2 concurrency semaphore on tools/call', async () => {
    const harness = createMockHostHarness();
    const client = createMcpAppClient({
      eventWindow: harness.eventWindow,
      applyHostStyles: false,
      requestTimeoutMs: 5000,
    });

    let activeCount = 0;
    let peakCount = 0;

    const calls = [1, 2, 3, 4, 5, 6].map((idx) =>
      client.callServerTool('pulse_app_poll_snapshot', { view: 'hud', etag: `e-${idx}` })
    );

    // Wait a microtask tick for semaphore dispatch
    await Promise.resolve();
    activeCount = harness.posted.length;
    peakCount = Math.max(peakCount, activeCount);
    assert.equal(activeCount, MCP_APP_MAX_CLIENT_CONCURRENCY);

    // Drain FIFO one by one and confirm never > 2 in flight
    let responded = 0;
    while (responded < 6) {
      const nextFrame = harness.posted[responded];
      assert.ok(nextFrame, `missing frame ${responded}`);
      const inFlight = harness.posted.length - responded;
      peakCount = Math.max(peakCount, inFlight);
      assert.ok(inFlight <= MCP_APP_MAX_CLIENT_CONCURRENCY, `inFlight=${inFlight} > 2`);

      harness.emitFromHost({
        jsonrpc: '2.0',
        id: nextFrame.id,
        result: { structuredContent: { unchanged: true, etag: `e-${responded + 1}` } },
      });
      responded += 1;
      await Promise.resolve();
      await Promise.resolve();
    }

    const results = await Promise.all(calls);
    assert.equal(peakCount, MCP_APP_MAX_CLIENT_CONCURRENCY);
    assert.deepEqual(results[0], { unchanged: true, etag: 'e-1' });

    client.dispose();
  });

  it('handles 34B ETag hits, JSON text fallback, immediate set_config, and clipboard openConversation', async () => {
    const harness = createMockHostHarness();
    const copied: string[] = [];
    const client = createMcpAppClient({
      eventWindow: harness.eventWindow,
      applyHostStyles: false,
      requestTimeoutMs: 2000,
    });
    const transport = createMcpAppBridgeTransport({
      client,
      eventWindow: harness.eventWindow,
      clipboard: {
        async writeText(text) {
          copied.push(text);
        },
      },
    });

    // 1. fetchHud -> 34B unchanged ETag hit
    const hudPromise = transport.fetchHud({ etag: 'etag-1' });
    await Promise.resolve();
    const hudFrame = harness.posted[0];
    assert.equal(hudFrame.method, 'tools/call');
    assert.equal(hudFrame.params?.name, 'pulse_app_poll_snapshot');
    harness.emitFromHost({
      jsonrpc: '2.0',
      id: hudFrame.id,
      result: { structuredContent: { unchanged: true, etag: 'etag-1' } },
    });
    assert.deepEqual(await hudPromise, { unchanged: true, etag: 'etag-1' });

    // 2. fetchTimeline -> text-block JSON fallback
    const tlPromise = transport.fetchTimeline({ scope: 'tree', etag: null });
    await Promise.resolve();
    const tlFrame = harness.posted[1];
    harness.emitFromHost({
      jsonrpc: '2.0',
      id: tlFrame.id,
      result: {
        content: [{ type: 'text', text: JSON.stringify({ unchanged: true, etag: 'etag-tl' }) }],
      },
    });
    assert.deepEqual(await tlPromise, { unchanged: true, etag: 'etag-tl' });

    // 3. updateConfig -> immediate pulse_app_set_config omitting pricingOverrides
    const cfgPromise = transport.updateConfig({
      inlineStampMode: 'every-turn',
      stampOnOrchestratorHandoff: true,
      preview2027CachePricing: true,
      pricingOverrides: { 'gemini-helium': { inputUsdPer1M: 99 } },
    });
    await Promise.resolve();
    const cfgFrame = harness.posted[2];
    assert.equal(cfgFrame.params?.name, 'pulse_app_set_config');
    const cfgArgs = cfgFrame.params?.arguments as Record<string, unknown>;
    assert.equal(cfgArgs.inlineStampMode, 'every-turn');
    assert.equal(cfgArgs.stampOnOrchestratorHandoff, true);
    assert.equal(cfgArgs.preview2027CachePricing, true);
    assert.equal('pricingOverrides' in cfgArgs, false);

    harness.emitFromHost({
      jsonrpc: '2.0',
      id: cfgFrame.id,
      result: { structuredContent: makeSampleHudSnapshot().config as PulseUserConfig },
    });
    await cfgPromise;

    // 4. openConversation copies UUID and returns false
    const cid = '11111111-2222-3333-4444-555555555555';
    assert.equal(await transport.openConversation(cid), false);
    assert.deepEqual(copied, [cid]);

    // 5. Never auto-emitted ui/update-model-context
    assert.equal(
      harness.posted.some((f) => f.method === 'ui/update-model-context'),
      false
    );

    client.dispose();
  });

  it('emits click-only ui/update-model-context & size-changed matching official Zod schemas', async () => {
    const harness = createMockHostHarness();
    const client = createMcpAppClient({
      eventWindow: harness.eventWindow,
      applyHostStyles: false,
      requestTimeoutMs: 2000,
    });
    const transport = createMcpAppBridgeTransport({ client, eventWindow: harness.eventWindow });

    // Oversized diagnostic text must be clipped < 600 chars
    const longDiag = 'x'.repeat(900);
    const diagPromise = transport.attachNodeDiagnostics!(longDiag, 'orchestrator');
    await Promise.resolve();

    const ctxFrame = harness.posted[0];
    assert.equal(ctxFrame.method, 'ui/update-model-context');
    assert.equal(McpUiUpdateModelContextRequestSchema.safeParse(ctxFrame).success, true);
    const blocks = ctxFrame.params?.content as Array<{ type: string; text: string }>;
    assert.equal(blocks[0].type, 'text');
    assert.ok(blocks[0].text.startsWith('[orchestrator] '));
    assert.ok(blocks[0].text.length < 600, `expected < 600 chars, got ${blocks[0].text.length}`);

    harness.emitFromHost({ jsonrpc: '2.0', id: ctxFrame.id, result: {} });
    await diagPromise;

    // setupSizeChangedNotifications emits deduplicated size-changed notification
    const fakeEl = {
      scrollWidth: 440,
      scrollHeight: 288,
      getBoundingClientRect: () => ({ width: 440, height: 288 }),
    } as unknown as HTMLElement;
    const stopResize = setupSizeChangedNotifications(client, fakeEl);
    const sizeFrame = harness.posted[1];
    assert.equal(sizeFrame.method, 'ui/notifications/size-changed');
    assert.deepEqual(sizeFrame.params, { width: 440, height: 288 });
    assert.equal(McpUiSizeChangedNotificationSchema.safeParse(sizeFrame).success, true);
    stopResize();

    client.dispose();
  });

  it('formats Workspace-honest node & turn diagnostic text and enforces zero fetch/eval/crypto hygiene', () => {
    const node = makeSampleNode();
    assert.equal(isAbnormalNode(node), true);

    const consumerSnap = makeSampleHudSnapshot();
    const consumerText = formatNodeDiagnosticText(node, consumerSnap);
    assert.ok(consumerText.includes('Model Pulse 诊断'));
    assert.ok(consumerText.includes('5h余量=72.5%'));
    assert.ok(consumerText.length < 600);

    const wsSnap = makeSampleHudSnapshot({
      quota: {
        ...consumerSnap.quota,
        billingRegime: {
          regime: 'workspace_shared_team',
          label: 'Gemini Teams Quota',
          showConsumerCountdowns: false,
          showCreditsUpsell: false,
          thirdPartyAvailable: true,
          noQuotaFallbackWarning: false,
          reason: 'Shared Workspace pool',
        },
      },
    });
    const wsText = formatNodeDiagnosticText(node, wsSnap);
    assert.ok(wsText.includes('计费=Gemini Teams Quota'));
    assert.equal(wsText.includes('5h余量='), false);
    assert.equal(wsText.includes('workspace_shared_team'), false);
    assert.equal(wsText.includes('72.5%'), false);

    const turnText = formatTurnDiagnosticText(
      {
        turnIndex: 3,
        cascadeId: node.cascadeId,
        cascadeTitle: 'Sample Root',
        role: 'planner',
        stepIndices: [4],
        timestamp: '2026-12-19T00:00:00.000Z',
        requestedLabel: 'Gemini Neon (High)',
        servedModelDisplayName: 'Gemini Neon (High)',
        responseModel: 'gemini-4-neon',
        tier: 'apex',
        routingChangedFromPrevTurn: false,
        ttftMs: 500,
        streamingMs: 300,
        totalMs: 800,
        inputTokens: 1000,
        cacheReadTokens: 4000,
        cacheHitPct: 80,
        outputTokens: 1200,
        thinkingOutputTokens: 1000,
        responseOutputTokens: 200,
        thinkingRatioPct: 83.3,
        retryCount: 0,
        contextUsedTokens: 5000,
        contextMaxTokens: 200_000,
        contextPct: 2.5,
        deltaQuota5hPct: null,
        apiProvider: null,
      },
      wsSnap
    );
    assert.ok(turnText.includes('Model Pulse 诊断'));
    assert.ok(turnText.includes('计费=Gemini Teams Quota'));
    assert.equal(turnText.includes('5h余量='), false);
    assert.equal(turnText.includes('workspace_shared_team'), false);
    assert.ok(turnText.length < 600);

    // Source-level security & tree-shaking isolation guards
    const repoRoot = path.resolve(process.cwd());
    for (const rel of [
      'src/ui/transport-mcp-app.ts',
      'src/apps/mcp-cockpit-entry.ts',
      'src/apps/mcp-card-entry.ts',
    ]) {
      const src = readFileSync(path.join(repoRoot, rel), 'utf8');
      assert.equal(/\bfetch\s*\(/.test(src), false, `unexpected fetch( in ${rel}`);
      assert.equal(/\bnew\s+Function\b/.test(src), false, `unexpected new Function in ${rel}`);
      assert.equal(/\beval\s*\(/.test(src), false, `unexpected eval( in ${rel}`);
      assert.equal(src.includes('node:crypto'), false, `unexpected node:crypto in ${rel}`);
    }
    const stateSrc = readFileSync(path.join(repoRoot, 'src/ui/state.ts'), 'utf8');
    assert.equal(
      stateSrc.includes('transport-sidecar'),
      false,
      'src/ui/state.ts must not import transport-sidecar'
    );
  });
});
