import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  DEFAULT_PROTOCOL_VERSION,
  handleJsonRpcMessage,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  MCP_TOOL_DEFINITIONS,
  McpFrameDecoder,
  serializeJsonRpcMessage,
} from '../../src/mcp/server';
import {
  MCP_APP_AGY_UI_META_KEY,
  MCP_APP_CARD_URI,
  MCP_APP_COCKPIT_URI,
  MCP_APP_EXTENSION_KEY,
  MCP_APP_MIME_TYPE,
} from '../../src/types/mcp-app';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pulse-mcp-proto-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('mcp/server — dual-framing protocol parser, serializer & JSON-RPC 2.0 router', () => {
  it('L-013: importing server module does not auto-bind stdin or hang test execution', () => {
    assert.equal(typeof handleJsonRpcMessage, 'function');
    assert.equal(MCP_SERVER_VERSION, '1.0.0');
    assert.equal(MCP_TOOL_DEFINITIONS.length, 6);
  });

  it('decodes chunked Content-Length frames with multi-byte UTF-8 CJK/emoji accurately', () => {
    const payload = {
      jsonrpc: '2.0',
      id: 42,
      method: 'tools/call',
      params: {
        name: 'pulse_status_card',
        arguments: { note: '中文多字节遥测 🚀🔥' },
      },
    };
    const serialized = serializeJsonRpcMessage(payload, 'content-length');
    assert.ok(serialized.startsWith('Content-Length: '));

    // Byte length differs strictly from UTF-16 string length due to CJK + emojis
    const bodyStr = JSON.stringify(payload);
    assert.notEqual(Buffer.byteLength(bodyStr, 'utf8'), bodyStr.length);

    const rawBytes = Buffer.from(serialized, 'utf8');
    const decoder = new McpFrameDecoder();
    const collected = [];

    // Feed 5 bytes at a time across headers, CRLFCRLF, and multi-byte UTF-8 boundaries
    for (let offset = 0; offset < rawBytes.length; offset += 5) {
      const slice = rawBytes.subarray(offset, Math.min(rawBytes.length, offset + 5));
      collected.push(...decoder.push(slice));
    }
    collected.push(...decoder.flushEnd());

    assert.equal(collected.length, 1);
    assert.equal(collected[0].framing, 'content-length');
    assert.equal(collected[0].parseError, undefined);
    assert.deepEqual(JSON.parse(collected[0].rawJson ?? ''), payload);

    // Also test LF-only header separator + Content-Type header preceding Content-Length
    const lfFrame = Buffer.from(
      `Content-Type: application/vscode-jsonrpc; charset=utf-8\nContent-Length: ${Buffer.byteLength(bodyStr, 'utf8')}\n\n${bodyStr}`,
      'utf8'
    );
    const d2 = new McpFrameDecoder();
    const f2 = [...d2.push(lfFrame.subarray(0, 18)), ...d2.push(lfFrame.subarray(18)), ...d2.flushEnd()];
    assert.equal(f2.length, 1);
    assert.equal(f2[0].framing, 'content-length');
    assert.deepEqual(JSON.parse(f2[0].rawJson ?? ''), payload);
  });

  it('decodes NDJSON frames across split chunks and handles interleaved or CRLF lines', () => {
    const p1 = { jsonrpc: '2.0', id: 1, method: 'ping' };
    const p2 = { jsonrpc: '2.0', id: 2, method: 'tools/list' };
    const combined =
      serializeJsonRpcMessage(p1, 'ndjson').replace(/\n$/, '\r\n') +
      '\n' +
      serializeJsonRpcMessage(p2, 'ndjson');

    const decoder = new McpFrameDecoder();
    const buf = Buffer.from(combined, 'utf8');
    const frames = [
      ...decoder.push(buf.subarray(0, 12)),
      ...decoder.push(buf.subarray(12, 33)),
      ...decoder.push(buf.subarray(33)),
      ...decoder.flushEnd(),
    ];

    assert.equal(frames.length, 2);
    assert.equal(frames[0].framing, 'ndjson');
    assert.equal(frames[1].framing, 'ndjson');
    assert.deepEqual(JSON.parse(frames[0].rawJson ?? ''), p1);
    assert.deepEqual(JSON.parse(frames[1].rawJson ?? ''), p2);
  });

  it('flags malformed or truncated Content-Length and captures malformed NDJSON for -32700', () => {
    const d1 = new McpFrameDecoder();
    const badHeader = Buffer.from('Content-Length: not-a-num\r\n\r\n{}', 'utf8');
    const f1 = [...d1.push(badHeader), ...d1.flushEnd()];
    assert.ok(f1.some((f) => f.framing === 'content-length' && f.parseError === true));

    const d2 = new McpFrameDecoder();
    const truncated = Buffer.from('Content-Length: 500\r\n\r\n{"partial":true}', 'utf8');
    const f2 = [...d2.push(truncated), ...d2.flushEnd()];
    assert.equal(f2.length, 1);
    assert.equal(f2[0].framing, 'content-length');
    assert.equal(f2[0].parseError, true);

    const d3 = new McpFrameDecoder();
    const badJson = Buffer.from('{bad json\n', 'utf8');
    const f3 = [...d3.push(badJson), ...d3.flushEnd()];
    assert.equal(f3.length, 1);
    assert.equal(f3[0].framing, 'ndjson');
    assert.throws(() => JSON.parse(f3[0].rawJson ?? ''));
  });

  it('handles initialize capability negotiation, resources/list & read, notifications, ping, 6-tool tools/list, and JSON-RPC error codes without stdout noise', async () => {
    const stateDir = makeTempDir();
    const fakeDist = makeTempDir();
    writeFileSync(
      path.join(fakeDist, 'mcp-app-cockpit.html'),
      '<!-- SPDX-License-Identifier: MIT -->\n<!doctype html><html><body>cockpit-ok</body></html>',
      'utf8'
    );
    writeFileSync(
      path.join(fakeDist, 'mcp-app-card.html'),
      '<!-- SPDX-License-Identifier: MIT -->\n<!doctype html><html><body>card-ok-中文🚀</body></html>',
      'utf8'
    );
    const context = { stateDir, distDir: fakeDist };

    // Verify handleJsonRpcMessage itself writes zero debug noise to stdout
    let stdoutWrites = 0;
    const origWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: Uint8Array | string) => {
      stdoutWrites += 1;
      return origWrite(chunk);
    }) as typeof process.stdout.write;

    try {
      const expectedCapabilities = {
        tools: { listChanged: false },
        resources: { listChanged: false },
        extensions: {
          [MCP_APP_EXTENSION_KEY]: {
            mimeTypes: [MCP_APP_MIME_TYPE],
          },
        },
      };

      // initialize WITHOUT io.modelcontextprotocol/ui
      const initRes = await handleJsonRpcMessage(
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-03-26', clientInfo: { name: 'test-client' } },
        },
        context
      );
      assert.deepEqual(initRes, {
        jsonrpc: '2.0',
        id: 1,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: expectedCapabilities,
          serverInfo: { name: MCP_SERVER_NAME, version: '1.0.0' },
        },
      });

      // initialize WITH io.modelcontextprotocol/ui
      const uiCtx = { stateDir, distDir: fakeDist };
      const initUiRes = await handleJsonRpcMessage(
        {
          jsonrpc: '2.0',
          id: 'init-ui',
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {
              extensions: {
                [MCP_APP_EXTENSION_KEY]: { mimeTypes: [MCP_APP_MIME_TYPE] },
              },
            },
          },
        },
        uiCtx
      );
      assert.deepEqual(initUiRes, {
        jsonrpc: '2.0',
        id: 'init-ui',
        result: {
          protocolVersion: '2025-03-26',
          capabilities: expectedCapabilities,
          serverInfo: { name: MCP_SERVER_NAME, version: '1.0.0' },
        },
      });

      const initDefaultRes = await handleJsonRpcMessage(
        { jsonrpc: '2.0', id: 'init-2', method: 'initialize', params: {} },
        context
      );
      assert.equal(
        (initDefaultRes?.result as { protocolVersion: string }).protocolVersion,
        DEFAULT_PROTOCOL_VERSION
      );

      assert.equal(
        await handleJsonRpcMessage(
          { jsonrpc: '2.0', method: 'notifications/initialized' },
          context
        ),
        null
      );
      assert.equal(
        await handleJsonRpcMessage(
          { jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } },
          context
        ),
        null
      );

      const pingRes = await handleJsonRpcMessage(
        { jsonrpc: '2.0', id: 2, method: 'ping' },
        context
      );
      assert.deepEqual(pingRes, { jsonrpc: '2.0', id: 2, result: {} });

      // resources/list & resources/read (NDJSON + UTF-8 Content-Length framing)
      const resList = await handleJsonRpcMessage(
        { jsonrpc: '2.0', id: 'res-list', method: 'resources/list' },
        context
      );
      const resources = (resList?.result as { resources: Array<{ uri: string; mimeType: string }> })
        .resources;
      assert.deepEqual(
        resources.map((r) => ({ uri: r.uri, mimeType: r.mimeType })),
        [
          { uri: MCP_APP_COCKPIT_URI, mimeType: MCP_APP_MIME_TYPE },
          { uri: MCP_APP_CARD_URI, mimeType: MCP_APP_MIME_TYPE },
        ]
      );

      const clReq = serializeJsonRpcMessage(
        {
          jsonrpc: '2.0',
          id: 'res-read-cl',
          method: 'resources/read',
          params: { uri: MCP_APP_CARD_URI },
        },
        'content-length'
      );
      const decoder = new McpFrameDecoder();
      const [clFrame] = [...decoder.push(Buffer.from(clReq, 'utf8')), ...decoder.flushEnd()];
      assert.equal(clFrame.framing, 'content-length');
      const resRead = await handleJsonRpcMessage(JSON.parse(clFrame.rawJson ?? ''), context);
      const clSerialized = serializeJsonRpcMessage(resRead, 'content-length');
      const clOutDecoder = new McpFrameDecoder();
      const [clOutFrame] = [
        ...clOutDecoder.push(Buffer.from(clSerialized, 'utf8')),
        ...clOutDecoder.flushEnd(),
      ];
      const decodedRead = JSON.parse(clOutFrame.rawJson ?? '') as {
        result: { contents: Array<{ uri: string; mimeType: string; text: string; _meta: Record<string, unknown> }> };
      };
      assert.equal(decodedRead.result.contents[0].uri, MCP_APP_CARD_URI);
      assert.equal(decodedRead.result.contents[0].mimeType, MCP_APP_MIME_TYPE);
      assert.ok(decodedRead.result.contents[0].text.includes('card-ok-中文🚀'));
      assert.deepEqual(decodedRead.result.contents[0]._meta[MCP_APP_AGY_UI_META_KEY], {
        scrollable: false,
      });

      const unknownRes = await handleJsonRpcMessage(
        { jsonrpc: '2.0', id: 'res-missing', method: 'resources/read', params: { uri: 'ui://model-pulse/missing.html' } },
        context
      );
      assert.equal(unknownRes?.error?.code, -32002);

      const missingUri = await handleJsonRpcMessage(
        { jsonrpc: '2.0', id: 'res-empty', method: 'resources/read', params: {} },
        context
      );
      assert.equal(missingUri?.error?.code, -32602);

      // tools/list returns all 6 SEP-1865 tools within 64-char Track A & Track B caps
      const listRes = await handleJsonRpcMessage(
        { jsonrpc: '2.0', id: 3, method: 'tools/list' },
        context
      );
      const tools = (
        listRes?.result as {
          tools: Array<{
            name: string;
            inputSchema: { required?: string[] };
            _meta?: {
              ui?: { resourceUri?: string; visibility?: string[] };
              [key: string]: unknown;
            };
          }>;
        }
      ).tools;
      assert.deepEqual(
        tools.map((t) => t.name),
        [
          'pulse_status_card',
          'pulse_open_cockpit',
          'pulse_get_compute_budget',
          'pulse_set_preference',
          'pulse_app_poll_snapshot',
          'pulse_app_set_config',
        ]
      );

      for (const tool of tools) {
        assert.ok(`mcp_antigravity-pulse_pulse_${tool.name}`.length <= 64, tool.name);
        assert.ok(`mcp_model-pulse_pulse_${tool.name}`.length <= 64, tool.name);
      }

      const byName = new Map(tools.map((t) => [t.name, t]));
      assert.deepEqual(byName.get('pulse_app_poll_snapshot')?._meta?.ui?.visibility, ['app']);
      assert.deepEqual(byName.get('pulse_app_set_config')?._meta?.ui?.visibility, ['app']);
      assert.deepEqual(byName.get('pulse_status_card')?._meta?.ui?.visibility, ['model', 'app']);
      assert.equal(byName.get('pulse_status_card')?._meta?.ui?.resourceUri, MCP_APP_CARD_URI);
      assert.deepEqual(byName.get('pulse_get_compute_budget')?._meta?.ui?.visibility, ['model', 'app']);
      assert.deepEqual(byName.get('pulse_set_preference')?._meta?.ui?.visibility, ['model', 'app']);

      const cockpitTool = byName.get('pulse_open_cockpit');
      assert.equal(cockpitTool?._meta?.ui?.resourceUri, MCP_APP_COCKPIT_URI);
      assert.deepEqual(cockpitTool?._meta?.ui?.visibility, ['model', 'app']);
      assert.deepEqual(cockpitTool?.inputSchema.required ?? [], []);
      assert.deepEqual(cockpitTool?._meta?.[MCP_APP_AGY_UI_META_KEY], {
        entrypoints: [
          { type: 'aux_pane', title: 'Model Pulse', hideFloatingComposer: true },
          { type: 'global', title: 'Pulse Fleet' },
        ],
      });

      // -32601 Method not found
      const unknownMethod = await handleJsonRpcMessage(
        { jsonrpc: '2.0', id: 4, method: 'prompts/list' },
        context
      );
      assert.equal(unknownMethod?.error?.code, -32601);

      // -32600 Invalid Request
      const invalidNonObj = await handleJsonRpcMessage(['not-an-object'], context);
      assert.equal(invalidNonObj?.error?.code, -32600);

      const invalidVersion = await handleJsonRpcMessage(
        { jsonrpc: '1.0', id: 5, method: 'ping' },
        context
      );
      assert.equal(invalidVersion?.error?.code, -32600);

      const invalidMissingMethod = await handleJsonRpcMessage({ jsonrpc: '2.0', id: 6 }, context);
      assert.equal(invalidMissingMethod?.error?.code, -32600);

      // tools/call missing name returns isError: true
      const missingName = await handleJsonRpcMessage(
        { jsonrpc: '2.0', id: 7, method: 'tools/call', params: {} },
        context
      );
      assert.equal((missingName?.result as { isError?: boolean }).isError, true);

      assert.equal(stdoutWrites, 0, 'JSON-RPC handler must never write debug output to stdout');
    } finally {
      process.stdout.write = origWrite;
    }
  });

  it('D-016: deduplicates pulse_open_cockpit UI entrypoints on Track A while preserving Track B entrypoints and env overrides', async () => {
    const trackBRoot = makeTempDir();
    const trackBState = path.join(trackBRoot, 'state');
    const trackBDist = path.join(trackBRoot, 'dist');
    mkdirSync(trackBDist, { recursive: true });
    writeFileSync(
      path.join(trackBDist, 'mcp-app-cockpit.html'),
      '<!-- SPDX-License-Identifier: MIT -->\n<!doctype html><html><body>cockpit-b</body></html>',
      'utf8'
    );
    writeFileSync(
      path.join(trackBDist, 'mcp-app-card.html'),
      '<!-- SPDX-License-Identifier: MIT -->\n<!doctype html><html><body>card-b</body></html>',
      'utf8'
    );

    const trackARoot = makeTempDir();
    const trackAState = path.join(trackARoot, 'state');
    const trackADist = path.join(trackARoot, 'dist');
    mkdirSync(trackADist, { recursive: true });
    mkdirSync(path.join(trackARoot, 'sidecars', 'pulse_cockpit'), { recursive: true });
    writeFileSync(
      path.join(trackARoot, 'sidecars', 'pulse_cockpit', 'sidecar.json'),
      JSON.stringify({ id: 'pulse_cockpit' }),
      'utf8'
    );

    const expectedEntrypoints = [
      { type: 'aux_pane', title: 'Model Pulse', hideFloatingComposer: true },
      { type: 'global', title: 'Pulse Fleet' },
    ];

    const listCockpitTool = async (ctx: Parameters<typeof handleJsonRpcMessage>[1]) => {
      const res = await handleJsonRpcMessage({ jsonrpc: '2.0', id: 'list', method: 'tools/list' }, ctx);
      const tools = (
        res?.result as {
          tools: Array<{ name: string; _meta?: Record<string, unknown> }>;
        }
      ).tools;
      return tools.find((t) => t.name === 'pulse_open_cockpit');
    };

    // Track B (no sidecars/pulse_cockpit/sidecar.json) retains entrypoints
    const trackBCockpit = await listCockpitTool({
      stateDir: trackBState,
      pluginRoot: trackBRoot,
      env: {},
    });
    assert.deepEqual(trackBCockpit?._meta?.ui, {
      resourceUri: MCP_APP_COCKPIT_URI,
      visibility: ['model', 'app'],
    });
    assert.deepEqual(trackBCockpit?._meta?.[MCP_APP_AGY_UI_META_KEY], {
      entrypoints: expectedEntrypoints,
    });

    // Track A (sidecars/pulse_cockpit/sidecar.json present) omits com.google.antigravity/ui completely
    const trackACtx = {
      stateDir: trackAState,
      pluginRoot: trackARoot,
      clientSupportsUi: true,
      env: {},
    };
    const trackACockpit = await listCockpitTool(trackACtx);
    assert.deepEqual(trackACockpit?._meta?.ui, {
      resourceUri: MCP_APP_COCKPIT_URI,
      visibility: ['model', 'app'],
    });
    assert.equal(trackACockpit?._meta?.[MCP_APP_AGY_UI_META_KEY], undefined);
    assert.equal(Object.hasOwn(trackACockpit?._meta ?? {}, MCP_APP_AGY_UI_META_KEY), false);

    // In-chat tools/call for pulse_open_cockpit and pulse_status_card remain unaffected on Track A
    const cockpitCall = await handleJsonRpcMessage(
      { jsonrpc: '2.0', id: 'call-cockpit', method: 'tools/call', params: { name: 'pulse_open_cockpit', arguments: {} } },
      trackACtx
    );
    const cockpitStructured = cockpitCall?.result as { structuredContent?: { kind?: string }; isError?: boolean };
    assert.equal(cockpitStructured.isError, undefined);
    assert.equal(cockpitStructured.structuredContent?.kind, 'pulse_open_cockpit');

    const cardCall = await handleJsonRpcMessage(
      { jsonrpc: '2.0', id: 'call-card', method: 'tools/call', params: { name: 'pulse_status_card', arguments: {} } },
      trackACtx
    );
    const cardStructured = cardCall?.result as { structuredContent?: { kind?: string }; isError?: boolean };
    assert.equal(cardStructured.isError, undefined);
    assert.equal(cardStructured.structuredContent?.kind, 'pulse_status_card');

    // Env overrides: force ON for Track A, force OFF for Track B, auto respects filesystem
    const forcedOn = await listCockpitTool({
      stateDir: trackAState,
      pluginRoot: trackARoot,
      env: { ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS: '1' },
    });
    assert.deepEqual(forcedOn?._meta?.[MCP_APP_AGY_UI_META_KEY], {
      entrypoints: expectedEntrypoints,
    });

    const forcedOnAlias = await listCockpitTool({
      stateDir: trackAState,
      pluginRoot: trackARoot,
      env: { ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS: 'track-b' },
    });
    assert.deepEqual(forcedOnAlias?._meta?.[MCP_APP_AGY_UI_META_KEY], {
      entrypoints: expectedEntrypoints,
    });

    const forcedOff = await listCockpitTool({
      stateDir: trackBState,
      pluginRoot: trackBRoot,
      env: { ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS: '0' },
    });
    assert.equal(forcedOff?._meta?.[MCP_APP_AGY_UI_META_KEY], undefined);

    const forcedOffAlias = await listCockpitTool({
      stateDir: trackBState,
      pluginRoot: trackBRoot,
      env: { ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS: 'track-a' },
    });
    assert.equal(forcedOffAlias?._meta?.[MCP_APP_AGY_UI_META_KEY], undefined);

    const autoTrackA = await listCockpitTool({
      stateDir: trackAState,
      pluginRoot: trackARoot,
      env: { ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS: 'auto' },
    });
    assert.equal(autoTrackA?._meta?.[MCP_APP_AGY_UI_META_KEY], undefined);
  });
});
