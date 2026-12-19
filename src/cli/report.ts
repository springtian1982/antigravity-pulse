import {
  aggregateFinOpsSummary,
  computeTurnFinOpsMetrics,
} from '../core/finops-calculator';
import {
  computeCacheHitPct,
  escapeMarkdown,
  formatTokensCompact,
} from '../core/formatters';
import { loadConfig } from '../state/config-store';
import {
  getStatePaths,
  type LiveSnapshotFile,
  readFinopsLedgerEntries,
  readJsonSafe,
} from '../state/state-dir';
import type { FinOpsLedgerEntry, FinOpsSummary } from '../types/telemetry';
import { codePointDisplayWidth, displayWidth } from './top-tui';

export type ReportWindow = '5h' | '24h' | '7d' | '30d';
export type ReportGroupBy = 'project' | 'model' | 'cascade' | 'day';
export type ReportFormat = 'text' | 'json' | 'markdown';
export type ReportCachePolicy = 'auto' | 'legacy' | '2027-01-12';

export interface ReportCommandOptions {
  window: ReportWindow;
  groupBy: ReportGroupBy;
  format: ReportFormat;
  cachePolicy: ReportCachePolicy;
  stateDir?: string;
  help?: boolean;
}

export interface ReportIoOptions {
  stdout?: NodeJS.WritableStream;
  stderr?: NodeJS.WritableStream;
  stateDir?: string;
  nowMs?: number;
}

export interface FinOpsReportGroupRow {
  key: string;
  label: string;
  turnCount: number;
  inputTokens: number;
  cacheReadTokens: number;
  totalInputTokens: number;
  outputTokens: number;
  cacheHitPct: number;
  shadowCostUsd: number;
  cacheSavedUsd: number;
  hasEstimatedPricing: boolean;
}

export interface FinOpsReportBustDiagnostics {
  ttlColdRewriteCount: number;
  prefixMutationBustCount: number;
  totalBustCount: number;
  hints: string[];
}

export interface FinOpsReportOverthinkingSession {
  rank: number;
  cascadeId: string;
  title: string;
  overthinkingTurnCount: number;
  estimatedHeliumSavingsUsd: number;
}

export interface FinOpsReportOrchestratorSplit {
  plannerShadowCostUsd: number;
  executorShadowCostUsd: number;
  standaloneShadowCostUsd: number;
  orchestratorTotalShadowCostUsd: number;
  plannerSharePct: number;
  executorSharePct: number;
}

export interface FinOpsReport {
  schemaVersion: 1;
  generatedAt: string;
  stateDir: string;
  window: ReportWindow;
  windowLabel: string;
  groupBy: ReportGroupBy;
  cachePolicy: ReportCachePolicy;
  preview2027CachePricing: boolean;
  effectivePoliciesApplied: Array<'legacy' | '2027-01-12'>;
  empty: boolean;
  emptyMessage: string | null;
  turnCount: number;
  negativeColdWritePremium: boolean;
  estimatedPricingDisclaimer: string | null;
  summary: FinOpsSummary;
  groups: FinOpsReportGroupRow[];
  cacheBustDiagnostics: FinOpsReportBustDiagnostics;
  topOverthinkingSessions: FinOpsReportOverthinkingSession[];
  orchestratorSplit: FinOpsReportOrchestratorSplit;
}

const VALID_WINDOWS = new Set<ReportWindow>(['5h', '24h', '7d', '30d']);
const VALID_GROUP_BYS = new Set<ReportGroupBy>(['project', 'model', 'cascade', 'day']);
const VALID_FORMATS = new Set<ReportFormat>(['text', 'json', 'markdown']);
const VALID_CACHE_POLICIES = new Set<ReportCachePolicy>(['auto', 'legacy', '2027-01-12']);

const WINDOW_MS: Record<ReportWindow, number> = {
  '5h': 5 * 3_600_000,
  '24h': 24 * 3_600_000,
  '7d': 7 * 86_400_000,
  '30d': 30 * 86_400_000,
};

const WINDOW_LABEL: Record<ReportWindow, string> = {
  '5h': '5h Window',
  '24h': '24h Window',
  '7d': '7d Window',
  '30d': '30d Window',
};

const GROUP_HEADER_LABEL: Record<ReportGroupBy, string> = {
  project: 'PROJECT',
  model: 'MODEL',
  cascade: 'CASCADE',
  day: 'DAY',
};

