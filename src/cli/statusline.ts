import { getStatePaths, isValidUuid, readJsonSafe } from '../state/state-dir';
import type { LiveSnapshotFile } from '../state/state-dir';
import type {
  CascadeNodeView,
  ModelTier,
  OrchestratorRole,
  PulseUserConfig,
  QuotaSummaryView,
} from '../types/telemetry';
import type { CliIoOptions } from './main';
import { codePointDisplayWidth, displayWidth } from './top-tui';

export interface StatuslineStdinPayload {
  model?:
    | {
        id?: string;
        display_name?: string;
        effort?: string;
      }
    | string;
  context_window?: {
    used_percentage?: number;
    total_input_tokens?: number;
    context_window_size?: number;
  };
  quota?: {
    five_hour_pct?: number;
    weekly_pct?: number;
    reset_in?: string;
    third_party_weekly_pct?: number;
  };
  subagents?:
    | Array<{
        role?: string;
        name?: string;
        model?: string;
        status?: string;
      }>
    | number;
  agent_state?: string;
  cycle_mode?: string;
  vcs?: { branch?: string; dirty?: boolean };
  cost?: { total_usd?: number };
  terminal_width?: number;
  conversation_id?: string;
}

export interface StatuslineOptions {
  layout: 'compact' | 'two-line';
  noColor: boolean;
  showCost: boolean;
  stateDir?: string;
  help?: boolean;
  stdinTimeoutMs?: number;
}

const DEFAULT_STDIN_TIMEOUT_MS = 25;
const DEFAULT_MAX_STDIN_BYTES = 256 * 1024;
const DEFAULT_CONTEXT_WARN_PCT = 70;
const DEFAULT_CONTEXT_CRITICAL_PCT = 85;
const DEFAULT_QUOTA_LOW_PCT = 15;
const ANSI_ESCAPE_RE = /\x1b\[[0-9;]*m/g;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/g;
const ESCAPE_SEQ_STRIP_RE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
} as const;

const TIER_ANSI: Record<ModelTier, string> = {
  apex: ANSI.magenta,
  workhorse: ANSI.blue,
  fast: ANSI.cyan,
  orchestrator: ANSI.yellow,
  alert: ANSI.red,
};

const EFFORT_ABBR: Record<string, string> = {
  xhigh: 'XH',
  extra: 'XH',
  high: 'H',
  medium: 'M',
  med: 'M',
  low: 'L',
  minimal: 'min',
  flash: 'F',
};

const INACTIVE_SUBAGENT_STATUSES = new Set([
  'done',
  'completed',
  'complete',
  'stopped',
  'killed',
  'idle',
  'cancelled',
  'canceled',
  'error',
  'failed',
]);

interface QuotaCandidate {
  id: '5h' | 'wk' | '3p5h' | '3pWk';
  label: string;
  pct: number;
}

