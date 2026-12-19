import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  parseStatuslineArgs,
  readStdinBounded,
  renderStatusline,
  runStatuslineCommand,
  type StatuslineStdinPayload,
} from '../../src/cli/statusline';
import { displayWidth } from '../../src/cli/top-tui';
import { writeJsonAtomic, type LiveSnapshotFile } from '../../src/state/state-dir';
import type { CascadeNodeView, PulseUserConfig, QuotaSummaryView } from '../../src/types/telemetry';

const tempDirs: string[] = [];
const SAVED_ENV: Record<string, string | undefined> = {};
const ENV_KEYS = [
  'ANTIGRAVITY_LS_ADDRESS',
  'ANTIGRAVITY_CSRF_TOKEN',
  'ANTIGRAVITY_CONVERSATION_ID',
  'ANTIGRAVITY_PULSE_STATE_DIR',
  'PLUGIN_DATA',
  'NO_COLOR',
  'COLUMNS',
];

const ANSI_RE = /\x1b\[[0-9;]*m/;
const CID_ROOT = '11111111-1111-4111-8111-111111111111';
const CID_SUB_1 = '22222222-2222-4222-8222-222222222222';

function createTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pulse-statusline-'));
  tempDirs.push(dir);
  return dir;
}

function collectStream(): { stream: PassThrough; readText: () => string } {
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  return {
    stream,
    readText: () => Buffer.concat(chunks).toString('utf8'),
  };
}

function makeInput(text: string | Buffer): PassThrough {
  const input = new PassThrough();
  input.end(text);
  return input;
}

function makeNode(overrides: Partial<CascadeNodeView> = {}): CascadeNodeView {
  return {
    cascadeId: CID_ROOT,
    rootCascadeId: CID_ROOT,
    parentCascadeId: null,
    kind: 'root',
    title: 'Orchestrator Session',
    role: null,
    typeName: null,
    depth: 0,
    status: 'CASCADE_RUN_STATUS_RUNNING',
    phase: 'STREAMING',
    phaseStartedAt: '2026-12-19T05:00:00.000Z',
    phaseElapsedMs: 1200,
    requestedModel: {
      raw: 'MODEL_PLACEHOLDER_M537',
      displayName: 'Orchestrator (Neon)',
      modelId: 'orchestrator-neon',
      source: 'user',
    },
    servedModel: {
      responseModel: 'gemini-4-neon',
      displayName: 'Gemini Neon (High)',
      modelEnum: 'MODEL_PLACEHOLDER_M532',
      family: 'gemini',
      effortTier: 'high',
      tier: 'apex',
    },
    routingStatus: 'routed',
    retryCount: 0,
    lastTool: null,
    stepCount: 12,
    turnCount: 4,
    streamingTokPerSec: 84,
    contextWindow: {
      estimatedTokensUsed: 150000,
      maxContextTokens: 200000,
      pct: 75,
      level: 'warn_70',
    },
    cacheHitPct: 91.4,
    tokens: {
      inputTokens: 1000,
      cacheReadTokens: 10600,
      outputTokens: 800,
      thinkingOutputTokens: 300,
      responseOutputTokens: 500,
    },
    deltaQuota5hPct: 0.25,
    lastTtftMs: 420,
    lastStreamingMs: 1200,
    lastModifiedTime: '2026-12-19T05:00:00.000Z',
    spawnStepIndex: null,
    orchestratorMeta: {
      orchestratorRole: 'planner',
      transitionKind: 'orchestrator_review',
      plannerModelLabel: 'Gemini Neon (High)',
      executorModelLabel: 'Gemini Helium (High)',
    },
    childrenIds: [CID_SUB_1],
    ...overrides,
  };
}

function makeQuota(overrides: Partial<QuotaSummaryView> = {}): QuotaSummaryView {
  return {
    fetchedAt: '2026-12-19T05:00:00.000Z',
    buckets: [],
    gemini5h: {
      bucketId: 'gemini-5h',
      displayName: 'Gemini 5h',
      window: '5h',
      remainingFraction: 0.86,
      remainingPct: 86,
      resetTime: '2026-12-19T08:05:00.000Z',
      resetInSeconds: 11100,
      resetInLabel: '3h05m',
      isLowAlert: false,
    },
    geminiWeekly: {
      bucketId: 'gemini-weekly',
      displayName: 'Gemini Weekly',
      window: 'weekly',
      remainingFraction: 0.41,
      remainingPct: 41,
      resetTime: '2026-12-23T00:00:00.000Z',
      resetInSeconds: 300000,
      resetInLabel: '3d11h',
      isLowAlert: false,
    },
    thirdParty5h: null,
    thirdPartyWeekly: {
      bucketId: '3p-weekly',
      displayName: '3P Weekly',
      window: 'weekly',
      remainingFraction: 0.125,
      remainingPct: 12.5,
      resetTime: '2026-12-23T00:00:00.000Z',
      resetInSeconds: 300000,
      resetInLabel: '3d11h',
      isLowAlert: true,
    },
    treeNetDelta5hPct: 0.25,
    burnRate5hPctPerMin: 0.1,
    ...overrides,
  };
}