const ESTIMATED_PRICING_DISCLAIMER =
  '* Estimated pricing applied for Claude / 3P or unmapped models (public list estimates, not actual billing).';

const TTL_BUST_HINT =
  'TTL cold rewrites (> 5m idle) expire implicit cache prefixes — keep follow-ups within the 5m TTL window or compact context before pausing.';

const PREFIX_BUST_HINT =
  'Prefix mutation busts (<= 5m) point to changing system instructions, tools, or early prompt blocks — keep static context pinned at the prefix.';

const NO_BUST_HINT = 'No cache bust anomalies detected in this window.';

function roundUsd(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value * 1e8) / 1e8;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function roundPct(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function safeNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function formatUsd(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (safe === 0) {
    return '$0.00';
  }
  const abs = Math.abs(safe);
  const digits = abs < 0.01 ? 4 : 2;
  const formatted = abs.toFixed(digits);
  return safe < 0 ? `-$${formatted}` : `$${formatted}`;
}

function formatSavedUsdCell(value: number): string {
  return formatUsd(value);
}

function formatHeadlineSavedUsd(value: number): string {
  const formatted = formatUsd(value);
  return value < 0 ? `${formatted} (cold-write premium)` : formatted;
}

function formatPctOneDec(value: number): string {
  return `${(Number.isFinite(value) ? value : 0).toFixed(1)}%`;
}

function truncateByWidth(input: string, maxCols: number): string {
  if (maxCols <= 0) return '';
  const clean = input.replace(/[\r\n]+/g, ' ');
  if (displayWidth(clean) <= maxCols) return clean;
  if (maxCols === 1) return '…';

  const limit = maxCols - 1;
  let usedCols = 0;
  let out = '';
  for (const ch of clean) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    const chWidth = codePointDisplayWidth(cp);
    if (chWidth > 0 && usedCols + chWidth > limit) {
      break;
    }
    out += ch;
    usedCols += chWidth;
  }
  return `${out}…`;
}

function padRightByWidth(input: string, width: number): string {
  const truncated = truncateByWidth(input, width);
  const pad = Math.max(0, width - displayWidth(truncated));
  return `${truncated}${' '.repeat(pad)}`;
}

function padLeftByWidth(input: string, width: number): string {
  const truncated = truncateByWidth(input, width);
  const pad = Math.max(0, width - displayWidth(truncated));
  return `${' '.repeat(pad)}${truncated}`;
}

function sanitizeMdCell(raw: string, escapeSpecials = true): string {
  if (escapeSpecials) {
    return escapeMarkdown(raw);
  }
  return raw.replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|').trim();
}

export function getReportHelpText(): string {
  return [
    'Usage: agy-pulse report [options]',
    '',
    'Options:',
    '  --window <5h|24h|7d|30d>                  Rolling window (default: 24h)',
    '  --group-by <project|model|cascade|day>    Group breakdown dimension (default: project)',
    '  --format <text|json|markdown>             Output format (default: text)',
    '  --cache-policy <auto|legacy|2027-01-12>   Pricing policy simulation (default: auto)',
    '  --state-dir <path>                        Override $PULSE_STATE_DIR',
    '  -h, --help                                Show this help message',
    '',
  ].join('\n');
}

function readFlagValue(
  args: string[],
  index: number,
  flagName: string
): { value: string; nextIndex: number } {
  const arg = args[index];
  if (arg === flagName) {
    const next = args[index + 1];
    if (next === undefined || next === '') {
      throw new Error(`Missing value after ${flagName}.`);
    }
    return { value: next, nextIndex: index + 1 };
  }
  const value = arg.slice(flagName.length + 1);
  if (!value) {
    throw new Error(`Missing value after ${flagName}.`);
  }
  return { value, nextIndex: index };
}

