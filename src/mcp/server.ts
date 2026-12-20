import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectBillingRegime } from '../core/billing-regime';
import {
  computeDeterministicEtag,
  computeHudSemanticEtag,
  isEtagMatch,
  makeUnchangedResponse,
  stripQuotaVolatileFields,
} from '../core/etag';
import { buildFleetSnapshot } from '../core/fleet-builder';
import { CANONICAL_HUD_URI, formatDurationCompact, formatPct } from '../core/formatters';
import { buildModelCatalog, type ModelCatalog, resolveModelDeprecationInfo } from '../core/model-catalog';
import { evaluateSmartGovernanceBanner, normalizeQuotaSummary } from '../core/quota-calculator';
import { buildTimelineTurns } from '../core/timeline-builder';
import { buildBreadcrumb, buildTopologyGraph } from '../core/topology-builder';
import { ReadOnlyLsClient } from '../rpc/ls-client';
import {
  ConfigValidationError,
  loadConfig,
  updateConfigPartial,
  validateConfigPatch,
} from '../state/config-store';
import {
  getStatePaths,
  isValidUuid,
  type LiveSnapshotFile,
  type ModelMapFile,
  type QuotaCacheFile,
  readJsonSafe,
} from '../state/state-dir';
import {
  MCP_APP_AGY_UI_META_KEY,
  MCP_APP_CARD_URI,
  MCP_APP_COCKPIT_URI,
  MCP_APP_EXTENSION_KEY,
  MCP_APP_INIT_PAYLOAD_MAX_BYTES,
  MCP_APP_MIME_TYPE,
  type McpAppCardPayload,
  type McpAppCockpitPayload,
  type McpAppEntrypoint,
} from '../types/mcp-app';
import type {
  GeneratorMetadataEntryRaw,
  RetrieveUserQuotaSummaryResponse,
  TrajectoryStepRaw,
  TrajectorySummaryRaw,
} from '../types/rpc';
import type {
  BillingRegimeView,
  CascadeNodeView,
  ComputeBudgetAdvice,
  FleetSnapshotResponse,
  HudSnapshotResponse,
  PulseUserConfig,
  QuotaBottleneckRef,
  QuotaSummaryView,
  SmartGovernanceBanner,
  TimelineSnapshotResponse,
  UnchangedEtagResponse,
} from '../types/telemetry';
import {
  listMcpAppResources,
  McpResourceNotFoundError,
  readMcpAppResource,
} from './app-resources';
import { type CardThemeMode, writeStatusCardFile } from './embed-card';

export const MCP_SERVER_NAME = 'antigravity-pulse';
export const MCP_SERVER_VERSION = '1.0.0';
export const DEFAULT_PROTOCOL_VERSION = '2024-11-05';
export const SIDECAR_PILL_MARKDOWN = `[Model Pulse](${CANONICAL_HUD_URI})`;
export const SIDECAR_MANIFEST_REL_PATH = path.join('sidecars', 'pulse_cockpit', 'sidecar.json');
export const COCKPIT_UI_ENTRYPOINTS: ReadonlyArray<McpAppEntrypoint> = [
  {
    type: 'aux_pane',
    title: 'Model Pulse',
    hideFloatingComposer: true,
  },
  {
    type: 'global',
    title: 'Pulse Fleet',
  },
];

const MAX_CONTENT_LENGTH_BYTES = 16 * 1024 * 1024;
const BUS_FRESH_MS = 2500;
const LS_RPC_TIMEOUT_MS = 1500;
const STALE_THRESHOLD_MS = 30_000;
const MAX_LIVE_META_CASCADES = 12;
const INIT_PAYLOAD_SAFE_MAX_BYTES = MCP_APP_INIT_PAYLOAD_MAX_BYTES - 16384;
const MAX_FUTURE_CLOCK_SKEW_MS = 60_000;

const sessionUiSupportMap = new WeakMap<McpServerContext, boolean>();

export type RpcFramingMode = 'ndjson' | 'content-length';

export interface DecodedFrame {
  framing: RpcFramingMode;
  rawJson?: string;
  parseError?: boolean;
}