interface SubagentEntry {
  label: string;
  model: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(ESCAPE_SEQ_STRIP_RE, '')
    .replace(CONTROL_CHAR_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseFiniteNumber(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  return raw;
}

function parseBoundedPct(raw: unknown): number | null {
  const num = parseFiniteNumber(raw);
  if (num === null || num < 0) return null;
  return Math.min(100, num);
}

function parsePositiveInt(raw: unknown): number | undefined {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 1 ? Math.trunc(raw) : undefined;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return undefined;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
  }
  return undefined;
}

function resolveColumns(
  stdinWidth: unknown,
  stdoutColumns: number | undefined,
  envColumns: string | undefined
): number {
  return (
    parsePositiveInt(stdinWidth) ??
    parsePositiveInt(stdoutColumns) ??
    parsePositiveInt(envColumns) ??
    100
  );
}

function paint(text: string, color: string, noColor: boolean): string {
  if (noColor || !color) return text;
  return `${color}${text}${ANSI.reset}`;
}

function truncateToDisplayWidth(input: string, maxCols: number, noColor: boolean): string {
  if (maxCols <= 0) return '';
  if (displayWidth(input) <= maxCols) return input;
  const hasAnsi = !noColor && ANSI_ESCAPE_RE.test(input);
  ANSI_ESCAPE_RE.lastIndex = 0;
  if (maxCols === 1) {
    return hasAnsi ? `…${ANSI.reset}` : '…';
  }

  const limit = maxCols - 1;
  const sgrPattern = /\x1b\[[0-9;]*m/g;
  let usedCols = 0;
  let out = '';
  let lastIndex = 0;
  let truncated = false;

  const appendPlainSlice = (segment: string): boolean => {
    for (const ch of segment) {
      const cp = ch.codePointAt(0);
      if (cp === undefined) continue;
      const chWidth = codePointDisplayWidth(cp);
      if (chWidth > 0 && usedCols + chWidth > limit) {
        return false;
      }
      out += ch;
      usedCols += chWidth;
    }
    return true;
  };

  for (const match of input.matchAll(sgrPattern)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) {
      if (!appendPlainSlice(input.slice(lastIndex, matchIndex))) {
        truncated = true;
        break;
      }
    }
    if (!noColor) {
      out += match[0];
    }
    lastIndex = matchIndex + match[0].length;
  }

  if (!truncated && lastIndex < input.length) {
    if (!appendPlainSlice(input.slice(lastIndex))) {
      truncated = true;
    }
  }

  if (!truncated) return input;
  return hasAnsi ? `${out}…${ANSI.reset}` : `${out}…`;
}

export function getStatuslineHelpText(): string {
  return [
    'Usage: agy-pulse statusline [options]',
    '',
    'Options:',
    '  --layout <compact|two-line>  Output layout (default: two-line)',
    '  --no-color                   Disable ANSI color codes',
    '  --show-cost                  Show cost.total_usd when available',
    '  --state-dir <path>           Override $PULSE_STATE_DIR',
    '  -h, --help                   Show this help message',
    '',
  ].join('\n');
}

export function parseStatuslineArgs(args: string[]): StatuslineOptions {
  const options: StatuslineOptions = {
    layout: 'two-line',
    noColor: false,
    showCost: false,
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') {
      options.help = true;
      continue;
    }
    if (arg === '--no-color') {
      options.noColor = true;
      continue;
    }
    if (arg === '--show-cost') {
      options.showCost = true;
      continue;
    }
    if (arg === '--layout' || arg.startsWith('--layout=')) {
      let value: string | undefined;
      if (arg === '--layout') {
        const next = args[i + 1];
        if (next && !next.startsWith('-')) {
          value = next;
          i += 1;
        }
      } else {
        value = arg.slice('--layout='.length);
      }
      if (value === 'compact' || value === 'two-line') {
        options.layout = value;
      }
      continue;
    }
    if (arg === '--state-dir' || arg.startsWith('--state-dir=')) {
      let value: string | undefined;
      if (arg === '--state-dir') {
        const next = args[i + 1];
        if (next && !next.startsWith('-')) {
          value = next;
          i += 1;
        }
      } else {
        value = arg.slice('--state-dir='.length);
      }
      if (value && value.trim()) {
        options.stateDir = value.trim();
      }
      continue;
    }
    // Fail-open: ignore unknown flags to avoid triggering agy CLI circuit breaker
  }

  return options;
}

export function readStdinBounded(
  stream: NodeJS.ReadableStream,
  timeoutMs = DEFAULT_STDIN_TIMEOUT_MS,
  maxBytes = DEFAULT_MAX_STDIN_BYTES
): Promise<string> {
  return new Promise((resolve) => {
    try {
      const readStream = stream as NodeJS.ReadableStream & {
        isTTY?: boolean;
        readableEnded?: boolean;
        destroyed?: boolean;
        pause?: () => void;
      };
      if (readStream.isTTY || readStream.readableEnded || readStream.destroyed) {
        resolve('');
        return;
      }

      const safeTimeoutMs =
        Number.isFinite(timeoutMs) && timeoutMs >= 0 ? timeoutMs : DEFAULT_STDIN_TIMEOUT_MS;
      const safeMaxBytes =
        Number.isFinite(maxBytes) && maxBytes >= 0 ? Math.trunc(maxBytes) : DEFAULT_MAX_STDIN_BYTES;

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      let settled = false;

      let timer: ReturnType<typeof setTimeout> | undefined;

      const cleanup = (): void => {
        if (timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
        }
        try {
          readStream.removeListener('data', onData);
          readStream.removeListener('end', onEnd);
          readStream.removeListener('close', onClose);
          readStream.removeListener('error', onError);
        } catch {
          // Ignore listener cleanup errors
        }
      };

      const finish = (pauseStream: boolean): void => {
        if (settled) return;
        settled = true;
        cleanup();
        if (pauseStream) {
          try {
            readStream.pause?.();
          } catch {
            // Ignore pause errors
          }
        }
        try {
          resolve(chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : '');
        } catch {
          resolve('');
        }
      };

      const onData = (chunk: Buffer | string): void => {
        if (settled) return;
        if (safeMaxBytes <= 0) {
          finish(true);
          return;
        }
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
        const remaining = safeMaxBytes - totalBytes;
        if (buf.length >= remaining) {
          chunks.push(buf.subarray(0, remaining));
          totalBytes += remaining;
          finish(true);
          return;
        }
        chunks.push(buf);
        totalBytes += buf.length;
      };

      const onEnd = (): void => finish(false);
      const onClose = (): void => finish(false);
      const onError = (): void => finish(false);

      readStream.on('data', onData);
      readStream.once('end', onEnd);
      readStream.once('close', onClose);
      readStream.once('error', onError);

      timer = setTimeout(() => {
        finish(true);
      }, safeTimeoutMs);
      timer.unref?.();
    } catch {
      resolve('');
    }
  });
}