export function parseReportArgs(args: string[]): ReportCommandOptions {
  const opts: ReportCommandOptions = {
    window: '24h',
    groupBy: 'project',
    format: 'text',
    cachePolicy: 'auto',
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    if (arg === '--window' || arg.startsWith('--window=')) {
      const { value, nextIndex } = readFlagValue(args, i, '--window');
      i = nextIndex;
      if (!VALID_WINDOWS.has(value as ReportWindow)) {
        throw new Error(`Invalid --window "${value}". Expected 5h | 24h | 7d | 30d.`);
      }
      opts.window = value as ReportWindow;
      continue;
    }
    if (arg === '--group-by' || arg.startsWith('--group-by=')) {
      const { value, nextIndex } = readFlagValue(args, i, '--group-by');
      i = nextIndex;
      if (!VALID_GROUP_BYS.has(value as ReportGroupBy)) {
        throw new Error(
          `Invalid --group-by "${value}". Expected project | model | cascade | day.`
        );
      }
      opts.groupBy = value as ReportGroupBy;
      continue;
    }
    if (arg === '--format' || arg.startsWith('--format=')) {
      const { value, nextIndex } = readFlagValue(args, i, '--format');
      i = nextIndex;
      if (!VALID_FORMATS.has(value as ReportFormat)) {
        throw new Error(`Invalid --format "${value}". Expected text | json | markdown.`);
      }
      opts.format = value as ReportFormat;
      continue;
    }
    if (arg === '--cache-policy' || arg.startsWith('--cache-policy=')) {
      const { value, nextIndex } = readFlagValue(args, i, '--cache-policy');
      i = nextIndex;
      if (!VALID_CACHE_POLICIES.has(value as ReportCachePolicy)) {
        throw new Error(
          `Invalid --cache-policy "${value}". Expected auto | legacy | 2027-01-12.`
        );
      }
      opts.cachePolicy = value as ReportCachePolicy;
      continue;
    }
    if (arg === '--state-dir' || arg.startsWith('--state-dir=')) {
      const { value, nextIndex } = readFlagValue(args, i, '--state-dir');
      i = nextIndex;
      opts.stateDir = value;
      continue;
    }
    throw new Error(`Unknown report option: ${arg}`);
  }

  return opts;
}

function loadCascadeTitles(stateDir: string): Record<string, string> {
  const paths = getStatePaths(stateDir);
  const snapshot = readJsonSafe<LiveSnapshotFile | null>(paths.liveSnapshot, null);
  const titles: Record<string, string> = {};
  if (!snapshot || !snapshot.nodesByCascadeId) {
    return titles;
  }
  for (const [cid, node] of Object.entries(snapshot.nodesByCascadeId)) {
    if (node && typeof node.title === 'string' && node.title.trim()) {
      titles[cid] = node.title.trim();
    }
  }
  return titles;
}

function buildBustDiagnostics(
  ttlColdRewriteCount: number,
  prefixMutationBustCount: number
): FinOpsReportBustDiagnostics {
  const hints: string[] = [];
  if (ttlColdRewriteCount > 0) {
    hints.push(TTL_BUST_HINT);
  }
  if (prefixMutationBustCount > 0) {
    hints.push(PREFIX_BUST_HINT);
  }
  if (hints.length === 0) {
    hints.push(NO_BUST_HINT);
  }
  return {
    ttlColdRewriteCount,
    prefixMutationBustCount,
    totalBustCount: ttlColdRewriteCount + prefixMutationBustCount,
    hints,
  };
}

interface RepricedLedgerEntry extends FinOpsLedgerEntry {
  tsMs: number;
}

function dedupeEntries(entries: FinOpsLedgerEntry[]): FinOpsLedgerEntry[] {
  const byTurnKey = new Map<string, FinOpsLedgerEntry>();
  for (const entry of entries) {
    byTurnKey.set(entry.turnKey, entry);
  }
  return Array.from(byTurnKey.values());
}