export interface JsonRpcRequest {
  jsonrpc?: unknown;
  id?: string | number | null;
  method?: unknown;
  params?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolCallResult {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: unknown;
  isError?: boolean;
}

export interface McpServerContext {
  stateDir?: string;
  antigravityDataDir?: string;
  env?: NodeJS.ProcessEnv;
  nowMs?: () => number;
  clientSupportsUi?: boolean;
  distDir?: string;
  pluginRoot?: string;
  forceLsRefresh?: boolean;
}

export interface LoadedMcpTelemetry {
  nowMs: number;
  generatedAt: string;
  hostConnected: boolean;
  stale: boolean;
  staleAgeMs: number | null;
  usedBusFastPath?: boolean;
  liveRefreshSucceeded?: boolean;
  conversationId: string | null;
  activeNode: CascadeNodeView | null;
  treeNodes: CascadeNodeView[];
  allNodes: CascadeNodeView[];
  nodesByCascadeId?: Record<string, CascadeNodeView>;
  snapshot?: LiveSnapshotFile | null;
  quotaCache?: QuotaCacheFile | null;
  trajectories?: Record<string, TrajectorySummaryRaw>;
  generatorMetadataByCascade?: Record<string, GeneratorMetadataEntryRaw[]>;
  stepsByCascade?: Record<string, TrajectoryStepRaw[]>;
  stepOffsetByCascade?: Record<string, number>;
  modelCatalog?: ModelCatalog;
  quota: QuotaSummaryView | null;
  billingRegime?: BillingRegimeView;
  smartGovernanceBanner: SmartGovernanceBanner | null;
  config: PulseUserConfig;
  warnings: string[];
}

export const MCP_TOOL_DEFINITIONS = [
  {
    name: 'pulse_status_card',
    description:
      'Render an inline Flexoki status card (ui://model-pulse/card.html on SEP-1865 UI hosts, or <agent-embed> HTML fallback in CLI/non-UI hosts) for the active conversation, multi-agent topology, and quota buckets.',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: {
          type: 'string',
          description: 'Optional 36-character conversation UUID. Defaults to active conversation context.',
        },
        theme: {
          type: 'string',
          enum: ['auto', 'light', 'dark'],
          description: 'Card color theme polarity (defaults to auto).',
        },
        includeTree: {
          type: 'boolean',
          description: 'Include multi-agent subagent/workflow/swarm topology table (defaults to true).',
        },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: MCP_APP_CARD_URI,
        visibility: ['model', 'app'],
      },
    },
  },
  {
    name: 'pulse_open_cockpit',
    description:
      'Open the interactive Model Pulse SEP-1865 MCP App cockpit (ui://model-pulse/cockpit.html) for live HUD, Timeline, and Fleet observability across aux_pane and global entrypoints.',
    inputSchema: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: ['hud', 'fleet'],
          description: 'Optional initial cockpit view (defaults to hud).',
        },
        conversationId: {
          type: 'string',
          description: 'Optional 36-character conversation UUID to focus.',
        },
        theme: {
          type: 'string',
          enum: ['auto', 'light', 'dark'],
          description: 'Optional color theme polarity (defaults to auto).',
        },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: MCP_APP_COCKPIT_URI,
        visibility: ['model', 'app'],
      },
      [MCP_APP_AGY_UI_META_KEY]: {
        entrypoints: COCKPIT_UI_ENTRYPOINTS.map((ep) => ({ ...ep })),
      },
    },
  },
  {
    name: 'pulse_get_compute_budget',
    description:
      'Query live active model routing, context window saturation (%), and 5h/weekly quota headroom before spawning parallel subagents or swarms; recommends inherit, pro, flash, or flash_lite with recommendedDisplayModel, 4-bucket bottleneckBucket, billingRegime, and crossFamilyFallbackSuggested.',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: {
          type: 'string',
          description: 'Optional 36-character conversation UUID.',
        },
        plannedSubagentCount: {
          type: 'integer',
          minimum: 0,
          description: 'Optional count of parallel subagent/swarm workers planned to spawn.',
        },
        taskKind: {
          type: 'string',
          enum: ['exploration', 'coding', 'review', 'general'],
          description: 'Optional task category for subagent tier recommendation.',
        },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: {
        visibility: ['model', 'app'],
      },
    },
  },
  {
    name: 'pulse_set_preference',
    description:
      'Validate and atomically persist Model Pulse user preferences in $PULSE_STATE_DIR/config.json (inlineStampMode, hudSortMode, timelineScope, smartThresholds).',
    inputSchema: {
      type: 'object',
      properties: {
        inlineStampMode: {
          type: 'string',
          enum: ['smart', 'every-turn', 'off'],
          description: 'Inline chat turn stamp policy.',
        },
        hudSortMode: {
          type: 'string',
          enum: ['active-first', 'topology-tree'],
          description: 'Pulse HUD live agent list ordering mode.',
        },
        timelineScope: {
          type: 'string',
          enum: ['conversation', 'tree'],
          description: 'Timeline scope (single conversation vs whole cascade tree).',
        },
        smartThresholds: {
          type: 'object',
          properties: {
            contextWarnPct: { type: 'number', minimum: 1, maximum: 100 },
            contextCriticalPct: { type: 'number', minimum: 1, maximum: 100 },
            stampContextTriggerPct: { type: 'number', minimum: 1, maximum: 100 },
            quotaLowTriggerPct: { type: 'number', minimum: 1, maximum: 100 },
            heavyConcurrentAlertCount: { type: 'integer', minimum: 1, maximum: 100 },
            heavyQuotaThresholdPct: { type: 'number', minimum: 1, maximum: 100 },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: {
        visibility: ['model', 'app'],
      },
    },
  },
  {
    name: 'pulse_app_poll_snapshot',
    description:
      'App-only zero-token telemetry poll for ui://model-pulse iframes supporting hud, timeline, and fleet views with 34B ETag cache hits.',
    inputSchema: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: ['hud', 'timeline', 'fleet'],
          description: 'Snapshot view to poll.',
        },
        conversationId: {
          type: 'string',
          description: 'Optional 36-character conversation UUID (or null).',
        },
        scope: {
          type: 'string',
          enum: ['conversation', 'tree'],
          description: 'Optional timeline scope override.',
        },
        etag: {
          type: 'string',
          description: 'Optional client ETag for 34-byte unchanged responses (or null).',
        },
      },
      required: ['view'],
      additionalProperties: false,
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  {
    name: 'pulse_app_set_config',
    description:
      'App-only zero-token atomic preference update for ui://model-pulse iframes (persists immediately without teardown events).',
    inputSchema: {
      type: 'object',
      properties: {
        inlineStampMode: {
          type: 'string',
          enum: ['smart', 'every-turn', 'off'],
        },
        hudSortMode: {
          type: 'string',
          enum: ['active-first', 'topology-tree'],
        },
        timelineScope: {
          type: 'string',
          enum: ['conversation', 'tree'],
        },
        stampOnOrchestratorHandoff: {
          type: 'boolean',
        },
        preview2027CachePricing: {
          type: 'boolean',
        },
        smartThresholds: {
          type: 'object',
          properties: {
            contextWarnPct: { type: 'number', minimum: 1, maximum: 100 },
            contextCriticalPct: { type: 'number', minimum: 1, maximum: 100 },
            stampContextTriggerPct: { type: 'number', minimum: 1, maximum: 100 },
            quotaLowTriggerPct: { type: 'number', minimum: 1, maximum: 100 },
            heavyConcurrentAlertCount: { type: 'integer', minimum: 1, maximum: 100 },
            heavyQuotaThresholdPct: { type: 'number', minimum: 1, maximum: 100 },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
] as const;

export function resolveMcpPluginRoot(context: McpServerContext = {}): string {
  const explicitPluginRoot = context.pluginRoot?.trim();
  if (explicitPluginRoot) {
    return path.resolve(explicitPluginRoot);
  }
  const explicitDistDir = context.distDir?.trim();
  if (explicitDistDir) {
    return path.resolve(explicitDistDir, '..');
  }
  if (typeof __dirname === 'string' && __dirname.length > 0) {
    const resolvedDir = path.resolve(__dirname);
    const base = path.basename(resolvedDir);
    if (base === 'dist' || base === '.test-dist') {
      return path.resolve(resolvedDir, '..');
    }
    if (path.basename(path.dirname(resolvedDir)) === 'src' && base === 'mcp') {
      return path.resolve(resolvedDir, '../..');
    }
  }
  const envPluginRoot = (context.env ?? process.env).PLUGIN_ROOT?.trim();
  if (envPluginRoot) {
    return path.resolve(envPluginRoot);
  }
  return process.cwd();
}

export function shouldExposeMcpCockpitEntrypoints(context: McpServerContext = {}): boolean {
  const env = context.env ?? process.env;
  const rawOverride = env.ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS?.trim().toLowerCase();
  if (
    rawOverride === '1' ||
    rawOverride === 'true' ||
    rawOverride === 'on' ||
    rawOverride === 'force' ||
    rawOverride === 'track-b'
  ) {
    return true;
  }
  if (
    rawOverride === '0' ||
    rawOverride === 'false' ||
    rawOverride === 'off' ||
    rawOverride === 'omit' ||
    rawOverride === 'track-a'
  ) {
    return false;
  }
  const pluginRoot = resolveMcpPluginRoot(context);
  return !existsSync(path.join(pluginRoot, SIDECAR_MANIFEST_REL_PATH));
}

export function getMcpToolDefinitions(context: McpServerContext = {}): Array<{
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  _meta: Record<string, unknown>;
}> {
  const exposeCockpitEntrypoints = shouldExposeMcpCockpitEntrypoints(context);
  return MCP_TOOL_DEFINITIONS.map((tool) => {
    const uiMeta = tool._meta.ui;
    const clonedUiMeta: Record<string, unknown> = {
      ...('resourceUri' in uiMeta && uiMeta.resourceUri ? { resourceUri: uiMeta.resourceUri } : {}),
      visibility: [...uiMeta.visibility],
    };
    const meta: Record<string, unknown> = { ui: clonedUiMeta };
    if (tool.name === 'pulse_open_cockpit' && exposeCockpitEntrypoints) {
      meta[MCP_APP_AGY_UI_META_KEY] = {
        entrypoints: COCKPIT_UI_ENTRYPOINTS.map((ep) => ({ ...ep })),
      };
    }
    return {
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema as unknown as Record<string, unknown>,
      _meta: meta,
    };
  });
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function serializeJsonRpcMessage(
  payload: unknown,
  framing: RpcFramingMode
): string {
  const json = JSON.stringify(payload);
  if (framing === 'content-length') {
    const bytes = Buffer.byteLength(json, 'utf8');
    return `Content-Length: ${bytes}\r\n\r\n${json}`;
  }
  return `${json}\n`;
}

function isAsciiWhitespace(byte: number): boolean {
  return byte === 0x20 || byte === 0x09 || byte === 0x0d || byte === 0x0a;
}

function findHeaderTerminator(buf: Buffer): { index: number; length: number } | null {
  const crlfIdx = buf.indexOf('\r\n\r\n');
  const lfIdx = buf.indexOf('\n\n');
  if (crlfIdx === -1 && lfIdx === -1) {
    return null;
  }
  if (crlfIdx !== -1 && (lfIdx === -1 || crlfIdx < lfIdx)) {
    return { index: crlfIdx, length: 4 };
  }
  return { index: lfIdx, length: 2 };
}

export class McpFrameDecoder {
  private buffer: Buffer = Buffer.alloc(0);

  push(chunk: Buffer, eof = false): DecodedFrame[] {
    if (chunk.length > 0) {
      this.buffer = this.buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([this.buffer, chunk]);
    }
    return this.drain(eof);
  }

  flushEnd(): DecodedFrame[] {
    return this.drain(true);
  }

  private drain(eof: boolean): DecodedFrame[] {
    const frames: DecodedFrame[] = [];

    while (this.buffer.length > 0) {
      let start = 0;
      while (start < this.buffer.length && isAsciiWhitespace(this.buffer[start])) {
        start += 1;
      }
      if (start > 0) {
        this.buffer = this.buffer.subarray(start);
      }
      if (this.buffer.length === 0) {
        break;
      }

      const firstByte = this.buffer[0];
      if (firstByte === 0x7b || firstByte === 0x5b) {
        const nlIdx = this.buffer.indexOf(0x0a);
        if (nlIdx === -1) {
          if (!eof) {
            break;
          }
          const trailing = this.buffer.toString('utf8').trim();
          this.buffer = Buffer.alloc(0);
          if (trailing) {
            frames.push({ framing: 'ndjson', rawJson: trailing });
          }
          break;
        }
        const line = this.buffer
          .subarray(0, nlIdx)
          .toString('utf8')
          .replace(/\r$/, '')
          .trim();
        this.buffer = this.buffer.subarray(nlIdx + 1);
        if (line) {
          frames.push({ framing: 'ndjson', rawJson: line });
        }
        continue;
      }

      const nlIdx = this.buffer.indexOf(0x0a);
      if (nlIdx === -1) {
        if (!eof) {
          break;
        }
        const trailing = this.buffer.toString('utf8').trim();
        this.buffer = Buffer.alloc(0);
        if (trailing) {
          if (/^content-(?:length|type)\s*:/i.test(trailing)) {
            frames.push({ framing: 'content-length', parseError: true });
          } else {
            frames.push({ framing: 'ndjson', rawJson: trailing });
          }
        }
        break;
      }

      const firstLine = this.buffer
        .subarray(0, nlIdx)
        .toString('latin1')
        .replace(/\r$/, '');

      if (!/^content-(?:length|type)\s*:/i.test(firstLine)) {
        const line = this.buffer
          .subarray(0, nlIdx)
          .toString('utf8')
          .replace(/\r$/, '')
          .trim();
        this.buffer = this.buffer.subarray(nlIdx + 1);
        if (line) {
          frames.push({ framing: 'ndjson', rawJson: line });
        }
        continue;
      }

      const term = findHeaderTerminator(this.buffer);
      if (!term) {
        if (!eof) {
          break;
        }
        this.buffer = Buffer.alloc(0);
        frames.push({ framing: 'content-length', parseError: true });
        break;
      }

      const headersRaw = this.buffer.subarray(0, term.index).toString('latin1');
      const lenMatch = /(?:^|\r?\n)\s*content-length\s*:\s*(\d+)\s*(?=\r?\n|$)/i.exec(headersRaw);
      const contentLength = lenMatch?.[1] ? Number.parseInt(lenMatch[1], 10) : Number.NaN;
      const bodyStart = term.index + term.length;

      if (
        !Number.isSafeInteger(contentLength) ||
        contentLength < 0 ||
        contentLength > MAX_CONTENT_LENGTH_BYTES
      ) {
        this.buffer = this.buffer.subarray(bodyStart);
        frames.push({ framing: 'content-length', parseError: true });
        continue;
      }

      const bodyEnd = bodyStart + contentLength;
      if (this.buffer.length < bodyEnd) {
        if (!eof) {
          break;
        }
        this.buffer = Buffer.alloc(0);
        frames.push({ framing: 'content-length', parseError: true });
        break;
      }

      const rawJson = this.buffer.subarray(bodyStart, bodyEnd).toString('utf8');
      this.buffer = this.buffer.subarray(bodyEnd);
      frames.push({ framing: 'content-length', rawJson });
    }

    return frames;
  }
}

function makeToolError(message: string): McpToolCallResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify({ ok: false, error: message }, null, 2),
      },
    ],
    isError: true,
  };
}

function makeToolSuccess(payload: unknown): McpToolCallResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function parseExplicitUuidArg(args: Record<string, unknown>): { provided: boolean; uuid: string | null } {
  if (!Object.hasOwn(args, 'conversationId') || args.conversationId === undefined || args.conversationId === null) {
    return { provided: false, uuid: null };
  }
  if (typeof args.conversationId !== 'string') {
    throw new RangeError('Invalid conversationId: expected 36-character UUID string');
  }
  const trimmed = args.conversationId.trim();
  if (!trimmed) {
    return { provided: false, uuid: null };
  }
  if (!isValidUuid(trimmed)) {
    throw new RangeError('Invalid conversationId: expected 36-character UUID');
  }
  return { provided: true, uuid: trimmed };
}

function resolveTreeNodes(
  nodesByCascadeId: Record<string, CascadeNodeView>,
  targetCid: string | null
): { activeNode: CascadeNodeView | null; treeNodes: CascadeNodeView[] } {
  const allNodes = Object.values(nodesByCascadeId);
  if (allNodes.length === 0) {
    return { activeNode: null, treeNodes: [] };
  }

  const activeNode = targetCid ? (nodesByCascadeId[targetCid] ?? null) : null;
  const rootId = activeNode?.rootCascadeId ?? targetCid;
  if (!rootId) {
    return { activeNode: null, treeNodes: [] };
  }

  const matching = allNodes.filter((n) => n.rootCascadeId === rootId || n.cascadeId === rootId);
  if (matching.length === 0) {
    return { activeNode, treeNodes: activeNode ? [activeNode] : [] };
  }

  const ordered: CascadeNodeView[] = [];
  const seen = new Set<string>();
  const visit = (cid: string) => {
    if (seen.has(cid)) return;
    const node = nodesByCascadeId[cid];
    if (!node || (node.rootCascadeId !== rootId && node.cascadeId !== rootId)) {
      return;
    }
    seen.add(cid);
    ordered.push(node);
    for (const childId of node.childrenIds ?? []) {
      visit(childId);
    }
  };
  visit(rootId);

  const remaining = matching
    .filter((n) => !seen.has(n.cascadeId))
    .sort((a, b) => {
      if (a.depth !== b.depth) return a.depth - b.depth;
      const aSpawn = a.spawnStepIndex ?? Number.MAX_SAFE_INTEGER;
      const bSpawn = b.spawnStepIndex ?? Number.MAX_SAFE_INTEGER;
      if (aSpawn !== bSpawn) return aSpawn - bSpawn;
      return a.cascadeId < b.cascadeId ? -1 : a.cascadeId > b.cascadeId ? 1 : 0;
    });

  return {
    activeNode: activeNode ?? ordered[0] ?? remaining[0] ?? null,
    treeNodes: [...ordered, ...remaining],
  };
}

function pickFallbackConversationId(
  snapshot: LiveSnapshotFile | null,
  nodesByCascadeId: Record<string, CascadeNodeView>
): string | null {
  if (snapshot?.activeConversationId && isValidUuid(snapshot.activeConversationId)) {
    if (Object.keys(nodesByCascadeId).length === 0 || nodesByCascadeId[snapshot.activeConversationId]) {
      return snapshot.activeConversationId;
    }
  }

  const allNodes = Object.values(nodesByCascadeId);
  if (allNodes.length === 0) {
    return snapshot?.activeConversationId ?? null;
  }

  const byModDesc = (a: CascadeNodeView, b: CascadeNodeView) => {
    const aMs = Date.parse(a.lastModifiedTime) || 0;
    const bMs = Date.parse(b.lastModifiedTime) || 0;
    if (bMs !== aMs) return bMs - aMs;
    return a.cascadeId < b.cascadeId ? -1 : a.cascadeId > b.cascadeId ? 1 : 0;
  };

  const runningNode = allNodes
    .filter(
      (n) =>
        n.status === 'CASCADE_RUN_STATUS_RUNNING' ||
        (n.phase !== 'IDLE' && n.phase !== 'ERROR_OR_QUOTA')
    )
    .sort(byModDesc)[0];
  if (runningNode) {
    return runningNode.cascadeId;
  }

  const latestRoot = allNodes
    .filter((n) => n.parentCascadeId === null || n.kind === 'root')
    .sort(byModDesc)[0];
  if (latestRoot) {
    return latestRoot.cascadeId;
  }

  return allNodes.sort(byModDesc)[0]?.cascadeId ?? null;
}

function buildCatalogFromMapFile(mapFile: ModelMapFile | null): ModelCatalog {
  if (!mapFile || !mapFile.modelsByEnum) {
    return buildModelCatalog(null);
  }
  const modelsById: ModelCatalog['modelsById'] = {};
  for (const entry of Object.values(mapFile.modelsByEnum)) {
    if (entry?.modelId) {
      modelsById[entry.modelId] = entry;
    }
  }
  return {
    defaultModelEnum: mapFile.defaultModelEnum ?? null,
    modelsByEnum: mapFile.modelsByEnum,
    modelsById,
  };
}

function isRunningSummary(summary: TrajectorySummaryRaw | undefined): boolean {
  return summary?.status === 'CASCADE_RUN_STATUS_RUNNING';
}

export async function loadMcpTelemetry(
  options: {
    explicitConversationId?: string | null;
    metaConversationId?: unknown;
    forceLsRefresh?: boolean;
    context?: McpServerContext;
  } = {}
): Promise<LoadedMcpTelemetry> {
  const env = options.context?.env ?? process.env;
  const nowMs = options.context?.nowMs ? options.context.nowMs() : Date.now();
  const generatedAt = new Date(nowMs).toISOString();
  const paths = getStatePaths(options.context?.stateDir);
  const config = loadConfig(paths.stateDir);
  const antigravityDataDir =
    options.context?.antigravityDataDir?.trim() ||
    env.ANTIGRAVITY_APP_DATA_DIR?.trim() ||
    env.ANTIGRAVITY_DATA_DIR?.trim() ||
    path.join(os.homedir(), '.gemini', 'antigravity');

  const snapshot = readJsonSafe<LiveSnapshotFile | null>(paths.liveSnapshot, null);
  const quotaCache = readJsonSafe<QuotaCacheFile | null>(paths.quotaCache, null);
  const modelMap = readJsonSafe<ModelMapFile | null>(paths.modelMap, null);

  let nodesByCascadeId: Record<string, CascadeNodeView> =
    snapshot && isPlainRecord(snapshot.nodesByCascadeId) ? snapshot.nodesByCascadeId : {};
  let quota: QuotaSummaryView | null = snapshot?.quota ?? quotaCache?.quota ?? null;
  let liveQuotaRaw: RetrieveUserQuotaSummaryResponse | null = null;
  let hostConnected = Boolean(snapshot?.hostConnected);
  let liveRefreshSucceeded = false;
  let trajectories: Record<string, TrajectorySummaryRaw> = {};
  let generatorMetadataByCascade: Record<string, GeneratorMetadataEntryRaw[]> = {};
  let stepsByCascade: Record<string, TrajectoryStepRaw[]> = {};
  let stepOffsetByCascade: Record<string, number> = {};
  let modelCatalog: ModelCatalog = buildCatalogFromMapFile(modelMap);
  const warnings: string[] = [];
  const apiProviders = new Set<string>();

  // Resolve preferred conversation ID before optional live LS queries (tiers 1..4)
  const metaCidRaw =
    typeof options.metaConversationId === 'string' ? options.metaConversationId.trim() : '';
  const envCidRaw = typeof env.ANTIGRAVITY_CONVERSATION_ID === 'string'
    ? env.ANTIGRAVITY_CONVERSATION_ID.trim()
    : '';

  const preferredCid =
    (options.explicitConversationId && isValidUuid(options.explicitConversationId)
      ? options.explicitConversationId
      : null) ??
    (metaCidRaw && isValidUuid(metaCidRaw) ? metaCidRaw : null) ??
    (envCidRaw && isValidUuid(envCidRaw) ? envCidRaw : null);

  // Hybrid Bus-First (<= 2500ms) + On-Demand Read-Only LS (1500ms) fallback (D-015)
  const forceLsRefresh = Boolean(options.forceLsRefresh ?? options.context?.forceLsRefresh);
  const parsedBusUpdatedAt = snapshot?.updatedAt ? Date.parse(snapshot.updatedAt) : Number.NaN;
  const busAgeMs = Number.isFinite(parsedBusUpdatedAt) ? nowMs - parsedBusUpdatedAt : Number.NaN;
  const usedBusFastPath =
    snapshot !== null &&
    snapshot.hostConnected === true &&
    Number.isFinite(busAgeMs) &&
    busAgeMs >= -MAX_FUTURE_CLOCK_SKEW_MS &&
    busAgeMs <= BUS_FRESH_MS &&
    !forceLsRefresh;

  const lsAddress = env.ANTIGRAVITY_LS_ADDRESS?.trim() || '';
  const lsCsrf = env.ANTIGRAVITY_CSRF_TOKEN?.trim() || '';

  if (!usedBusFastPath && lsAddress && lsCsrf) {
    const lsClient = new ReadOnlyLsClient({
      address: lsAddress,
      csrfToken: lsCsrf,
      timeoutMs: LS_RPC_TIMEOUT_MS,
    });
    if (lsClient.isConfigured()) {
      const [modelRes, quotaRes, trajRes] = await Promise.allSettled([
        lsClient.getCascadeModelConfigData(),
        lsClient.retrieveUserQuotaSummary(),
        lsClient.getAllCascadeTrajectories(),
      ]);

      modelCatalog =
        modelRes.status === 'fulfilled'
          ? buildModelCatalog(modelRes.value)
          : buildCatalogFromMapFile(modelMap);

      if (trajRes.status === 'fulfilled') {
        trajectories = trajRes.value.trajectorySummaries ?? {};
        liveRefreshSucceeded = true;
        hostConnected = true;
      }

      if (quotaRes.status === 'fulfilled') {
        liveQuotaRaw = quotaRes.value;
        const normalized = normalizeQuotaSummary(
          quotaRes.value,
          quotaCache,
          Object.keys(trajectories),
          generatedAt,
          [],
          undefined,
          { env, homeDir: env.HOME?.trim() || os.homedir() }
        );
        quota = normalized.quota;
        liveRefreshSucceeded = true;
        hostConnected = true;
      }

      const trajIds = Object.keys(trajectories);
      if (trajIds.length > 0) {
        const prioritizedIds = [...trajIds]
          .sort((a, b) => {
            if (preferredCid) {
              if (a === preferredCid) return -1;
              if (b === preferredCid) return 1;
            }
            const aRun = isRunningSummary(trajectories[a]) ? 1 : 0;
            const bRun = isRunningSummary(trajectories[b]) ? 1 : 0;
            if (bRun !== aRun) return bRun - aRun;
            const aMod = Date.parse(trajectories[a]?.lastModifiedTime ?? '') || 0;
            const bMod = Date.parse(trajectories[b]?.lastModifiedTime ?? '') || 0;
            return bMod - aMod;
          })
          .slice(0, MAX_LIVE_META_CASCADES);

        generatorMetadataByCascade = {};
        stepsByCascade = {};
        stepOffsetByCascade = {};

        await Promise.all(
          prioritizedIds.map(async (cid) => {
            const summary = trajectories[cid];
            const metaPromise = lsClient
              .getCascadeTrajectoryGeneratorMetadata(cid)
              .then((res) => {
                const entries = res.generatorMetadata ?? [];
                generatorMetadataByCascade[cid] = entries;
                for (const entry of entries) {
                  const provider = entry?.chatModel?.usage?.apiProvider;
                  if (typeof provider === 'string' && provider.trim()) {
                    apiProviders.add(provider.trim());
                  }
                }
              })
              .catch(() => {});

            // L-004: Call GetCascadeTrajectorySteps ONLY when status === CASCADE_RUN_STATUS_RUNNING
            const stepsPromise = isRunningSummary(summary)
              ? lsClient
                  .getCascadeTrajectorySteps(cid, summary?.stepCount ?? 0)
                  .then((res) => {
                    stepsByCascade[cid] = res.steps ?? [];
                    stepOffsetByCascade[cid] = Math.max(0, (summary?.stepCount ?? 0) - 4);
                  })
                  .catch(() => {})
              : Promise.resolve();

            await Promise.all([metaPromise, stepsPromise]);
          })
        );

        const topo = buildTopologyGraph({
          antigravityDataDir,
          trajectories,
          generatorMetadataByCascade,
          stepsByCascade,
          stepOffsetByCascade,
          modelCatalog,
          quotaBaselines: quotaCache?.cascadeBaselines,
          prevNodesByCascadeId: nodesByCascadeId,
          smartThresholds: config.smartThresholds,
          lsConnected: true,
          nowMs,
          enableSqliteFallback: false,
        });
        if (Object.keys(topo.nodesByCascadeId).length > 0) {
          nodesByCascadeId = topo.nodesByCascadeId;
        }
      }
    }
  }

  let staleAgeMs: number | null = null;
  let stale = false;
  if (!liveRefreshSucceeded) {
    staleAgeMs = Number.isFinite(busAgeMs) ? Math.max(0, busAgeMs) : null;
    stale =
      snapshot === null ||
      !snapshot.hostConnected ||
      staleAgeMs === null ||
      !Number.isFinite(staleAgeMs) ||
      staleAgeMs > STALE_THRESHOLD_MS;
  } else {
    staleAgeMs = 0;
    stale = false;
  }

  const conversationId =
    preferredCid ?? pickFallbackConversationId(snapshot, nodesByCascadeId);
  const { activeNode, treeNodes } = resolveTreeNodes(nodesByCascadeId, conversationId);
  const allNodes = Object.values(nodesByCascadeId);

  if (quota && quotaCache?.cascadeBaselines && treeNodes.length > 0) {
    let hasBaseline = false;
    let sum = 0;
    for (const node of treeNodes) {
      const b = quotaCache.cascadeBaselines[node.cascadeId];
      if (b) {
        hasBaseline = true;
        sum += Math.max(0, b.delta5hPct);
      }
    }
    if (hasBaseline) {
      quota = {
        ...quota,
        treeNetDelta5hPct: Math.round(sum * 1e8) / 1e8,
      };
    }
  }

  const runningApexCount = (treeNodes.length > 0 ? treeNodes : allNodes).filter(
    (n) =>
      n.phase !== 'IDLE' &&
      n.phase !== 'ERROR_OR_QUOTA' &&
      n.servedModel.tier === 'apex'
  ).length;
  const g5hPct = quota?.gemini5h?.remainingPct ?? null;
  const smartBannerActive =
    runningApexCount >= config.smartThresholds.heavyConcurrentAlertCount &&
    (g5hPct ?? 100) < config.smartThresholds.heavyQuotaThresholdPct;

  const smartGovernanceBanner: SmartGovernanceBanner | null = smartBannerActive
    ? {
        active: true,
        heavyConcurrentCount: runningApexCount,
        gemini5hRemainingPct: g5hPct,
        estimatedBurnPctPerMin: quota?.burnRate5hPctPerMin ?? null,
        message: `Smart Governance: ${runningApexCount} concurrent apex nodes active at ${g5hPct !== null ? g5hPct.toFixed(1) : '—'}% 5h quota.`,
      }
    : null;

  // L-035: Re-evaluate billing regime after generatorMetadata resolves so apiProvider hints apply
  const billingRegime =
    apiProviders.size > 0 || !quota?.billingRegime
      ? detectBillingRegime({
          quotaRaw: liveQuotaRaw,
          quotaBuckets: quota?.buckets ?? [],
          apiProviders: Array.from(apiProviders),
          env,
          homeDir: env.HOME?.trim() || os.homedir(),
        })
      : quota.billingRegime;
  if (quota && quota.billingRegime?.regime !== billingRegime.regime) {
    quota = { ...quota, billingRegime };
  }

  return {
    nowMs,
    generatedAt,
    hostConnected,
    stale,
    staleAgeMs,
    usedBusFastPath,
    liveRefreshSucceeded,
    conversationId,
    activeNode,
    treeNodes,
    allNodes,
    nodesByCascadeId,
    snapshot,
    quotaCache,
    trajectories,
    generatorMetadataByCascade,
    stepsByCascade,
    stepOffsetByCascade,
    modelCatalog,
    quota,
    billingRegime,
    smartGovernanceBanner,
    config,
    warnings,
  };
}

export function findBottleneckBucket(quota: QuotaSummaryView | null): QuotaBottleneckRef | null {
  if (!quota) {
    return null;
  }
  const candidates = [
    quota.gemini5h,
    quota.geminiWeekly,
    quota.thirdParty5h,
    quota.thirdPartyWeekly,
  ];
  let best: QuotaBottleneckRef | null = null;
  let bestWindowRank = Number.POSITIVE_INFINITY;
  let bestFamilyRank = Number.POSITIVE_INFINITY;

  for (const bucket of candidates) {
    if (!bucket || typeof bucket.remainingPct !== 'number' || !Number.isFinite(bucket.remainingPct)) {
      continue;
    }
    const windowRank = bucket.window === '5h' ? 0 : bucket.window === 'weekly' ? 1 : 2;
    const familyRank = /gemini/i.test(bucket.bucketId) ? 0 : 1;

    if (
      best === null ||
      bucket.remainingPct < best.remainingPct ||
      (bucket.remainingPct === best.remainingPct &&
        (windowRank < bestWindowRank ||
          (windowRank === bestWindowRank && familyRank < bestFamilyRank)))
    ) {
      best = {
        bucketId: bucket.bucketId,
        window: bucket.window,
        remainingPct: bucket.remainingPct,
        resetInLabel: bucket.resetInLabel,
      };
      bestWindowRank = windowRank;
      bestFamilyRank = familyRank;
    }
  }

  return best;
}

export function evaluateComputeBudget(params: {
  telemetry: LoadedMcpTelemetry;
  plannedSubagentCount?: number;
  taskKind?: 'exploration' | 'coding' | 'review' | 'general';
}): ComputeBudgetAdvice {
  const { telemetry, plannedSubagentCount, taskKind } = params;
  const billingRegimeView =
    telemetry.billingRegime ??
    telemetry.quota?.billingRegime ??
    detectBillingRegime({
      quotaBuckets: telemetry.quota?.buckets ?? [],
      env: {},
    });
  const billingRegime = billingRegimeView.regime;
  const isConsumer = billingRegime === 'consumer_metered';
  const showCountdowns = billingRegimeView.showConsumerCountdowns;

  const isAmountOnlyBucket = (b: QuotaSummaryView['gemini5h']): boolean =>
    Boolean(b && b.remainingAmount !== undefined);

  const g5h =
    isAmountOnlyBucket(telemetry.quota?.gemini5h ?? null)
      ? null
      : (telemetry.quota?.gemini5h?.remainingPct ?? null);
  const gWk =
    isAmountOnlyBucket(telemetry.quota?.geminiWeekly ?? null)
      ? null
      : (telemetry.quota?.geminiWeekly?.remainingPct ?? null);
  const p3_5h =
    isAmountOnlyBucket(telemetry.quota?.thirdParty5h ?? null)
      ? null
      : (telemetry.quota?.thirdParty5h?.remainingPct ?? null);
  const p3_wk =
    isAmountOnlyBucket(telemetry.quota?.thirdPartyWeekly ?? null)
      ? null
      : (telemetry.quota?.thirdPartyWeekly?.remainingPct ?? null);
  const resetInLabel = showCountdowns ? (telemetry.quota?.gemini5h?.resetInLabel ?? null) : null;
  const bottleneckBucket = showCountdowns ? findBottleneckBucket(telemetry.quota) : null;
  const activeIsClaude = telemetry.activeNode?.servedModel.family === 'claude';

  const scopeNodes = telemetry.treeNodes.length > 0 ? telemetry.treeNodes : telemetry.allNodes;
  const runningApexNodes = scopeNodes.filter(
    (n) =>
      n.phase !== 'IDLE' &&
      n.phase !== 'ERROR_OR_QUOTA' &&
      n.servedModel.tier === 'apex'
  ).length;

  const planned = plannedSubagentCount ?? 0;
  const projectedHeavyCount = runningApexNodes + planned;

  let recommendedSubagentModel: ComputeBudgetAdvice['recommendedSubagentModel'] = 'inherit';
  let recommendedDisplayModel: string | null = telemetry.activeNode?.servedModel.displayName ?? null;
  let crossFamilyFallbackSuggested = false;
  let reason = '';
  const warnings: string[] = [];

  if (billingRegime === 'byok_gemini_api') {
    if (taskKind === 'exploration' && planned >= 3) {
      recommendedSubagentModel = 'flash';
      recommendedDisplayModel = 'Gemini Helium (Medium)';
      reason =
        'BYOK Gemini API Key active (direct API billing, no automatic fallback to plan quota; third-party Claude unavailable); use flash (Gemini Helium (Medium)) to limit API spend during exploration fan-out.';
    } else {
      recommendedSubagentModel = 'inherit';
      recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
      reason =
        'BYOK Gemini API Key active: direct API billing with no automatic fallback to plan quota; third-party Claude models are unavailable.';
    }
    warnings.push(
      'BYOK Gemini API Key: billed directly to your API key with no automatic fallback to plan quota.'
    );
    warnings.push('Third-party Claude models are unavailable under BYOK Gemini API billing.');
  } else if (billingRegime === 'workspace_shared_team') {
    if (taskKind === 'exploration' && planned >= 3) {
      recommendedSubagentModel = 'flash';
      recommendedDisplayModel = 'Gemini Helium (Medium)';
      reason =
        'Workspace shared team quota active; use flash (Gemini Helium (Medium)) for exploration fan-out.';
    } else {
      recommendedSubagentModel = 'inherit';
      recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
      reason = 'Workspace shared team quota active; defaulting to inherit.';
    }
    warnings.push(
      'Workspace shared team quota active; billing is managed by your organization pool.'
    );
  } else if (billingRegime === 'workspace_or_gcp_payg') {
    if (taskKind === 'exploration' && planned >= 3) {
      recommendedSubagentModel = 'flash';
      recommendedDisplayModel = 'Gemini Helium (Medium)';
      reason =
        'PAYG / Vertex token billing active; use flash (Gemini Helium (Medium)) to reduce per-token cost during exploration fan-out.';
    } else {
      recommendedSubagentModel = 'inherit';
      recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
      reason = 'PAYG / Vertex token billing active; usage is billed per token.';
    }
    warnings.push(
      'PAYG / Vertex token billing active; usage is billed per token (Shadow USD is an estimate, not an invoice).'
    );
  } else if (billingRegime === 'count_metered_or_trial') {
    recommendedSubagentModel = 'inherit';
    recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
    if (g5h === null && billingRegimeView.label === 'Quota info unavailable') {
      reason = 'Live quota telemetry unavailable; defaulting to inherit.';
      warnings.push('Live quota telemetry unavailable; defaulting to inherit');
    } else {
      reason = `Count-metered or trial quota active (${billingRegimeView.label}); defaulting to inherit.`;
      warnings.push(
        `Count-metered or trial quota active (${billingRegimeView.label}); percentage depletion alerts omitted.`
      );
    }
  } else if ((g5h !== null && g5h < 15) || (gWk !== null && gWk < 10)) {
    recommendedSubagentModel = 'flash_lite';
    recommendedDisplayModel = 'Gemini Helium (Low)';
    if (g5h !== null && g5h < 15 && gWk !== null && gWk < 10) {
      reason = `CRITICAL: Gemini 5h quota is ${g5h.toFixed(1)}% (< 15%) and weekly quota is ${gWk.toFixed(1)}% (< 10%); downgrade subagents to flash_lite (Gemini Helium (Low)).`;
    } else if (g5h !== null && g5h < 15) {
      reason = `CRITICAL: Gemini 5h quota is ${g5h.toFixed(1)}% (< 15%); downgrade subagents to flash_lite (Gemini Helium (Low)).`;
    } else {
      reason = `CRITICAL: Gemini weekly quota is ${(gWk ?? 0).toFixed(1)}% (< 10%); downgrade subagents to flash_lite (Gemini Helium (Low)).`;
    }
  } else if (
    (g5h !== null && g5h < 25) ||
    (gWk !== null && gWk < 20) ||
    (runningApexNodes >= 3 && (g5h ?? 100) < 40)
  ) {
    recommendedSubagentModel = 'flash';
    recommendedDisplayModel = 'Gemini Helium (Medium)';
    if (g5h !== null && g5h < 25) {
      reason = `Gemini 5h quota is ${g5h.toFixed(1)}% (< 25%); downgrade non-critical subagents to flash (Gemini Helium (Medium)).`;
    } else if (gWk !== null && gWk < 20) {
      reason = `Gemini weekly quota is ${gWk.toFixed(1)}% (< 20%); downgrade non-critical subagents to flash (Gemini Helium (Medium)).`;
    } else {
      reason = `Smart Governance: ${runningApexNodes} concurrent apex nodes running with Gemini 5h quota at ${(g5h ?? 0).toFixed(1)}% (< 40%); use flash (Gemini Helium (Medium)) for subagents.`;
    }
  } else if (taskKind === 'exploration' && ((g5h !== null && g5h < 50) || planned >= 3)) {
    recommendedSubagentModel = 'flash';
    recommendedDisplayModel = 'Gemini Helium (Medium)';
    reason =
      g5h !== null && g5h < 50
        ? `Exploration task under moderate Gemini 5h quota (${g5h.toFixed(1)}% < 50%); use flash (Gemini Helium (Medium)) for fast low-cost retrieval.`
        : `Exploration fan-out (${planned} planned >= 3); use flash (Gemini Helium (Medium)) for fast low-cost retrieval.`;
  } else if (
    (planned >= 4 && (g5h ?? 100) < 55) ||
    (projectedHeavyCount >= 5 && (g5h ?? 100) < 50)
  ) {
    recommendedSubagentModel = 'flash';
    recommendedDisplayModel = 'Gemini Helium (Medium)';
    reason = `Heavy subagent fan-out (${planned} planned, ${runningApexNodes} active apex) with Gemini 5h quota at ${g5h !== null ? g5h.toFixed(1) : 'unknown'}%; use flash (Gemini Helium (Medium)).`;
  } else if (
    activeIsClaude &&
    ((p3_5h !== null && p3_5h < 20) || (p3_wk !== null && p3_wk < 15)) &&
    (g5h ?? 0) >= 40
  ) {
    recommendedSubagentModel = 'flash';
    recommendedDisplayModel = 'Gemini Helium (High)';
    crossFamilyFallbackSuggested = true;
    const low3pDetail =
      p3_5h !== null && p3_5h < 20
        ? `${telemetry.quota?.thirdParty5h?.bucketId || '3p-5h'} ${p3_5h.toFixed(1)}% (< 20%)`
        : `${telemetry.quota?.thirdPartyWeekly?.bucketId || '3p-weekly'} ${(p3_wk ?? 0).toFixed(1)}% (< 15%)`;
    reason = `Active Claude model with low third-party quota (${low3pDetail}) while Gemini 5h is ${(g5h ?? 0).toFixed(1)}% (>= 40%); suggest cross-family fallback to Gemini Helium (High).`;
  } else if (g5h !== null && g5h >= 25 && g5h < 45) {
    recommendedSubagentModel = 'pro';
    recommendedDisplayModel = 'Gemini Helium (High)';
    reason = `Gemini 5h quota is ${g5h.toFixed(1)}% (25%..45%); use pro (Gemini Helium (High)) for balanced cost and capability.`;
  } else if (g5h === null) {
    recommendedSubagentModel = 'inherit';
    recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
    reason = 'Live quota telemetry unavailable; defaulting to inherit.';
  } else {
    recommendedSubagentModel = 'inherit';
    recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
    reason = `Gemini 5h quota is healthy (${g5h.toFixed(1)}% >= 45%); safe to inherit active model.`;
  }

  const contextWindowPct = telemetry.activeNode
    ? Math.round(telemetry.activeNode.contextWindow.pct * 10) / 10
    : null;

  if (isConsumer) {
    if (g5h === null) {
      warnings.push('Live quota telemetry unavailable; defaulting to inherit');
    } else if (g5h < 15) {
      warnings.push(
        `CRITICAL: Gemini 5h quota critically low (${g5h.toFixed(1)}% < 15%); downgrade subagents to flash_lite.`
      );
    } else if (g5h < 20) {
      warnings.push(`CRITICAL: Gemini 5h quota critically low (${g5h.toFixed(1)}% < 20%).`);
    } else if (g5h < 25) {
      warnings.push(`Low Gemini 5h quota (${g5h.toFixed(1)}% < 25%); preserve budget with flash.`);
    }

    if (gWk !== null) {
      if (gWk < 10) {
        warnings.push(
          `CRITICAL: Gemini weekly quota critically low (${gWk.toFixed(1)}% < 10%); downgrade subagents to flash_lite.`
        );
      } else if (gWk < 20) {
        warnings.push(
          `Low Gemini weekly quota (${gWk.toFixed(1)}% < 20%); preserve budget with flash.`
        );
      }
    }

    if (p3_5h !== null && p3_5h < 20) {
      const bucketId = telemetry.quota?.thirdParty5h?.bucketId || '3p-5h';
      warnings.push(`Low third-party quota (${bucketId}: ${p3_5h.toFixed(1)}% < 20%).`);
    }
    if (p3_wk !== null && p3_wk < 15) {
      const bucketId = telemetry.quota?.thirdPartyWeekly?.bucketId || '3p-weekly';
      warnings.push(`Low third-party quota (${bucketId}: ${p3_wk.toFixed(1)}% < 15%).`);
    }
  }

  const activeRespModel = telemetry.activeNode?.servedModel.responseModel ?? '';
  const activeDepInfo = resolveModelDeprecationInfo(activeRespModel);
  if (activeDepInfo) {
    warnings.push(
      `DEPRECATED MODEL: ${activeRespModel} sunset ${activeDepInfo.sunsetDate}; redirects to ${activeDepInfo.redirectTo} billing.`
    );
  }

  if (contextWindowPct !== null) {
    if (contextWindowPct > 85) {
      warnings.push(
        `Context window critical (${contextWindowPct.toFixed(1)}% > 85%); recommend /compact before spawning subagents.`
      );
    } else if (contextWindowPct > 70) {
      warnings.push(`Context window elevated (${contextWindowPct.toFixed(1)}% > 70%).`);
    }
  }

  if (!telemetry.hostConnected) {
    warnings.push('Host telemetry disconnected; using cached/offline state.');
  } else if (telemetry.stale) {
    warnings.push('Telemetry snapshot is stale (> 30s).');
  }

  return {
    generatedAt: telemetry.generatedAt,
    conversationId: telemetry.conversationId,
    billingRegime,
    activeModel: telemetry.activeNode
      ? {
          displayName: telemetry.activeNode.servedModel.displayName,
          responseModel:
            telemetry.activeNode.servedModel.responseModel ||
            telemetry.activeNode.servedModel.modelEnum,
          tier: telemetry.activeNode.servedModel.tier,
        }
      : null,
    contextWindowPct,
    quota: {
      gemini5hRemainingPct: showCountdowns ? g5h : null,
      geminiWeeklyRemainingPct: showCountdowns ? gWk : null,
      thirdParty5hRemainingPct: showCountdowns ? p3_5h : null,
      thirdPartyWeeklyRemainingPct: showCountdowns ? p3_wk : null,
      resetInLabel,
    },
    bottleneckBucket,
    crossFamilyFallbackSuggested,
    recommendedSubagentModel,
    recommendedDisplayModel,
    reason,
    warnings,
  };
}

function buildStatusCardSummary(telemetry: LoadedMcpTelemetry): string {
  const active = telemetry.activeNode;
  const regime = telemetry.billingRegime ?? telemetry.quota?.billingRegime;
  const g5h = telemetry.quota?.gemini5h;
  const quotaStr =
    regime && !regime.showConsumerCountdowns
      ? regime.label
      : g5h
        ? `Gemini 5h ${formatPct(g5h.remainingPct, 1)} (${g5h.resetInLabel})`
        : 'Gemini 5h —';

  if (!active) {
    const statusLabel = telemetry.hostConnected ? 'No active cascade' : 'Offline';
    return `Model Pulse · ${statusLabel} · ${quotaStr}`;
  }

  const activeSubagents = telemetry.treeNodes.filter(
    (n) =>
      n.cascadeId !== active.cascadeId &&
      n.phase !== 'IDLE' &&
      n.phase !== 'ERROR_OR_QUOTA'
  ).length;
  const phaseStr =
    active.phase === 'IDLE'
      ? 'IDLE'
      : `${active.phase} ${formatDurationCompact(active.phaseElapsedMs)}`;
  const modelPart = active.servedModel.responseModel
    ? `${active.servedModel.displayName} [${active.servedModel.responseModel}]`
    : active.servedModel.displayName;

  return [
    modelPart,
    phaseStr,
    `${activeSubagents} active subagent${activeSubagents === 1 ? '' : 's'}`,
    `CTX ${formatPct(active.contextWindow.pct, 1)}`,
    `Cache ${formatPct(active.cacheHitPct, 1)}`,
    quotaStr,
  ].join(' · ');
}

const ALLOWED_PREF_KEYS = new Set([
  'inlineStampMode',
  'hudSortMode',
  'timelineScope',
  'smartThresholds',
]);

const ALLOWED_APP_CONFIG_KEYS = new Set([
  'inlineStampMode',
  'hudSortMode',
  'timelineScope',
  'stampOnOrchestratorHandoff',
  'preview2027CachePricing',
  'smartThresholds',
]);

const ALLOWED_POLL_KEYS = new Set(['view', 'conversationId', 'scope', 'etag']);

function resolveClientSupportsUi(context: McpServerContext): boolean {
  if (context.clientSupportsUi !== undefined) {
    return context.clientSupportsUi;
  }
  return sessionUiSupportMap.get(context) ?? false;
}

function createEmptyQuotaSummary(
  fetchedAt: string,
  billingRegime?: BillingRegimeView
): QuotaSummaryView {
  return {
    fetchedAt,
    buckets: [],
    gemini5h: null,
    geminiWeekly: null,
    thirdParty5h: null,
    thirdPartyWeekly: null,
    treeNetDelta5hPct: null,
    burnRate5hPctPerMin: null,
    ...(billingRegime ? { billingRegime } : {}),
  };
}

function stripVolatileFleetFields(
  fleet: Omit<FleetSnapshotResponse, 'etag' | 'generatedAt' | 'unchanged'>
) {
  return {
    hostConnected: fleet.hostConnected,
    activeHeadline: fleet.activeHeadline,
    projects: fleet.projects.map((project) => ({
      ...project,
      trees: project.trees.map((tree) => {
        const { elapsedMs: _ignoredElapsed, nodes, ...restTree } = tree;
        return {
          ...restTree,
          nodes: nodes.map((node) => {
            const { phaseElapsedMs: _ignoredNodeElapsed, ...restNode } = node;
            return restNode;
          }),
        };
      }),
    })),
    topQuotaBurners: fleet.topQuotaBurners,
    ...(fleet.topCostBurners !== undefined ? { topCostBurners: fleet.topCostBurners } : {}),
    ...(fleet.finOpsSummary !== undefined ? { finOpsSummary: fleet.finOpsSummary } : {}),
    quota: stripQuotaVolatileFields(fleet.quota),
  };
}

function getNodesMap(telemetry: LoadedMcpTelemetry): Record<string, CascadeNodeView> {
  if (telemetry.nodesByCascadeId) {
    return telemetry.nodesByCascadeId;
  }
  const map: Record<string, CascadeNodeView> = {};
  for (const node of telemetry.allNodes) {
    map[node.cascadeId] = node;
  }
  return map;
}

function buildHudSnapshotFromTelemetry(
  telemetry: LoadedMcpTelemetry,
  clientEtag?: string | null
): HudSnapshotResponse | UnchangedEtagResponse {
  const rootCascadeId =
    telemetry.activeNode?.rootCascadeId ?? telemetry.conversationId ?? null;
  const breadcrumb = buildBreadcrumb(
    rootCascadeId,
    telemetry.conversationId,
    getNodesMap(telemetry)
  );
  const quota =
    telemetry.quota ??
    createEmptyQuotaSummary(telemetry.generatedAt, telemetry.billingRegime);
  const smartGovernanceBanner = evaluateSmartGovernanceBanner(
    telemetry.treeNodes,
    quota.gemini5h?.remainingPct ?? null,
    quota.burnRate5hPctPerMin,
    telemetry.config
  );
  const semanticInput = {
    hostConnected: telemetry.hostConnected,
    activeConversationId: telemetry.conversationId,
    rootCascadeId,
    breadcrumb,
    activeNode: telemetry.activeNode,
    treeNodes: telemetry.treeNodes,
    smartGovernanceBanner,
    quota,
    config: telemetry.config,
    warnings: [...telemetry.warnings],
  };
  const etag = computeHudSemanticEtag(semanticInput);
  if (isEtagMatch(clientEtag, etag)) {
    return makeUnchangedResponse(etag);
  }
  return {
    etag,
    generatedAt: telemetry.generatedAt,
    ...semanticInput,
  };
}

function buildTimelineSnapshotFromTelemetry(
  telemetry: LoadedMcpTelemetry,
  scope?: 'conversation' | 'tree',
  clientEtag?: string | null
): TimelineSnapshotResponse | UnchangedEtagResponse {
  const resolvedScope: 'conversation' | 'tree' = scope ?? telemetry.config.timelineScope;
  const result = buildTimelineTurns({
    activeConversationId: telemetry.conversationId ?? '',
    scope: resolvedScope,
    nodesByCascadeId: getNodesMap(telemetry),
    generatorMetadataByCascade: telemetry.generatorMetadataByCascade ?? {},
    modelCatalog: telemetry.modelCatalog ?? buildModelCatalog(null),
    stepsByCascade: telemetry.stepsByCascade ?? {},
    stepOffsetByCascade: telemetry.stepOffsetByCascade ?? {},
    preview2027CachePricing: telemetry.config.preview2027CachePricing,
    pricingOverrides: telemetry.config.pricingOverrides,
    cachePolicy: telemetry.config.preview2027CachePricing ? '2027-01-12' : 'auto',
  });
  const semanticPayload: Omit<TimelineSnapshotResponse, 'etag' | 'generatedAt' | 'unchanged'> = {
    rootCascadeId: result.rootCascadeId,
    scope: result.scope,
    turns: result.turns,
    ...(result.orchestratorSplit ? { orchestratorSplit: result.orchestratorSplit } : {}),
  };
  const etag = computeDeterministicEtag(semanticPayload);
  if (isEtagMatch(clientEtag, etag)) {
    return makeUnchangedResponse(etag);
  }
  return {
    etag,
    generatedAt: telemetry.generatedAt,
    ...semanticPayload,
  };
}

function buildFleetSnapshotFromTelemetry(
  telemetry: LoadedMcpTelemetry,
  clientEtag?: string | null
): FleetSnapshotResponse | UnchangedEtagResponse {
  const quota =
    telemetry.quota ??
    createEmptyQuotaSummary(telemetry.generatedAt, telemetry.billingRegime);
  let fleet: FleetSnapshotResponse;
  if (!telemetry.liveRefreshSucceeded && telemetry.snapshot?.fleet) {
    const rawFleet = telemetry.snapshot.fleet;
    const fleetQuota =
      telemetry.billingRegime &&
      rawFleet.quota?.billingRegime?.regime !== telemetry.billingRegime.regime
        ? { ...rawFleet.quota, billingRegime: telemetry.billingRegime }
        : rawFleet.quota;
    const semanticFleet: Omit<FleetSnapshotResponse, 'etag' | 'generatedAt' | 'unchanged'> = {
      hostConnected: telemetry.hostConnected,
      activeHeadline: rawFleet.activeHeadline,
      projects: rawFleet.projects,
      topQuotaBurners: rawFleet.topQuotaBurners,
      ...(rawFleet.topCostBurners !== undefined ? { topCostBurners: rawFleet.topCostBurners } : {}),
      ...(rawFleet.finOpsSummary !== undefined ? { finOpsSummary: rawFleet.finOpsSummary } : {}),
      quota: fleetQuota,
    };
    const etag = computeDeterministicEtag(stripVolatileFleetFields(semanticFleet));
    fleet = {
      etag,
      generatedAt: telemetry.generatedAt,
      ...semanticFleet,
    };
  } else {
    const built = buildFleetSnapshot({
      nowMs: telemetry.nowMs,
      hostConnected: telemetry.hostConnected,
      trajectories: telemetry.trajectories ?? {},
      nodesByCascadeId: getNodesMap(telemetry),
      quota,
      cascadeBaselines: telemetry.quotaCache?.cascadeBaselines ?? {},
      generatorMetadataByCascade: telemetry.generatorMetadataByCascade ?? {},
      modelCatalog: telemetry.modelCatalog ?? buildModelCatalog(null),
      preview2027CachePricing: telemetry.config.preview2027CachePricing,
      pricingOverrides: telemetry.config.pricingOverrides,
      cachePolicy: telemetry.config.preview2027CachePricing ? '2027-01-12' : 'auto',
    });
    const { generatedAt: _ignoredGen, unchanged: _ignoredUnch, ...semantic } = built;
    const etag = computeDeterministicEtag(stripVolatileFleetFields(semantic));
    fleet = {
      etag,
      generatedAt: telemetry.generatedAt,
      ...semantic,
    };
  }

  if (isEtagMatch(clientEtag, fleet.etag)) {
    return makeUnchangedResponse(fleet.etag);
  }
  return fleet;
}

function getTreeOldestTimestampMs(nodes: CascadeNodeView[]): number {
  let maxMs = 0;
  for (const node of nodes) {
    const ms = Date.parse(node.lastModifiedTime);
    if (Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms;
    }
  }
  return maxMs;
}

function serializedBytes(payload: unknown): number {
  return Buffer.byteLength(JSON.stringify(payload), 'utf8');
}

function truncateCardPayload(
  payload: McpAppCardPayload,
  maxBytes: number
): McpAppCardPayload {
  if (serializedBytes(payload) <= maxBytes) {
    return payload;
  }
  const activeId = payload.activeNode?.cascadeId ?? null;
  const remaining = [...payload.treeNodes];
  let candidate: McpAppCardPayload = { ...payload, treeNodes: remaining };
  while (remaining.length > 0 && serializedBytes(candidate) > maxBytes) {
    let dropIdx = remaining.length - 1;
    while (dropIdx >= 0 && remaining[dropIdx].cascadeId === activeId) {
      dropIdx -= 1;
    }
    if (dropIdx < 0) {
      break;
    }
    remaining.splice(dropIdx, 1);
    candidate = { ...payload, treeNodes: remaining };
  }
  if (serializedBytes(candidate) > maxBytes && candidate.treeNodes.length > 0) {
    candidate = { ...candidate, treeNodes: [] };
  }
  return candidate;
}

function truncateCockpitPayload(
  payload: McpAppCockpitPayload,
  maxBytes: number
): McpAppCockpitPayload {
  if (serializedBytes(payload) <= maxBytes) {
    return payload;
  }

  let truncated = false;
  const nextHud = payload.hud
    ? { ...payload.hud, treeNodes: [...payload.hud.treeNodes] }
    : null;
  const nextFleet = payload.fleet
    ? {
        ...payload.fleet,
        projects: payload.fleet.projects.map((p) => ({
          ...p,
          trees: [...p.trees],
        })),
        topQuotaBurners: [...payload.fleet.topQuotaBurners],
        ...(payload.fleet.topCostBurners
          ? { topCostBurners: [...payload.fleet.topCostBurners] }
          : {}),
      }
    : null;

  let candidate: McpAppCockpitPayload = {
    ...payload,
    hud: nextHud,
    fleet: nextFleet,
  };

  const markTruncated = () => {
    if (!truncated) {
      truncated = true;
      candidate = { ...candidate, truncated: true };
    }
  };

  // Phase 1: Drop oldest idle trees from fleet.projects first
  if (nextFleet) {
    const idleRefs: Array<{ projectKey: string; rootCascadeId: string; lastModMs: number; elapsedMs: number }> = [];
    for (const project of nextFleet.projects) {
      for (const tree of project.trees) {
        if (tree.rootPhase === 'IDLE') {
          idleRefs.push({
            projectKey: project.projectKey,
            rootCascadeId: tree.rootCascadeId,
            lastModMs: getTreeOldestTimestampMs(tree.nodes),
            elapsedMs: tree.elapsedMs,
          });
        }
      }
    }
    idleRefs.sort((a, b) => {
      if (a.lastModMs !== b.lastModMs) return a.lastModMs - b.lastModMs;
      if (b.elapsedMs !== a.elapsedMs) return b.elapsedMs - a.elapsedMs;
      return a.rootCascadeId < b.rootCascadeId ? -1 : a.rootCascadeId > b.rootCascadeId ? 1 : 0;
    });

    for (const ref of idleRefs) {
      if (serializedBytes(candidate) <= maxBytes) break;
      const projIdx = nextFleet.projects.findIndex((p) => p.projectKey === ref.projectKey);
      if (projIdx === -1) continue;
      const proj = nextFleet.projects[projIdx];
      const treeIdx = proj.trees.findIndex((t) => t.rootCascadeId === ref.rootCascadeId);
      if (treeIdx === -1) continue;
      proj.trees.splice(treeIdx, 1);
      if (proj.trees.length === 0) {
        nextFleet.projects.splice(projIdx, 1);
      }
      markTruncated();
    }
  }

  // Phase 2: If still oversized, trim non-active hud.treeNodes and fleet nodes/trees
  if (nextHud && serializedBytes(candidate) > maxBytes) {
    const activeId = nextHud.activeNode?.cascadeId ?? nextHud.activeConversationId;
    while (nextHud.treeNodes.length > 0 && serializedBytes(candidate) > maxBytes) {
      let dropIdx = nextHud.treeNodes.length - 1;
      while (dropIdx >= 0 && nextHud.treeNodes[dropIdx].cascadeId === activeId) {
        dropIdx -= 1;
      }
      if (dropIdx < 0) break;
      nextHud.treeNodes.splice(dropIdx, 1);
      markTruncated();
    }
  }

  if (nextFleet && serializedBytes(candidate) > maxBytes) {
    while (nextFleet.projects.length > 0 && serializedBytes(candidate) > maxBytes) {
      const lastProj = nextFleet.projects[nextFleet.projects.length - 1];
      if (lastProj.trees.length > 0) {
        lastProj.trees.pop();
        markTruncated();
      }
      if (lastProj.trees.length === 0) {
        nextFleet.projects.pop();
      }
    }
  }

  if (nextFleet && serializedBytes(candidate) > maxBytes) {
    nextFleet.topQuotaBurners = [];
    if (nextFleet.topCostBurners) {
      nextFleet.topCostBurners = [];
    }
    markTruncated();
  }

  return candidate;
}

async function handlePulseStatusCard(
  args: Record<string, unknown>,
  meta: Record<string, unknown> | undefined,
  context: McpServerContext
): Promise<McpToolCallResult> {
  const { uuid: explicitCid } = parseExplicitUuidArg(args);

  let theme: CardThemeMode = 'auto';
  if (Object.hasOwn(args, 'theme') && args.theme !== undefined) {
    if (args.theme !== 'auto' && args.theme !== 'light' && args.theme !== 'dark') {
      return makeToolError('Invalid theme: expected auto | light | dark');
    }
    theme = args.theme;
  }

  let includeTree = true;
  if (Object.hasOwn(args, 'includeTree') && args.includeTree !== undefined) {
    if (typeof args.includeTree !== 'boolean') {
      return makeToolError('Invalid includeTree: expected boolean');
    }
    includeTree = args.includeTree;
  }

  const telemetry = await loadMcpTelemetry({
    explicitConversationId: explicitCid,
    metaConversationId: meta?.['antigravity.google/conversation_id'],
    context,
  });

  const cardWarnings = [...telemetry.warnings];
  if (!telemetry.hostConnected) {
    cardWarnings.push('Host telemetry disconnected; showing cached/offline state.');
  } else if (telemetry.stale) {
    cardWarnings.push('Telemetry snapshot is stale (> 30s).');
  }

  const summary = buildStatusCardSummary(telemetry);

  if (resolveClientSupportsUi(context)) {
    const rawCardPayload: McpAppCardPayload = {
      kind: 'pulse_status_card',
      generatedAt: telemetry.generatedAt,
      hostConnected: telemetry.hostConnected,
      stale: telemetry.stale,
      staleAgeMs: telemetry.staleAgeMs,
      conversationId: telemetry.conversationId,
      theme,
      includeTree,
      activeNode: telemetry.activeNode,
      treeNodes: includeTree ? telemetry.treeNodes : [],
      quota: telemetry.quota,
      smartGovernanceBanner: telemetry.smartGovernanceBanner,
      summary,
      sidecarPill: SIDECAR_PILL_MARKDOWN,
      warnings: cardWarnings,
    };
    const cardPayload = truncateCardPayload(rawCardPayload, INIT_PAYLOAD_SAFE_MAX_BYTES);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              ok: true,
              conversationId: telemetry.conversationId,
              sidecarPill: SIDECAR_PILL_MARKDOWN,
              summary,
              hostConnected: telemetry.hostConnected,
              stale: telemetry.stale,
              nodeCount: cardPayload.treeNodes.length,
            },
            null,
            2
          ),
        },
      ],
      structuredContent: cardPayload,
    };
  }

  const persisted = writeStatusCardFile(
    {
      conversationId: telemetry.conversationId,
      generatedAt: telemetry.generatedAt,
      hostConnected: telemetry.hostConnected,
      stale: telemetry.stale,
      staleAgeMs: telemetry.staleAgeMs,
      activeNode: telemetry.activeNode,
      treeNodes: telemetry.treeNodes,
      quota: telemetry.quota,
      smartGovernanceBanner: telemetry.smartGovernanceBanner,
      warnings: cardWarnings,
      theme,
      includeTree,
    },
    {
      stateDir: context.stateDir,
      timestampMs: telemetry.nowMs,
    }
  );

  return makeToolSuccess({
    ok: true,
    conversationId: telemetry.conversationId,
    outputPath: persisted.outputPath,
    fileUri: persisted.fileUri,
    embedTag: `<agent-embed src="${persisted.fileUri}"></agent-embed>`,
    sidecarPill: SIDECAR_PILL_MARKDOWN,
    summary,
    hostConnected: telemetry.hostConnected,
    stale: telemetry.stale,
    nodeCount: telemetry.treeNodes.length,
  });
}