function parseStatuslinePayload(raw: string): StatuslineStdinPayload | null {
  try {
    const trimmed = raw.trim();
    if (!trimmed || !trimmed.startsWith('{')) {
      return null;
    }
    const parsed: unknown = JSON.parse(trimmed);
    return isPlainRecord(parsed) ? (parsed as StatuslineStdinPayload) : null;
  } catch {
    return null;
  }
}

function normalizeSnapshot(raw: unknown): LiveSnapshotFile | null {
  if (!isPlainRecord(raw)) return null;
  const nodesRaw = raw.nodesByCascadeId;
  const hasNodes = isPlainRecord(nodesRaw);
  const hasQuota = isPlainRecord(raw.quota);
  if (!hasNodes && !hasQuota) return null;
  return raw as unknown as LiveSnapshotFile;
}

function selectSnapshotNode(
  snapshot: LiveSnapshotFile | null,
  stdinPayload: StatuslineStdinPayload | null
): CascadeNodeView | null {
  if (!snapshot || !isPlainRecord(snapshot.nodesByCascadeId)) {
    return null;
  }
  const nodes = snapshot.nodesByCascadeId;
  const requestedId =
    typeof stdinPayload?.conversation_id === 'string' && isValidUuid(stdinPayload.conversation_id)
      ? stdinPayload.conversation_id
      : null;

  if (requestedId) {
    const matched = Object.hasOwn(nodes, requestedId) ? nodes[requestedId] : null;
    return isPlainRecord(matched) ? (matched as unknown as CascadeNodeView) : null;
  }

  const activeId =
    typeof snapshot.activeConversationId === 'string' && snapshot.activeConversationId
      ? snapshot.activeConversationId
      : null;
  if (activeId && Object.hasOwn(nodes, activeId)) {
    const active = nodes[activeId];
    return isPlainRecord(active) ? (active as unknown as CascadeNodeView) : null;
  }

  return null;
}

function compactModelDisplay(
  rawLabel: string,
  effortHint?: string,
  options?: { isOrchestrator?: boolean; suppressOrchTag?: boolean }
): string {
  let label = sanitizeText(rawLabel);
  if (!label) return 'Model Pulse';

  const hasOrchestratorTag = /\(orchestrator\)/i.test(label);
  label = label.replace(/\s*\(orchestrator\)\s*/gi, ' ').replace(/\s+/g, ' ').trim();
  label = label.replace(/\s*\((?:pending|thinking)\)\s*$/i, '').trim() || label;

  let effortSuffix = '';
  const parenEffort = /\s*\((xhigh|extra|high|medium|med|low|minimal|flash)\)\s*$/i.exec(label);
  if (parenEffort?.[1]) {
    const abbr = EFFORT_ABBR[parenEffort[1].toLowerCase()];
    if (abbr) effortSuffix = `·${abbr}`;
    label = label.slice(0, parenEffort.index).trim();
  }

  const dotEffortMatch = /·(XH|H|M|L|min|F)$/i.exec(label);
  if (dotEffortMatch && !effortSuffix) {
    effortSuffix = dotEffortMatch[0];
    label = label.slice(0, dotEffortMatch.index).trim();
  }

  const isOrchestrator =
    Boolean(options?.isOrchestrator) ||
    hasOrchestratorTag ||
    /^orchestrator\b/i.test(label);

  if (!effortSuffix && effortHint) {
    const normalizedHint = sanitizeText(effortHint).toLowerCase();
    // Avoid redundant `·F` suffix on Orchestrator models whose effortTier defaults to 'flash' (W2-F02)
    if (!(isOrchestrator && normalizedHint === 'flash')) {
      const abbr = EFFORT_ABBR[normalizedHint];
      if (abbr) effortSuffix = `·${abbr}`;
    }
  }

  if (hasOrchestratorTag && !effortSuffix && !options?.suppressOrchTag) {
    effortSuffix = '·Orch';
  }

  label = label
    .replace(/^(?:Gemini|Claude)\s+(?:\d+(?:\.\d+)*\s+)?/i, '')
    .replace(/^OpenAI\s+/i, '')
    .replace(
      /^(Opus|Sonnet|Haiku|Carbon|Neon|Helium|Hydrogen|Argon|Flash(?:\s+Lite)?)\s+\d+(?:\.\d+)*$/i,
      '$1'
    )
    .trim();

  if (!label) label = sanitizeText(rawLabel) || 'Model Pulse';
  return `${label}${effortSuffix}`;
}