export function buildFinOpsReport(options: {
  window?: ReportWindow;
  groupBy?: ReportGroupBy;
  cachePolicy?: ReportCachePolicy;
  stateDir?: string;
  nowMs?: number;
} = {}): FinOpsReport {
  const window = options.window ?? '24h';
  const groupBy = options.groupBy ?? 'project';
  const cachePolicy = options.cachePolicy ?? 'auto';
  const nowMs =
    typeof options.nowMs === 'number' && Number.isFinite(options.nowMs)
      ? options.nowMs
      : Date.now();
  const paths = getStatePaths(options.stateDir);
  const config = loadConfig(options.stateDir);
  const titlesByCascade = loadCascadeTitles(paths.stateDir);
  const windowLabel = WINDOW_LABEL[window];
  const cutoffMs = nowMs - WINDOW_MS[window];

  const rawEntries = dedupeEntries(readFinopsLedgerEntries(options.stateDir));
  const inWindow: RepricedLedgerEntry[] = [];
  const appliedPolicies = new Set<'legacy' | '2027-01-12'>();

  for (const entry of rawEntries) {
    const tsMs = Date.parse(entry.ts);
    if (!Number.isFinite(tsMs) || tsMs < cutoffMs) {
      continue;
    }

    const inputTokens = safeNonNegative(entry.inputTokens);
    const cacheReadTokens = safeNonNegative(entry.cacheReadTokens);
    const outputTokens = safeNonNegative(entry.outputTokens);
    const thinkingOutputTokens = safeNonNegative(entry.thinkingOutputTokens);
    const responseOutputTokens = safeNonNegative(entry.responseOutputTokens);
    const thinkingRatioPct =
      outputTokens > 0 ? Math.min(100, (thinkingOutputTokens / outputTokens) * 100) : 0;
    const prevTurnTsMs =
      entry.interTurnGapMs !== null &&
      Number.isFinite(entry.interTurnGapMs) &&
      entry.interTurnGapMs >= 0
        ? tsMs - entry.interTurnGapMs
        : null;

    const repriced = computeTurnFinOpsMetrics({
      responseModel: entry.modelKey,
      // FinOpsLedgerEntry does not store effort tier; preserve exact ledger flag for strict apex detection
      tier: entry.isStrictApexOverthinking ? 'apex' : 'workhorse',
      inputTokens,
      cacheReadTokens,
      outputTokens,
      thinkingOutputTokens,
      responseOutputTokens,
      thinkingRatioPct,
      tsMs,
      prevTurnTsMs,
      prevTurnCacheReadTokens: null,
      policyMode: cachePolicy,
      preview2027CachePricing: config.preview2027CachePricing,
      pricingOverrides: config.pricingOverrides,
    });

    appliedPolicies.add(repriced.cachePolicyApplied);

    inWindow.push({
      ...entry,
      tsMs,
      modelKey: entry.modelKey || repriced.modelKey,
      inputTokens,
      cacheReadTokens,
      outputTokens,
      thinkingOutputTokens,
      responseOutputTokens,
      shadowCostUsd: repriced.shadowCostUsd,
      cacheSavedUsd: repriced.cacheSavedUsd,
      isStrictApexOverthinking: repriced.isStrictApexOverthinking,
      estimatedHeliumSavingsUsd: repriced.estimatedHeliumSavingsUsd,
      cachePolicyApplied: repriced.cachePolicyApplied,
      pricingEstimated: Boolean(repriced.pricingEstimated || entry.pricingEstimated),
    });
  }

  const summary = aggregateFinOpsSummary(inWindow, windowLabel, cachePolicy);
  const empty = inWindow.length === 0;
  const emptyMessage = empty
    ? `No FinOps ledger entries found in ${windowLabel} (${paths.finopsLedger}). Open Model Pulse sidecar to record telemetry turns.`
    : null;

  // Section 2: Grouped Breakdown
  const groupAcc = new Map<
    string,
    {
      key: string;
      label: string;
      turnCount: number;
      inputTokens: number;
      cacheReadTokens: number;
      outputTokens: number;
      shadowCostUsd: number;
      cacheSavedUsd: number;
      hasEstimatedPricing: boolean;
    }
  >();

  // Section 4: Strict Apex Overthinking Aggregation
  const overthinkingByCascade = new Map<
    string,
    {
      cascadeId: string;
      title: string;
      overthinkingTurnCount: number;
      estimatedHeliumSavingsUsd: number;
    }
  >();

  let standaloneShadowCostUsd = 0;

  for (const entry of inWindow) {
    let key: string;
    let label: string;
    if (groupBy === 'project') {
      key = entry.projectKey || entry.projectName || '__global__';
      label = entry.projectName || entry.projectKey || 'Workspace Unavailable';
    } else if (groupBy === 'model') {
      key = entry.modelKey || 'unknown';
      label = key;
    } else if (groupBy === 'cascade') {
      key = entry.cascadeId;
      label = titlesByCascade[entry.cascadeId] || entry.cascadeId;
    } else {
      key = new Date(entry.tsMs).toISOString().slice(0, 10);
      label = key;
    }

    const existing = groupAcc.get(key);
    if (existing) {
      existing.turnCount += 1;
      existing.inputTokens += entry.inputTokens;
      existing.cacheReadTokens += entry.cacheReadTokens;
      existing.outputTokens += entry.outputTokens;
      existing.shadowCostUsd += entry.shadowCostUsd;
      existing.cacheSavedUsd += entry.cacheSavedUsd;
      existing.hasEstimatedPricing = existing.hasEstimatedPricing || entry.pricingEstimated;
    } else {
      groupAcc.set(key, {
        key,
        label,
        turnCount: 1,
        inputTokens: entry.inputTokens,
        cacheReadTokens: entry.cacheReadTokens,
        outputTokens: entry.outputTokens,
        shadowCostUsd: entry.shadowCostUsd,
        cacheSavedUsd: entry.cacheSavedUsd,
        hasEstimatedPricing: entry.pricingEstimated,
      });
    }

    if (entry.isStrictApexOverthinking) {
      const ov = overthinkingByCascade.get(entry.cascadeId);
      if (ov) {
        ov.overthinkingTurnCount += 1;
        ov.estimatedHeliumSavingsUsd += safeNonNegative(entry.estimatedHeliumSavingsUsd);
      } else {
        overthinkingByCascade.set(entry.cascadeId, {
          cascadeId: entry.cascadeId,
          title: titlesByCascade[entry.cascadeId] || entry.cascadeId,
          overthinkingTurnCount: 1,
          estimatedHeliumSavingsUsd: safeNonNegative(entry.estimatedHeliumSavingsUsd),
        });
      }
    }

    if (entry.orchestratorRole !== 'planner' && entry.orchestratorRole !== 'executor') {
      standaloneShadowCostUsd += entry.shadowCostUsd;
    }
  }

  const groups: FinOpsReportGroupRow[] = Array.from(groupAcc.values())
    .map((g) => ({
      key: g.key,
      label: g.label,
      turnCount: g.turnCount,
      inputTokens: g.inputTokens,
      cacheReadTokens: g.cacheReadTokens,
      totalInputTokens: g.inputTokens + g.cacheReadTokens,
      outputTokens: g.outputTokens,
      cacheHitPct: roundPct(computeCacheHitPct(g.inputTokens, g.cacheReadTokens)),
      shadowCostUsd: roundUsd(g.shadowCostUsd),
      cacheSavedUsd: roundUsd(g.cacheSavedUsd),
      hasEstimatedPricing: g.hasEstimatedPricing,
    }))
    .sort((a, b) => {
      if (groupBy === 'day') {
        return a.key.localeCompare(b.key);
      }
      if (b.shadowCostUsd !== a.shadowCostUsd) {
        return b.shadowCostUsd - a.shadowCostUsd;
      }
      return a.label.localeCompare(b.label);
    });

  const topOverthinkingSessions: FinOpsReportOverthinkingSession[] = Array.from(
    overthinkingByCascade.values()
  )
    .sort((a, b) => {
      if (b.estimatedHeliumSavingsUsd !== a.estimatedHeliumSavingsUsd) {
        return b.estimatedHeliumSavingsUsd - a.estimatedHeliumSavingsUsd;
      }
      if (b.overthinkingTurnCount !== a.overthinkingTurnCount) {
        return b.overthinkingTurnCount - a.overthinkingTurnCount;
      }
      return a.cascadeId.localeCompare(b.cascadeId);
    })
    .slice(0, 5)
    .map((item, idx) => ({
      rank: idx + 1,
      cascadeId: item.cascadeId,
      title: item.title,
      overthinkingTurnCount: item.overthinkingTurnCount,
      estimatedHeliumSavingsUsd: roundUsd(item.estimatedHeliumSavingsUsd),
    }));

  const plannerShadowCostUsd = roundUsd(summary.plannerShadowCostUsd);
  const executorShadowCostUsd = roundUsd(summary.executorShadowCostUsd);
  const standaloneRounded = roundUsd(standaloneShadowCostUsd);
  const orchestratorTotalShadowCostUsd = roundUsd(plannerShadowCostUsd + executorShadowCostUsd);
  const plannerSharePct =
    orchestratorTotalShadowCostUsd > 0
      ? roundPct((plannerShadowCostUsd / orchestratorTotalShadowCostUsd) * 100)
      : 0;
  const executorSharePct =
    orchestratorTotalShadowCostUsd > 0
      ? roundPct((executorShadowCostUsd / orchestratorTotalShadowCostUsd) * 100)
      : 0;

  return {
    schemaVersion: 1,
    generatedAt: new Date(nowMs).toISOString(),
    stateDir: paths.stateDir,
    window,
    windowLabel,
    groupBy,
    cachePolicy,
    preview2027CachePricing: config.preview2027CachePricing,
    effectivePoliciesApplied: Array.from(appliedPolicies).sort(),
    empty,
    emptyMessage,
    turnCount: inWindow.length,
    negativeColdWritePremium: summary.totalCacheSavedUsd < 0,
    estimatedPricingDisclaimer: summary.hasEstimatedPricing ? ESTIMATED_PRICING_DISCLAIMER : null,
    summary,
    groups,
    cacheBustDiagnostics: buildBustDiagnostics(
      summary.ttlColdRewriteCount,
      summary.prefixMutationBustCount
    ),
    topOverthinkingSessions,
    orchestratorSplit: {
      plannerShadowCostUsd,
      executorShadowCostUsd,
      standaloneShadowCostUsd: standaloneRounded,
      orchestratorTotalShadowCostUsd,
      plannerSharePct,
      executorSharePct,
    },
  };
}