async function handlePulseOpenCockpit(
  args: Record<string, unknown>,
  meta: Record<string, unknown> | undefined,
  context: McpServerContext
): Promise<McpToolCallResult> {
  const { uuid: explicitCid } = parseExplicitUuidArg(args);

  let initialView: 'hud' | 'fleet' = 'hud';
  if (Object.hasOwn(args, 'view') && args.view !== undefined) {
    if (args.view !== 'hud' && args.view !== 'fleet') {
      return makeToolError('Invalid view: expected hud | fleet');
    }
    initialView = args.view;
  }

  let theme: CardThemeMode = 'auto';
  if (Object.hasOwn(args, 'theme') && args.theme !== undefined) {
    if (args.theme !== 'auto' && args.theme !== 'light' && args.theme !== 'dark') {
      return makeToolError('Invalid theme: expected auto | light | dark');
    }
    theme = args.theme;
  }

  const telemetry = await loadMcpTelemetry({
    explicitConversationId: explicitCid,
    metaConversationId: meta?.['antigravity.google/conversation_id'],
    context,
  });

  const hud = buildHudSnapshotFromTelemetry(telemetry) as HudSnapshotResponse;
  const fleet = buildFleetSnapshotFromTelemetry(telemetry) as FleetSnapshotResponse;
  const rawPayload: McpAppCockpitPayload = {
    kind: 'pulse_open_cockpit',
    initialView,
    theme,
    hud,
    fleet,
    sidecarPill: SIDECAR_PILL_MARKDOWN,
  };
  const payload = truncateCockpitPayload(rawPayload, INIT_PAYLOAD_SAFE_MAX_BYTES);

  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          {
            ok: true,
            initialView,
            sidecarPill: SIDECAR_PILL_MARKDOWN,
            truncated: Boolean(payload.truncated),
            summary: buildStatusCardSummary(telemetry),
          },
          null,
          2
        ),
      },
    ],
    structuredContent: payload,
  };
}

