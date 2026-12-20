import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

const REPO_ROOT = existsSync(path.resolve(__dirname, '..', 'package.json'))
  ? path.resolve(__dirname, '..')
  : path.resolve(__dirname, '../..');

const tempDirs: string[] = [];

function makeTempDir(prefix = 'pulse-market-test-'): string {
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

function hasCommand(cmd: string): boolean {
  try {
    execFileSync(cmd, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

describe('Track B Marketplace packaging & strict validation contracts', () => {
  it('packs .marketplace-dist/ with strict allowlist, hard exclusions, <= 64-char prefix, and agy --strict pass', () => {
    const packScript = path.join(REPO_ROOT, 'scripts/pack-marketplace.mjs');
    const hasAgy = hasCommand('agy');
    const args = hasAgy ? [packScript, '--json'] : [packScript, '--skip-validate', '--json'];

    const packOut = execFileSync(process.execPath, args, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    const summary = JSON.parse(packOut) as {
      outDir: string;
      pluginName: string;
      version: string;
      fileCount: number;
      mcpAppCockpitBytes: number;
      mcpAppCardBytes: number;
      toolPrefix: string;
      toolCount: number;
      validated: boolean;
    };

    const distDir = path.join(REPO_ROOT, '.marketplace-dist');
    assert.equal(summary.outDir, distDir);
    assert.equal(summary.pluginName, 'model-pulse');
    assert.equal(summary.version, '1.0.0');
    assert.equal(summary.toolPrefix, 'mcp_model-pulse_pulse_');
    assert.equal(summary.toolPrefix.length, 22);
    assert.ok(summary.toolCount >= 6);
    assert.ok(summary.mcpAppCockpitBytes < 250 * 1024);
    assert.ok(summary.mcpAppCardBytes < 120 * 1024);

    // Track B manifest contract
    const manifest = JSON.parse(
      readFileSync(path.join(distDir, '.antigravity-plugin/plugin.json'), 'utf8')
    ) as {
      $schema?: string;
      name: string;
      displayName: string;
      version: string;
      license: string;
      keywords: string[];
      logo: string;
      suggestedPrompts: string[];
    };
    assert.equal(manifest.$schema, 'https://antigravity.google/schemas/v1/plugin.json');
    assert.equal(manifest.name, 'model-pulse');
    assert.equal(manifest.displayName, 'Model Pulse');
    assert.equal(
      /^(Antigravity|Gemini|Claude|Cursor)\b/i.test(manifest.displayName),
      false,
      'Track B displayName must not start with restricted vendor prefixes'
    );
    assert.equal(manifest.version, '1.0.0');
    assert.equal(manifest.license, 'MIT');
    assert.ok(Array.isArray(manifest.keywords) && manifest.keywords.length > 0);
    assert.equal(existsSync(path.join(distDir, manifest.logo)), true);
    assert.ok(Array.isArray(manifest.suggestedPrompts) && manifest.suggestedPrompts.length >= 1);

    // Exact allowlist files present
    for (const rel of [
      '.antigravity-plugin/plugin.json',
      'LICENSE',
      'THIRD_PARTY_NOTICES.md',
      'README.md',
      'hooks.json',
      'mcp_config.json',
      'skills/model-pulse/SKILL.md',
      'assets/logo.svg',
      'dist/hook-probe.cjs',
      'dist/mcp.cjs',
      'dist/mcp-app-cockpit.html',
      'dist/mcp-app-card.html',
    ]) {
      const full = path.join(distDir, rel);
      assert.equal(existsSync(full), true, `Missing Track B allowlist file: ${rel}`);
      assert.ok(statSync(full).size > 0, `Empty Track B allowlist file: ${rel}`);
    }

    // Hard exclusions absent
    for (const forbidden of [
      'sidecars',
      'rules',
      'AGENTS.md',
      '.agents',
      'plugin.json',
      'bin',
      'dist/cli.cjs',
    ]) {
      assert.equal(
        existsSync(path.join(distDir, forbidden)),
        false,
        `Forbidden artifact present in .marketplace-dist/: ${forbidden}`
      );
    }

    // Crypto-free hook probe invariant
    const hookText = readFileSync(path.join(distDir, 'dist/hook-probe.cjs'), 'utf8');
    assert.equal(hookText.includes('node:crypto'), false);

    // Query packaged dist/mcp.cjs and confirm 64-char tool prefix ceiling (L-023)
    const stateDir = makeTempDir('pulse-market-state-');
    const cleanEnv: NodeJS.ProcessEnv = { ...process.env };
    for (const key of Object.keys(cleanEnv)) {
      if (
        key.startsWith('ANTIGRAVITY_') ||
        key.startsWith('PULSE_') ||
        key === 'PLUGIN_ROOT' ||
        key === 'PLUGIN_DATA' ||
        key === 'CLAUDE_PLUGIN_DATA'
      ) {
        delete cleanEnv[key];
      }
    }
    cleanEnv.ANTIGRAVITY_PULSE_STATE_DIR = stateDir;

    const mcpOut = execFileSync(process.execPath, [path.join(distDir, 'dist/mcp.cjs')], {
      input:
        [
          JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
          JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
          JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
        ].join('\n') + '\n',
      encoding: 'utf8',
      env: cleanEnv,
    });
    const listResp = mcpOut
      .trim()
      .split('\n')
      .map(
        (line) =>
          JSON.parse(line) as {
            id?: number;
            result?: {
              tools?: Array<{
                name: string;
                _meta?: {
                  ui?: { resourceUri?: string; visibility?: string[] };
                  'com.google.antigravity/ui'?: {
                    entrypoints?: Array<{ type: string; title: string; hideFloatingComposer?: boolean }>;
                  };
                };
              }>;
            };
          }
      )
      .find((msg) => msg.id === 2);
    const tools = listResp?.result?.tools ?? [];
    assert.equal(tools.length, 6);
    for (const tool of tools) {
      const fullName = `mcp_model-pulse_pulse_${tool.name}`;
      assert.ok(fullName.length <= 64, `Tool name exceeds 64 chars: ${fullName}`);
    }
    const cockpitTool = tools.find((t) => t.name === 'pulse_open_cockpit');
    assert.equal(cockpitTool?._meta?.ui?.resourceUri, 'ui://model-pulse/cockpit.html');
    assert.deepEqual(cockpitTool?._meta?.['com.google.antigravity/ui']?.entrypoints, [
      { type: 'aux_pane', title: 'Model Pulse', hideFloatingComposer: true },
      { type: 'global', title: 'Pulse Fleet' },
    ]);

    // Strict agy validation on Track B bundle (when agy CLI is installed)
    if (hasAgy) {
      const validateRaw = execFileSync(
        'agy',
        ['plugin', 'validate', distDir, '--strict', '--json'],
        { encoding: 'utf8' }
      );
      const report = JSON.parse(validateRaw) as {
        findings: unknown[];
        components: { sidecars: number; rules: number; hooks: number; mcpServers: number; skills: number };
      };
      assert.deepEqual(report.findings, []);
      assert.equal(report.components.sidecars, 0);
      assert.equal(report.components.rules, 0);
      assert.equal(report.components.hooks, 1);
      assert.equal(report.components.mcpServers, 1);
      assert.equal(report.components.skills, 1);
    }
  });

  it('verifies .marketplace-dist/ is gitignored while dist/mcp-app-*.html remain tracked-eligible (D-005)', () => {
    const checkIgnored = (target: string): boolean => {
      try {
        execFileSync('git', ['check-ignore', target], { cwd: REPO_ROOT, stdio: 'ignore' });
        return true;
      } catch {
        return false;
      }
    };

    assert.equal(checkIgnored('.marketplace-dist/'), true, '.marketplace-dist/ must be gitignored');
    assert.equal(
      checkIgnored('dist/mcp-app-cockpit.html'),
      false,
      'D-005: dist/mcp-app-cockpit.html must NOT be gitignored'
    );
    assert.equal(
      checkIgnored('dist/mcp-app-card.html'),
      false,
      'D-005: dist/mcp-app-card.html must NOT be gitignored'
    );
  });
});
