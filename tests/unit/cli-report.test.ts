import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, describe, it } from 'node:test';
import { runCli } from '../../src/cli/main';
import {
  buildFinOpsReport,
  type FinOpsReport,
  runReportCommand,
} from '../../src/cli/report';
import { displayWidth } from '../../src/cli/top-tui';
import { computeTurnFinOpsMetrics } from '../../src/core/finops-calculator';
import { saveConfig } from '../../src/state/config-store';
import {
  appendFinopsLedgerLine,
  getStatePaths,
  writeJsonAtomic,
} from '../../src/state/state-dir';
import type { FinOpsLedgerEntry, PulseUserConfig } from '../../src/types/telemetry';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'pulse-cli-report-'): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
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

function makeEntry(overrides: Partial<FinOpsLedgerEntry> & { turnKey: string; ts: string }): FinOpsLedgerEntry {
  return {
    cascadeId: '11111111-1111-4111-8111-111111111111',
    projectKey: 'file:///workspace/alpha',
    projectName: 'alpha',
    modelKey: 'gemini-4-carbon',
    orchestratorRole: 'standalone',
    inputTokens: 10_000,
    cacheReadTokens: 0,
    outputTokens: 1_000,
    thinkingOutputTokens: 200,
    responseOutputTokens: 800,
    interTurnGapMs: null,
    cacheBustKind: 'none',
    shadowCostUsd: 0.06,
    cacheSavedUsd: 0,
    isStrictApexOverthinking: false,
    estimatedHeliumSavingsUsd: 0,
    cachePolicyApplied: 'legacy',
    pricingEstimated: false,
    ...overrides,
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('agy-pulse report CLI (P2.6, D-014)', () => {
  it('exits 0 with clear diagnostics on an empty or missing ledger in text/json/markdown', async () => {
    const stateDir = makeTempDir();

    const textOut = collectStream();
    const textCode = await runReportCommand(['--state-dir', stateDir], {
      stdout: textOut.stream,
      stderr: collectStream().stream,
      nowMs: Date.parse('2026-12-20T12:00:00Z'),
    });
    assert.equal(textCode, 0);
    assert.match(textOut.readText(), /No FinOps ledger entries found/);
    assert.match(textOut.readText(), /24h Window/);

    const jsonOut = collectStream();
    const jsonCode = await runReportCommand(
      ['--format', 'json', '--window', '7d', '--state-dir', stateDir],
      {
        stdout: jsonOut.stream,
        stderr: collectStream().stream,
        nowMs: Date.parse('2026-12-20T12:00:00Z'),
      }
    );
    assert.equal(jsonCode, 0);
    const parsed = JSON.parse(jsonOut.readText()) as FinOpsReport;
    assert.equal(parsed.schemaVersion, 1);
    assert.equal(parsed.empty, true);
    assert.equal(parsed.turnCount, 0);
    assert.equal(parsed.window, '7d');
    assert.equal(parsed.summary.totalShadowCostUsd, 0);
    assert.deepEqual(parsed.groups, []);
    assert.deepEqual(parsed.topOverthinkingSessions, []);

    const mdOut = collectStream();
    const mdCode = await runReportCommand(
      ['--format=markdown', '--state-dir', stateDir],
      {
        stdout: mdOut.stream,
        stderr: collectStream().stream,
        nowMs: Date.parse('2026-12-20T12:00:00Z'),
      }
    );
    assert.equal(mdCode, 0);
    assert.match(mdOut.readText(), /^# Model Pulse FinOps Report/);
    assert.match(mdOut.readText(), /No FinOps ledger entries found/);
  });

  it('exits 2 with help text for invalid flags, missing values, unknown flags, and positional args', async () => {
    const stateDir = makeTempDir();
    const badCases: string[][] = [
      ['--window', '99d'],
      ['--window='],
      ['--window'],
      ['--group-by', 'owner'],
      ['--format', 'csv'],
      ['--cache-policy', '2028-01-01'],
      ['--unknown-flag'],
      ['extra-positional'],
      ['--state-dir'],
    ];

    for (const args of badCases) {
      const errOut = collectStream();
      const code = await runReportCommand(args, {
        stdout: collectStream().stream,
        stderr: errOut.stream,
        stateDir,
      });
      assert.equal(code, 2, `Expected exit 2 for args: ${args.join(' ')}`);
      assert.match(errOut.readText(), /Usage: agy-pulse report/);
    }
  });

  it('filters windows across prev + current ledger files, skips malformed lines, and deduplicates turnKey', () => {
    const stateDir = makeTempDir();
    const paths = getStatePaths(stateDir);
    const nowMs = Date.parse('2026-12-20T12:00:00Z');

    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    // prev file holds older entries (10d ago, 4d ago) plus a malformed line
    const prevLines = [
      JSON.stringify(
        makeEntry({
          turnKey: 'c:10d',
          ts: '2026-12-10T11:00:00Z',
          projectKey: 'file:///ws/old-10d',
          projectName: 'old-10d',
        })
      ),
      '{broken-json-line',
      JSON.stringify(
        makeEntry({
          turnKey: 'c:4d',
          ts: '2026-12-16T11:00:00Z',
          projectKey: 'file:///ws/mid-4d',
          projectName: 'mid-4d',
        })
      ),
      JSON.stringify(
        makeEntry({
          turnKey: 'c:dup',
          ts: '2026-12-20T10:00:00Z',
          projectKey: 'file:///ws/dup-old',
          projectName: 'dup-old',
        })
      ),
    ];
    writeFileSync(paths.finopsLedgerPrev, `${prevLines.join('\n')}\n`, 'utf8');

    // current file holds recent entries (20h ago, 2h ago), duplicate turnKey, and >30d ago entry
    appendFinopsLedgerLine(
      makeEntry({
        turnKey: 'c:35d',
        ts: '2026-11-15T11:00:00Z',
        projectKey: 'file:///ws/ancient-35d',
        projectName: 'ancient-35d',
      }),
      stateDir
    );
    appendFinopsLedgerLine(
      makeEntry({
        turnKey: 'c:20h',
        ts: '2026-12-19T16:00:00Z',
        projectKey: 'file:///ws/day-20h',
        projectName: 'day-20h',
      }),
      stateDir
    );
    appendFinopsLedgerLine(
      makeEntry({
        turnKey: 'c:2h',
        ts: '2026-12-20T10:00:00Z',
        projectKey: 'file:///ws/fresh-2h',
        projectName: 'fresh-2h',
      }),
      stateDir
    );
    appendFinopsLedgerLine(
      makeEntry({
        turnKey: 'c:dup',
        ts: '2026-12-20T10:30:00Z',
        projectKey: 'file:///ws/dup-new',
        projectName: 'dup-new',
      }),
      stateDir
    );

    const r5h = buildFinOpsReport({ window: '5h', stateDir, nowMs });
    assert.equal(r5h.turnCount, 2);
    assert.deepEqual(
      r5h.groups.map((g) => g.label).sort(),
      ['dup-new', 'fresh-2h']
    );

    const r24h = buildFinOpsReport({ window: '24h', stateDir, nowMs });
    assert.equal(r24h.turnCount, 3);
    assert.deepEqual(
      r24h.groups.map((g) => g.label).sort(),
      ['day-20h', 'dup-new', 'fresh-2h']
    );

    const r7d = buildFinOpsReport({ window: '7d', stateDir, nowMs });
    assert.equal(r7d.turnCount, 4);
    assert.ok(r7d.groups.some((g) => g.label === 'mid-4d'));

    const r30d = buildFinOpsReport({ window: '30d', stateDir, nowMs });
    assert.equal(r30d.turnCount, 5);
    assert.ok(r30d.groups.some((g) => g.label === 'old-10d'));
    assert.equal(
      r30d.groups.some((g) => g.label === 'ancient-35d'),
      false
    );
  });

  it('re-prices accurately under auto / legacy / 2027-01-12 incl. preview2027CachePricing, overrides, and negative cold-write premium', async () => {
    const stateDir = makeTempDir();
    const preEntry = makeEntry({
      turnKey: 'pol:1',
      ts: '2027-01-11T23:59:59Z',
      modelKey: 'gemini-4-carbon',
      inputTokens: 100_000,
      cacheReadTokens: 0,
      outputTokens: 1_000,
      thinkingOutputTokens: 200,
      responseOutputTokens: 800,
    });
    const postEntry = makeEntry({
      turnKey: 'pol:2',
      ts: '2027-01-12T00:00:00Z',
      modelKey: 'gemini-4-carbon',
      inputTokens: 100_000,
      cacheReadTokens: 0,
      outputTokens: 1_000,
      thinkingOutputTokens: 200,
      responseOutputTokens: 800,
    });
    appendFinopsLedgerLine(preEntry, stateDir);
    appendFinopsLedgerLine(postEntry, stateDir);

    const nowMs = Date.parse('2027-01-12T06:00:00Z');

    // auto: pre = 1.0x ($0.42, saved $0.00); post = 1.25x ($0.52, saved -$0.10)
    const autoReport = buildFinOpsReport({ window: '24h', cachePolicy: 'auto', stateDir, nowMs });
    assert.deepEqual(autoReport.effectivePoliciesApplied, ['2027-01-12', 'legacy']);
    assert.equal(autoReport.summary.totalShadowCostUsd, 0.94);
    assert.equal(autoReport.summary.totalCacheSavedUsd, -0.1);
    assert.equal(autoReport.negativeColdWritePremium, true);

    // legacy forces 1.0x for both ($0.42 + $0.42 = $0.84, saved $0.00)
    const legacyReport = buildFinOpsReport({ window: '24h', cachePolicy: 'legacy', stateDir, nowMs });
    assert.deepEqual(legacyReport.effectivePoliciesApplied, ['legacy']);
    assert.equal(legacyReport.summary.totalShadowCostUsd, 0.84);
    assert.equal(legacyReport.summary.totalCacheSavedUsd, 0);
    assert.equal(legacyReport.negativeColdWritePremium, false);

    // 2027-01-12 forces 1.25x for both ($0.52 + $0.52 = $1.04, saved -$0.20)
    const out2027 = collectStream();
    assert.equal(
      await runReportCommand(
        ['--window', '24h', '--cache-policy', '2027-01-12', '--format', 'text', '--state-dir', stateDir],
        { stdout: out2027.stream, stderr: collectStream().stream, nowMs }
      ),
      0
    );
    const text2027 = out2027.readText();
    assert.match(text2027, /\$1\.04/);
    assert.match(text2027, /-\$0\.20 \(cold-write premium\)/);

    // Verify preview2027CachePricing=true forces 1.25x under auto even on pre-cutoff entry
    const cfg: PulseUserConfig = {
      version: 1,
      inlineStampMode: 'smart',
      hudSortMode: 'active-first',
      timelineScope: 'tree',
      stampOnOrchestratorHandoff: false,
      preview2027CachePricing: true,
      pricingOverrides: {
        'gemini-4-carbon': { inputUsdPer1M: 5.0 },
      },
      smartThresholds: {
        contextWarnPct: 70,
        contextCriticalPct: 85,
        stampContextTriggerPct: 75,
        quotaLowTriggerPct: 20,
        heavyConcurrentAlertCount: 3,
        heavyQuotaThresholdPct: 40,
      },
      pollIntervalsMs: { active: 1000, idle: 3000, quota: 30000, modelConfig: 30000 },
      updatedAt: new Date(nowMs).toISOString(),
    };
    saveConfig(cfg, stateDir);

    const previewAuto = buildFinOpsReport({ window: '24h', cachePolicy: 'auto', stateDir, nowMs });
    const expectedSingle = computeTurnFinOpsMetrics({
      responseModel: 'gemini-4-carbon',
      tier: 'workhorse',
      inputTokens: 100_000,
      cacheReadTokens: 0,
      outputTokens: 1_000,
      thinkingOutputTokens: 200,
      responseOutputTokens: 800,
      thinkingRatioPct: 20,
      tsMs: Date.parse(preEntry.ts),
      prevTurnTsMs: null,
      prevTurnCacheReadTokens: null,
      policyMode: 'auto',
      preview2027CachePricing: true,
      pricingOverrides: cfg.pricingOverrides,
    });
    assert.deepEqual(previewAuto.effectivePoliciesApplied, ['2027-01-12']);
    assert.equal(previewAuto.summary.totalShadowCostUsd, Math.round(expectedSingle.shadowCostUsd * 2 * 1e8) / 1e8);
    assert.equal(previewAuto.summary.totalCacheSavedUsd, Math.round(expectedSingle.cacheSavedUsd * 2 * 1e8) / 1e8);

    // Explicit --cache-policy legacy still overrides config.preview2027CachePricing
    const legacyOverride = buildFinOpsReport({ window: '24h', cachePolicy: 'legacy', stateDir, nowMs });
    assert.deepEqual(legacyOverride.effectivePoliciesApplied, ['legacy']);
    assert.equal(legacyOverride.summary.totalCacheSavedUsd, 0);
  });

  it('renders all 5 sections across group-by project/model/cascade/day and text/json/markdown with disclaimer, busts, Top 5 overthinking, and Planner/Executor split', async () => {
    const stateDir = makeTempDir();
    const nowMs = Date.parse('2026-12-20T18:00:00Z');
    const paths = getStatePaths(stateDir);

    // Write live-snapshot.json with a cascade title (including pipe char for Markdown escaping check)
    writeJsonAtomic(paths.liveSnapshot, {
      schemaVersion: 1,
      updatedAt: new Date(nowMs).toISOString(),
      hostConnected: true,
      activeConversationId: 'cid-01',
      nodesByCascadeId: {
        'cid-01': { title: 'Core Orchestrator | Alpha' },
        'cid-02': { title: 'Long Thinking Session B' },
      },
    });

    // 7 distinct cascades with strict apex overthinking (keep top 5 only!)
    for (let i = 1; i <= 7; i += 1) {
      appendFinopsLedgerLine(
        makeEntry({
          turnKey: `ov:${i}`,
          ts: i <= 3 ? '2026-12-19T22:00:00Z' : '2026-12-20T14:00:00Z',
          cascadeId: `cid-0${i}`,
          projectKey: i % 2 === 0 ? 'file:///ws/beta' : 'file:///ws/alpha',
          projectName: i % 2 === 0 ? 'beta' : 'alpha',
          modelKey: i === 2 ? 'claude-opus-5-5' : 'gemini-4-carbon',
          orchestratorRole: i === 1 ? 'planner' : i === 2 ? 'executor' : 'standalone',
          inputTokens: 12_000,
          cacheReadTokens: 48_000,
          outputTokens: 1_000 * i,
          thinkingOutputTokens: 900 * i,
          responseOutputTokens: 100, // <= 500
          interTurnGapMs: i === 3 ? 380_000 : i === 4 ? 45_000 : null,
          cacheBustKind: i === 3 ? 'ttl_cold_rewrite' : i === 4 ? 'prefix_mutation_bust' : 'none',
          isStrictApexOverthinking: true,
          pricingEstimated: i === 2,
        }),
        stateDir
      );
    }

    // Add one non-overthinking planner turn on day 2
    appendFinopsLedgerLine(
      makeEntry({
        turnKey: 'plan:extra',
        ts: '2026-12-20T16:00:00Z',
        cascadeId: 'cid-01',
        projectKey: 'file:///ws/alpha',
        projectName: 'alpha',
        modelKey: 'gemini-4-neon',
        orchestratorRole: 'planner',
        inputTokens: 20_000,
        cacheReadTokens: 80_000,
        outputTokens: 2_000,
        thinkingOutputTokens: 400,
        responseOutputTokens: 1_600,
        isStrictApexOverthinking: false,
      }),
      stateDir
    );

    // group-by project (json)
    const jsonOut = collectStream();
    assert.equal(
      await runCli(
        ['node', 'agy-pulse', 'report', '--window', '24h', '--group-by', 'project', '--format', 'json', '--state-dir', stateDir],
        { stdout: jsonOut.stream, stderr: collectStream().stream }
      ),
      0
    );
    const jsonByProject = buildFinOpsReport({ window: '24h', groupBy: 'project', stateDir, nowMs });
    assert.equal(jsonByProject.summary.hasEstimatedPricing, true);
    assert.ok(jsonByProject.estimatedPricingDisclaimer);
    assert.equal(jsonByProject.cacheBustDiagnostics.ttlColdRewriteCount, 1);
    assert.equal(jsonByProject.cacheBustDiagnostics.prefixMutationBustCount, 1);
    assert.equal(jsonByProject.cacheBustDiagnostics.hints.length, 2);
    assert.equal(jsonByProject.topOverthinkingSessions.length, 5);
    assert.equal(jsonByProject.topOverthinkingSessions[0].rank, 1);
    // cid-02 is claude-opus-5-5 ($15/$75) so Helium savings > Carbon sessions
    assert.equal(jsonByProject.topOverthinkingSessions[0].cascadeId, 'cid-02');
    assert.equal(jsonByProject.topOverthinkingSessions[0].title, 'Long Thinking Session B');
    assert.ok(jsonByProject.orchestratorSplit.plannerShadowCostUsd > 0);
    assert.ok(jsonByProject.orchestratorSplit.executorShadowCostUsd > 0);
    assert.ok(jsonByProject.orchestratorSplit.standaloneShadowCostUsd > 0);
    assert.ok(
      Math.abs(
        jsonByProject.orchestratorSplit.plannerSharePct +
          jsonByProject.orchestratorSplit.executorSharePct -
          100
      ) <= 0.02
    );

    // Check runCli dispatch returned valid schemaVersion: 1 JSON
    const dispatched = JSON.parse(jsonOut.readText()) as FinOpsReport;
    assert.equal(dispatched.schemaVersion, 1);
    assert.equal(dispatched.groupBy, 'project');

    // group-by model
    const byModel = buildFinOpsReport({ window: '24h', groupBy: 'model', stateDir, nowMs });
    assert.deepEqual(
      byModel.groups.map((g) => g.key).sort(),
      ['claude-opus-5-5', 'gemini-4-carbon', 'gemini-4-neon']
    );
    assert.equal(byModel.groups.find((g) => g.key === 'claude-opus-5-5')?.hasEstimatedPricing, true);

    // group-by cascade (uses live-snapshot title)
    const byCascade = buildFinOpsReport({ window: '24h', groupBy: 'cascade', stateDir, nowMs });
    assert.equal(
      byCascade.groups.find((g) => g.key === 'cid-01')?.label,
      'Core Orchestrator | Alpha'
    );

    // group-by day (chronological ascending)
    const byDay = buildFinOpsReport({ window: '24h', groupBy: 'day', stateDir, nowMs });
    assert.deepEqual(
      byDay.groups.map((g) => g.key),
      ['2026-12-19', '2026-12-20']
    );

    // markdown output contains all 5 sections, disclaimer, escaped pipe, and model*
    const mdOut = collectStream();
    assert.equal(
      await runReportCommand(
        ['--window', '24h', '--group-by', 'cascade', '--format', 'markdown', '--state-dir', stateDir],
        { stdout: mdOut.stream, stderr: collectStream().stream, nowMs }
      ),
      0
    );
    const md = mdOut.readText();
    assert.match(md, /## 1\. Headline Summary/);
    assert.match(md, /## 2\. Grouped Breakdown \(`cascade`\)/);
    assert.match(md, /## 3\. Cache Bust Diagnostics/);
    assert.match(md, /## 4\. Top 5 Overthinking Sessions/);
    assert.match(md, /## 5\. Orchestrator Planner vs Executor Cost Split/);
    assert.match(md, /Core Orchestrator \\\| Alpha/);
    assert.match(md, /Estimated pricing applied/);
    assert.match(md, /ttl_cold_rewrite/);
    assert.match(md, /prefix_mutation_bust/);
    assert.match(md, /Long Thinking Session B/);
  });

  it('aligns CJK project and cascade names accurately using displayWidth (L-018) and contains zero node:crypto', async () => {
    const stateDir = makeTempDir();
    const nowMs = Date.parse('2026-12-20T12:00:00Z');
    const paths = getStatePaths(stateDir);

    writeJsonAtomic(paths.liveSnapshot, {
      schemaVersion: 1,
      updatedAt: new Date(nowMs).toISOString(),
      hostConnected: true,
      activeConversationId: 'cjk-1',
      nodesByCascadeId: {
        'cjk-1': { title: '产品设计分阶段实施规划🚀' },
      },
    });

    appendFinopsLedgerLine(
      makeEntry({
        turnKey: 'cjk:1',
        ts: '2026-12-20T10:00:00Z',
        cascadeId: 'cjk-1',
        projectKey: 'file:///ws/cjk',
        projectName: '中文项目名称',
        inputTokens: 10_000,
        cacheReadTokens: 90_000,
        outputTokens: 1_000,
        thinkingOutputTokens: 900,
        responseOutputTokens: 100,
        isStrictApexOverthinking: true,
      }),
      stateDir
    );
    appendFinopsLedgerLine(
      makeEntry({
        turnKey: 'asc:1',
        ts: '2026-12-20T10:05:00Z',
        cascadeId: 'asc-1',
        projectKey: 'file:///ws/ascii',
        projectName: 'plain-ascii-proj',
        inputTokens: 20_000,
        cacheReadTokens: 20_000,
        outputTokens: 500,
        thinkingOutputTokens: 450,
        responseOutputTokens: 50,
        isStrictApexOverthinking: true,
      }),
      stateDir
    );

    const out = collectStream();
    assert.equal(
      await runReportCommand(
        ['--window', '24h', '--group-by', 'project', '--format', 'text', '--state-dir', stateDir],
        { stdout: out.stream, stderr: collectStream().stream, nowMs }
      ),
      0
    );
    const lines = out.readText().split('\n');

    // Section 2 table alignment
    const sec2HeaderIdx = lines.findIndex((l) => l.startsWith('PROJECT '));
    assert.ok(sec2HeaderIdx >= 0, 'Expected Section 2 header row');
    const sec2Width = displayWidth(lines[sec2HeaderIdx]);
    assert.equal(displayWidth(lines[sec2HeaderIdx + 1]), sec2Width);
    assert.equal(displayWidth(lines[sec2HeaderIdx + 2]), sec2Width);
    assert.equal(displayWidth(lines[sec2HeaderIdx + 3]), sec2Width);

    // Section 4 table alignment
    const sec4HeaderIdx = lines.findIndex((l) => l.trimStart().startsWith('# '));
    assert.ok(sec4HeaderIdx >= 0, 'Expected Section 4 header row');
    const sec4Width = displayWidth(lines[sec4HeaderIdx]);
    assert.equal(displayWidth(lines[sec4HeaderIdx + 1]), sec4Width);
    assert.equal(displayWidth(lines[sec4HeaderIdx + 2]), sec4Width);
    assert.equal(displayWidth(lines[sec4HeaderIdx + 3]), sec4Width);

    // Verify zero node:crypto import in src/cli/report.ts (D-010 / L-020)
    const reportSrcPath = path.resolve(process.cwd(), 'src/cli/report.ts');
    const reportSrc = readFileSync(reportSrcPath, 'utf8');
    assert.equal(reportSrc.includes('node:crypto'), false);
  });
});
