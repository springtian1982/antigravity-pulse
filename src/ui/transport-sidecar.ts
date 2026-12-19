/**
 * Sidecar HTTP PulseTransportAdapter (Track A AUX_PANE / SIDEBAR).
 * Imported ONLY by src/ui/main.ts (and optional re-export facade src/ui/transport.ts)
 * so MCP App HTML bundles never retain window.fetch references.
 */

import type { PulseTransportAdapter } from '../types/mcp-app';
import type {
  FleetSnapshotResponse,
  HudSnapshotResponse,
  PulseUserConfig,
  TimelineSnapshotResponse,
  UnchangedEtagResponse,
} from '../types/telemetry';

const UUID_RE = /^[0-9a-f-]{36}$/i;

type ResolvedTheme = 'light' | 'dark';

type SidecarWindowWithFocus = NonNullable<Window['sidecar']> & {
  focusConversation?: (conversationId: string) => void;
};

export interface SidecarHttpTransportOptions {
  baseUrl?: string;
}

export function parseColorLuminance(colorValue: string): number | null {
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

export function getThemeQueryOverride(): ResolvedTheme | undefined {
  try {
    const raw = new URLSearchParams(window.location.search).get('theme')?.trim().toLowerCase();
    if (raw === 'dark' || raw === 'light') {
      return raw;
    }
  } catch {
    // Ignore malformed query string
  }
  return undefined;
}

export function detectResolvedTheme(
  mediaDark: boolean,
  hostBg?: string,
  queryOverride?: ResolvedTheme
): ResolvedTheme {
  if (queryOverride === 'dark' || queryOverride === 'light') {
    return queryOverride;
  }
  if (hostBg) {
    const lum = parseColorLuminance(hostBg);
    if (lum !== null) {
      return lum < 0.45 ? 'dark' : 'light';
    }
  }
  return mediaDark ? 'dark' : 'light';
}

async function sidecarFetch(url: string, init?: RequestInit): Promise<globalThis.Response> {
  if (window.sidecar && typeof window.sidecar.fetch === 'function') {
    return window.sidecar.fetch(url, init);
  }
  return window.fetch(url, init);
}

export function createSidecarHttpTransport(
  options?: SidecarHttpTransportOptions
): PulseTransportAdapter {
  const baseUrl = options?.baseUrl ? options.baseUrl.replace(/\/+$/, '') : '';
  const buildUrl = (route: string, query: string): string =>
    `${baseUrl}${route}${query ? `?${query}` : ''}`;

  return {
    mode: 'sidecar-http',

    async fetchHud(params) {
      const sp = new URLSearchParams();
      if (params.conversationId) {
        sp.set('conversationId', params.conversationId);
      }
      if (params.etag) {
        sp.set('etag', params.etag);
      }
      const response = await sidecarFetch(buildUrl('/api/hud', sp.toString()), {
        method: 'GET',
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return (await response.json()) as HudSnapshotResponse | UnchangedEtagResponse;
    },

    async fetchTimeline(params) {
      const sp = new URLSearchParams();
      if (params.conversationId) {
        sp.set('conversationId', params.conversationId);
      }
      if (params.scope) {
        sp.set('scope', params.scope);
      }
      if (params.etag) {
        sp.set('etag', params.etag);
      }
      const response = await sidecarFetch(buildUrl('/api/timeline', sp.toString()), {
        method: 'GET',
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return (await response.json()) as TimelineSnapshotResponse | UnchangedEtagResponse;
    },

    async fetchFleet(params) {
      const sp = new URLSearchParams();
      if (params.etag) {
        sp.set('etag', params.etag);
      }
      const response = await sidecarFetch(buildUrl('/api/fleet', sp.toString()), {
        method: 'GET',
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return (await response.json()) as FleetSnapshotResponse | UnchangedEtagResponse;
    },

    async updateConfig(patch) {
      const response = await sidecarFetch(buildUrl('/api/config', ''), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(patch),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return (await response.json()) as PulseUserConfig;
    },

    async openConversation(cascadeId) {
      if (!UUID_RE.test(cascadeId)) {
        return false;
      }
      const bridge = window.sidecar as SidecarWindowWithFocus | undefined;
      if (typeof bridge?.focusConversation === 'function') {
        bridge.focusConversation(cascadeId);
        return true;
      }
      if (typeof bridge?.ui?.toggleConversation === 'function') {
        bridge.ui.toggleConversation(cascadeId);
        return true;
      }
      return false;
    },

    onThemeChange(cb) {
      const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');
      let lastHostBg: string | undefined;
      let lastVars: Record<string, string> | undefined;

      const emit = () => {
        const resolved = detectResolvedTheme(
          darkMedia.matches,
          lastHostBg,
          getThemeQueryOverride()
        );
        cb(resolved, lastVars);
      };

      const onMessage = (event: MessageEvent) => {
        const payload = event.data as
          | { type?: string; payload?: { cssVariables?: Record<string, string> } }
          | undefined;
        if (payload?.type === 'theme-change') {
          const cssVariables = payload.payload?.cssVariables;
          if (cssVariables && typeof cssVariables === 'object') {
            lastVars = cssVariables;
            const bg = cssVariables['--background'];
            if (typeof bg === 'string' && bg.trim()) {
              lastHostBg = bg;
            }
          }
          emit();
        }
      };

      darkMedia.addEventListener('change', emit);
      window.addEventListener('message', onMessage);
      return () => {
        darkMedia.removeEventListener('change', emit);
        window.removeEventListener('message', onMessage);
      };
    },
  };
}