function extractStdinModel(payload: StatuslineStdinPayload | null): {
  label: string;
  effort?: string;
} | null {
  const rawModel = payload?.model;
  if (typeof rawModel === 'string') {
    const label = sanitizeText(rawModel);
    return label ? { label } : null;
  }
  if (isPlainRecord(rawModel)) {
    const display = sanitizeText(rawModel.display_name) || sanitizeText(rawModel.id);
    const effort = sanitizeText(rawModel.effort) || undefined;
    return display ? { label: display, effort } : null;
  }
  return null;
}

function resolveContextPct(
  stdinPayload: StatuslineStdinPayload | null,
  node: CascadeNodeView | null
): number | null {
  const ctx = stdinPayload?.context_window;
  if (isPlainRecord(ctx)) {
    // D-013 / RTM-35: stdin context_window.used_percentage strictly overrides snapshot capacity math
    const usedPct = parseBoundedPct(ctx.used_percentage);
    if (usedPct !== null) {
      return usedPct;
    }
    const inputTokens = parseFiniteNumber(ctx.total_input_tokens);
    const size = parseFiniteNumber(ctx.context_window_size);
    if (inputTokens !== null && inputTokens >= 0 && size !== null && size > 0) {
      return Math.min(100, (inputTokens / size) * 100);
    }
  }
  if (node && isPlainRecord(node.contextWindow)) {
    return parseBoundedPct(node.contextWindow.pct);
  }
  return null;
}

function readBucketPct(quota: unknown, key: keyof QuotaSummaryView): number | null {
  if (!isPlainRecord(quota)) return null;
  const bucket = quota[key];
  if (!isPlainRecord(bucket)) return null;
  return parseBoundedPct(bucket.remainingPct);
}

function readBucketResetLabel(quota: unknown, key: keyof QuotaSummaryView): string {
  if (!isPlainRecord(quota)) return '';
  const bucket = quota[key];
  if (!isPlainRecord(bucket)) return '';
  const label = sanitizeText(bucket.resetInLabel);
  if (!label || label === '—' || label === '-') return '';
  return label;
}

