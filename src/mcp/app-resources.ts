import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  MCP_APP_AGY_UI_META_KEY,
  MCP_APP_CARD_MAX_BYTES,
  MCP_APP_CARD_URI,
  MCP_APP_COCKPIT_MAX_BYTES,
  MCP_APP_COCKPIT_URI,
  MCP_APP_MIME_TYPE,
  type McpAppResourceMeta,
} from '../types/mcp-app';

export const MCP_RESOURCE_NOT_FOUND_CODE = -32002;

export interface McpResourceDescriptor {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: typeof MCP_APP_MIME_TYPE;
  _meta: McpAppResourceMeta;
}

export interface McpResourceReadResult {
  contents: Array<{
    uri: string;
    mimeType: typeof MCP_APP_MIME_TYPE;
    text: string;
    _meta: McpAppResourceMeta;
  }>;
}

export class McpResourceNotFoundError extends Error {
  readonly code = MCP_RESOURCE_NOT_FOUND_CODE;

  constructor(uri: string) {
    super(`Resource not found: ${uri}`);
    this.name = 'McpResourceNotFoundError';
  }
}

interface McpResourceSpec {
  descriptor: McpResourceDescriptor;
  fileName: string;
  maxBytes: number;
}

const RESOURCE_SPECS: readonly McpResourceSpec[] = [
  {
    descriptor: {
      uri: MCP_APP_COCKPIT_URI,
      name: 'model-pulse-cockpit',
      title: 'Model Pulse Cockpit',
      description:
        'Interactive SEP-1865 MCP App cockpit for Model Pulse HUD, Timeline, and Fleet telemetry (Flexoki Light/Dark, zero external requests).',
      mimeType: MCP_APP_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
          csp: {
            connectDomains: [],
            resourceDomains: [],
          },
        },
      },
    },
    fileName: 'mcp-app-cockpit.html',
    maxBytes: MCP_APP_COCKPIT_MAX_BYTES,
  },
  {
    descriptor: {
      uri: MCP_APP_CARD_URI,
      name: 'model-pulse-card',
      title: 'Model Pulse Status Card',
      description:
        'Compact non-scrolling SEP-1865 inline telemetry status card for Model Pulse (Flexoki Light/Dark, zero external requests).',
      mimeType: MCP_APP_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
          csp: {
            connectDomains: [],
            resourceDomains: [],
          },
        },
        [MCP_APP_AGY_UI_META_KEY]: {
          scrollable: false,
        },
      },
    },
    fileName: 'mcp-app-card.html',
    maxBytes: MCP_APP_CARD_MAX_BYTES,
  },
];

function cloneResourceMeta(meta: McpAppResourceMeta): McpAppResourceMeta {
  const cloned: McpAppResourceMeta = {
    ui: {
      prefersBorder: meta.ui.prefersBorder,
      ...(meta.ui.csp
        ? {
            csp: {
              connectDomains: [...meta.ui.csp.connectDomains],
              resourceDomains: [...meta.ui.csp.resourceDomains],
            },
          }
        : {}),
    },
  };
  const agyUi = meta[MCP_APP_AGY_UI_META_KEY];
  if (agyUi) {
    cloned[MCP_APP_AGY_UI_META_KEY] = { ...agyUi };
  }
  return cloned;
}

function resolveResourceFilePath(fileName: string, distDirOverride?: string): string {
  const trimmedOverride = distDirOverride?.trim();
  if (trimmedOverride) {
    return path.join(path.resolve(trimmedOverride), fileName);
  }
  if (typeof __dirname === 'string' && __dirname.length > 0) {
    const siblingCandidate = path.join(path.resolve(__dirname), fileName);
    if (existsSync(siblingCandidate)) {
      return siblingCandidate;
    }
  }
  return path.join(path.resolve(process.cwd(), 'dist'), fileName);
}

export function listMcpAppResources(): McpResourceDescriptor[] {
  return RESOURCE_SPECS.map((spec) => ({
    ...spec.descriptor,
    _meta: cloneResourceMeta(spec.descriptor._meta),
  }));
}

export function readMcpAppResource(
  uri: string,
  options?: { distDir?: string }
): McpResourceReadResult {
  const spec = RESOURCE_SPECS.find((entry) => entry.descriptor.uri === uri);
  if (!spec) {
    throw new McpResourceNotFoundError(uri);
  }

  const filePath = resolveResourceFilePath(spec.fileName, options?.distDir);
  if (!existsSync(filePath)) {
    throw new Error(`MCP App resource bundle missing for ${uri}: ${filePath}`);
  }

  const rawBuffer = readFileSync(filePath);
  if (rawBuffer.byteLength > spec.maxBytes) {
    throw new Error(
      `MCP App resource ${uri} exceeds byte cap (${rawBuffer.byteLength} > ${spec.maxBytes} bytes)`
    );
  }

  return {
    contents: [
      {
        uri: spec.descriptor.uri,
        mimeType: MCP_APP_MIME_TYPE,
        text: rawBuffer.toString('utf8'),
        _meta: cloneResourceMeta(spec.descriptor._meta),
      },
    ],
  };
}