function makeSnapshot(
  node: CascadeNodeView = makeNode(),
  quota: QuotaSummaryView = makeQuota(),
  extraNodes: Record<string, CascadeNodeView> = {}
): LiveSnapshotFile {
  const nodesByCascadeId: Record<string, CascadeNodeView> = {
    [node.cascadeId]: node,
    ...extraNodes,
  };
  return {
    schemaVersion: 1,
    updatedAt: '2026-12-19T05:00:00.000Z',
    hostConnected: true,
    activeConversationId: node.cascadeId,
    nodesByCascadeId,
    fleet: {
      etag: 'test',
      generatedAt: '2026-12-19T05:00:00.000Z',
      hostConnected: true,
      activeHeadline: {
        runningRoots: 1,
        runningSubagents: Object.keys(extraNodes).length,
        totalRunningNodes: 1 + Object.keys(extraNodes).length,
        modelHistogram: [],
      },
      projects: [],
      topQuotaBurners: [],
      quota,
    },
    quota,
  };
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    SAVED_ENV[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (SAVED_ENV[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = SAVED_ENV[key];
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('agy-pulse statusline (D-013, RTM-35, RTM-36)', () => {
  it('defaults to two-line layout, parses flags safely, and ignores unknown flags fail-open', () => {
    assert.deepEqual(parseStatuslineArgs([]), {
      layout: 'two-line',
      noColor: false,
      showCost: false,
    });

    assert.deepEqual(
      parseStatuslineArgs([
        '--layout',
        'compact',
        '--no-color',
        '--show-cost',
        '--state-dir',
        '/tmp/custom-state',
        '--unknown-future-flag',
      ]),
      {
        layout: 'compact',
        noColor: true,
        showCost: true,
        stateDir: '/tmp/custom-state',
      }
    );

    assert.deepEqual(
      parseStatuslineArgs(['--layout=compact', '--state-dir=/tmp/eq', '--layout', '--no-color']),
      {
        layout: 'compact',
        noColor: true,
        showCost: false,
        stateDir: '/tmp/eq',
      }
    );

    assert.deepEqual(parseStatuslineArgs(['--layout', '--no-color']), {
      layout: 'two-line',
      noColor: true,
      showCost: false,
    });
  });

  it('renders compact (1-line) & two-line ANSI and --no-color/NO_COLOR layouts', () => {
    const payload: StatuslineStdinPayload = {
      model: { display_name: 'Gemini Neon (High)' },
      context_window: { used_percentage: 34 },
      quota: {
        five_hour_pct: 86,
        weekly_pct: 41,
        reset_in: '3h05m',
        third_party_weekly_pct: 12.5,
      },
      subagents: [
        { role: 'Research', model: 'Helium·H', status: 'running' },
        { role: 'Coder', model: 'Helium·M', status: 'running' },
        { role: 'Auditor', model: 'Carbon·H', status: 'running' },
      ],
      cost: { total_usd: 0.42 },
      cycle_mode: 'plan',
      terminal_width: 120,
    };

    const snap = makeSnapshot();

    // Compact: strictly 1 line with --no-color
    const compactPlain = renderStatusline(payload, snap, {
      layout: 'compact',
      noColor: true,
      showCost: true,
      columns: 120,
    });
    assert.equal(compactPlain.includes('\n'), false);
    assert.equal(ANSI_RE.test(compactPlain), false);
    assert.match(compactPlain, /\[Neon·H PLAN ✓\]/);
    assert.match(compactPlain, /CTX 34%/);
    assert.match(compactPlain, /5h 86% \(3h05m\)/);
    assert.match(compactPlain, /3pWk 12%!/);
    assert.match(compactPlain, /\$0\.42/);
    assert.match(compactPlain, /3 agt/);
    assert.match(compactPlain, /plan/);

    // Compact with ANSI color
    const compactAnsi = renderStatusline(payload, snap, {
      layout: 'compact',
      noColor: false,
      showCost: false,
      columns: 120,
    });
    assert.equal(ANSI_RE.test(compactAnsi), true);
    assert.equal(compactAnsi.includes('$0.42'), false);

    // NO_COLOR env suppresses ANSI even when noColor option is false
    const noColorEnvOut = renderStatusline(payload, snap, {
      layout: 'compact',
      noColor: false,
      showCost: false,
      columns: 120,
      noColorEnv: '1',
    });
    assert.equal(ANSI_RE.test(noColorEnvOut), false);

    // Two-line layout with subagents and Cache%
    const twoLinePlain = renderStatusline(payload, snap, {
      layout: 'two-line',
      noColor: true,
      showCost: true,
      columns: 120,
    });
    const lines = twoLinePlain.split('\n');
    assert.equal(lines.length, 2);
    assert.match(lines[0], /\$0\.42 · Cache 91%/);
    assert.match(lines[1], /^\s*↳ 3 agents: /);
    assert.match(lines[1], /Research\(Helium·H\)/);
    assert.match(lines[1], /Coder\(Helium·M\)/);
    assert.match(lines[1], /Auditor\(Carbon·H\)/);

    // Two-line layout collapses to 1 line when 0 active subagents
    const zeroSubOut = renderStatusline(
      { ...payload, subagents: [] },
      makeSnapshot(makeNode({ childrenIds: [] })),
      {
        layout: 'two-line',
        noColor: true,
        showCost: false,
        columns: 120,
      }
    );
    assert.equal(zeroSubOut.includes('\n'), false);
  });

  it('gives stdin context_window.used_percentage strict precedence over raw capacity and snapshot pct', () => {
    const snap = makeSnapshot(
      makeNode({
        contextWindow: {
          estimatedTokensUsed: 160000,
          maxContextTokens: 200000,
          pct: 80,
          level: 'warn_70',
        },
      })
    );

    const out = renderStatusline(
      {
        context_window: {
          used_percentage: 34,
          total_input_tokens: 180000,
          context_window_size: 200000,
        },
      },
      snap,
      { layout: 'compact', noColor: true, showCost: false, columns: 120 }
    );
    assert.match(out, /CTX 34%/);
    assert.equal(out.includes('CTX 80%'), false);
    assert.equal(out.includes('CTX 90%'), false);

    // Explicit 0% also overrides snapshot 80%
    const zeroOut = renderStatusline(
      {
        context_window: {
          used_percentage: 0,
        },
      },
      snap,
      { layout: 'compact', noColor: true, showCost: false, columns: 120 }
    );
    assert.match(zeroOut, /CTX 0%/);
  });

  it('enforces Bus-First overlay (servedModel, routingStatus, orchestratorRole, subagents, config threshold, 3p-weekly bottleneck)', async () => {
    const dir = createTempDir();
    const subNode = makeNode({
      cascadeId: CID_SUB_1,
      parentCascadeId: CID_ROOT,
      kind: 'subagent',
      role: '中文调研员',
      title: 'Subagent Research',
      servedModel: {
        responseModel: 'gemini-4-helium',
        displayName: 'Gemini Helium (High)',
        modelEnum: 'MODEL_PLACEHOLDER_M559',
        family: 'gemini',
        effortTier: 'high',
        tier: 'workhorse',
      },
      orchestratorMeta: undefined,
      childrenIds: [],
    });

    const fallbackRoot = makeNode({
      routingStatus: 'mismatch_or_fallback',
      retryCount: 1,
      servedModel: {
        responseModel: 'gemini-4-helium',
        displayName: 'Gemini Helium (High)',
        modelEnum: 'MODEL_PLACEHOLDER_M559',
        family: 'gemini',
        effortTier: 'high',
        tier: 'workhorse',
      },
      orchestratorMeta: {
        orchestratorRole: 'executor',
        transitionKind: 'fallback_downgrade',
        plannerModelLabel: 'Gemini Neon (High)',
        executorModelLabel: 'Gemini Helium (High)',
      },
    });

    const snap = makeSnapshot(
      fallbackRoot,
      makeQuota({
        thirdPartyWeekly: {
          bucketId: '3p-weekly',
          displayName: '3P Weekly',
          window: 'weekly',
          remainingFraction: 0.125,
          remainingPct: 12.5,
          resetTime: '2026-12-23T00:00:00.000Z',
          resetInSeconds: 300000,
          resetInLabel: '3d11h',
          isLowAlert: true,
        },
      }),
      { [CID_SUB_1]: subNode }
    );
    writeJsonAtomic(path.join(dir, 'live-snapshot.json'), snap);

    const cfg: Partial<PulseUserConfig> = {
      smartThresholds: {
        contextWarnPct: 70,
        contextCriticalPct: 85,
        stampContextTriggerPct: 75,
        quotaLowTriggerPct: 20,
        heavyConcurrentAlertCount: 3,
        heavyQuotaThresholdPct: 40,
      },
    };
    writeJsonAtomic(path.join(dir, 'config.json'), cfg);

    const stdout = collectStream();
    const stdin = makeInput(
      JSON.stringify({
        conversation_id: CID_ROOT,
        model: { display_name: 'Gemini Neon (High)' },
        context_window: { used_percentage: 42 },
        terminal_width: 120,
      })
    );

    const start = performance.now();
    const code = await runStatuslineCommand(
      ['--layout', 'two-line', '--no-color', '--state-dir', dir],
      { stdin, stdout: stdout.stream, stderr: collectStream().stream }
    );
    const elapsedMs = performance.now() - start;

    assert.equal(code, 0);
    const out = stdout.readText().trimEnd();
    const lines = out.split('\n');
    assert.equal(lines.length, 2);
    assert.match(lines[0], /\[Helium·H EXEC ⚠\]/);
    assert.match(lines[0], /3pWk 12%!/);
    assert.match(lines[1], /中文调研员\(Helium·H\)/);
    assert.ok(elapsedMs < 50, `Expected fast bus-only statusline (<50ms), got ${elapsedMs.toFixed(2)}ms`);

    // Pure Bus overlay render latency (<= 1ms target, generous 10ms CI guard only for extreme CPU load)
    const renderStart = performance.now();
    for (let i = 0; i < 20; i += 1) {
      renderStatusline(
        { conversation_id: CID_ROOT, context_window: { used_percentage: 42 } },
        snap,
        { layout: 'two-line', noColor: true, showCost: false, columns: 120, config: cfg }
      );
    }
    const avgRenderMs = (performance.now() - renderStart) / 20;
    assert.ok(avgRenderMs <= 1.0, `Expected avg render <= 1ms, got ${avgRenderMs.toFixed(3)}ms`);
  });

  it('honors Workspace/PAYG honesty: omits 5h/weekly & countdown when fractional buckets are absent', () => {
    const emptyQuota: QuotaSummaryView = {
      fetchedAt: '2026-12-19T05:00:00.000Z',
      buckets: [],
      gemini5h: null,
      geminiWeekly: null,
      thirdParty5h: null,
      thirdPartyWeekly: null,
      treeNetDelta5hPct: null,
      burnRate5hPctPerMin: null,
    };

    const out = renderStatusline(
      {
        model: { display_name: 'Gemini Neon (High)' },
        context_window: { used_percentage: 28 },
        quota: { reset_in: '3h05m' }, // stray countdown without fractional bucket
        cycle_mode: 'code',
      },
      makeSnapshot(makeNode({ orchestratorMeta: undefined, routingStatus: 'matched' }), emptyQuota),
      { layout: 'compact', noColor: true, showCost: false, columns: 100 }
    );

    assert.equal(out.includes('5h '), false);
    assert.equal(out.includes('Wk '), false);
    assert.equal(out.includes('0%'), false);
    assert.equal(out.includes('3h05m'), false);
    assert.match(out, /\[Neon·H ✓\] CTX 28%/);
    assert.match(out, /\| code$/);
  });

  it('bounds CJK and emoji output width accurately at terminal_width 80 and 120 (L-018)', () => {
    const longCjkPayload: StatuslineStdinPayload = {
      model: { display_name: 'Gemini Neon (High)' },
      context_window: { used_percentage: 34 },
      quota: {
        five_hour_pct: 86,
        weekly_pct: 41,
        reset_in: '3h05m',
        third_party_weekly_pct: 12.5,
      },
      subagents: [
        { role: '中文调研员负责检索长篇需求与架构文档', model: 'Helium·H', status: 'running' },
        { role: '代码实现专家并发构建核心模块与测试', model: 'Helium·M', status: 'running' },
        { role: '独立质检审计官执行视觉与无障碍验收', model: 'Carbon·H', status: 'running' },
      ],
      cost: { total_usd: 0.42 },
      cycle_mode: 'plan',
    };

    for (const width of [80, 120]) {
      for (const noColor of [true, false]) {
        const rendered = renderStatusline(longCjkPayload, makeSnapshot(), {
          layout: 'two-line',
          noColor,
          showCost: true,
          columns: width,
        });
        const lines = rendered.split('\n');
        assert.equal(lines.length, 2);
        for (const line of lines) {
          assert.ok(
            displayWidth(line) <= width,
            `width=${width} noColor=${noColor} exceeded: displayWidth=${displayWidth(line)} line=${JSON.stringify(line)}`
          );
          if (noColor) {
            assert.equal(ANSI_RE.test(line), false);
          }
        }
      }
    }
  });

  it('enforces bounded 25ms stdin read timeout and never hangs on slow/silent stream', async () => {
    const silent = new PassThrough();
    const start = performance.now();
    const raw = await readStdinBounded(silent, 25);
    const elapsed = performance.now() - start;
    assert.equal(raw, '');
    assert.ok(elapsed < 150, `Expected bounded stdin timeout near 25ms, got ${elapsed.toFixed(1)}ms`);

    const stdout = collectStream();
    const exitCode = await runStatuslineCommand(['--no-color'], {
      stdin: new PassThrough(),
      stdout: stdout.stream,
      stderr: collectStream().stream,
      stdinTimeoutMs: 25,
      stateDir: createTempDir(),
    });
    assert.equal(exitCode, 0);
    assert.match(stdout.readText(), /\[Model Pulse\]/);
  });

  it('fails open with exit 0 on empty stdin, truncated JSON, malformed UTF-8, corrupt snapshot, missing dir, oversized 512KB stdin, and no network', async () => {
    const origFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      throw new Error('Network forbidden in statusline');
    }) as typeof fetch;

    try {
      const corruptDir = createTempDir();
      writeFileSync(path.join(corruptDir, 'live-snapshot.json'), '{not-valid-json', 'utf8');
      writeFileSync(path.join(corruptDir, 'config.json'), '[broken', 'utf8');

      const missingDir = path.join(createTempDir(), 'does-not-exist');
      const malformedUtf8 = Buffer.from([0x7b, 0x22, 0xff, 0xfe, 0x22, 0x3a, 0x7d]);
      const oversized = `{"model":{"display_name":"${'中'.repeat(200_000)}"}}`; // >512KB UTF-8

      const cases: Array<{ name: string; input: string | Buffer; stateDir: string }> = [
        { name: 'empty stdin', input: '', stateDir: missingDir },
        { name: 'truncated JSON', input: '{"model":{"display_name":"Gemini', stateDir: corruptDir },
        { name: 'malformed UTF-8', input: malformedUtf8, stateDir: corruptDir },
        { name: 'corrupt snapshot', input: '{"context_window":{"used_percentage":45}}', stateDir: corruptDir },
        { name: 'oversized >512KB stdin', input: oversized, stateDir: missingDir },
        { name: 'primitive JSON', input: '42', stateDir: missingDir },
      ];

      for (const tc of cases) {
        const stdout = collectStream();
        const stderr = collectStream();
        const code = await runStatuslineCommand(
          ['--layout', 'two-line', '--no-color', '--state-dir', tc.stateDir],
          {
            stdin: makeInput(tc.input),
            stdout: stdout.stream,
            stderr: stderr.stream,
            columns: 80,
          }
        );
        assert.equal(code, 0, `Expected exit 0 for ${tc.name}`);
        assert.ok(stdout.readText().trim().length > 0, `Expected non-empty line for ${tc.name}`);
        assert.equal(stderr.readText(), '', `Expected silent stderr for ${tc.name}`);
      }

      // --help also returns 0 cleanly and documents default two-line
      const helpOut = collectStream();
      assert.equal(
        await runStatuslineCommand(['--help'], {
          stdin: Readable.from([]),
          stdout: helpOut.stream,
          stderr: collectStream().stream,
        }),
        0
      );
      assert.match(helpOut.readText(), /Usage: agy-pulse statusline/);
      assert.match(helpOut.readText(), /default: two-line/);

      // Ensure live-snapshot directory missing never threw or performed network I/O
      mkdirSync(missingDir, { recursive: true });
      assert.equal(fetchCalls, 0);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('compacts live M669 Helium (Orchestrator) without redundant ·F and fits 80 cols with Cache 77% & plan intact (W2-F02)', () => {
    const m669Node = makeNode({
      servedModel: {
        responseModel: 'gemini-helium-orchestrator',
        displayName: 'Gemini Helium (Orchestrator)',
        modelEnum: 'MODEL_PLACEHOLDER_M669',
        family: 'gemini',
        effortTier: 'flash',
        tier: 'orchestrator',
      },
      routingStatus: 'matched',
      cacheHitPct: 77,
      tokens: {
        inputTokens: 2300,
        cacheReadTokens: 7700,
        outputTokens: 400,
        thinkingOutputTokens: 100,
        responseOutputTokens: 300,
      },
      orchestratorMeta: undefined,
      childrenIds: [],
    });

    const payload: StatuslineStdinPayload = {
      model: { display_name: 'Gemini Neon (High)' },
      context_window: { used_percentage: 34 },
      quota: {
        five_hour_pct: 86,
        weekly_pct: 41,
        reset_in: '3h05m',
        third_party_weekly_pct: 12.5,
      },
      subagents: [{ role: '中文调研员', model: 'Helium·H', status: 'running' }],
      cost: { total_usd: 0.42 },
      cycle_mode: 'plan',
    };

    const twoLine = renderStatusline(payload, makeSnapshot(m669Node), {
      layout: 'two-line',
      noColor: true,
      showCost: true,
      columns: 80,
    });
    const lines = twoLine.split('\n');
    assert.equal(lines.length, 2);
    assert.ok(displayWidth(lines[0]) <= 80, `L1 exceeded 80: ${displayWidth(lines[0])} ${lines[0]}`);
    assert.ok(displayWidth(lines[1]) <= 80, `L2 exceeded 80: ${displayWidth(lines[1])} ${lines[1]}`);
    assert.match(lines[0], /^\[Helium·Orch ✓\]/);
    assert.equal(lines[0].includes('·F'), false);
    assert.match(lines[0], /Cache 77%/);
    assert.match(lines[0], /\| plan$/);
    assert.match(lines[1], /中文调研员\(Helium·H\)/);

    const compact = renderStatusline(payload, makeSnapshot(m669Node), {
      layout: 'compact',
      noColor: true,
      showCost: true,
      columns: 80,
    });
    assert.equal(compact.includes('\n'), false);
    assert.ok(displayWidth(compact) <= 80, `compact exceeded 80: ${displayWidth(compact)} ${compact}`);
    assert.match(compact, /^\[Helium·Orch ✓\]/);
    assert.match(compact, /1 agt \| plan$/);

    // When PLAN/EXEC role tag IS present, omit ·Orch to stay <= 80 cols cleanly
    const withRole = renderStatusline(
      payload,
      makeSnapshot(
        makeNode({
          ...m669Node,
          orchestratorMeta: {
            orchestratorRole: 'executor',
            transitionKind: 'orchestrator_handoff',
            plannerModelLabel: 'Gemini Neon (High)',
            executorModelLabel: 'Gemini Helium (Orchestrator)',
          },
        })
      ),
      { layout: 'two-line', noColor: true, showCost: true, columns: 80 }
    );
    const roleL1 = withRole.split('\n')[0];
    assert.ok(displayWidth(roleL1) <= 80, `role L1 exceeded 80: ${displayWidth(roleL1)} ${roleL1}`);
    assert.match(roleL1, /^\[Helium EXEC ✓\]/);
    assert.match(roleL1, /Cache 77%/);
    assert.match(roleL1, /\| plan$/);
  });

  it('does not fall through to snapshot subagents when stdin.subagents contains exclusively inactive entries (W2-F05)', () => {
    const runningSub = makeNode({
      cascadeId: CID_SUB_1,
      parentCascadeId: CID_ROOT,
      kind: 'subagent',
      role: 'StaleSnapshotWorker',
      title: 'Stale',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      phase: 'THINKING',
      orchestratorMeta: undefined,
      childrenIds: [],
    });

    const out = renderStatusline(
      {
        model: { display_name: 'Gemini Neon (High)' },
        context_window: { used_percentage: 25 },
        subagents: [
          { role: 'CompletedTask', model: 'Helium·H', status: 'done' },
          { role: 'KilledTask', model: 'Helium·M', status: 'killed' },
        ],
      },
      makeSnapshot(makeNode(), makeQuota(), { [CID_SUB_1]: runningSub }),
      { layout: 'two-line', noColor: true, showCost: false, columns: 100 }
    );

    assert.equal(out.includes('\n'), false);
    assert.equal(out.includes('StaleSnapshotWorker'), false);
    assert.equal(out.includes('CompletedTask'), false);
  });
});
