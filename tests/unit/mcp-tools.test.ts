import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  dispatchToolCall,
  findBottleneckBucket,
  handleJsonRpcMessage,
  SIDECAR_PILL_MARKDOWN,
} from '../../src/mcp/server';
import {
  MCP_APP_EXTENSION_KEY,
  MCP_APP_INIT_PAYLOAD_MAX_BYTES,
  MCP_APP_MIME_TYPE,
  type McpAppCardPayload,
  type McpAppCockpitPayload,
} from '../../src/types/mcp-app';
import { loadConfig } from '../../src/state/config-store';
import { getStatePaths, type LiveSnapshotFile, writeJsonAtomic } from '../../src/state/state-dir';
import type {
  CascadeNodeView,
  ComputeBudgetAdvice,
  ModelTier,
  PulseUserConfig,
  QuotaSummaryView,
} from '../../src/types/telemetry';

const CID_1 = '11111111-1111-4111-8111-111111111111';
const CID_2 = '22222222-2222-4222-8222-222222222222';
const CID_3 = '33333333-3333-4333-8333-333333333333';
const CID_4 = '44444444-4444-4444-8444-444444444444';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'pulse-mcp-tools-'): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function makeNode(
  cascadeId: string,
  overrides: Partial<CascadeNodeView> = {}
): CascadeNodeView {
  return {
    cascadeId,
    rootCascadeId: CID_1,
    parentCascadeId: cascadeId === CID_1 ? null : CID_1,
    kind: cascadeId === CID_1 ? 'root' : 'subagent',
    title: `Cascade ${cascadeId.slice(0, 8)}`,
    role: cascadeId === CID_1 ? null : 'Worker',
    typeName: null,
    depth: cascadeId === CID_1 ? 0 : 1,
    status: 'CASCADE_RUN_STATUS_RUNNING',
    phase: 'THINKING',
    phaseStartedAt: '2026-11-14T10:00:00.000Z',
    phaseElapsedMs: 2_500,
    requestedModel: { raw: 'auto', displayName: 'Auto', modelId: 'auto', source: 'user' },
    servedModel: {
      responseModel: 'gemini-4-carbon',
      displayName: 'Gemini 4 Carbon (High)',
      modelEnum: 'MODEL_PLACEHOLDER_M427',
      family: 'gemini',
      effortTier: 'high',
      tier: 'apex' as ModelTier,
    },
    routingStatus: 'routed',
    retryCount: 0,
    lastTool: null,
    stepCount: 4,
    turnCount: 1,
    streamingTokPerSec: null,
    contextWindow: {
      estimatedTokensUsed: 32_000,
      maxContextTokens: 256_000,
      pct: 12.5,
      level: 'normal',
    },
    cacheHitPct: 75,
    tokens: {
      inputTokens: 2_000,
      cacheReadTokens: 6_000,
      outputTokens: 500,
      thinkingOutputTokens: 200,
      responseOutputTokens: 300,
    },
    deltaQuota5hPct: 0.05,
    lastTtftMs: 400,
    lastStreamingMs: 1_200,
    lastModifiedTime: '2026-11-14T10:00:05.000Z',
    spawnStepIndex: null,
    childrenIds: [],
    ...overrides,
  };
}

function makeQuota(
  gemini5hRemainingPct: number | null,
  overrides: {
    geminiWeeklyRemainingPct?: number | null;
    thirdParty5hRemainingPct?: number | null;
    thirdPartyWeeklyRemainingPct?: number | null;
  } = {}
): QuotaSummaryView {
  const g5h =
    gemini5hRemainingPct === null
      ? null
      : {
          bucketId: 'gemini-5h',
          displayName: 'Gemini 5h',
          window: '5h',
          remainingFraction: gemini5hRemainingPct / 100,
          remainingPct: gemini5hRemainingPct,
          resetTime: '2026-11-14T12:00:00.000Z',
          resetInSeconds: 7200,
          resetInLabel: '2h 0m',
          isLowAlert: gemini5hRemainingPct < 15,
        };
  const gWkPct =
    overrides.geminiWeeklyRemainingPct === undefined ? 90.0 : overrides.geminiWeeklyRemainingPct;
  const gWk =
    gWkPct === null
      ? null
      : {
          bucketId: 'gemini-weekly',
          displayName: 'Gemini Weekly',
          window: 'weekly',
          remainingFraction: gWkPct / 100,
          remainingPct: gWkPct,
          resetTime: '2026-11-20T00:00:00.000Z',
          resetInSeconds: 480000,
          resetInLabel: '5d 13h',
          isLowAlert: gWkPct < 15,
        };
  const p3_5hPct =
    overrides.thirdParty5hRemainingPct === undefined ? null : overrides.thirdParty5hRemainingPct;
  const p3_5h =
    p3_5hPct === null
      ? null
      : {
          bucketId: '3p-5h',
          displayName: '3P 5h',
          window: '5h',
          remainingFraction: p3_5hPct / 100,
          remainingPct: p3_5hPct,
          resetTime: '2026-11-14T12:30:00.000Z',
          resetInSeconds: 9000,
          resetInLabel: '2h 30m',
          isLowAlert: p3_5hPct < 20,
        };
  const p3_wkPct =
    overrides.thirdPartyWeeklyRemainingPct === undefined
      ? null
      : overrides.thirdPartyWeeklyRemainingPct;
  const p3_wk =
    p3_wkPct === null
      ? null
      : {
          bucketId: '3p-weekly',
          displayName: '3P Weekly',
          window: 'weekly',
          remainingFraction: p3_wkPct / 100,
          remainingPct: p3_wkPct,
          resetTime: '2026-11-20T06:00:00.000Z',
          resetInSeconds: 500000,
          resetInLabel: '5d 19h',
          isLowAlert: p3_wkPct < 15,
        };
  const buckets = [g5h, gWk, p3_5h, p3_wk].filter((b): b is NonNullable<typeof b> => b !== null);
  return {
    fetchedAt: '2026-11-14T10:00:10.000Z',
    buckets,
    gemini5h: g5h,
    geminiWeekly: gWk,
    thirdParty5h: p3_5h,
    thirdPartyWeekly: p3_wk,
    treeNetDelta5hPct: 0.05,
    burnRate5hPctPerMin: 0.1,
  };
}

function writeSnapshot(
  stateDir: string,
  options: {
    nowMs: number;
    activeCid?: string | null;
    nodes?: CascadeNodeView[];
    quotaPct?: number | null;
    quotaOverrides?: {
      geminiWeeklyRemainingPct?: number | null;
      thirdParty5hRemainingPct?: number | null;
      thirdPartyWeeklyRemainingPct?: number | null;
    };
    hostConnected?: boolean;
  }
): void {
  const paths = getStatePaths(stateDir);
  const nodesByCascadeId: Record<string, CascadeNodeView> = {};
  for (const node of options.nodes ?? []) {
    nodesByCascadeId[node.cascadeId] = node;
  }
  const quota = makeQuota(
    options.quotaPct === undefined ? 80 : options.quotaPct,
    options.quotaOverrides
  );
  const generatedAt = new Date(options.nowMs).toISOString();
  const hostConnected = options.hostConnected ?? true;
  const snapshot: LiveSnapshotFile = {
    schemaVersion: 1,
    updatedAt: generatedAt,
    hostConnected,
    activeConversationId: options.activeCid ?? null,
    nodesByCascadeId,
    fleet: {
      etag: 'test-etag',
      generatedAt,
      hostConnected,
      activeHeadline: {
        runningRoots: 1,
        runningSubagents: Math.max(0, (options.nodes?.length ?? 1) - 1),
        totalRunningNodes: options.nodes?.length ?? 0,
        modelHistogram: [],
      },
      projects: [],
      topQuotaBurners: [],
      quota,
    },
    quota,
  };
  writeJsonAtomic(paths.liveSnapshot, snapshot);
}