async function handlePulseAppPollSnapshot(
  args: Record<string, unknown>,
  meta: Record<string, unknown> | undefined,
  context: McpServerContext
): Promise<McpToolCallResult> {
  for (const key of Object.getOwnPropertyNames(args)) {
    if (!ALLOWED_POLL_KEYS.has(key)) {
      return makeToolError(`Unknown poll parameter: ${key}`);
    }
  }

  const view = args.view;
  if (view !== 'hud' && view !== 'timeline' && view !== 'fleet') {
    return makeToolError('Invalid view: expected hud | timeline | fleet');
  }

  const { uuid: explicitCid } = parseExplicitUuidArg(args);

  let scope: 'conversation' | 'tree' | undefined;
  if (Object.hasOwn(args, 'scope') && args.scope !== undefined) {
    if (args.scope !== 'conversation' && args.scope !== 'tree') {
      return makeToolError('Invalid scope: expected conversation | tree');
    }
    scope = args.scope;
  }

  let clientEtag: string | null | undefined;
  if (Object.hasOwn(args, 'etag') && args.etag !== undefined) {
    if (args.etag !== null && typeof args.etag !== 'string') {
      return makeToolError('Invalid etag: expected string or null');
    }
    clientEtag = args.etag;
  }

  const telemetry = await loadMcpTelemetry({
    explicitConversationId: explicitCid,
    metaConversationId: meta?.['antigravity.google/conversation_id'],
    context,
  });

  let result:
    | HudSnapshotResponse
    | TimelineSnapshotResponse
    | FleetSnapshotResponse
    | UnchangedEtagResponse;
  if (view === 'hud') {
    result = buildHudSnapshotFromTelemetry(telemetry, clientEtag);
  } else if (view === 'timeline') {
    result = buildTimelineSnapshotFromTelemetry(telemetry, scope, clientEtag);
  } else {
    result = buildFleetSnapshotFromTelemetry(telemetry, clientEtag);
  }

  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(result),
      },
    ],
    structuredContent: result,
  };
}

