import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  listMcpAppResources,
  MCP_RESOURCE_NOT_FOUND_CODE,
  McpResourceNotFoundError,
  readMcpAppResource,
} from '../../src/mcp/app-resources';
import {
  MCP_APP_AGY_UI_META_KEY,
  MCP_APP_CARD_MAX_BYTES,
  MCP_APP_CARD_URI,
  MCP_APP_COCKPIT_MAX_BYTES,
  MCP_APP_COCKPIT_URI,
  MCP_APP_MIME_TYPE,
} from '../../src/types/mcp-app';

const REPO_ROOT = existsSync(path.resolve(__dirname, '..', 'package.json'))
  ? path.resolve(__dirname, '..')
  : path.resolve(__dirname, '..', '..');

const tempDirs: string[] = [];

function makeTempDir(prefix = 'pulse-mcp-res-'): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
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

describe('mcp/app-resources — SEP-1865 ui:// resource descriptors, byte caps & compiled bundle hygiene', () => {
  it('lists exact cockpit and card descriptors with immutable _meta and MIME type', () => {
    const first = listMcpAppResources();
    assert.equal(first.length, 2);

    const cockpit = first.find((r) => r.uri === MCP_APP_COCKPIT_URI);
    assert.ok(cockpit);
    assert.equal(cockpit.mimeType, MCP_APP_MIME_TYPE);
    assert.deepEqual(cockpit._meta, {
      ui: {
        prefersBorder: false,
        csp: { connectDomains: [], resourceDomains: [] },
      },
    });

    const card = first.find((r) => r.uri === MCP_APP_CARD_URI);
    assert.ok(card);
    assert.equal(card.mimeType, MCP_APP_MIME_TYPE);
    assert.deepEqual(card._meta, {
      ui: {
        prefersBorder: false,
        csp: { connectDomains: [], resourceDomains: [] },
      },
      [MCP_APP_AGY_UI_META_KEY]: {
        scrollable: false,
      },
    });

    // Mutating returned _meta must not corrupt subsequent calls
    const mutatedDomains: string[] = cockpit._meta.ui.csp?.connectDomains ?? [];
    mutatedDomains.push('https://evil.example');
    if (card._meta[MCP_APP_AGY_UI_META_KEY]) {
      card._meta[MCP_APP_AGY_UI_META_KEY].scrollable = true;
    }
    const second = listMcpAppResources();
    assert.deepEqual(second[0]._meta.ui.csp?.connectDomains, []);
    assert.equal(second[1]._meta[MCP_APP_AGY_UI_META_KEY]?.scrollable, false);
  });

  it('enforces strict byte caps, rejects missing bundles, and throws -32002 on unknown URIs', () => {
    const fakeDist = makeTempDir();

    // Unknown URI -> McpResourceNotFoundError (-32002)
    assert.throws(
      () => readMcpAppResource('ui://model-pulse/does-not-exist.html', { distDir: fakeDist }),
      (err: unknown) => {
        assert.ok(err instanceof McpResourceNotFoundError);
        assert.equal(err.code, MCP_RESOURCE_NOT_FOUND_CODE);
        assert.equal(err.code, -32002);
        return true;
      }
    );

    // Missing bundle file in explicit distDir throws clean error (no fallback)
    assert.throws(
      () => readMcpAppResource(MCP_APP_COCKPIT_URI, { distDir: fakeDist }),
      /missing/i
    );

    // Exact cap passes; cap + 1 rejects
    const cockpitFile = path.join(fakeDist, 'mcp-app-cockpit.html');
    writeFileSync(cockpitFile, Buffer.alloc(MCP_APP_COCKPIT_MAX_BYTES, 'a'));
    const okCockpit = readMcpAppResource(MCP_APP_COCKPIT_URI, { distDir: fakeDist });
    assert.equal(okCockpit.contents.length, 1);
    assert.equal(okCockpit.contents[0].uri, MCP_APP_COCKPIT_URI);
    assert.equal(okCockpit.contents[0].mimeType, MCP_APP_MIME_TYPE);
    assert.equal(Buffer.byteLength(okCockpit.contents[0].text, 'utf8'), MCP_APP_COCKPIT_MAX_BYTES);

    writeFileSync(cockpitFile, Buffer.alloc(MCP_APP_COCKPIT_MAX_BYTES + 1, 'a'));
    assert.throws(
      () => readMcpAppResource(MCP_APP_COCKPIT_URI, { distDir: fakeDist }),
      /exceeds byte cap/i
    );

    const cardFile = path.join(fakeDist, 'mcp-app-card.html');
    writeFileSync(cardFile, Buffer.alloc(MCP_APP_CARD_MAX_BYTES, 'b'));
    const okCard = readMcpAppResource(MCP_APP_CARD_URI, { distDir: fakeDist });
    assert.equal(okCard.contents[0]._meta[MCP_APP_AGY_UI_META_KEY]?.scrollable, false);

    writeFileSync(cardFile, Buffer.alloc(MCP_APP_CARD_MAX_BYTES + 1, 'b'));
    assert.throws(
      () => readMcpAppResource(MCP_APP_CARD_URI, { distDir: fakeDist }),
      /exceeds byte cap/i
    );
  });

  it('validates compiled dist/mcp-app-cockpit.html and dist/mcp-app-card.html budgets, SPDX headers, CSP purity, and tree-shaken fetch()', () => {
    const distDir = path.join(REPO_ROOT, 'dist');
    const checks = [
      {
        uri: MCP_APP_COCKPIT_URI,
        fileName: 'mcp-app-cockpit.html',
        maxBytes: MCP_APP_COCKPIT_MAX_BYTES,
        expectScrollableFalse: false,
      },
      {
        uri: MCP_APP_CARD_URI,
        fileName: 'mcp-app-card.html',
        maxBytes: MCP_APP_CARD_MAX_BYTES,
        expectScrollableFalse: true,
      },
    ];

    for (const check of checks) {
      const fullPath = path.join(distDir, check.fileName);
      assert.equal(existsSync(fullPath), true, `Expected compiled bundle ${fullPath}`);
      const buf = readFileSync(fullPath);
      assert.ok(
        buf.byteLength < check.maxBytes,
        `Expected ${check.fileName} (${buf.byteLength} B) < ${check.maxBytes} B`
      );

      const res = readMcpAppResource(check.uri, { distDir });
      assert.equal(res.contents.length, 1);
      assert.equal(res.contents[0].mimeType, MCP_APP_MIME_TYPE);
      if (check.expectScrollableFalse) {
        assert.equal(res.contents[0]._meta[MCP_APP_AGY_UI_META_KEY]?.scrollable, false);
      }

      const html = res.contents[0].text;
      assert.match(html, /SPDX-License-Identifier:\s*MIT/);
      assert.equal(html.includes('node:crypto'), false, `${check.fileName} must not bundle node:crypto`);
      assert.equal(
        /\b(?:src|href)\s*=\s*["']https?:\/\//i.test(html),
        false,
        `${check.fileName} must not contain external http(s) src/href`
      );
      assert.equal(
        /url\(\s*["']?https?:\/\//i.test(html),
        false,
        `${check.fileName} must not contain external CSS url(http...)`
      );
      assert.equal(
        /@import\s+(?:url\(\s*)?["']?https?:\/\//i.test(html),
        false,
        `${check.fileName} must not contain external @import`
      );
      assert.equal(
        /\bfetch\s*\(/.test(html),
        false,
        `${check.fileName} must have zero surviving fetch() calls after esbuild tree-shaking`
      );
      assert.equal(
        /<script[^>]+src=/i.test(html),
        false,
        `${check.fileName} must inline JS with zero external <script src=...>`
      );
    }
  });
});
