#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.resolve(REPO_ROOT, '.marketplace-dist');

const MCP_APP_COCKPIT_MAX_BYTES = 250 * 1024;
const MCP_APP_CARD_MAX_BYTES = 120 * 1024;
const MAX_MCP_TOOL_NAME_LEN = 64;

const ALLOWLIST = [
  '.antigravity-plugin/plugin.json',
  'hooks.json',
  'mcp_config.json',
  'skills/model-pulse/SKILL.md',
  'assets/logo.svg',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'README.md',
  'dist/hook-probe.cjs',
  'dist/mcp.cjs',
  'dist/mcp-app-cockpit.html',
  'dist/mcp-app-card.html',
];

const FORBIDDEN_PATHS = [
  'sidecars',
  'rules',
  'AGENTS.md',
  '.agents',
  'plugin.json',
  'dist/cli.cjs',
  'bin',
];

function parseArgs(argv) {
  let skipValidate = false;
  let jsonOutput = false;
  for (const arg of argv) {
    if (arg === '--skip-validate') {
      skipValidate = true;
    } else if (arg === '--json') {
      jsonOutput = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return { skipValidate, jsonOutput };
}

function queryMcpTools(mcpBundlePath) {
  const tempStateDir = mkdtempSync(path.join(os.tmpdir(), 'pulse-pack-mcp-'));
  try {
    const cleanEnv = { ...process.env };
    for (const key of Object.keys(cleanEnv)) {
      if (
        key.startsWith('ANTIGRAVITY_') ||
        key.startsWith('PULSE_') ||
        key === 'PLUGIN_DATA' ||
        key === 'CLAUDE_PLUGIN_DATA'
      ) {
        delete cleanEnv[key];
      }
    }
    cleanEnv.ANTIGRAVITY_PULSE_STATE_DIR = tempStateDir;

    const stdout = execFileSync(process.execPath, [mcpBundlePath], {
      input:
        [
          JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
          JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
          JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
        ].join('\n') + '\n',
      encoding: 'utf8',
      env: cleanEnv,
    });

    const lines = stdout
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const listResp = lines.find((msg) => msg && msg.id === 2);
    const tools = listResp?.result?.tools;
    if (!Array.isArray(tools) || tools.length === 0) {
      throw new Error('Failed to retrieve non-empty tools/list from packaged dist/mcp.cjs');
    }
    return tools;
  } finally {
    rmSync(tempStateDir, { recursive: true, force: true });
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  // Safety guard: strictly wipe only <REPO_ROOT>/.marketplace-dist
  if (
    OUT_DIR !== path.join(REPO_ROOT, '.marketplace-dist') ||
    !OUT_DIR.endsWith(`${path.sep}.marketplace-dist`)
  ) {
    throw new Error(`Refusing to remove unsafe output path: ${OUT_DIR}`);
  }

  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const fileBytes = {};
  let totalBytes = 0;

  for (const rel of ALLOWLIST) {
    const srcPath = path.join(REPO_ROOT, rel);
    if (!existsSync(srcPath) || !statSync(srcPath).isFile()) {
      throw new Error(`Missing required Marketplace file: ${rel}`);
    }
    const destPath = path.join(OUT_DIR, rel);
    mkdirSync(path.dirname(destPath), { recursive: true });
    copyFileSync(srcPath, destPath);
    if (process.platform !== 'win32') {
      chmodSync(destPath, rel === 'dist/mcp.cjs' ? 0o755 : 0o644);
    }
    const size = statSync(destPath).size;
    fileBytes[rel] = size;
    totalBytes += size;
  }

  for (const forbidden of FORBIDDEN_PATHS) {
    if (existsSync(path.join(OUT_DIR, forbidden))) {
      throw new Error(`Forbidden Track A / governance artifact leaked into .marketplace-dist: ${forbidden}`);
    }
  }

  const hookText = readFileSync(path.join(OUT_DIR, 'dist/hook-probe.cjs'), 'utf8');
  if (hookText.includes('node:crypto')) {
    throw new Error('Packaged dist/hook-probe.cjs must not reference node:crypto (D-010 / L-020)');
  }

  const cockpitBytes = fileBytes['dist/mcp-app-cockpit.html'];
  const cardBytes = fileBytes['dist/mcp-app-card.html'];
  if (cockpitBytes >= MCP_APP_COCKPIT_MAX_BYTES) {
    throw new Error(
      `dist/mcp-app-cockpit.html exceeds cap: ${cockpitBytes} B >= ${MCP_APP_COCKPIT_MAX_BYTES} B`
    );
  }
  if (cardBytes >= MCP_APP_CARD_MAX_BYTES) {
    throw new Error(
      `dist/mcp-app-card.html exceeds cap: ${cardBytes} B >= ${MCP_APP_CARD_MAX_BYTES} B`
    );
  }

  const manifest = JSON.parse(
    readFileSync(path.join(OUT_DIR, '.antigravity-plugin/plugin.json'), 'utf8')
  );
  const mcpConfig = JSON.parse(readFileSync(path.join(OUT_DIR, 'mcp_config.json'), 'utf8'));
  const serverKeys = Object.keys(mcpConfig?.mcpServers ?? {});
  if (serverKeys.length !== 1 || serverKeys[0] !== 'pulse') {
    throw new Error(`Expected mcp_config.json server key ["pulse"], got ${JSON.stringify(serverKeys)}`);
  }

  const tools = queryMcpTools(path.join(OUT_DIR, 'dist/mcp.cjs'));
  const prefix = `mcp_${manifest.name}_${serverKeys[0]}_`;
  if (prefix !== 'mcp_model-pulse_pulse_') {
    throw new Error(`Unexpected Track B MCP prefix: "${prefix}"`);
  }
  for (const tool of tools) {
    const fullName = `${prefix}${tool.name}`;
    if (fullName.length > MAX_MCP_TOOL_NAME_LEN) {
      throw new Error(
        `Track B MCP tool exceeds ${MAX_MCP_TOOL_NAME_LEN}-char ceiling: ${fullName} (${fullName.length})`
      );
    }
  }

  let validation = null;
  if (!opts.skipValidate) {
    const validateRaw = execFileSync(
      'agy',
      ['plugin', 'validate', OUT_DIR, '--strict', '--json'],
      { encoding: 'utf8' }
    );
    validation = JSON.parse(validateRaw);
    if (!Array.isArray(validation.findings) || validation.findings.length !== 0) {
      throw new Error(
        `agy strict validation reported findings: ${JSON.stringify(validation.findings)}`
      );
    }
    const c = validation.components ?? {};
    if (
      c.sidecars !== 0 ||
      c.rules !== 0 ||
      c.hooks !== 1 ||
      c.mcpServers !== 1 ||
      c.skills !== 1
    ) {
      throw new Error(`Unexpected Track B components: ${JSON.stringify(c)}`);
    }
  }

  const summary = {
    outDir: OUT_DIR,
    pluginName: manifest.name,
    version: manifest.version,
    fileCount: ALLOWLIST.length,
    totalBytes,
    mcpAppCockpitBytes: cockpitBytes,
    mcpAppCardBytes: cardBytes,
    toolPrefix: prefix,
    toolCount: tools.length,
    validated: !opts.skipValidate,
    components: validation?.components ?? null,
  };

  if (opts.jsonOutput) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(
      `[pack:marketplace] Packed ${summary.fileCount} files (${summary.totalBytes} B) into .marketplace-dist/ ` +
        `(name=${summary.pluginName}, v${summary.version}, prefix=${summary.toolPrefix}, tools=${summary.toolCount})`
    );
    console.log(
      `  - dist/mcp-app-cockpit.html: ${cockpitBytes} B (< ${MCP_APP_COCKPIT_MAX_BYTES} B)`
    );
    console.log(
      `  - dist/mcp-app-card.html: ${cardBytes} B (< ${MCP_APP_CARD_MAX_BYTES} B)`
    );
    if (summary.validated) {
      console.log(
        `  - agy --strict: 0 findings (sidecars=${summary.components.sidecars}, rules=${summary.components.rules}, hooks=${summary.components.hooks}, mcpServers=${summary.components.mcpServers}, skills=${summary.components.skills})`
      );
    } else {
      console.log('  - agy --strict: skipped (--skip-validate)');
    }
  }
}

try {
  main();
} catch (err) {
  console.error('[pack:marketplace] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
}
