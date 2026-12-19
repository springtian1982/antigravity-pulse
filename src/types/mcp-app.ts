/**
 * Frozen SEP-1865 MCP Apps (ui://) and shared PulseTransportAdapter contracts.
 * Canonical source: docs/plans/WAVE_4_MCP_APPS_MARKETPLACE_PLAN.md §4.2.A (D-015).
 * Any modification requires an approved [CONTRACT_CHANGE_REQUEST] in DECISION_LOG.md.
 */

import type {
  CascadeNodeView,
  FleetSnapshotResponse,
  HudSnapshotResponse,
  PulseUserConfig,
  QuotaSummaryView,
  SmartGovernanceBanner,
  TimelineSnapshotResponse,
  UnchangedEtagResponse,
} from './telemetry';

export const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';
export const MCP_APP_EXTENSION_KEY = 'io.modelcontextprotocol/ui';
export const MCP_APP_AGY_UI_META_KEY = 'com.google.antigravity/ui';

export const MCP_APP_COCKPIT_URI = 'ui://model-pulse/cockpit.html';
export const MCP_APP_CARD_URI = 'ui://model-pulse/card.html';

export const MCP_APP_COCKPIT_MAX_BYTES = 250 * 1024;
export const MCP_APP_CARD_MAX_BYTES = 120 * 1024;
export const MCP_APP_INIT_PAYLOAD_MAX_BYTES = 1024 * 1024;
export const MCP_APP_MAX_CLIENT_CONCURRENCY = 2;

export interface McpAppEntrypoint {
  type: 'aux_pane' | 'global';
  title: string;
  hideFloatingComposer?: boolean;
}

export interface McpAppToolMeta {
  ui: {
    resourceUri?: string;
    visibility?: Array<'model' | 'app'>;
  };
  'com.google.antigravity/ui'?: {
    entrypoints?: McpAppEntrypoint[];
  };
}

export interface McpAppResourceMeta {
  ui: {
    prefersBorder: boolean;
    csp?: {
      connectDomains: string[];
      resourceDomains: string[];
    };
  };
  'com.google.antigravity/ui'?: {
    scrollable?: boolean;
  };
}

export interface McpAppPollParams {
  view: 'hud' | 'timeline' | 'fleet';
  conversationId?: string | null;
  scope?: 'conversation' | 'tree';
  etag?: string | null;
}

export interface McpAppSetConfigParams {
  inlineStampMode?: PulseUserConfig['inlineStampMode'];
  hudSortMode?: PulseUserConfig['hudSortMode'];
  timelineScope?: PulseUserConfig['timelineScope'];
  stampOnOrchestratorHandoff?: boolean;
  preview2027CachePricing?: boolean;
  smartThresholds?: Partial<PulseUserConfig['smartThresholds']>;
}

export interface McpAppCardPayload {
  kind: 'pulse_status_card';
  generatedAt: string;
  hostConnected: boolean;
  stale: boolean;
  staleAgeMs: number | null;
  conversationId: string | null;
  theme: 'auto' | 'light' | 'dark';
  includeTree: boolean;
  activeNode: CascadeNodeView | null;
  treeNodes: CascadeNodeView[]; // capped so serialized payload < 1 MiB
  quota: QuotaSummaryView | null;
  smartGovernanceBanner: SmartGovernanceBanner | null;
  summary: string;
  sidecarPill: string;
  warnings: string[];
}

export interface McpAppCockpitPayload {
  kind: 'pulse_open_cockpit';
  initialView: 'hud' | 'fleet';
  theme: 'auto' | 'light' | 'dark';
  hud: HudSnapshotResponse | null;
  fleet: FleetSnapshotResponse | null;
  truncated?: boolean;
  sidecarPill: string;
}

export interface PulseTransportAdapter {
  readonly mode: 'sidecar-http' | 'mcp-app-bridge';
  fetchHud(params: {
    conversationId?: string | null;
    etag?: string | null;
  }): Promise<HudSnapshotResponse | UnchangedEtagResponse>;
  fetchTimeline(params: {
    conversationId?: string | null;
    scope: 'conversation' | 'tree';
    etag?: string | null;
  }): Promise<TimelineSnapshotResponse | UnchangedEtagResponse>;
  fetchFleet(params: {
    etag?: string | null;
  }): Promise<FleetSnapshotResponse | UnchangedEtagResponse>;
  updateConfig(patch: Partial<PulseUserConfig>): Promise<PulseUserConfig>;
  openConversation(cascadeId: string): Promise<boolean>;
  attachNodeDiagnostics?(summaryText: string, label: string): Promise<void>;
  onThemeChange(cb: (theme: 'light' | 'dark', vars?: Record<string, string>) => void): () => void;
}