function parseToolPayload<T>(res: { content: Array<{ text: string }> }): T {
  return JSON.parse(res.content[0].text) as T;
}

describe('mcp/server tools — compute budget, preferences, status cards & optional LS refresh', () => {
  it('RTM-14 & RTM-19: pulse_get_compute_budget enforces exact quota, Smart Governance, fanout, and context thresholds', async () => {
    const nowMs = Date.parse('2026-11-14T10:00:10.000Z');
    const stateDir = makeTempDir();
    const ctx = { stateDir, env: {}, nowMs: () => nowMs };

    // 1. Disconnected / missing snapshot -> inherit + warning
    const disconnectedRes = await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx);
    assert.notEqual(disconnectedRes.isError, true);
    const disconnectedAdvice = parseToolPayload<ComputeBudgetAdvice>(disconnectedRes);
    assert.equal(disconnectedAdvice.recommendedSubagentModel, 'inherit');
    assert.equal(disconnectedAdvice.recommendedDisplayModel, null);
    assert.equal(disconnectedAdvice.bottleneckBucket, null);
    assert.equal(disconnectedAdvice.crossFamilyFallbackSuggested, false);
    assert.equal(disconnectedAdvice.quota.thirdPartyWeeklyRemainingPct, null);
    assert.ok(
      disconnectedAdvice.warnings.some((w) => w.includes('Live quota telemetry unavailable'))
    );
    assert.ok(
      disconnectedAdvice.warnings.some((w) => w.includes('Host telemetry disconnected'))
    );

    // 2. 24.9% (< 25%) -> flash
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 24.9 });
    const p249 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(p249.recommendedSubagentModel, 'flash');
    assert.equal(p249.recommendedDisplayModel, 'Gemini Helium (Medium)');
    assert.equal(p249.crossFamilyFallbackSuggested, false);
    assert.equal(p249.bottleneckBucket?.bucketId, 'gemini-5h');

    // 3. 25.0% -> pro (replaces illegal 'argon', D-012)
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 25.0 });
    const p250 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(p250.recommendedSubagentModel, 'pro');
    assert.equal(p250.recommendedDisplayModel, 'Gemini Helium (High)');
    assert.equal(p250.crossFamilyFallbackSuggested, false);

    // 4. 44.9% -> pro
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 44.9 });
    const p449 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(p449.recommendedSubagentModel, 'pro');
    assert.equal(p449.recommendedDisplayModel, 'Gemini Helium (High)');

    // 5. 45.0% -> inherit
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 45.0 });
    const p450 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(p450.recommendedSubagentModel, 'inherit');
    assert.equal(p450.recommendedDisplayModel, 'Gemini 4 Carbon (High)');

    // 6. 3 running apex nodes & 39.0% (< 40%) -> flash
    const threeApex = [
      makeNode(CID_1, { childrenIds: [CID_2, CID_3] }),
      makeNode(CID_2, { rootCascadeId: CID_1, parentCascadeId: CID_1 }),
      makeNode(CID_3, { rootCascadeId: CID_1, parentCascadeId: CID_1 }),
    ];
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: threeApex, quotaPct: 39.0 });
    const sg39 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(sg39.recommendedSubagentModel, 'flash');
    assert.equal(sg39.recommendedDisplayModel, 'Gemini Helium (Medium)');

    // 7. 3 running apex nodes & 40.0% -> pro
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: threeApex, quotaPct: 40.0 });
    const sg40 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(sg40.recommendedSubagentModel, 'pro');
    assert.equal(sg40.recommendedDisplayModel, 'Gemini Helium (High)');

    // 8. taskKind='exploration' & 44.0% (< 50%) -> flash
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 44.0 });
    const explore44 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall(
        'pulse_get_compute_budget',
        { taskKind: 'exploration' },
        undefined,
        ctx
      )
    );
    assert.equal(explore44.recommendedSubagentModel, 'flash');
    assert.equal(explore44.recommendedDisplayModel, 'Gemini Helium (Medium)');

    // 9. plannedSubagentCount=4 & 54.0% (< 55%) -> flash; >= 55% -> inherit
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 54.0 });
    const fanout54 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall(
        'pulse_get_compute_budget',
        { plannedSubagentCount: 4 },
        undefined,
        ctx
      )
    );
    assert.equal(fanout54.recommendedSubagentModel, 'flash');

    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 55.0 });
    const fanout55 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall(
        'pulse_get_compute_budget',
        { plannedSubagentCount: 4 },
        undefined,
        ctx
      )
    );
    assert.equal(fanout55.recommendedSubagentModel, 'inherit');

    // 10. Context window > 85% -> /compact warning
    writeSnapshot(stateDir, {
      nowMs,
      activeCid: CID_1,
      nodes: [
        makeNode(CID_1, {
          contextWindow: {
            estimatedTokensUsed: 224_000,
            maxContextTokens: 256_000,
            pct: 87.5,
            level: 'critical_85',
          },
        }),
      ],
      quotaPct: 80.0,
    });
    const highCtx = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(highCtx.contextWindowPct, 87.5);
    assert.ok(highCtx.warnings.some((w) => w.includes('/compact')));

    // Invalid parameters -> isError: true
    const badCid = await dispatchToolCall(
      'pulse_get_compute_budget',
      { conversationId: '../evil' },
      undefined,
      ctx
    );
    assert.equal(badCid.isError, true);

    const badCount = await dispatchToolCall(
      'pulse_get_compute_budget',
      { plannedSubagentCount: -1 },
      undefined,
      ctx
    );
    assert.equal(badCount.isError, true);

    const badTask = await dispatchToolCall(
      'pulse_get_compute_budget',
      { taskKind: 'hack' },
      undefined,
      ctx
    );
    assert.equal(badTask.isError, true);
  });

  it('RTM-31 & RTM-32: pulse_get_compute_budget v2 enforces 7-priority arbiter, 4-bucket bottleneck, Claude cross-family fallback, and Argon deprecation warnings', async () => {
    const nowMs = Date.parse('2026-12-19T10:00:10.000Z');
    const stateDir = makeTempDir();
    const ctx = { stateDir, env: {}, nowMs: () => nowMs };

    // findBottleneckBucket tie-breaking: 5h before weekly, then gemini before 3p
    assert.equal(findBottleneckBucket(null), null);
    assert.deepEqual(
      findBottleneckBucket(
        makeQuota(20, {
          geminiWeeklyRemainingPct: 20,
          thirdParty5hRemainingPct: 20,
          thirdPartyWeeklyRemainingPct: 20,
        })
      ),
      {
        bucketId: 'gemini-5h',
        window: '5h',
        remainingPct: 20,
        resetInLabel: '2h 0m',
      }
    );
    assert.deepEqual(
      findBottleneckBucket(
        makeQuota(50, {
          geminiWeeklyRemainingPct: 20,
          thirdParty5hRemainingPct: 20,
          thirdPartyWeeklyRemainingPct: 20,
        })
      ),
      {
        bucketId: '3p-5h',
        window: '5h',
        remainingPct: 20,
        resetInLabel: '2h 30m',
      }
    );
    assert.deepEqual(
      findBottleneckBucket(
        makeQuota(50, {
          geminiWeeklyRemainingPct: 20,
          thirdParty5hRemainingPct: 50,
          thirdPartyWeeklyRemainingPct: 20,
        })
      ),
      {
        bucketId: 'gemini-weekly',
        window: 'weekly',
        remainingPct: 20,
        resetInLabel: '5d 13h',
      }
    );

    // Priority 1a: gemini5h = 14.9% (< 15%) -> flash_lite
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 14.9 });
    const g5hCrit = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(g5hCrit.recommendedSubagentModel, 'flash_lite');
    assert.equal(g5hCrit.recommendedDisplayModel, 'Gemini Helium (Low)');
    assert.equal(g5hCrit.crossFamilyFallbackSuggested, false);
    assert.ok(g5hCrit.warnings.some((w) => w.includes('CRITICAL:') && w.includes('14.9%')));

    // Priority 1b: geminiWeekly = 9.9% (< 10%) with healthy gemini5h -> flash_lite
    writeSnapshot(stateDir, {
      nowMs,
      activeCid: CID_1,
      nodes: [makeNode(CID_1)],
      quotaPct: 80.0,
      quotaOverrides: { geminiWeeklyRemainingPct: 9.9 },
    });
    const gWkCrit = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(gWkCrit.recommendedSubagentModel, 'flash_lite');
    assert.equal(gWkCrit.recommendedDisplayModel, 'Gemini Helium (Low)');
    assert.equal(gWkCrit.bottleneckBucket?.bucketId, 'gemini-weekly');
    assert.ok(gWkCrit.warnings.some((w) => w.includes('CRITICAL:') && w.includes('weekly')));

    // Priority 2a: gemini5h = 15.0% -> flash + CRITICAL (< 20%) warning
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 15.0 });
    const g5h15 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(g5h15.recommendedSubagentModel, 'flash');
    assert.equal(g5h15.recommendedDisplayModel, 'Gemini Helium (Medium)');
    assert.ok(g5h15.warnings.some((w) => w.includes('CRITICAL:') && w.includes('< 20%')));

    // Priority 2b: geminiWeekly = 19.9% (< 20%) with healthy gemini5h -> flash
    writeSnapshot(stateDir, {
      nowMs,
      activeCid: CID_1,
      nodes: [makeNode(CID_1)],
      quotaPct: 80.0,
      quotaOverrides: { geminiWeeklyRemainingPct: 19.9 },
    });
    const gWkLow = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(gWkLow.recommendedSubagentModel, 'flash');
    assert.equal(gWkLow.recommendedDisplayModel, 'Gemini Helium (Medium)');
    assert.equal(gWkLow.bottleneckBucket?.bucketId, 'gemini-weekly');
    assert.ok(gWkLow.warnings.some((w) => w.includes('Gemini weekly quota') && w.includes('19.9%')));

    // Priority 3: exploration at 49.9% -> flash; at 50.0% w/ planned=2 -> inherit; at 80.0% w/ planned=3 -> flash
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 49.9 });
    const exp499 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', { taskKind: 'exploration' }, undefined, ctx)
    );
    assert.equal(exp499.recommendedSubagentModel, 'flash');
    assert.equal(exp499.recommendedDisplayModel, 'Gemini Helium (Medium)');

    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 50.0 });
    const exp500 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall(
        'pulse_get_compute_budget',
        { taskKind: 'exploration', plannedSubagentCount: 2 },
        undefined,
        ctx
      )
    );
    assert.equal(exp500.recommendedSubagentModel, 'inherit');

    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 80.0 });
    const expFan3 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall(
        'pulse_get_compute_budget',
        { taskKind: 'exploration', plannedSubagentCount: 3 },
        undefined,
        ctx
      )
    );
    assert.equal(expFan3.recommendedSubagentModel, 'flash');
    assert.equal(expFan3.recommendedDisplayModel, 'Gemini Helium (Medium)');

    // Priority 4: projectedHeavyCount >= 5 and g5h < 50% -> flash
    const twoApex = [
      makeNode(CID_1, { childrenIds: [CID_2] }),
      makeNode(CID_2, { rootCascadeId: CID_1, parentCascadeId: CID_1 }),
    ];
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: twoApex, quotaPct: 49.0 });
    const projHeavy = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall(
        'pulse_get_compute_budget',
        { plannedSubagentCount: 3, taskKind: 'coding' },
        undefined,
        ctx
      )
    );
    assert.equal(projHeavy.recommendedSubagentModel, 'flash');
    assert.equal(projHeavy.recommendedDisplayModel, 'Gemini Helium (Medium)');

    // Priority 5 (live Defect D): Claude Opus 5.5, gemini5h=86.0%, 3p-weekly=12.5% -> cross-family fallback
    const claudeNode = makeNode(CID_1, {
      servedModel: {
        responseModel: 'claude-opus-5-5-high',
        displayName: 'Claude Opus 5.5 (High)',
        modelEnum: 'MODEL_PLACEHOLDER_M402',
        family: 'claude',
        effortTier: 'high',
        tier: 'apex',
      },
    });
    writeSnapshot(stateDir, {
      nowMs,
      activeCid: CID_1,
      nodes: [claudeNode],
      quotaPct: 86.0,
      quotaOverrides: {
        geminiWeeklyRemainingPct: 90.0,
        thirdParty5hRemainingPct: 65.0,
        thirdPartyWeeklyRemainingPct: 12.5,
      },
    });
    const defectD = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(defectD.quota.thirdPartyWeeklyRemainingPct, 12.5);
    assert.deepEqual(defectD.bottleneckBucket, {
      bucketId: '3p-weekly',
      window: 'weekly',
      remainingPct: 12.5,
      resetInLabel: '5d 19h',
    });
    assert.equal(defectD.crossFamilyFallbackSuggested, true);
    assert.equal(defectD.recommendedSubagentModel, 'flash');
    assert.equal(defectD.recommendedDisplayModel, 'Gemini Helium (High)');
    assert.ok(defectD.warnings.some((w) => w.includes('3p-weekly') && w.includes('12.5%')));

    // Priority 5 beats Priority 6 when Claude 3p-weekly=12.5% and gemini5h=42.0%
    writeSnapshot(stateDir, {
      nowMs,
      activeCid: CID_1,
      nodes: [claudeNode],
      quotaPct: 42.0,
      quotaOverrides: {
        thirdPartyWeeklyRemainingPct: 12.5,
      },
    });
    const claude42 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(claude42.crossFamilyFallbackSuggested, true);
    assert.equal(claude42.recommendedSubagentModel, 'flash');
    assert.equal(claude42.recommendedDisplayModel, 'Gemini Helium (High)');

    // Priority 5 requires gemini5h >= 40% (at 35% -> Priority 6 'pro', warning still emitted)
    writeSnapshot(stateDir, {
      nowMs,
      activeCid: CID_1,
      nodes: [claudeNode],
      quotaPct: 35.0,
      quotaOverrides: {
        thirdPartyWeeklyRemainingPct: 12.5,
      },
    });
    const claude35 = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(claude35.crossFamilyFallbackSuggested, false);
    assert.equal(claude35.recommendedSubagentModel, 'pro');
    assert.ok(claude35.warnings.some((w) => w.includes('3p-weekly') && w.includes('12.5%')));

    // Priority 5 via thirdParty5h < 20%
    writeSnapshot(stateDir, {
      nowMs,
      activeCid: CID_1,
      nodes: [claudeNode],
      quotaPct: 80.0,
      quotaOverrides: {
        thirdParty5hRemainingPct: 18.0,
        thirdPartyWeeklyRemainingPct: 50.0,
      },
    });
    const claude3p5h = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(claude3p5h.crossFamilyFallbackSuggested, true);
    assert.equal(claude3p5h.recommendedSubagentModel, 'flash');
    assert.equal(claude3p5h.recommendedDisplayModel, 'Gemini Helium (High)');
    assert.ok(claude3p5h.warnings.some((w) => w.includes('3p-5h') && w.includes('18.0%')));

    // Non-Claude active model sees bottleneckBucket & warning without cross-family flag
    writeSnapshot(stateDir, {
      nowMs,
      activeCid: CID_1,
      nodes: [makeNode(CID_1)],
      quotaPct: 86.0,
      quotaOverrides: {
        thirdPartyWeeklyRemainingPct: 12.5,
      },
    });
    const geminiWithLow3p = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(geminiWithLow3p.bottleneckBucket?.bucketId, '3p-weekly');
    assert.equal(geminiWithLow3p.crossFamilyFallbackSuggested, false);
    assert.equal(geminiWithLow3p.recommendedSubagentModel, 'inherit');
    assert.ok(geminiWithLow3p.warnings.some((w) => w.includes('3p-weekly') && w.includes('12.5%')));

    // Deprecated active model (gemini-4-argon) appends sunset warning
    const argonNode = makeNode(CID_1, {
      servedModel: {
        responseModel: 'gemini-4-argon',
        displayName: 'Gemini 4 Argon (Medium)',
        modelEnum: 'MODEL_PLACEHOLDER_M418',
        family: 'gemini',
        effortTier: 'medium',
        tier: 'apex',
      },
    });
    writeSnapshot(stateDir, {
      nowMs,
      activeCid: CID_1,
      nodes: [argonNode],
      quotaPct: 80.0,
    });
    const argonAdvice = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.ok(
      argonAdvice.warnings.some(
        (w) =>
          w.includes('DEPRECATED MODEL') &&
          w.includes('gemini-4-argon') &&
          w.includes('2026-12-15') &&
          w.includes('gemini-4-carbon')
      )
    );
    assert.notEqual(String(argonAdvice.recommendedSubagentModel), 'argon');

    // Non-deprecated model emits zero deprecation warning
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 80.0 });
    const carbonAdvice = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, ctx)
    );
    assert.equal(
      carbonAdvice.warnings.some((w) => w.includes('DEPRECATED MODEL')),
      false
    );
  });

  it('pulse_set_preference atomically persists valid updates and rejects invalid fields without corruption', async () => {
    const stateDir = makeTempDir();
    const ctx = { stateDir, env: {} };

    const validRes = await dispatchToolCall(
      'pulse_set_preference',
      {
        inlineStampMode: 'every-turn',
        hudSortMode: 'topology-tree',
        timelineScope: 'tree',
        smartThresholds: { quotaLowTriggerPct: 30, heavyQuotaThresholdPct: 35 },
      },
      undefined,
      ctx
    );
    assert.notEqual(validRes.isError, true);
    const okPayload = parseToolPayload<{
      ok: boolean;
      config: PulseUserConfig;
      sidecarPill: string;
    }>(validRes);
    assert.equal(okPayload.ok, true);
    assert.equal(okPayload.sidecarPill, SIDECAR_PILL_MARKDOWN);
    assert.equal(okPayload.config.inlineStampMode, 'every-turn');
    assert.equal(okPayload.config.hudSortMode, 'topology-tree');
    assert.equal(okPayload.config.timelineScope, 'tree');
    assert.equal(okPayload.config.smartThresholds.quotaLowTriggerPct, 30);
    assert.equal(okPayload.config.smartThresholds.heavyQuotaThresholdPct, 35);

    const diskBefore = readFileSync(getStatePaths(stateDir).configPath, 'utf8');

    const badCalls = [
      {},
      { smartThresholds: {} },
      { unknownKey: 'x' },
      { version: 99 },
      { updatedAt: '2026-01-01T00:00:00Z' },
      { inlineStampMode: 'always' },
      { smartThresholds: { heavyConcurrentAlertCount: 101 } },
    ];

    for (const badArgs of badCalls) {
      const res = await dispatchToolCall('pulse_set_preference', badArgs, undefined, ctx);
      assert.equal(res.isError, true, `Expected error for args ${JSON.stringify(badArgs)}`);
    }

    // Config on disk remains completely intact after all rejected calls
    const diskAfter = readFileSync(getStatePaths(stateDir).configPath, 'utf8');
    assert.equal(diskAfter, diskBefore);
    assert.equal(loadConfig(stateDir).inlineStampMode, 'every-turn');
  });

  it('RTM-27: pulse_status_card enforces 4-tier conversationId resolution, rejects traversal, and creates HTML card', async () => {
    const nowMs = Date.parse('2026-11-14T10:00:10.000Z');
    const stateDir = makeTempDir();

    const n1 = makeNode(CID_1, { rootCascadeId: CID_1, title: 'Primary Root' });
    const n2 = makeNode(CID_2, { rootCascadeId: CID_2, parentCascadeId: null, kind: 'root', title: 'Meta Root' });
    const n3 = makeNode(CID_3, { rootCascadeId: CID_3, parentCascadeId: null, kind: 'root', title: 'Env Root' });
    const n4 = makeNode(CID_4, { rootCascadeId: CID_4, parentCascadeId: null, kind: 'root', title: 'Snap Root' });

    writeSnapshot(stateDir, {
      nowMs,
      activeCid: CID_4,
      nodes: [n1, n2, n3, n4],
      quotaPct: 68.5,
    });

    // Tier 1: args.conversationId overrides _meta, env, and snapshot
    const r1 = parseToolPayload<{
      ok: boolean;
      conversationId: string;
      outputPath: string;
      fileUri: string;
      embedTag: string;
      sidecarPill: string;
      summary: string;
      hostConnected: boolean;
      stale: boolean;
      nodeCount: number;
    }>(
      await dispatchToolCall(
        'pulse_status_card',
        { conversationId: CID_1, theme: 'light' },
        { 'antigravity.google/conversation_id': CID_2 },
        { stateDir, env: { ANTIGRAVITY_CONVERSATION_ID: CID_3 }, nowMs: () => nowMs }
      )
    );
    assert.equal(r1.ok, true);
    assert.equal(r1.conversationId, CID_1);
    assert.equal(r1.sidecarPill, SIDECAR_PILL_MARKDOWN);
    assert.equal(r1.embedTag, `<agent-embed src="${r1.fileUri}"></agent-embed>`);
    assert.equal(r1.hostConnected, true);
    assert.equal(r1.stale, false);
    assert.equal(r1.nodeCount, 1);
    assert.ok(r1.outputPath.startsWith(path.join(stateDir, 'cards')));
    assert.equal(existsSync(r1.outputPath), true);
    assert.ok(readFileSync(r1.outputPath, 'utf8').includes('data-theme="light"'));

    // Tier 2: _meta overrides env and snapshot
    const r2 = parseToolPayload<{ conversationId: string }>(
      await dispatchToolCall(
        'pulse_status_card',
        {},
        { 'antigravity.google/conversation_id': CID_2 },
        { stateDir, env: { ANTIGRAVITY_CONVERSATION_ID: CID_3 }, nowMs: () => nowMs + 1 }
      )
    );
    assert.equal(r2.conversationId, CID_2);

    // Tier 3: env overrides snapshot
    const r3 = parseToolPayload<{ conversationId: string }>(
      await dispatchToolCall(
        'pulse_status_card',
        {},
        undefined,
        { stateDir, env: { ANTIGRAVITY_CONVERSATION_ID: CID_3 }, nowMs: () => nowMs + 2 }
      )
    );
    assert.equal(r3.conversationId, CID_3);

    // Tier 4: snapshot fallback
    const r4 = parseToolPayload<{ conversationId: string }>(
      await dispatchToolCall(
        'pulse_status_card',
        {},
        undefined,
        { stateDir, env: {}, nowMs: () => nowMs + 3 }
      )
    );
    assert.equal(r4.conversationId, CID_4);

    // Invalid UUID / traversal attempt -> isError: true and NO new card created
    const countBefore = readdirSync(path.join(stateDir, 'cards')).length;
    const badRes = await dispatchToolCall(
      'pulse_status_card',
      { conversationId: '../evil' },
      undefined,
      { stateDir, env: {}, nowMs: () => nowMs + 4 }
    );
    assert.equal(badRes.isError, true);
    assert.equal(readdirSync(path.join(stateDir, 'cards')).length, countBefore);
  });

  it('uses optional read-only LS RPC refresh with L-004 RUNNING-only stepOffset when LS env vars exist', async () => {
    const nowMs = Date.parse('2026-11-14T10:00:10.000Z');
    const stateDir = makeTempDir();
    const csrf = 'test-csrf-token-mcp';
    const rpcCalls: Array<{ method: string; body: Record<string, unknown> }> = [];

    const server = http.createServer((req, res) => {
      if (req.headers['x-codeium-csrf-token'] !== csrf) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end('{}');
        return;
      }
      const method = (req.url || '').split('/').pop() || '';
      let raw = '';
      req.on('data', (c) => {
        raw += c.toString('utf8');
      });
      req.on('end', () => {
        const body = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
        rpcCalls.push({ method, body });

        if (method === 'GetCascadeModelConfigData') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              defaultOverrideModelConfig: { modelOrAlias: { model: 'auto' } },
              clientModelConfigs: [
                {
                  label: 'Gemini 4 Carbon (High)',
                  modelOrAlias: { model: 'MODEL_PLACEHOLDER_M427' },
                },
              ],
            })
          );
          return;
        }

        if (method === 'RetrieveUserQuotaSummary') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              response: {
                groups: [
                  {
                    groupId: 'gemini',
                    displayName: 'Gemini',
                    buckets: [
                      {
                        bucketId: 'gemini-5h',
                        displayName: 'Gemini 5h',
                        window: '5h',
                        remainingFraction: 0.242,
                        resetTime: '2026-11-14T12:00:00.000Z',
                      },
                    ],
                  },
                ],
              },
            })
          );
          return;
        }

        if (method === 'GetAllCascadeTrajectories') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              trajectorySummaries: {
                [CID_1]: {
                  summary: 'Live Running Root',
                  status: 'CASCADE_RUN_STATUS_RUNNING',
                  stepCount: 9,
                  lastModifiedTime: new Date(nowMs - 500).toISOString(),
                  requestedModel: { model: 'MODEL_PLACEHOLDER_M427' },
                },
                [CID_2]: {
                  summary: 'Idle Root',
                  status: 'CASCADE_RUN_STATUS_IDLE',
                  stepCount: 6,
                  lastModifiedTime: new Date(nowMs - 20_000).toISOString(),
                  requestedModel: { model: 'MODEL_PLACEHOLDER_M427' },
                },
              },
            })
          );
          return;
        }

        if (method === 'GetCascadeTrajectoryGeneratorMetadata') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              generatorMetadata: [
                {
                  stepIndices: [1],
                  chatModel: {
                    model: 'MODEL_PLACEHOLDER_M427',
                    modelDisplayName: 'Gemini 4 Carbon (High)',
                    responseModel: 'gemini-4-carbon',
                    retryInfos: [{ attempt: 1 }],
                    usage: { inputTokens: '1200', cacheReadTokens: '4800', outputTokens: '300' },
                    chatStartMetadata: {
                      contextWindowMetadata: {
                        estimatedTokensUsed: '20000',
                        maxContextTokens: '256000',
                      },
                    },
                  },
                },
              ],
            })
          );
          return;
        }

        if (method === 'GetCascadeTrajectorySteps') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              steps: [
                {
                  type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
                  status: 'CORTEX_STEP_STATUS_RUNNING',
                },
              ],
            })
          );
          return;
        }

        res.writeHead(404);
        res.end('{}');
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr !== 'string');
      const lsAddress = `127.0.0.1:${addr.port}`;

      const res = await dispatchToolCall(
        'pulse_get_compute_budget',
        { conversationId: CID_1 },
        undefined,
        {
          stateDir,
          antigravityDataDir: stateDir,
          env: {
            ANTIGRAVITY_LS_ADDRESS: lsAddress,
            ANTIGRAVITY_CSRF_TOKEN: csrf,
          },
          nowMs: () => nowMs,
        }
      );

      assert.notEqual(res.isError, true);
      const advice = parseToolPayload<ComputeBudgetAdvice>(res);
      assert.equal(advice.recommendedSubagentModel, 'flash');
      assert.equal(advice.quota.gemini5hRemainingPct, 24.2);
      assert.equal(advice.activeModel?.displayName, 'Gemini 4 Carbon (High)');

      // L-004 & read-only enforcement
      assert.equal(
        rpcCalls.some((c) => c.method === 'GetCascadeTrajectory'),
        false,
        'Must NEVER call GetCascadeTrajectory'
      );
      const stepsCalls = rpcCalls.filter((c) => c.method === 'GetCascadeTrajectorySteps');
      assert.equal(stepsCalls.length, 1);
      assert.equal(stepsCalls[0].body.cascadeId, CID_1);
      assert.equal(stepsCalls[0].body.stepOffset, 5);
      assert.equal(stepsCalls[0].body.disableRehydration, true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('RTM-41/42: pulse_get_compute_budget populates required BillingRegimeId and enforces BYOK/Workspace/trial honesty', async () => {
    const nowMs = Date.parse('2026-12-19T10:00:10.000Z');
    const stateDir = makeTempDir('pulse-mcp-billing-');
    const generatedAt = new Date(nowMs).toISOString();

    const writeRegimeSnapshot = (quota: QuotaSummaryView | null, node?: CascadeNodeView) => {
      const nodesByCascadeId: Record<string, CascadeNodeView> = node ? { [node.cascadeId]: node } : {};
      const fallbackQuota = quota ?? makeQuota(null);
      writeJsonAtomic(getStatePaths(stateDir).liveSnapshot, {
        schemaVersion: 1,
        updatedAt: generatedAt,
        hostConnected: true,
        activeConversationId: node?.cascadeId ?? null,
        nodesByCascadeId,
        fleet: {
          etag: 'regime-etag',
          generatedAt,
          hostConnected: true,
          activeHeadline: { runningRoots: 1, runningSubagents: 0, totalRunningNodes: 1, modelHistogram: [] },
          projects: [],
          topQuotaBurners: [],
          quota: fallbackQuota,
        },
        quota: fallbackQuota,
      } satisfies LiveSnapshotFile);
    };

    // 1. consumer_metered
    writeRegimeSnapshot(makeQuota(80), makeNode(CID_1));
    const consumer = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, {
        stateDir,
        env: {},
        nowMs: () => nowMs,
      })
    );
    assert.equal(consumer.billingRegime, 'consumer_metered');
    assert.equal(consumer.quota.resetInLabel, '2h 0m');

    // 2. byok_gemini_api (via GEMINI_API_KEY env with empty quota buckets)
    writeRegimeSnapshot(
      {
        fetchedAt: generatedAt,
        buckets: [],
        gemini5h: null,
        geminiWeekly: null,
        thirdParty5h: null,
        thirdPartyWeekly: null,
        treeNetDelta5hPct: null,
        burnRate5hPctPerMin: null,
      },
      makeNode(CID_1)
    );
    const byok = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, {
        stateDir,
        env: { GEMINI_API_KEY: 'dummy-sentinel-key-value' },
        nowMs: () => nowMs,
      })
    );
    assert.equal(byok.billingRegime, 'byok_gemini_api');
    assert.equal(byok.quota.resetInLabel, null);
    assert.equal(byok.quota.gemini5hRemainingPct, null);
    assert.equal(byok.crossFamilyFallbackSuggested, false);
    assert.ok(byok.warnings.some((w) => /no automatic fallback/i.test(w)));
    assert.ok(byok.warnings.some((w) => /claude.*unavailable/i.test(w)));
    assert.equal(JSON.stringify(byok).includes('dummy-sentinel-key-value'), false);

    // 3. workspace_shared_team
    writeRegimeSnapshot(
      {
        fetchedAt: generatedAt,
        buckets: [
          {
            bucketId: 'teams-shared',
            groupId: 'gemini-teams',
            displayName: 'Gemini Teams Quota',
            window: '5h',
            remainingFraction: 0.65,
            remainingPct: 65,
            resetTime: '2026-12-19T12:00:00.000Z',
            resetInSeconds: 7200,
            resetInLabel: '2h 0m',
            isLowAlert: false,
          },
        ],
        gemini5h: null,
        geminiWeekly: null,
        thirdParty5h: null,
        thirdPartyWeekly: null,
        treeNetDelta5hPct: null,
        burnRate5hPctPerMin: null,
      },
      makeNode(CID_1)
    );
    const team = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, {
        stateDir,
        env: {},
        nowMs: () => nowMs,
      })
    );
    assert.equal(team.billingRegime, 'workspace_shared_team');
    assert.equal(team.quota.resetInLabel, null);
    assert.equal(team.bottleneckBucket, null);
    assert.equal(/one\.google\.com\/ai\/credits|\/credits\b|\d+[hm]\s+\d*m?|Reset:/i.test(JSON.stringify(team)), false);

    // 4. workspace_or_gcp_payg
    writeRegimeSnapshot(
      {
        fetchedAt: generatedAt,
        buckets: [],
        gemini5h: null,
        geminiWeekly: null,
        thirdParty5h: null,
        thirdPartyWeekly: null,
        treeNetDelta5hPct: null,
        burnRate5hPctPerMin: null,
      },
      makeNode(CID_1)
    );
    const payg = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, {
        stateDir,
        env: { AGY_ADC_AUTH: 'true' },
        nowMs: () => nowMs,
      })
    );
    assert.equal(payg.billingRegime, 'workspace_or_gcp_payg');
    assert.equal(payg.quota.resetInLabel, null);
    assert.equal(/one\.google\.com\/ai\/credits|\/credits\b|\d+[hm]\s+\d*m?|Reset:/i.test(JSON.stringify(payg)), false);

    // 5. count_metered_or_trial (remainingAmount: 42, zero false 0.0% CRITICAL alert)
    const trialBucket = {
      bucketId: 'gemini-5h',
      groupId: 'trial',
      displayName: 'Trial Credits',
      window: '5h',
      remainingFraction: 0,
      remainingAmount: 42,
      remainingPct: 0,
      resetTime: null,
      resetInSeconds: null,
      resetInLabel: '—',
      isLowAlert: false,
    };
    writeRegimeSnapshot(
      {
        fetchedAt: generatedAt,
        buckets: [trialBucket],
        gemini5h: trialBucket,
        geminiWeekly: null,
        thirdParty5h: null,
        thirdPartyWeekly: null,
        treeNetDelta5hPct: null,
        burnRate5hPctPerMin: null,
      },
      makeNode(CID_1)
    );
    const trial = parseToolPayload<ComputeBudgetAdvice>(
      await dispatchToolCall('pulse_get_compute_budget', {}, undefined, {
        stateDir,
        env: {},
        nowMs: () => nowMs,
      })
    );
    assert.equal(trial.billingRegime, 'count_metered_or_trial');
    assert.equal(trial.recommendedSubagentModel, 'inherit');
    assert.equal(trial.quota.resetInLabel, null);
    assert.equal(trial.warnings.some((w) => /CRITICAL/i.test(w)), false);
    assert.ok(trial.reason.includes('42 remaining'));
  });

  it('D-015: pulse_status_card switches between structuredContent (UI) and <agent-embed> fallback (non-UI)', async () => {
    const nowMs = Date.parse('2026-12-19T10:00:10.000Z');
    const stateDir = makeTempDir('pulse-mcp-card-ui-');
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 72.5 });

    // Non-UI session negotiated via initialize (no io.modelcontextprotocol/ui)
    const nonUiCtx = { stateDir, env: {}, nowMs: () => nowMs };
    await handleJsonRpcMessage(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      nonUiCtx
    );
    const nonUiRes = await dispatchToolCall('pulse_status_card', { theme: 'dark' }, undefined, nonUiCtx);
    assert.notEqual(nonUiRes.isError, true);
    assert.equal(nonUiRes.structuredContent, undefined);
    const nonUiPayload = parseToolPayload<{ embedTag: string; sidecarPill: string; outputPath: string }>(nonUiRes);
    assert.match(nonUiPayload.embedTag, /^<agent-embed src="file:\/\/\/.*"><\/agent-embed>$/);
    assert.equal(nonUiPayload.sidecarPill, SIDECAR_PILL_MARKDOWN);
    assert.equal(existsSync(nonUiPayload.outputPath), true);

    // UI session negotiated via initialize (with io.modelcontextprotocol/ui)
    const uiStateDir = makeTempDir('pulse-mcp-card-ui2-');
    writeSnapshot(uiStateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 72.5 });
    const uiCtx = { stateDir: uiStateDir, env: {}, nowMs: () => nowMs };
    await handleJsonRpcMessage(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'initialize',
        params: {
          capabilities: {
            extensions: { [MCP_APP_EXTENSION_KEY]: { mimeTypes: [MCP_APP_MIME_TYPE] } },
          },
        },
      },
      uiCtx
    );
    const uiRes = await dispatchToolCall('pulse_status_card', { theme: 'light', includeTree: true }, undefined, uiCtx);
    assert.notEqual(uiRes.isError, true);
    const cardStructured = uiRes.structuredContent as McpAppCardPayload;
    assert.equal(cardStructured.kind, 'pulse_status_card');
    assert.equal(cardStructured.theme, 'light');
    assert.equal(cardStructured.includeTree, true);
    assert.equal(cardStructured.activeNode?.cascadeId, CID_1);
    assert.equal(cardStructured.treeNodes.length, 1);
    assert.equal(cardStructured.sidecarPill, SIDECAR_PILL_MARKDOWN);
    assert.equal(existsSync(path.join(uiStateDir, 'cards')), false);

    // Explicit context.clientSupportsUi override also works statelessly
    const overrideRes = await dispatchToolCall(
      'pulse_status_card',
      { includeTree: false },
      undefined,
      { stateDir: uiStateDir, env: {}, nowMs: () => nowMs, clientSupportsUi: true }
    );
    assert.equal((overrideRes.structuredContent as McpAppCardPayload).treeNodes.length, 0);
  });

  it('D-015: pulse_open_cockpit supports empty {} args and truncates oldest idle trees under < 1 MiB cap', async () => {
    const nowMs = Date.parse('2026-12-19T10:00:10.000Z');
    const stateDir = makeTempDir('pulse-mcp-cockpit-');
    const paths = getStatePaths(stateDir);
    const generatedAt = new Date(nowMs).toISOString();

    const makeGiantTree = (idx: number, isIdle: boolean) => {
      const cid = `00000000-0000-4000-8000-${String(idx).padStart(12, '0')}`;
      const modTime = new Date(nowMs - (100 - idx) * 60_000).toISOString();
      const pad = 'x'.repeat(24_000);
      const node = makeNode(cid, {
        rootCascadeId: cid,
        parentCascadeId: null,
        kind: 'root',
        title: `Tree ${idx} ${pad}`,
        status: isIdle ? 'CASCADE_RUN_STATUS_IDLE' : 'CASCADE_RUN_STATUS_RUNNING',
        phase: isIdle ? 'IDLE' : 'THINKING',
        lastModifiedTime: modTime,
      });
      return {
        rootCascadeId: cid,
        rootTitle: `Tree ${idx}`,
        rootPhase: node.phase,
        activeNodeCount: isIdle ? 0 : 1,
        totalNodeCount: 1,
        elapsedMs: (100 - idx) * 60_000,
        modelMix: { 'Carbon (H)': 1 },
        nodes: [node],
        treeDeltaQuota5hPct: 0.01,
      };
    };

    const giantTrees = [
      makeGiantTree(1, false),
      ...Array.from({ length: 50 }, (_, i) => makeGiantTree(i + 2, true)),
    ];
    const nodesByCascadeId: Record<string, CascadeNodeView> = {};
    for (const t of giantTrees) {
      nodesByCascadeId[t.rootCascadeId] = t.nodes[0];
    }
    const quota = makeQuota(64);
    writeJsonAtomic(paths.liveSnapshot, {
      schemaVersion: 1,
      updatedAt: generatedAt,
      hostConnected: true,
      activeConversationId: giantTrees[0].rootCascadeId,
      nodesByCascadeId,
      fleet: {
        etag: 'giant-etag',
        generatedAt,
        hostConnected: true,
        activeHeadline: { runningRoots: 1, runningSubagents: 0, totalRunningNodes: 1, modelHistogram: [] },
        projects: [
          {
            projectKey: 'file:///giant-repo',
            projectName: 'giant-repo',
            workspaceUris: ['file:///giant-repo'],
            runningCount: 1,
            trees: giantTrees,
          },
        ],
        topQuotaBurners: [],
        quota,
      },
      quota,
    } satisfies LiveSnapshotFile);

    const res = await dispatchToolCall('pulse_open_cockpit', {}, undefined, {
      stateDir,
      env: {},
      nowMs: () => nowMs,
    });
    assert.notEqual(res.isError, true);
    const payload = res.structuredContent as McpAppCockpitPayload;
    assert.equal(payload.kind, 'pulse_open_cockpit');
    assert.equal(payload.initialView, 'hud');
    assert.equal(payload.theme, 'auto');
    assert.equal(payload.truncated, true);
    assert.equal(payload.sidecarPill, SIDECAR_PILL_MARKDOWN);
    assert.ok(Buffer.byteLength(JSON.stringify(payload), 'utf8') <= MCP_APP_INIT_PAYLOAD_MAX_BYTES - 16384);

    // Active running tree preserved while oldest idle trees were dropped first
    const remainingIds = (payload.fleet?.projects ?? []).flatMap((p) => p.trees.map((t) => t.rootCascadeId));
    assert.ok(remainingIds.includes(giantTrees[0].rootCascadeId));
    assert.equal(remainingIds.includes(giantTrees[1].rootCascadeId), false);
    assert.equal(remainingIds.includes(giantTrees[2].rootCascadeId), false);
  });

  it('D-015: pulse_app_poll_snapshot returns 34B ETag hits (immune to L-028 drift) and pulse_app_set_config persists immediately', async () => {
    const nowMs = Date.parse('2026-12-19T10:00:10.000Z');
    const stateDir = makeTempDir('pulse-mcp-app-rpc-');
    writeSnapshot(stateDir, { nowMs, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 58.0 });

    const ctx = { stateDir, env: {}, nowMs: () => nowMs };

    // HUD poll + 34B hit (even when fetchedAt/resetInSeconds shift by 1s)
    const hud1 = await dispatchToolCall('pulse_app_poll_snapshot', { view: 'hud', conversationId: CID_1 }, undefined, ctx);
    assert.notEqual(hud1.isError, true);
    const hudEtag = (hud1.structuredContent as { etag: string }).etag;
    assert.equal(typeof hudEtag, 'string');

    const paths = getStatePaths(stateDir);
    const snap = JSON.parse(readFileSync(paths.liveSnapshot, 'utf8')) as LiveSnapshotFile;
    snap.quota.fetchedAt = new Date(nowMs + 1000).toISOString();
    if (snap.quota.gemini5h) snap.quota.gemini5h.resetInSeconds = 7199;
    snap.fleet.quota.fetchedAt = new Date(nowMs + 1000).toISOString();
    if (snap.fleet.quota.gemini5h) snap.fleet.quota.gemini5h.resetInSeconds = 7199;
    writeJsonAtomic(paths.liveSnapshot, snap);

    const hudHit = await dispatchToolCall(
      'pulse_app_poll_snapshot',
      { view: 'hud', conversationId: CID_1, etag: hudEtag },
      undefined,
      ctx
    );
    assert.equal(Buffer.byteLength(hudHit.content[0].text, 'utf8'), 34);
    assert.deepEqual(hudHit.structuredContent, { unchanged: true, etag: hudEtag });

    // Fleet poll + 34B hit
    const fleet1 = await dispatchToolCall('pulse_app_poll_snapshot', { view: 'fleet' }, undefined, ctx);
    const fleetEtag = (fleet1.structuredContent as { etag: string }).etag;
    const fleetHit = await dispatchToolCall(
      'pulse_app_poll_snapshot',
      { view: 'fleet', etag: fleetEtag },
      undefined,
      ctx
    );
    assert.equal(Buffer.byteLength(fleetHit.content[0].text, 'utf8'), 34);
    assert.deepEqual(fleetHit.structuredContent, { unchanged: true, etag: fleetEtag });

    // Timeline poll + 34B hit
    const tl1 = await dispatchToolCall(
      'pulse_app_poll_snapshot',
      { view: 'timeline', conversationId: CID_1, scope: 'tree' },
      undefined,
      ctx
    );
    const tlEtag = (tl1.structuredContent as { etag: string }).etag;
    const tlHit = await dispatchToolCall(
      'pulse_app_poll_snapshot',
      { view: 'timeline', conversationId: CID_1, scope: 'tree', etag: tlEtag },
      undefined,
      ctx
    );
    assert.equal(Buffer.byteLength(tlHit.content[0].text, 'utf8'), 34);
    assert.deepEqual(tlHit.structuredContent, { unchanged: true, etag: tlEtag });

    // Invalid poll arguments rejected cleanly
    assert.equal((await dispatchToolCall('pulse_app_poll_snapshot', { view: 'bogus' }, undefined, ctx)).isError, true);
    assert.equal(
      (await dispatchToolCall('pulse_app_poll_snapshot', { view: 'hud', conversationId: '../bad' }, undefined, ctx)).isError,
      true
    );
    assert.equal(
      (await dispatchToolCall('pulse_app_poll_snapshot', { view: 'hud', extra: true }, undefined, ctx)).isError,
      true
    );

    // pulse_app_set_config persists stampOnOrchestratorHandoff & preview2027CachePricing immediately
    const cfgRes = await dispatchToolCall(
      'pulse_app_set_config',
      {
        inlineStampMode: 'off',
        stampOnOrchestratorHandoff: true,
        preview2027CachePricing: true,
      },
      undefined,
      ctx
    );
    assert.notEqual(cfgRes.isError, true);
    const persistedCfg = loadConfig(stateDir);
    assert.equal(persistedCfg.inlineStampMode, 'off');
    assert.equal(persistedCfg.stampOnOrchestratorHandoff, true);
    assert.equal(persistedCfg.preview2027CachePricing, true);

    // Disallowed pricingOverrides / pollIntervalsMs / empty patch rejected
    assert.equal((await dispatchToolCall('pulse_app_set_config', {}, undefined, ctx)).isError, true);
    assert.equal(
      (await dispatchToolCall('pulse_app_set_config', { pricingOverrides: {} }, undefined, ctx)).isError,
      true
    );
    assert.equal(
      (await dispatchToolCall('pulse_app_set_config', { pollIntervalsMs: { active: 500 } }, undefined, ctx)).isError,
      true
    );
  });

  it('D-015: Hybrid Bus-First (<= 2500ms = 0 LS RPCs) vs On-Demand LS fallback (age 2501ms or missing, L-004 + L-035)', async () => {
    const nowMs = Date.parse('2026-12-19T10:00:10.000Z');
    const stateDir = makeTempDir('pulse-mcp-hybrid-');
    const csrf = 'hybrid-csrf';
    const rpcCalls: Array<{ method: string; body: Record<string, unknown> }> = [];

    const server = http.createServer((req, res) => {
      if (req.headers['x-codeium-csrf-token'] !== csrf) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end('{}');
        return;
      }
      const method = (req.url || '').split('/').pop() || '';
      let raw = '';
      req.on('data', (c) => {
        raw += c.toString('utf8');
      });
      req.on('end', () => {
        const body = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
        rpcCalls.push({ method, body });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (method === 'GetCascadeModelConfigData') {
          res.end(
            JSON.stringify({
              defaultOverrideModelConfig: { modelOrAlias: { model: 'auto' } },
              clientModelConfigs: [
                { label: 'Gemini 4 Carbon (High)', modelOrAlias: { model: 'MODEL_PLACEHOLDER_M427' } },
              ],
            })
          );
          return;
        }
        if (method === 'RetrieveUserQuotaSummary') {
          res.end(
            JSON.stringify({
              response: {
                groups: [
                  {
                    groupId: 'gemini',
                    displayName: 'Gemini',
                    buckets: [
                      {
                        bucketId: 'gemini-5h',
                        displayName: 'Gemini 5h',
                        window: '5h',
                        remainingFraction: 0.22,
                        resetTime: '2026-12-19T12:00:00.000Z',
                      },
                    ],
                  },
                ],
              },
            })
          );
          return;
        }
        if (method === 'GetAllCascadeTrajectories') {
          res.end(
            JSON.stringify({
              trajectorySummaries: {
                [CID_1]: {
                  summary: 'Running Hybrid Root',
                  status: 'CASCADE_RUN_STATUS_RUNNING',
                  stepCount: 8,
                  lastModifiedTime: new Date(nowMs - 500).toISOString(),
                  requestedModel: { model: 'MODEL_PLACEHOLDER_M427' },
                },
                [CID_2]: {
                  summary: 'Idle Hybrid Root',
                  status: 'CASCADE_RUN_STATUS_IDLE',
                  stepCount: 5,
                  lastModifiedTime: new Date(nowMs - 20_000).toISOString(),
                  requestedModel: { model: 'MODEL_PLACEHOLDER_M427' },
                },
              },
            })
          );
          return;
        }
        if (method === 'GetCascadeTrajectoryGeneratorMetadata') {
          res.end(
            JSON.stringify({
              generatorMetadata: [
                {
                  stepIndices: [1],
                  chatModel: {
                    model: 'MODEL_PLACEHOLDER_M427',
                    modelDisplayName: 'Gemini 4 Carbon (High)',
                    responseModel: 'gemini-4-carbon',
                    retryInfos: [{ attempt: 1 }],
                    usage: {
                      inputTokens: '1500',
                      cacheReadTokens: '4500',
                      outputTokens: '400',
                      thinkingOutputTokens: '100',
                      responseOutputTokens: '300',
                    },
                    chatStartMetadata: {
                      contextWindowMetadata: { estimatedTokensUsed: '25000', maxContextTokens: '256000' },
                    },
                  },
                },
              ],
            })
          );
          return;
        }
        if (method === 'GetCascadeTrajectorySteps') {
          res.end(
            JSON.stringify({
              steps: [{ type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_RUNNING' }],
            })
          );
          return;
        }
        res.end('{}');
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr !== 'string');
      const lsEnv = {
        ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${addr.port}`,
        ANTIGRAVITY_CSRF_TOKEN: csrf,
      };

      // 1. Fresh Bus snapshot (age = 2500ms) -> 0 LS RPC calls!
      writeSnapshot(stateDir, { nowMs: nowMs - 2500, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 77.0 });
      const freshRes = await dispatchToolCall('pulse_app_poll_snapshot', { view: 'hud' }, undefined, {
        stateDir,
        antigravityDataDir: stateDir,
        env: lsEnv,
        nowMs: () => nowMs,
      });
      assert.notEqual(freshRes.isError, true);
      assert.equal(rpcCalls.length, 0, 'Bus-First <= 2500ms must make ZERO LS RPC calls');
      assert.equal(
        (freshRes.structuredContent as { quota: { gemini5h: { remainingPct: number } } }).quota.gemini5h.remainingPct,
        77.0
      );

      // 2. Stale Bus snapshot (age = 2501ms) -> On-Demand LS refresh + timeline built on demand + L-004!
      writeSnapshot(stateDir, { nowMs: nowMs - 2501, activeCid: CID_1, nodes: [makeNode(CID_1)], quotaPct: 77.0 });
      const staleTlRes = await dispatchToolCall(
        'pulse_app_poll_snapshot',
        { view: 'timeline', conversationId: CID_1, scope: 'tree' },
        undefined,
        {
          stateDir,
          antigravityDataDir: stateDir,
          env: lsEnv,
          nowMs: () => nowMs,
        }
      );
      assert.notEqual(staleTlRes.isError, true);
      assert.ok(rpcCalls.length > 0, 'Expected LS RPC refresh when Bus age is 2501ms');
      assert.equal(rpcCalls.some((c) => c.method === 'GetCascadeTrajectory'), false);
      const stepsCalls = rpcCalls.filter((c) => c.method === 'GetCascadeTrajectorySteps');
      assert.equal(stepsCalls.length, 1);
      assert.equal(stepsCalls[0].body.cascadeId, CID_1);
      assert.equal(stepsCalls[0].body.stepOffset, 4);
      assert.equal(stepsCalls[0].body.disableRehydration, true);
      const timelineTurns = (staleTlRes.structuredContent as { turns: unknown[] }).turns;
      assert.equal(timelineTurns.length, 1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