function renderQuotaSegment(
  stdinPayload: StatuslineStdinPayload | null,
  snapshot: LiveSnapshotFile | null,
  lowTriggerPct: number,
  noColor: boolean
): string | null {
  const stdinQuota = isPlainRecord(stdinPayload?.quota) ? stdinPayload.quota : null;
  const snapQuota = snapshot && isPlainRecord(snapshot.quota) ? snapshot.quota : null;

  const fiveHourPct =
    parseBoundedPct(stdinQuota?.five_hour_pct) ?? readBucketPct(snapQuota, 'gemini5h');
  const weeklyPct =
    parseBoundedPct(stdinQuota?.weekly_pct) ?? readBucketPct(snapQuota, 'geminiWeekly');
  const thirdParty5hPct = readBucketPct(snapQuota, 'thirdParty5h');
  const thirdPartyWeeklyPct =
    parseBoundedPct(stdinQuota?.third_party_weekly_pct) ??
    readBucketPct(snapQuota, 'thirdPartyWeekly');

  // Workspace/PAYG honesty: if no fractional 5h/weekly quota buckets exist, never emit fake 0% or countdowns
  const candidates: QuotaCandidate[] = [];
  if (fiveHourPct !== null) candidates.push({ id: '5h', label: '5h', pct: fiveHourPct });
  if (weeklyPct !== null) candidates.push({ id: 'wk', label: 'Wk', pct: weeklyPct });
  if (thirdParty5hPct !== null) candidates.push({ id: '3p5h', label: '3p5h', pct: thirdParty5hPct });
  if (thirdPartyWeeklyPct !== null) {
    candidates.push({ id: '3pWk', label: '3pWk', pct: thirdPartyWeeklyPct });
  }

  if (candidates.length === 0) {
    return null;
  }

  let bottleneck = candidates[0];
  for (let i = 1; i < candidates.length; i += 1) {
    if (candidates[i].pct < bottleneck.pct) {
      bottleneck = candidates[i];
    }
  }

  const formatBucket = (bucket: QuotaCandidate, resetIn = ''): string => {
    const isLow = bucket.pct < lowTriggerPct;
    const displayPct = Math.floor(bucket.pct);
    const suffix = resetIn ? ` (${resetIn})` : '';
    const alertMark = isLow ? '!' : '';
    const rawText = `${bucket.label} ${displayPct}%${alertMark}${suffix}`;
    if (!isLow) return rawText;
    return paint(rawText, bucket.pct < 10 ? ANSI.red : ANSI.yellow, noColor);
  };

  const parts: string[] = [];
  if (fiveHourPct !== null) {
    const rawReset = sanitizeText(stdinQuota?.reset_in) || readBucketResetLabel(snapQuota, 'gemini5h');
    const safeReset = rawReset && rawReset !== '—' && rawReset !== '-' ? rawReset : '';
    parts.push(formatBucket({ id: '5h', label: '5h', pct: fiveHourPct }, safeReset));
    if (bottleneck.id !== '5h' && bottleneck.pct < lowTriggerPct) {
      parts.push(formatBucket(bottleneck));
    }
  } else {
    parts.push(formatBucket(bottleneck));
  }

  return parts.join(' · ');
}

function isRunningSnapshotNode(node: CascadeNodeView): boolean {
  return (
    node.status === 'CASCADE_RUN_STATUS_RUNNING' ||
    (node.phase !== 'IDLE' && node.phase !== 'ERROR_OR_QUOTA')
  );
}

function pickRoleIcon(label: string): string {
  const lower = label.toLowerCase();
  if (/research|search|explore|调研|搜索|检索|研究/.test(lower)) return '⚡';
  if (/audit|review|plan|qa|judge|审计|评审|规划|质检/.test(lower)) return '🧠';
  if (/code|coder|dev|build|impl|fix|写|代码|开发|实现|修复/.test(lower)) return '🔧';
  return '•';
}

function resolveSubagents(
  stdinPayload: StatuslineStdinPayload | null,
  snapshot: LiveSnapshotFile | null,
  activeNode: CascadeNodeView | null
): { count: number; entries: SubagentEntry[] } {
  const entries: SubagentEntry[] = [];

  if (Array.isArray(stdinPayload?.subagents)) {
    for (const rawItem of stdinPayload.subagents) {
      if (!isPlainRecord(rawItem)) continue;
      const status = sanitizeText(rawItem.status).toLowerCase();
      if (status && INACTIVE_SUBAGENT_STATUSES.has(status)) continue;
      const label = sanitizeText(rawItem.role) || sanitizeText(rawItem.name) || 'agent';
      const rawModel = sanitizeText(rawItem.model);
      const model = rawModel ? compactModelDisplay(rawModel) : '';
      entries.push({ label, model });
    }
    if (entries.length > 0 || stdinPayload.subagents.length > 0) {
      return { count: entries.length, entries };
    }
  }

  if (snapshot && isPlainRecord(snapshot.nodesByCascadeId)) {
    const activeId = activeNode?.cascadeId ?? null;
    const rootId = activeNode?.rootCascadeId ?? activeId;
    for (const rawNode of Object.values(snapshot.nodesByCascadeId)) {
      if (!isPlainRecord(rawNode)) continue;
      const node = rawNode as unknown as CascadeNodeView;
      if (node.cascadeId === activeId) continue;
      if (node.kind === 'root') continue;
      if (rootId && node.rootCascadeId !== rootId) continue;
      if (!isRunningSnapshotNode(node)) continue;
      const label = sanitizeText(node.role) || sanitizeText(node.title) || node.kind;
      const rawModel =
        sanitizeText(node.servedModel?.displayName) || sanitizeText(node.servedModel?.responseModel);
      const model = rawModel ? compactModelDisplay(rawModel) : '';
      entries.push({ label, model });
    }
    if (entries.length > 0) {
      return { count: entries.length, entries };
    }
  }

  if (typeof stdinPayload?.subagents === 'number' && Number.isFinite(stdinPayload.subagents)) {
    const count = Math.max(0, Math.trunc(stdinPayload.subagents));
    return { count, entries: [] };
  }

  return { count: 0, entries: [] };
}

