/**
 * Zero-dependency SEP-1865 (2026-01-26) MCP Apps postMessage JSON-RPC 2.0 client
 * & PulseTransportAdapter. Keeps compiled dist/mcp-app-*.html bundles ultra-lean
 * with zero network I/O, zero dynamic code execution, and zero OpenSSL imports.
 */

import {
  MCP_APP_MAX_CLIENT_CONCURRENCY,
  type McpAppSetConfigParams,
  type PulseTransportAdapter,
} from '../types/mcp-app';
import type {
  FleetSnapshotResponse,
  HudSnapshotResponse,
  PulseUserConfig,
  TimelineSnapshotResponse,
  UnchangedEtagResponse,
} from '../types/telemetry';

export const MCP_APP_PROTOCOL_VERSION = '2026-01-26';

const UUID_RE = /^[0-9a-f-]{36}$/i;
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
const MAX_DIAGNOSTIC_CHARS = 599;

export interface McpAppMessageTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}

export interface McpAppMessageWindow {
  parent?: McpAppMessageTarget | null;
  addEventListener(type: 'message', listener: (ev: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (ev: MessageEvent) => void): void;
  matchMedia?(query: string): {
    matches: boolean;
    addEventListener(type: 'change', listener: () => void): void;
    removeEventListener(type: 'change', listener: () => void): void;
  };
}

export interface McpAppHostContext {
  theme?: 'light' | 'dark' | string;
  colorScheme?: 'light' | 'dark' | string;
  styles?: {
    variables?: Record<string, string | undefined>;
    css?: {
      fonts?: string;
    };
  };
  [key: string]: unknown;
}

export interface McpAppToolResultNotification {
  content?: Array<{ type?: string; text?: string; [key: string]: unknown }>;
  structuredContent?: unknown;
  isError?: boolean;
  [key: string]: unknown;
}

export interface McpAppInitializeResult {
  protocolVersion?: string;
  hostInfo?: { name?: string; version?: string };
  hostCapabilities?: Record<string, unknown>;
  hostContext?: McpAppHostContext;
  [key: string]: unknown;
}

export interface McpAppBridgeOptions {
  appName?: string;
  appVersion?: string;
  requestTimeoutMs?: number;
  targetOrigin?: string;
  maxConcurrency?: number;
  eventWindow?: McpAppMessageWindow;
  eventSource?: unknown;
  enforceParentSource?: boolean;
  applyHostStyles?: boolean;
  clipboard?: { writeText(text: string): Promise<void> } | null;
  onInitialToolResult?: (result: McpAppToolResultNotification) => void;
  onHostContextChanged?: (ctx: McpAppHostContext) => void;
}

export interface McpAppClient {
  connect(): Promise<McpAppInitializeResult>;
  callServerTool(name: string, args?: Record<string, unknown>): Promise<unknown>;
  updateModelContext(text: string): Promise<void>;
  sendSizeChanged(width: number, height: number): void;
  getHostContext(): McpAppHostContext | null;
  getLastToolResult(): McpAppToolResultNotification | null;
  onHostContextChanged(cb: (ctx: McpAppHostContext) => void): () => void;
  onToolResult(cb: (result: McpAppToolResultNotification) => void): () => void;
  dispose(): void;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

function parseColorLuminance(colorValue: string): number | null {
  const trimmed = colorValue.trim();
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch) {
    const hex = hexMatch[1];
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : hex;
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

export function resolveHostContextTheme(
  ctx: McpAppHostContext | null | undefined,
  fallbackMediaDark = false
): 'light' | 'dark' {
  if (ctx?.theme === 'dark' || ctx?.theme === 'light') {
    return ctx.theme;
  }
  if (ctx?.colorScheme === 'dark' || ctx?.colorScheme === 'light') {
    return ctx.colorScheme;
  }
  const vars = ctx?.styles?.variables;
  const bg = vars?.['--color-background-primary'] ?? vars?.['--background'];
  if (typeof bg === 'string' && bg.trim()) {
    const lum = parseColorLuminance(bg);
    if (lum !== null) {
      return lum < 0.45 ? 'dark' : 'light';
    }
  }
  return fallbackMediaDark ? 'dark' : 'light';
}

export function sanitizeCssVariables(
  vars: Record<string, string | undefined> | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!vars || typeof vars !== 'object') {
    return out;
  }
  for (const [key, value] of Object.entries(vars)) {
    if (key.startsWith('--') && typeof value === 'string' && value.trim()) {
      out[key] = value.trim();
    }
  }
  return out;
}

export function applyHostContextToDocument(
  ctx: McpAppHostContext,
  doc?: Document | null
): 'light' | 'dark' {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : null);
  const mediaDark =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? Boolean(window.matchMedia('(prefers-color-scheme: dark)')?.matches)
      : false;
  const resolved = resolveHostContextTheme(ctx, mediaDark);
  if (!targetDoc) {
    return resolved;
  }