function handlePulseAppSetConfig(
  args: Record<string, unknown>,
  context: McpServerContext
): McpToolCallResult {
  const keys = Object.getOwnPropertyNames(args);
  if (keys.length === 0) {
    return makeToolError('At least one config setting must be provided');
  }
  for (const key of keys) {
    if (!ALLOWED_APP_CONFIG_KEYS.has(key)) {
      return makeToolError(`Unknown or disallowed app config field: ${key}`);
    }
  }

  const validated = validateConfigPatch(args);
  const hasEffectiveSetting =
    validated.inlineStampMode !== undefined ||
    validated.hudSortMode !== undefined ||
    validated.timelineScope !== undefined ||
    validated.stampOnOrchestratorHandoff !== undefined ||
    validated.preview2027CachePricing !== undefined ||
    (validated.smartThresholds !== undefined && Object.keys(validated.smartThresholds).length > 0);

  if (!hasEffectiveSetting) {
    return makeToolError('At least one recognized config setting must be provided');
  }

  const config = updateConfigPartial(validated, context.stateDir);
  const payload = {
    ok: true,
    config,
    sidecarPill: SIDECAR_PILL_MARKDOWN,
  };
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent: payload,
  };
}

async function handlePulseGetComputeBudget(
  args: Record<string, unknown>,
  meta: Record<string, unknown> | undefined,
  context: McpServerContext
): Promise<McpToolCallResult> {
  const { uuid: explicitCid } = parseExplicitUuidArg(args);

  let plannedSubagentCount: number | undefined;
  if (Object.hasOwn(args, 'plannedSubagentCount') && args.plannedSubagentCount !== undefined) {
    if (
      typeof args.plannedSubagentCount !== 'number' ||
      !Number.isInteger(args.plannedSubagentCount) ||
      args.plannedSubagentCount < 0
    ) {
      return makeToolError('Invalid plannedSubagentCount: expected non-negative integer');
    }
    plannedSubagentCount = args.plannedSubagentCount;
  }

  let taskKind: 'exploration' | 'coding' | 'review' | 'general' | undefined;
  if (Object.hasOwn(args, 'taskKind') && args.taskKind !== undefined) {
    if (
      args.taskKind !== 'exploration' &&
      args.taskKind !== 'coding' &&
      args.taskKind !== 'review' &&
      args.taskKind !== 'general'
    ) {
      return makeToolError('Invalid taskKind: expected exploration | coding | review | general');
    }
    taskKind = args.taskKind;
  }

  const telemetry = await loadMcpTelemetry({
    explicitConversationId: explicitCid,
    metaConversationId: meta?.['antigravity.google/conversation_id'],
    context,
  });

  const advice = evaluateComputeBudget({
    telemetry,
    plannedSubagentCount,
    taskKind,
  });

  return makeToolSuccess(advice);
}