function renderProgressBar(
  pct: number,
  width: number,
  warnPct: number,
  critPct: number,
  noColor: boolean
): string {
  const safeWidth = Math.max(1, Math.trunc(width));
  const clamped = Math.max(0, Math.min(100, pct));
  const filled = Math.round((clamped / 100) * safeWidth);
  const empty = Math.max(0, safeWidth - filled);
  const raw = `${'█'.repeat(filled)}${'░'.repeat(empty)}`;
  const color = clamped >= critPct ? ANSI.red : clamped >= warnPct ? ANSI.yellow : ANSI.cyan;
  return paint(raw, color, noColor);
}

function roleTag(role: OrchestratorRole | undefined): string {
  if (role === 'planner') return 'PLAN';
  if (role === 'executor') return 'EXEC';
  return '';
}

function resolveThresholds(config: Partial<PulseUserConfig> | null): {
  contextWarnPct: number;
  contextCriticalPct: number;
  quotaLowPct: number;
} {
  const raw = config && isPlainRecord(config.smartThresholds) ? config.smartThresholds : null;
  const warn = parseBoundedPct(raw?.contextWarnPct);
  const crit = parseBoundedPct(raw?.contextCriticalPct);
  const quotaLow = parseBoundedPct(raw?.quotaLowTriggerPct);
  return {
    contextWarnPct: warn !== null && warn > 0 ? warn : DEFAULT_CONTEXT_WARN_PCT,
    contextCriticalPct: crit !== null && crit > 0 ? crit : DEFAULT_CONTEXT_CRITICAL_PCT,
    quotaLowPct: quotaLow !== null && quotaLow > 0 ? quotaLow : DEFAULT_QUOTA_LOW_PCT,
  };
}

function buildLine1(
  bracketSegment: string,
  contextPct: number | null,
  barWidth: number,
  thresholds: { contextWarnPct: number; contextCriticalPct: number },
  quotaSegment: string | null,
  metaSegment: string | null,
  modeSegment: string | null,
  noColor: boolean
): string {
  const mainSegments: string[] = [];
  if (contextPct !== null) {
    const pctRounded = Math.round(contextPct);
    const bar =
      barWidth > 0
        ? ` ${renderProgressBar(
            contextPct,
            barWidth,
            thresholds.contextWarnPct,
            thresholds.contextCriticalPct,
            noColor
          )}`
        : '';
    mainSegments.push(`CTX ${pctRounded}%${bar}`);
  }
  if (quotaSegment) mainSegments.push(quotaSegment);
  if (metaSegment) mainSegments.push(metaSegment);
  if (modeSegment) mainSegments.push(modeSegment);

  const head = contextPct !== null ? `${bracketSegment} ${mainSegments[0]}` : bracketSegment;
  const rest = contextPct !== null ? mainSegments.slice(1) : mainSegments;
  return rest.length > 0 ? `${head} | ${rest.join(' | ')}` : head;
}