  const rootEl = targetDoc.documentElement;
  if (rootEl) {
    rootEl.setAttribute('data-theme', resolved);
    rootEl.setAttribute('data-resolved-theme', resolved);
    if (rootEl.style) {
      rootEl.style.colorScheme = resolved;
      const safeVars = sanitizeCssVariables(ctx.styles?.variables);
      for (const [key, value] of Object.entries(safeVars)) {
        rootEl.style.setProperty(key, value);
      }
    }
  }

  const appEl = targetDoc.getElementById?.('pulse-app');
  if (appEl) {
    appEl.setAttribute('data-resolved-theme', resolved);
  }

  const fontsCss = ctx.styles?.css?.fonts;
  if (typeof fontsCss === 'string' && fontsCss.trim() && targetDoc.head) {
    const existing = targetDoc.getElementById?.('__mcp-host-fonts');
    if (existing) {
      existing.textContent = fontsCss;
    } else if (typeof targetDoc.createElement === 'function') {
      const styleEl = targetDoc.createElement('style');
      styleEl.id = '__mcp-host-fonts';
      styleEl.textContent = fontsCss;
      targetDoc.head.appendChild(styleEl);
    }
  }

  return resolved;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function extractStructuredToolResult<T>(result: unknown): T {
  if (isPlainObject(result)) {
    if (result.isError === true) {
      const errBlock = Array.isArray(result.content)
        ? result.content.find(
            (item): item is { text: string } =>
              isPlainObject(item) && typeof item.text === 'string'
          )
        : undefined;
      throw new Error(errBlock?.text || 'MCP tool returned an error');
    }
    if ('structuredContent' in result && result.structuredContent !== undefined) {
      return result.structuredContent as T;
    }
    if (Array.isArray(result.content)) {
      const textBlock = result.content.find(
        (item): item is { type?: string; text: string } =>
          isPlainObject(item) && typeof item.text === 'string'
      );
      if (textBlock) {
        return JSON.parse(textBlock.text) as T;
      }
    }
  }
  return result as T;
}

function mergeHostContext(
  prev: McpAppHostContext | null,
  patch: McpAppHostContext
): McpAppHostContext {
  const next: McpAppHostContext = { ...(prev ?? {}), ...patch };
  if (prev?.styles || patch.styles) {
    const prevVars = sanitizeCssVariables(prev?.styles?.variables);
    const patchVars = sanitizeCssVariables(patch.styles?.variables);
    next.styles = {
      ...(prev?.styles ?? {}),
      ...(patch.styles ?? {}),
      variables: { ...prevVars, ...patchVars },
      ...(prev?.styles?.css || patch.styles?.css
        ? {
            css: {
              ...(prev?.styles?.css ?? {}),
              ...(patch.styles?.css ?? {}),
            },
          }
        : {}),
    };
  }
  return next;
}

function sanitizeConfigPatch(patch: Partial<PulseUserConfig>): McpAppSetConfigParams {
  const out: McpAppSetConfigParams = {};
  if (patch.inlineStampMode !== undefined) {
    out.inlineStampMode = patch.inlineStampMode;
  }
  if (patch.hudSortMode !== undefined) {
    out.hudSortMode = patch.hudSortMode;
  }
  if (patch.timelineScope !== undefined) {
    out.timelineScope = patch.timelineScope;
  }
  if (typeof patch.stampOnOrchestratorHandoff === 'boolean') {
    out.stampOnOrchestratorHandoff = patch.stampOnOrchestratorHandoff;
  }
  if (typeof patch.preview2027CachePricing === 'boolean') {
    out.preview2027CachePricing = patch.preview2027CachePricing;
  }
  if (patch.smartThresholds !== undefined && isPlainObject(patch.smartThresholds)) {
    out.smartThresholds = patch.smartThresholds;
  }
  return out;
}

export function createMcpAppClient(options: McpAppBridgeOptions = {}): McpAppClient {
  const win =
    options.eventWindow ?? (typeof window !== 'undefined' ? (window as McpAppMessageWindow) : null);
  const targetOrigin = options.targetOrigin ?? '*';
  const timeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const maxConcurrency = Math.max(
    1,
    Math.min(MCP_APP_MAX_CLIENT_CONCURRENCY, options.maxConcurrency ?? MCP_APP_MAX_CLIENT_CONCURRENCY)
  );
  const applyStyles = options.applyHostStyles !== false;

  let nextId = 1;
  let disposed = false;
  let connectPromise: Promise<McpAppInitializeResult> | null = null;
  let hostContext: McpAppHostContext | null = null;
  let lastToolResult: McpAppToolResultNotification | null = null;

  const pending = new Map<number | string, PendingRpc>();
  const contextListeners = new Set<(ctx: McpAppHostContext) => void>();
  const toolResultListeners = new Set<(result: McpAppToolResultNotification) => void>();

  // FIFO concurrency semaphore strictly capping simultaneous tools/call RPCs at <= 2
  let activeToolCalls = 0;
  const toolWaiters: Array<() => void> = [];

  const acquireToolSlot = async (): Promise<void> => {
    if (activeToolCalls < maxConcurrency) {
      activeToolCalls += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      toolWaiters.push(() => {
        activeToolCalls += 1;
        resolve();
      });
    });
  };

