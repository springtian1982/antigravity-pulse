/**
 * Thin re-export facade for PulseTransportAdapter implementations.
 * Entry bundles import directly from ./transport-sidecar or ./transport-mcp-app
 * to guarantee zero window.fetch code inside compiled MCP App HTML bundles.
 */

export * from './transport-sidecar';
export * from './transport-mcp-app';