function handlePulseSetPreference(
  args: Record<string, unknown>,
  context: McpServerContext
): McpToolCallResult {
  const keys = Object.getOwnPropertyNames(args);
  if (keys.length === 0) {
    return makeToolError('At least one preference setting must be provided');
  }
  for (const key of keys) {
    if (!ALLOWED_PREF_KEYS.has(key)) {
      return makeToolError(`Unknown preference field: ${key}`);
    }
  }

  const validated = validateConfigPatch(args);
  const hasEffectiveSetting =
    validated.inlineStampMode !== undefined ||
    validated.hudSortMode !== undefined ||
    validated.timelineScope !== undefined ||
    (validated.smartThresholds !== undefined && Object.keys(validated.smartThresholds).length > 0);

  if (!hasEffectiveSetting) {
    return makeToolError('At least one recognized preference field must be provided');
  }

  const config = updateConfigPartial(validated, context.stateDir);
  return makeToolSuccess({
    ok: true,
    config,
    sidecarPill: SIDECAR_PILL_MARKDOWN,
  });
}

export async function dispatchToolCall(
  name: string,
  rawArgs: unknown,
  meta: Record<string, unknown> | undefined,
  context: McpServerContext = {}
): Promise<McpToolCallResult> {
  try {
    if (rawArgs !== undefined && rawArgs !== null && !isPlainRecord(rawArgs)) {
      return makeToolError('Tool arguments must be a JSON object');
    }
    const args = isPlainRecord(rawArgs) ? rawArgs : {};

    switch (name) {
      case 'pulse_status_card':
        return await handlePulseStatusCard(args, meta, context);
      case 'pulse_open_cockpit':
        return await handlePulseOpenCockpit(args, meta, context);
      case 'pulse_get_compute_budget':
        return await handlePulseGetComputeBudget(args, meta, context);
      case 'pulse_set_preference':
        return handlePulseSetPreference(args, context);
      case 'pulse_app_poll_snapshot':
        return await handlePulseAppPollSnapshot(args, meta, context);
      case 'pulse_app_set_config':
        return handlePulseAppSetConfig(args, context);
      default:
        return makeToolError(`Unknown tool: ${name}`);
    }
  } catch (err) {
    if (err instanceof ConfigValidationError || err instanceof RangeError) {
      return makeToolError(err.message);
    }
    return makeToolError(err instanceof Error ? err.message : String(err));
  }
}