export function renderStatusline(
  stdinPayload: StatuslineStdinPayload | null,
  snapshot: LiveSnapshotFile | null,
  options: Pick<StatuslineOptions, 'layout' | 'noColor' | 'showCost'> & {
    columns: number;
    noColorEnv?: string;
    config?: Partial<PulseUserConfig> | null;
  }
): string {
  try {
    const noColor =
      Boolean(options.noColor) ||
      (options.noColorEnv !== undefined && options.noColorEnv !== '');
    const maxCols = parsePositiveInt(options.columns) ?? 100;
    const safeSnapshot = normalizeSnapshot(snapshot);
    const node = selectSnapshotNode(safeSnapshot, stdinPayload);
    const thresholds = resolveThresholds(options.config ?? null);

    const orchRole = isPlainRecord(node?.orchestratorMeta)
      ? (node.orchestratorMeta.orchestratorRole as OrchestratorRole | undefined)
      : undefined;
    const roleLabel = roleTag(orchRole);

    // 1. Model / Orchestrator role / routing trust bracket
    const stdinModel = extractStdinModel(stdinPayload);
    const snapModelRaw =
      sanitizeText(node?.servedModel?.displayName) ||
      sanitizeText(node?.servedModel?.responseModel);
    const snapEffort = sanitizeText(node?.servedModel?.effortTier) || undefined;
    const isSnapOrch = node?.servedModel?.tier === 'orchestrator';
    const modelLabel = snapModelRaw
      ? compactModelDisplay(snapModelRaw, snapEffort, {
          isOrchestrator: isSnapOrch,
          suppressOrchTag: Boolean(roleLabel),
        })
      : stdinModel
        ? compactModelDisplay(stdinModel.label, stdinModel.effort, {
            suppressOrchTag: Boolean(roleLabel),
          })
        : 'Model Pulse';

    const routingStatus = node?.routingStatus;
    const retryCount =
      typeof node?.retryCount === 'number' && Number.isFinite(node.retryCount) && node.retryCount > 0
        ? Math.trunc(node.retryCount)
        : 0;
    const isDegraded =
      retryCount > 0 ||
      routingStatus === 'mismatch_or_fallback' ||
      routingStatus === 'retrying';

    let trustGlyph = '';
    if (isDegraded) {
      trustGlyph = '⚠';
    } else if (routingStatus === 'matched' || routingStatus === 'routed') {
      trustGlyph = '✓';
    }

    const bracketParts = [modelLabel];
    if (roleLabel) bracketParts.push(roleLabel);
    if (trustGlyph) bracketParts.push(trustGlyph);
    const rawBracket = `[${bracketParts.join(' ')}]`;

    let bracketColor: string = ANSI.blue;
    if (isDegraded) {
      bracketColor = ANSI.red;
    } else if (orchRole === 'planner') {
      bracketColor = ANSI.magenta;
    } else if (orchRole === 'executor') {
      bracketColor = ANSI.cyan;
    } else if (node?.servedModel?.tier && Object.hasOwn(TIER_ANSI, node.servedModel.tier)) {
      bracketColor = TIER_ANSI[node.servedModel.tier];
    } else if (!snapModelRaw && !stdinModel) {
      bracketColor = ANSI.dim;
    }
    const bracketSegment = paint(rawBracket, bracketColor, noColor);

    // 2. Context window (stdin used_percentage takes precedence over snapshot)
    const contextPct = resolveContextPct(stdinPayload, node);

    // 3. Quota segment (Workspace/PAYG honest: omit when no fractional 5h/weekly buckets exist)
    const quotaSegment = renderQuotaSegment(
      stdinPayload,
      safeSnapshot,
      thresholds.quotaLowPct,
      noColor
    );

    // 4. Subagents
    const subagents = resolveSubagents(stdinPayload, safeSnapshot, node);

    // 5. Cost / cache / compact agent count
    const metaParts: string[] = [];
    if (options.showCost) {
      const usd = parseFiniteNumber(stdinPayload?.cost?.total_usd);
      if (usd !== null && usd >= 0) {
        metaParts.push(`$${usd.toFixed(2)}`);
      }
    }
    if (options.layout === 'two-line' && node) {
      const cachePct = parseBoundedPct(node.cacheHitPct);
      const totalIn =
        (parseFiniteNumber(node.tokens?.inputTokens) ?? 0) +
        (parseFiniteNumber(node.tokens?.cacheReadTokens) ?? 0);
      if (cachePct !== null && totalIn > 0) {
        metaParts.push(`Cache ${Math.round(cachePct)}%`);
      }
    } else if (options.layout === 'compact' && subagents.count > 0) {
      metaParts.push(`${subagents.count} agt`);
    }
    const metaSegment = metaParts.length > 0 ? metaParts.join(' · ') : null;

    // 6. Mode / agent state / VCS tail
    const modeParts: string[] = [];
    const cycleMode = sanitizeText(stdinPayload?.cycle_mode);
    const agentState = sanitizeText(stdinPayload?.agent_state);
    if (cycleMode) {
      modeParts.push(cycleMode);
    } else if (agentState) {
      modeParts.push(agentState);
    }
    if (options.layout === 'two-line' && isPlainRecord(stdinPayload?.vcs)) {
      const branch = sanitizeText(stdinPayload.vcs.branch);
      if (branch) {
        modeParts.push(`${branch}${stdinPayload.vcs.dirty === true ? '*' : ''}`);
      }
    }
    const modeSegment = modeParts.length > 0 ? modeParts.join(' · ') : null;

    // 7. Progressive bar fit before CJK-safe truncation (L-018)
    let line1 = buildLine1(
      bracketSegment,
      contextPct,
      10,
      thresholds,
      quotaSegment,
      metaSegment,
      modeSegment,
      noColor
    );
    if (displayWidth(line1) > maxCols && contextPct !== null) {
      line1 = buildLine1(
        bracketSegment,
        contextPct,
        5,
        thresholds,
        quotaSegment,
        metaSegment,
        modeSegment,
        noColor
      );
    }
    if (displayWidth(line1) > maxCols && contextPct !== null) {
      line1 = buildLine1(
        bracketSegment,
        contextPct,
        0,
        thresholds,
        quotaSegment,
        metaSegment,
        modeSegment,
        noColor
      );
    }
    line1 = truncateToDisplayWidth(line1, maxCols, noColor);

    if (options.layout === 'compact' || subagents.count === 0) {
      return line1;
    }

    const agentNoun = subagents.count === 1 ? 'agent' : 'agents';
    const prefix = `  ↳ ${subagents.count} ${agentNoun}`;
    const line2Raw =
      subagents.entries.length > 0
        ? `${prefix}: ${subagents.entries
            .map((entry) => {
              const icon = pickRoleIcon(entry.label);
              const modelPart = entry.model ? `(${entry.model})` : '';
              return `${icon}${entry.label}${modelPart}`;
            })
            .join(' · ')}`
        : prefix;
    const line2 = truncateToDisplayWidth(
      paint(line2Raw, ANSI.dim, noColor),
      maxCols,
      noColor
    );

    return `${line1}\n${line2}`;
  } catch {
    return '[Model Pulse]';
  }
}

