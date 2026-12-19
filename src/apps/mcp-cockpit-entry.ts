/**
 * SEP-1865 MCP App cockpit entrypoint (dist/mcp-app-cockpit.html).
 * Imports ONLY zero-dep transport-mcp-app + shared UI state kernel so zero
 * network HTTP transport code survives bundling under default-src 'none'.
 */

import type { McpAppCockpitPayload } from '../types/mcp-app';
import { mountPulseUi, type PulseViewMode } from '../ui/state';
import {
  applyHostContextToDocument,
  createMcpAppBridgeTransport,
  createMcpAppClient,
  extractStructuredToolResult,
  type McpAppToolResultNotification,
} from '../ui/transport-mcp-app';

function parseCockpitPayload(result: McpAppToolResultNotification | null): McpAppCockpitPayload | null {
  if (!result) {
    return null;
  }
  try {
    const parsed = extractStructuredToolResult<unknown>(result);
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as { kind?: unknown }).kind === 'pulse_open_cockpit'
    ) {
      return parsed as McpAppCockpitPayload;
    }
  } catch {
    // Ignore malformed tool result payload; fall back to live polling
  }
  return null;
}

function bootstrapCockpit(): void {
  const mountRoot = document.getElementById('app') ?? document.body;
  const appShell = document.getElementById('pulse-app');
  const mediaDark =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false;
  const initialTheme: 'light' | 'dark' = mediaDark ? 'dark' : 'light';
  document.documentElement.setAttribute('data-resolved-theme', initialTheme);
  if (appShell) {
    appShell.setAttribute('data-resolved-theme', initialTheme);
  }

  let unmountUi: (() => void) | null = null;
  let mounted = false;

  const client = createMcpAppClient({
    appName: 'model-pulse',
    appVersion: '1.0.0',
  });
  const transport = createMcpAppBridgeTransport({ client });

  const mountWithPayload = (payload: McpAppCockpitPayload | null): void => {
    const initialView: PulseViewMode = payload?.initialView === 'fleet' ? 'fleet' : 'hud';
    if (payload?.theme === 'light' || payload?.theme === 'dark') {
      document.documentElement.setAttribute('data-resolved-theme', payload.theme);
      appShell?.setAttribute('data-resolved-theme', payload.theme);
    }
    if (appShell) {
      appShell.setAttribute('data-view', initialView);
    }
    unmountUi?.();
    unmountUi = mountPulseUi(mountRoot, {
      transport,
      initialView,
      initialHudSnapshot: payload?.hud ?? null,
      initialFleetSnapshot: payload?.fleet ?? null,
      allowViewSwitch: true,
    });
    mounted = true;
  };

  client.onHostContextChanged((ctx) => {
    applyHostContextToDocument(ctx, document);
  });

  client.onToolResult((result) => {
    const payload = parseCockpitPayload(result);
    if (payload) {
      mountWithPayload(payload);
    }
  });

  void client
    .connect()
    .then(() => {
      if (!mounted) {
        mountWithPayload(parseCockpitPayload(client.getLastToolResult()));
      }
    })
    .catch(() => {
      if (!mounted) {
        mountWithPayload(null);
      }
    });
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrapCockpit);
  } else {
    bootstrapCockpit();
  }
}