export function formatFinOpsReportText(report: FinOpsReport): string {
  const lines: string[] = [
    `Model Pulse FinOps Report — ${report.windowLabel} | group-by: ${report.groupBy} | cache-policy: ${report.cachePolicy}`,
  ];

  if (report.empty) {
    lines.push('');
    lines.push(report.emptyMessage ?? 'No FinOps ledger entries found.');
    return `${lines.join('\n')}\n`;
  }

  // 1. Headline Summary
  lines.push('');
  lines.push('1. Headline Summary');
  lines.push(`   Turns            : ${report.turnCount}`);
  lines.push(`   Total Shadow USD : ${formatUsd(report.summary.totalShadowCostUsd)}`);
  lines.push(`   Avg Cache Hit    : ${formatPctOneDec(report.summary.avgCacheHitPct)}`);
  lines.push(`   Net Cache Saved  : ${formatHeadlineSavedUsd(report.summary.totalCacheSavedUsd)}`);
  if (report.estimatedPricingDisclaimer) {
    lines.push(`   ${report.estimatedPricingDisclaimer}`);
  }

  // 2. Grouped Breakdown
  lines.push('');
  lines.push(`2. Grouped Breakdown (by ${report.groupBy})`);
  const groupHeader = GROUP_HEADER_LABEL[report.groupBy];
  const groupLabels = report.groups.map((row) =>
    report.groupBy === 'model' && row.hasEstimatedPricing ? `${row.label}*` : row.label
  );
  const labelW = Math.min(
    36,
    Math.max(displayWidth(groupHeader), ...groupLabels.map((l) => displayWidth(l)), 14)
  );
  const turnsW = Math.max(5, ...report.groups.map((r) => String(r.turnCount).length));
  const tokStrs = report.groups.map(
    (r) => `${formatTokensCompact(r.totalInputTokens)}/${formatTokensCompact(r.outputTokens)}`
  );
  const tokW = Math.max(10, ...tokStrs.map((s) => displayWidth(s)));
  const cacheW = 6;
  const shadowStrs = report.groups.map((r) => formatUsd(r.shadowCostUsd));
  const shadowW = Math.max(10, ...shadowStrs.map((s) => displayWidth(s)));
  const savedStrs = report.groups.map((r) => formatSavedUsdCell(r.cacheSavedUsd));
  const savedW = Math.max(9, ...savedStrs.map((s) => displayWidth(s)));

  const headerRow = [
    padRightByWidth(groupHeader, labelW),
    padLeftByWidth('TURNS', turnsW),
    padLeftByWidth('IN/OUT TOK', tokW),
    padLeftByWidth('CACHE%', cacheW),
    padLeftByWidth('SHADOW USD', shadowW),
    padLeftByWidth('NET SAVED', savedW),
  ].join('  ');
  const rule = '─'.repeat(displayWidth(headerRow));

  lines.push(headerRow);
  lines.push(rule);
  for (let i = 0; i < report.groups.length; i += 1) {
    const row = report.groups[i];
    lines.push(
      [
        padRightByWidth(groupLabels[i], labelW),
        padLeftByWidth(String(row.turnCount), turnsW),
        padLeftByWidth(tokStrs[i], tokW),
        padLeftByWidth(formatPctOneDec(row.cacheHitPct), cacheW),
        padLeftByWidth(shadowStrs[i], shadowW),
        padLeftByWidth(savedStrs[i], savedW),
      ].join('  ')
    );
  }

  // 3. Cache Bust Diagnostics
  lines.push('');
  lines.push('3. Cache Bust Diagnostics');
  lines.push(
    `   ttl_cold_rewrite (> 5m idle)   : ${report.cacheBustDiagnostics.ttlColdRewriteCount}`
  );
  lines.push(
    `   prefix_mutation_bust (<= 5m)   : ${report.cacheBustDiagnostics.prefixMutationBustCount}`
  );
  for (const hint of report.cacheBustDiagnostics.hints) {
    lines.push(`   Hint: ${hint}`);
  }

  // 4. Top 5 Overthinking Sessions
  lines.push('');
  lines.push('4. Top 5 Overthinking Sessions (tier=apex, thinking>=80%, response<=500 tok)');
  if (report.topOverthinkingSessions.length === 0) {
    lines.push('   None in this window.');
  } else {
    const ovLabels = report.topOverthinkingSessions.map((s) => s.title);
    const ovLabelW = Math.min(
      36,
      Math.max(displayWidth('SESSION'), ...ovLabels.map((l) => displayWidth(l)), 14)
    );
    const ovTurnsW = Math.max(
      5,
      ...report.topOverthinkingSessions.map((s) => String(s.overthinkingTurnCount).length)
    );
    const ovSavStrs = report.topOverthinkingSessions.map((s) =>
      formatUsd(s.estimatedHeliumSavingsUsd)
    );
    const ovSavW = Math.max(12, ...ovSavStrs.map((s) => displayWidth(s)));
    const ovHeader = [
      padLeftByWidth('#', 2),
      padRightByWidth('SESSION', ovLabelW),
      padLeftByWidth('TURNS', ovTurnsW),
      padLeftByWidth('HELIUM SAVED', ovSavW),
    ].join('  ');
    lines.push(ovHeader);
    lines.push('─'.repeat(displayWidth(ovHeader)));
    for (let i = 0; i < report.topOverthinkingSessions.length; i += 1) {
      const session = report.topOverthinkingSessions[i];
      lines.push(
        [
          padLeftByWidth(String(session.rank), 2),
          padRightByWidth(ovLabels[i], ovLabelW),
          padLeftByWidth(String(session.overthinkingTurnCount), ovTurnsW),
          padLeftByWidth(ovSavStrs[i], ovSavW),
        ].join('  ')
      );
    }
  }

  // 5. Orchestrator Planner vs Executor Cost Split
  lines.push('');
  lines.push('5. Orchestrator Planner vs Executor Cost Split');
  lines.push(
    `   Planner    : ${formatUsd(report.orchestratorSplit.plannerShadowCostUsd)} (${formatPctOneDec(report.orchestratorSplit.plannerSharePct)} of orchestrator)`
  );
  lines.push(
    `   Executor   : ${formatUsd(report.orchestratorSplit.executorShadowCostUsd)} (${formatPctOneDec(report.orchestratorSplit.executorSharePct)} of orchestrator)`
  );
  lines.push(`   Standalone : ${formatUsd(report.orchestratorSplit.standaloneShadowCostUsd)}`);

  return `${lines.join('\n')}\n`;
}