export async function handleJsonRpcMessage(
  parsed: unknown,
  context: McpServerContext = {}
): Promise<JsonRpcResponse | null> {
  if (!isPlainRecord(parsed)) {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  const rawId = Object.hasOwn(parsed, 'id') ? parsed.id : undefined;
  const responseId: string | number | null =
    typeof rawId === 'string' || typeof rawId === 'number' || rawId === null ? rawId : null;
  const hasId = rawId !== undefined && rawId !== null;

  if (parsed.jsonrpc !== undefined && parsed.jsonrpc !== '2.0') {
    return {
      jsonrpc: '2.0',
      id: responseId,
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  if (typeof parsed.method !== 'string' || parsed.method.trim() === '') {
    return {
      jsonrpc: '2.0',
      id: responseId,
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  const method = parsed.method;
  const params = isPlainRecord(parsed.params) ? parsed.params : {};

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  if (!hasId) {
    return null;
  }

  switch (method) {
    case 'initialize': {
      const reqVersion =
        typeof params.protocolVersion === 'string' && params.protocolVersion.trim()
          ? params.protocolVersion.trim()
          : DEFAULT_PROTOCOL_VERSION;
      const uiExt =
        isPlainRecord(params.capabilities) &&
        isPlainRecord(params.capabilities.extensions)
          ? params.capabilities.extensions[MCP_APP_EXTENSION_KEY]
          : undefined;
      sessionUiSupportMap.set(context, Boolean(uiExt));
      return {
        jsonrpc: '2.0',
        id: rawId as string | number,
        result: {
          protocolVersion: reqVersion,
          capabilities: {
            tools: {
              listChanged: false,
            },
            resources: {
              listChanged: false,
            },
            extensions: {
              [MCP_APP_EXTENSION_KEY]: {
                mimeTypes: [MCP_APP_MIME_TYPE],
              },
            },
          },
          serverInfo: {
            name: MCP_SERVER_NAME,
            version: MCP_SERVER_VERSION,
          },
        },
      };
    }

    case 'ping': {
      return {
        jsonrpc: '2.0',
        id: rawId as string | number,
        result: {},
      };
    }

    case 'resources/list': {
      return {
        jsonrpc: '2.0',
        id: rawId as string | number,
        result: {
          resources: listMcpAppResources(),
        },
      };
    }

    case 'resources/read': {
      const uri = typeof params.uri === 'string' ? params.uri.trim() : '';
      if (!uri) {
        return {
          jsonrpc: '2.0',
          id: rawId as string | number,
          error: {
            code: -32602,
            message: 'Invalid params: missing resource uri',
          },
        };
      }
      try {
        const readResult = readMcpAppResource(uri, { distDir: context.distDir });
        return {
          jsonrpc: '2.0',
          id: rawId as string | number,
          result: readResult,
        };
      } catch (err) {
        if (err instanceof McpResourceNotFoundError) {
          return {
            jsonrpc: '2.0',
            id: rawId as string | number,
            error: {
              code: err.code,
              message: err.message,
            },
          };
        }
        return {
          jsonrpc: '2.0',
          id: rawId as string | number,
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : String(err),
          },
        };
      }
    }

    case 'tools/list': {
      return {
        jsonrpc: '2.0',
        id: rawId as string | number,
        result: {
          tools: getMcpToolDefinitions(context),
        },
      };
    }

    case 'tools/call': {
      const toolName = typeof params.name === 'string' ? params.name : '';
      if (!toolName) {
        return {
          jsonrpc: '2.0',
          id: rawId as string | number,
          result: makeToolError('Missing required parameter: params.name'),
        };
      }
      const meta = isPlainRecord(params._meta) ? params._meta : undefined;
      const result = await dispatchToolCall(toolName, params.arguments, meta, context);
      return {
        jsonrpc: '2.0',
        id: rawId as string | number,
        result,
      };
    }

    default: {
      return {
        jsonrpc: '2.0',
        id: rawId as string | number,
        error: {
          code: -32601,
          message: `Method not found: ${method}`,
        },
      };
    }
  }
}

export function startMcpServer(context: McpServerContext = {}): void {
  const sessionContext: McpServerContext = { ...context };
  const decoder = new McpFrameDecoder();
  let queue: Promise<void> = Promise.resolve();

  const processFrames = (frames: DecodedFrame[]): void => {
    for (const frame of frames) {
      queue = queue.then(async () => {
        if (frame.parseError) {
          const errPayload: JsonRpcResponse = {
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: 'Parse error' },
          };
          process.stdout.write(serializeJsonRpcMessage(errPayload, frame.framing));
          return;
        }

        let parsed: unknown;
        try {
          parsed = JSON.parse(frame.rawJson ?? '');
        } catch {
          const errPayload: JsonRpcResponse = {
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: 'Parse error' },
          };
          process.stdout.write(serializeJsonRpcMessage(errPayload, frame.framing));
          return;
        }

        const response = await handleJsonRpcMessage(parsed, sessionContext);
        if (response !== null) {
          process.stdout.write(serializeJsonRpcMessage(response, frame.framing));
        }
      });
    }
  };

  process.stdin.on('data', (chunk: Buffer | string) => {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
    const frames = decoder.push(buf, false);
    processFrames(frames);
  });

  process.stdin.on('end', () => {
    const remaining = decoder.flushEnd();
    processFrames(remaining);
  });
}

const isMcpEntrypoint =
  typeof require !== 'undefined' &&
  typeof module !== 'undefined' &&
  require.main === module &&
  typeof require.main?.filename === 'string' &&
  /(?:^|[\\/])(?:server|mcp)\.(?:c?js|mjs|ts)$/i.test(require.main.filename);

if (isMcpEntrypoint) {
  startMcpServer();
}