  const releaseToolSlot = (): void => {
    activeToolCalls = Math.max(0, activeToolCalls - 1);
    const next = toolWaiters.shift();
    if (next) {
      next();
    }
  };

  const postToHost = (message: Record<string, unknown>): void => {
    if (disposed) {
      throw new Error('MCP App client disposed');
    }
    const parentTarget = win?.parent;
    if (!parentTarget || typeof parentTarget.postMessage !== 'function') {
      throw new Error('MCP App host parent window unavailable');
    }
    parentTarget.postMessage(message, targetOrigin);
  };

  const sendNotification = (method: string, params: Record<string, unknown>): void => {
    postToHost({ jsonrpc: '2.0', method, params });
  };

  const sendRequest = (method: string, params: Record<string, unknown>): Promise<unknown> => {
    const id = nextId++;
    return new Promise<unknown>((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              pending.delete(id);
              reject(new Error(`MCP App request timed out: ${method}`));
            }, timeoutMs)
          : null;
      pending.set(id, { resolve, reject, timer });
      try {
        postToHost({ jsonrpc: '2.0', id, method, params });
      } catch (err) {
        if (timer !== null) {
          clearTimeout(timer);
        }
        pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  };

  const handleHostContextUpdate = (patch: McpAppHostContext): void => {
    hostContext = mergeHostContext(hostContext, patch);
    if (applyStyles && typeof document !== 'undefined') {
      applyHostContextToDocument(hostContext, document);
    }
    options.onHostContextChanged?.(hostContext);
    for (const cb of contextListeners) {
      cb(hostContext);
    }
  };

  const handleToolResult = (result: McpAppToolResultNotification): void => {
    lastToolResult = result;
    options.onInitialToolResult?.(result);
    for (const cb of toolResultListeners) {
      cb(result);
    }
  };

  const shouldAcceptEvent = (ev: MessageEvent): boolean => {
    if (options.eventSource !== undefined) {
      return ev.source === options.eventSource;
    }
    if (options.enforceParentSource !== false && win?.parent && win.parent !== (win as unknown)) {
      return ev.source === win.parent;
    }
    return true;
  };

  const onMessage = (ev: MessageEvent): void => {
    if (disposed || !shouldAcceptEvent(ev)) {
      return;
    }
    const msg = ev.data;
    if (!isPlainObject(msg) || msg.jsonrpc !== '2.0') {
      return;
    }

    if (
      (typeof msg.id === 'number' || typeof msg.id === 'string') &&
      ('result' in msg || 'error' in msg)
    ) {
      const entry = pending.get(msg.id);
      if (!entry) {
        return;
      }
      pending.delete(msg.id);
      if (entry.timer !== null) {
        clearTimeout(entry.timer);
      }
      if ('error' in msg && msg.error !== undefined) {
        const errObj = isPlainObject(msg.error) ? msg.error : null;
        const message = typeof errObj?.message === 'string' ? errObj.message : 'MCP App RPC error';
        entry.reject(new Error(message));
      } else {
        entry.resolve(msg.result);
      }
      return;
    }

    if (msg.method === 'ui/notifications/host-context-changed' && isPlainObject(msg.params)) {
      handleHostContextUpdate(msg.params as McpAppHostContext);
      return;
    }

    if (msg.method === 'ui/notifications/tool-result' && isPlainObject(msg.params)) {
      handleToolResult(msg.params as McpAppToolResultNotification);
    }
  };

  win?.addEventListener('message', onMessage);

  return {
    connect() {
      if (!connectPromise) {
        connectPromise = (async () => {
          const rawResult = await sendRequest('ui/initialize', {
            protocolVersion: MCP_APP_PROTOCOL_VERSION,
            appInfo: {
              name: options.appName ?? 'model-pulse',
              version: options.appVersion ?? '1.0.0',
            },
            appCapabilities: {},
          });
          const initResult = isPlainObject(rawResult)
            ? (rawResult as McpAppInitializeResult)
            : {};
          if (isPlainObject(initResult.hostContext)) {
            handleHostContextUpdate(initResult.hostContext as McpAppHostContext);
          }
          sendNotification('ui/notifications/initialized', {});
          return initResult;
        })();
      }
      return connectPromise;
    },

    async callServerTool(name, args = {}) {
      await acquireToolSlot();
      try {
        const result = await sendRequest('tools/call', {
          name,
          arguments: args,
        });
        return extractStructuredToolResult<unknown>(result);
      } finally {
        releaseToolSlot();
      }
    },

    async updateModelContext(text) {
      const bounded = text.length > MAX_DIAGNOSTIC_CHARS ? text.slice(0, MAX_DIAGNOSTIC_CHARS) : text;
      await sendRequest('ui/update-model-context', {
        content: [{ type: 'text', text: bounded }],
      });
    },

    sendSizeChanged(width, height) {
      const safeW = Math.max(1, Math.round(Number.isFinite(width) ? width : 1));
      const safeH = Math.max(1, Math.round(Number.isFinite(height) ? height : 1));
      sendNotification('ui/notifications/size-changed', {
        width: safeW,
        height: safeH,
      });
    },

    getHostContext() {
      return hostContext;
    },

    getLastToolResult() {
      return lastToolResult;
    },

    onHostContextChanged(cb) {
      contextListeners.add(cb);
      return () => {
        contextListeners.delete(cb);
      };
    },

    onToolResult(cb) {
      toolResultListeners.add(cb);
      return () => {
        toolResultListeners.delete(cb);
      };
    },

    dispose() {
      disposed = true;
      win?.removeEventListener('message', onMessage);
      for (const [, entry] of pending) {
        if (entry.timer !== null) {
          clearTimeout(entry.timer);
        }
        entry.reject(new Error('MCP App client disposed'));
      }
      pending.clear();
      contextListeners.clear();
      toolResultListeners.clear();
      toolWaiters.length = 0;
    },
  };
}

export function createMcpAppBridgeTransport(
  options: McpAppBridgeOptions & { client?: McpAppClient } = {}
): PulseTransportAdapter {
  const client = options.client ?? createMcpAppClient(options);
  const win =
    options.eventWindow ?? (typeof window !== 'undefined' ? (window as McpAppMessageWindow) : null);
  const clipboard =
    options.clipboard !== undefined
      ? options.clipboard
      : typeof navigator !== 'undefined' && navigator.clipboard
        ? navigator.clipboard
        : null;

  return {
    mode: 'mcp-app-bridge',

    async fetchHud(params) {
      return (await client.callServerTool('pulse_app_poll_snapshot', {
        view: 'hud',
        conversationId: params.conversationId ?? null,
        etag: params.etag ?? null,
      })) as HudSnapshotResponse | UnchangedEtagResponse;
    },

    async fetchTimeline(params) {
      return (await client.callServerTool('pulse_app_poll_snapshot', {
        view: 'timeline',
        conversationId: params.conversationId ?? null,
        scope: params.scope,
        etag: params.etag ?? null,
      })) as TimelineSnapshotResponse | UnchangedEtagResponse;
    },

    async fetchFleet(params) {
      return (await client.callServerTool('pulse_app_poll_snapshot', {
        view: 'fleet',
        etag: params.etag ?? null,
      })) as FleetSnapshotResponse | UnchangedEtagResponse;
    },

    async updateConfig(patch) {
      const sanitized = sanitizeConfigPatch(patch);
      return (await client.callServerTool(
        'pulse_app_set_config',
        sanitized as Record<string, unknown>
      )) as PulseUserConfig;
    },

    async openConversation(cascadeId) {
      if (!UUID_RE.test(cascadeId)) {
        return false;
      }
      if (clipboard && typeof clipboard.writeText === 'function') {
        try {
          await clipboard.writeText(cascadeId);
        } catch {
          // Graceful no-op inside restricted sandbox iframes
        }
      }
      return false;
    },

    async attachNodeDiagnostics(summaryText, label) {
      const prefix = label.trim() ? `[${label.trim()}] ` : '';
      const raw = `${prefix}${summaryText.trim()}`;
      const bounded = raw.length > MAX_DIAGNOSTIC_CHARS ? raw.slice(0, MAX_DIAGNOSTIC_CHARS) : raw;
      await client.updateModelContext(bounded);
    },

    onThemeChange(cb) {
      const darkMedia =
        win && typeof win.matchMedia === 'function'
          ? win.matchMedia('(prefers-color-scheme: dark)')
          : null;

      const emitFromContext = (ctx: McpAppHostContext | null) => {
        const resolved = resolveHostContextTheme(ctx, Boolean(darkMedia?.matches));
        const vars = sanitizeCssVariables(ctx?.styles?.variables);
        cb(resolved, Object.keys(vars).length > 0 ? vars : undefined);
      };

      const unsubCtx = client.onHostContextChanged((ctx) => {
        emitFromContext(ctx);
      });
      const onMediaChange = () => {
        emitFromContext(client.getHostContext());
      };
      darkMedia?.addEventListener('change', onMediaChange);

      return () => {
        unsubCtx();
        darkMedia?.removeEventListener('change', onMediaChange);
      };
    },
  };
}

export function setupSizeChangedNotifications(
  sender: Pick<McpAppClient, 'sendSizeChanged'>,
  targetEl?: HTMLElement | null
): () => void {
  const el =
    targetEl ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!el) {
    return () => {};
  }

  let lastW = 0;
  let lastH = 0;

  const measureAndEmit = () => {
    const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    const width = Math.max(1, Math.round(rect?.width || el.scrollWidth || 1));
    const height = Math.max(1, Math.round(el.scrollHeight || rect?.height || 1));
    if (width === lastW && height === lastH) {
      return;
    }
    lastW = width;
    lastH = height;
    try {
      sender.sendSizeChanged(width, height);
    } catch {
      // Ignore if host parent not ready or disposed
    }
  };

  measureAndEmit();

  if (typeof ResizeObserver === 'undefined') {
    return () => {};
  }
  const observer = new ResizeObserver(() => {
    measureAndEmit();
  });
  observer.observe(el);
  return () => {
    observer.disconnect();
  };
}