export async function runStatuslineCommand(
  args: string[],
  io: Pick<CliIoOptions, 'stdout' | 'stderr' | 'stateDir'> & {
    stdin?: NodeJS.ReadableStream;
    columns?: number;
    stdinTimeoutMs?: number;
  } = {}
): Promise<number> {
  const stdout = io.stdout ?? process.stdout;
  const stdin = io.stdin ?? process.stdin;

  try {
    const options = parseStatuslineArgs(args);
    if (options.help) {
      stdout.write(getStatuslineHelpText());
      return 0;
    }

    const rawStdin = await readStdinBounded(
      stdin,
      io.stdinTimeoutMs ?? options.stdinTimeoutMs ?? DEFAULT_STDIN_TIMEOUT_MS,
      DEFAULT_MAX_STDIN_BYTES
    );
    const stdinPayload = parseStatuslinePayload(rawStdin);

    // Bus-First read-only overlay (<= 1ms, zero network I/O, OpenSSL-free)
    const statePaths = getStatePaths(options.stateDir ?? io.stateDir);
    const snapshot = readJsonSafe<LiveSnapshotFile | null>(statePaths.liveSnapshot, null);
    const config = readJsonSafe<Partial<PulseUserConfig> | null>(statePaths.configPath, null);

    const stdoutCols = (stdout as NodeJS.WritableStream & { columns?: number }).columns;
    const columns = resolveColumns(
      stdinPayload?.terminal_width,
      io.columns ?? stdoutCols,
      process.env.COLUMNS
    );

    const rendered = renderStatusline(stdinPayload, snapshot, {
      layout: options.layout,
      noColor: options.noColor,
      showCost: options.showCost,
      columns,
      noColorEnv: process.env.NO_COLOR,
      config,
    });

    stdout.write(`${rendered}\n`);
    return 0;
  } catch {
    try {
      stdout.write('[Model Pulse]\n');
    } catch {
      // Unconditional fail-open: never reject or exit non-zero
    }
    return 0;
  }
}