export function formatFinOpsReportMarkdown(report: FinOpsReport): string {
  const lines: string[] = [
    `# Model Pulse FinOps Report (${report.windowLabel})`,
    '',
    `- **Group By**: \`${report.groupBy}\``,
    `- **Cache Policy**: \`${report.cachePolicy}\``,
  ];

  if (report.empty) {
    lines.push('');
    lines.push(`_${report.emptyMessage ?? 'No FinOps ledger entries found.'}_`);
    return `${lines.join('\n')}\n`;
  }

  // 1. Headline Summary
  lines.push('');
  lines.push('## 1. Headline Summary');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('| :--- | :--- |');
  lines.push(`| Turns | ${report.turnCount} |`);
  lines.push(`| Total Shadow USD | ${formatUsd(report.summary.totalShadowCostUsd)} |`);
  lines.push(`| Avg Cache Hit % | ${formatPctOneDec(report.summary.avgCacheHitPct)} |`);
  lines.push(`| Net Cache Saved USD | ${formatHeadlineSavedUsd(report.summary.totalCacheSavedUsd)} |`);
  if (report.estimatedPricingDisclaimer) {
    lines.push('');
    lines.push(`> ${report.estimatedPricingDisclaimer}`);
  }

  // 2. Grouped Breakdown
  lines.push('');
  lines.push(`## 2. Grouped Breakdown (\`${report.groupBy}\`)`);
  lines.push('');
  lines.push(`| ${GROUP_HEADER_LABEL[report.groupBy]} | Turns | In / Out Tokens | Cache Hit % | Shadow USD | Net Saved USD |`);
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: |');
  for (const row of report.groups) {
    const rawLabel =
      report.groupBy === 'model' && row.hasEstimatedPricing ? `${row.label}*` : row.label;
    const safeLabel =
      report.groupBy === 'model' || report.groupBy === 'day'
        ? sanitizeMdCell(rawLabel, false)
        : sanitizeMdCell(rawLabel, true);
    const tokText = `${formatTokensCompact(row.totalInputTokens)} / ${formatTokensCompact(row.outputTokens)}`;
    lines.push(
      `| ${safeLabel} | ${row.turnCount} | ${tokText} | ${formatPctOneDec(row.cacheHitPct)} | ${formatUsd(row.shadowCostUsd)} | ${formatSavedUsdCell(row.cacheSavedUsd)} |`
    );
  }

  // 3. Cache Bust Diagnostics
  lines.push('');
  lines.push('## 3. Cache Bust Diagnostics');
  lines.push('');
  lines.push(`- **\`ttl_cold_rewrite\` (> 5m idle)**: ${report.cacheBustDiagnostics.ttlColdRewriteCount}`);
  lines.push(`- **\`prefix_mutation_bust\` (<= 5m)**: ${report.cacheBustDiagnostics.prefixMutationBustCount}`);
  for (const hint of report.cacheBustDiagnostics.hints) {
    lines.push(`- **Hint**: ${hint}`);
  }

  // 4. Top 5 Overthinking Sessions
  lines.push('');
  lines.push('## 4. Top 5 Overthinking Sessions');
  lines.push('');
  if (report.topOverthinkingSessions.length === 0) {
    lines.push('_None in this window (criteria: `tier === apex`, `thinking >= 80%`, `response <= 500 tok`)._');
  } else {
    lines.push('| # | Session | Cascade ID | Turns | Helium Savings USD |');
    lines.push('| ---: | :--- | :--- | ---: | ---: |');
    for (const s of report.topOverthinkingSessions) {
      lines.push(
        `| ${s.rank} | ${sanitizeMdCell(s.title, true)} | \`${sanitizeMdCell(s.cascadeId, false)}\` | ${s.overthinkingTurnCount} | ${formatUsd(s.estimatedHeliumSavingsUsd)} |`
      );
    }
  }

  // 5. Orchestrator Planner vs Executor Cost Split
  lines.push('');
  lines.push('## 5. Orchestrator Planner vs Executor Cost Split');
  lines.push('');
  lines.push('| Role | Shadow USD | Share (Orchestrator) |');
  lines.push('| :--- | ---: | ---: |');
  lines.push(
    `| Planner | ${formatUsd(report.orchestratorSplit.plannerShadowCostUsd)} | ${formatPctOneDec(report.orchestratorSplit.plannerSharePct)} |`
  );
  lines.push(
    `| Executor | ${formatUsd(report.orchestratorSplit.executorShadowCostUsd)} | ${formatPctOneDec(report.orchestratorSplit.executorSharePct)} |`
  );
  lines.push(
    `| Standalone | ${formatUsd(report.orchestratorSplit.standaloneShadowCostUsd)} | — |`
  );

  return `${lines.join('\n')}\n`;
}

export async function runReportCommand(
  args: string[],
  io: ReportIoOptions = {}
): Promise<number> {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;

  let opts: ReportCommandOptions;
  try {
    opts = parseReportArgs(args);
  } catch (err) {
    stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    stderr.write(getReportHelpText());
    return 2;
  }

  if (opts.help) {
    stdout.write(getReportHelpText());
    return 0;
  }

  const report = buildFinOpsReport({
    window: opts.window,
    groupBy: opts.groupBy,
    cachePolicy: opts.cachePolicy,
    stateDir: opts.stateDir ?? io.stateDir,
    nowMs: io.nowMs,
  });

  if (opts.format === 'json') {
    stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 0;
  }
  if (opts.format === 'markdown') {
    stdout.write(formatFinOpsReportMarkdown(report));
    return 0;
  }
  stdout.write(formatFinOpsReportText(report));
  return 0;
}
