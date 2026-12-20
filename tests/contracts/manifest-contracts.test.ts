import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { MCP_TOOL_DEFINITIONS } from '../../src/mcp/server';

const REPO_ROOT = existsSync(path.resolve(__dirname, '..', 'package.json'))
  ? path.resolve(__dirname, '..')
  : path.resolve(__dirname, '../..');

const tempDirs: string[] = [];

function makeTempDir(prefix = 'pulse-contract-test-'): string {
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

function readRepoJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(path.join(REPO_ROOT, relPath), 'utf8')) as T;
}

describe('package.json & plugin manifest contracts', () => {
  it('enforces zero runtime dependencies, ext-apps@2.2.0 devDep, scripts, .gitignore, and strict files allowlist', () => {
    const pkg = readRepoJson<{
      version: string;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      scripts?: Record<string, string>;
      files?: string[];
    }>('package.json');

    assert.equal(pkg.version, '1.0.0');
    assert.equal(Object.keys(pkg.dependencies ?? {}).length, 0);
    assert.equal(pkg.devDependencies?.['@modelcontextprotocol/ext-apps'], '2.2.0');
    assert.ok(pkg.devDependencies?.esbuild);
    assert.ok(pkg.devDependencies?.typescript);
    assert.ok(pkg.devDependencies?.['@types/node']);

    for (const scriptName of [
      'build',
      'pack:marketplace',
      'typecheck',
      'test',
      'install:global',
      'verify:context',
      'preview',
    ]) {
      assert.ok(pkg.scripts?.[scriptName], `Missing script "${scriptName}"`);
    }

    const files = new Set(pkg.files ?? []);
    for (const forbidden of [
      '.agents',
      '.agents/',
      '.antigravity-plugin',
      '.antigravity-plugin/',
      'rules',
      'rules/',
      'src',
      'src/',
      'tests',
      'tests/',
      '.stitch',
      '.stitch/',
      'AGENTS.md',
    ]) {
      assert.equal(files.has(forbidden), false, `Forbidden entry in files: ${forbidden}`);
    }

    const gitignoreLines = readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'));
    assert.ok(
      gitignoreLines.includes('.marketplace-dist/') || gitignoreLines.includes('.marketplace-dist'),
      '.gitignore must ignore .marketplace-dist/'
    );
    assert.equal(gitignoreLines.includes('dist/'), false, 'D-005: dist/ MUST remain git-tracked');
    assert.equal(gitignoreLines.includes('dist'), false, 'D-005: dist/ MUST remain git-tracked');
    assert.equal(
      gitignoreLines.includes('sidecars/pulse_cockpit/dist/'),
      false,
      'D-005: sidecars/pulse_cockpit/dist/ MUST remain git-tracked'
    );
  });

  it('validates plugin.json, hooks.json (L-006), mcp_config.json, sidecar.json (D-002), and SKILL.md (D-007)', () => {
    const plugin = readRepoJson<{
      $schema?: string;
      name: string;
      displayName: string;
      version: string;
      license: string;
      keywords: string[];
      logo: string;
      suggestedPrompts: string[];
    }>('plugin.json');
    assert.equal(plugin.$schema, 'https://antigravity.google/schemas/v1/plugin.json');
    assert.equal(plugin.name, 'antigravity-pulse');
    assert.equal(plugin.displayName, 'Model Pulse');
    assert.equal(plugin.version, '1.0.0');
    assert.equal(plugin.license, 'MIT');
    assert.ok(Array.isArray(plugin.keywords) && plugin.keywords.length > 0);
    assert.equal(existsSync(path.join(REPO_ROOT, plugin.logo)), true);
    assert.ok(Array.isArray(plugin.suggestedPrompts) && plugin.suggestedPrompts.length >= 1);
    assert.ok(
      plugin.suggestedPrompts.some((prompt) => prompt.includes('pulse_open_cockpit')),
      'plugin.json suggestedPrompts should cover pulse_open_cockpit'
    );

    const hooks = readRepoJson<
      Record<
        string,
        {
          PreToolUse: Array<{ matcher: string; hooks: Array<{ type: string; command: string; timeout: number }> }>;
          PostToolUse: Array<{ matcher: string; hooks: Array<{ type: string; command: string; timeout: number }> }>;
          PreInvocation: Array<{ type: string; command: string; timeout: number }>;
          PostInvocation: Array<{ type: string; command: string; timeout: number }>;
          Stop: Array<{ type: string; command: string; timeout: number }>;
        }
      >
    >('hooks.json');
    const group = hooks['pulse-telemetry'];
    assert.ok(group, 'hooks.json must contain "pulse-telemetry" wrapper');
    assert.equal(group.PreToolUse[0].matcher, '*');
    assert.equal(group.PreToolUse[0].hooks[0].command, 'node ./dist/hook-probe.cjs');
    assert.equal(group.PreToolUse[0].hooks[0].timeout, 5);
    assert.equal(group.PostToolUse[0].matcher, '*');
    assert.equal(group.PostToolUse[0].hooks[0].command, 'node ./dist/hook-probe.cjs');
    assert.equal(group.PostToolUse[0].hooks[0].timeout, 5);
    for (const flatEvent of ['PreInvocation', 'PostInvocation', 'Stop'] as const) {
      assert.equal(group[flatEvent][0].type, 'command');
      assert.equal(group[flatEvent][0].command, 'node ./dist/hook-probe.cjs');
      assert.equal(group[flatEvent][0].timeout, 5);
    }

    const mcp = readRepoJson<{
      mcpServers: Record<string, { command: string; args: string[] }>;
    }>('mcp_config.json');
    assert.equal(Object.hasOwn(mcp.mcpServers, 'antigravity-pulse'), false, 'L-023: legacy long MCP server key must be removed');
    assert.equal(mcp.mcpServers['pulse'].command, 'node');
    assert.deepEqual(mcp.mcpServers['pulse'].args, ['dist/mcp.cjs']);

    // Permanent L-023 64-character MCP tool prefix ceiling across Track A (28ch) & Track B (22ch)
    const serverKeys = Object.keys(mcp.mcpServers);
    assert.deepEqual(serverKeys, ['pulse']);
    const toolNamesToVerify = Array.from(
      new Set([
        ...MCP_TOOL_DEFINITIONS.map((t) => t.name),
        'pulse_open_cockpit',
        'pulse_app_poll_snapshot',
        'pulse_app_set_config',
      ])
    );
    for (const serverKey of serverKeys) {
      const trackAPrefix: string = `mcp_${plugin.name}_${serverKey}_`;
      const trackBPrefix: string = `mcp_model-pulse_${serverKey}_`;
      assert.equal(trackAPrefix.length, 28);
      assert.equal(trackBPrefix.length, 22);
      for (const toolName of toolNamesToVerify) {
        assert.ok(
          (trackAPrefix + toolName).length <= 64,
          `Track A MCP tool name exceeds 64 chars: ${trackAPrefix + toolName}`
        );
        assert.ok(
          (trackBPrefix + toolName).length <= 64,
          `Track B MCP tool name exceeds 64 chars: ${trackBPrefix + toolName}`
        );
      }
    }

    const sidecar = readRepoJson<{
      command: string;
      args: string[];
      has_web_ui: boolean;
      ui_config: { views: Array<{ path: string; entrypoint: string; title: string }> };
    }>('sidecars/pulse_cockpit/sidecar.json');
    assert.equal(sidecar.command, 'node');
    assert.deepEqual(sidecar.args, ['dist/server.mjs']);
    assert.equal(sidecar.has_web_ui, true);
    assert.deepEqual(
      sidecar.ui_config.views.map((v) => ({ path: v.path, entrypoint: v.entrypoint })),
      [
        { path: '/hud', entrypoint: 'SIDECAR_UI_ENTRYPOINT_AUX_PANE' },
        { path: '/fleet', entrypoint: 'SIDECAR_UI_ENTRYPOINT_SIDEBAR' },
      ]
    );

    assert.equal(existsSync(path.join(REPO_ROOT, 'rules')), false, 'D-007: root rules/ forbidden');
    const skillText = readFileSync(path.join(REPO_ROOT, 'skills/model-pulse/SKILL.md'), 'utf8');
    assert.match(skillText, /^---\n[\s\S]*name:\s*model-pulse[\s\S]*\n---/);
    assert.ok(skillText.includes('sidecar://antigravity-pulse/pulse_cockpit/hud'));
    assert.ok(Buffer.byteLength(skillText, 'utf8') < 18000);
    assert.ok(skillText.includes('recommendedSubagentModel'));
    assert.ok(skillText.includes('recommendedDisplayModel'));
    assert.ok(skillText.includes('thirdPartyWeeklyRemainingPct'));
    assert.ok(skillText.includes('bottleneckBucket'));
    assert.ok(skillText.includes('crossFamilyFallbackSuggested'));
    assert.ok(skillText.includes('flash_lite'));
    assert.ok(skillText.includes('reason'));
    assert.ok(skillText.includes('warnings'));
    assert.ok(skillText.includes('embedTag'));
    assert.ok(skillText.includes('sidecarPill'));
    assert.equal(
      skillText.includes('"inherit" | "argon" | "flash"'),
      false,
      'Deprecated argon enum must not appear in SKILL.md'
    );
    assert.equal(
      /\|\s*`argon`\s*\|/i.test(skillText),
      false,
      'SKILL.md decision table must not recommend argon'
    );
    assert.equal(
      /recommendedSubagentModel[^\n]*argon/i.test(skillText),
      false,
      'SKILL.md recommendedSubagentModel must not list argon'
    );
    assert.equal(
      skillText.includes('recommendedTier'),
      false,
      'Deprecated field name recommendedTier must not appear in SKILL.md'
    );
    assert.equal(
      skillText.includes('quotaPressure'),
      false,
      'Nonexistent field quotaPressure must not appear in SKILL.md'
    );
    assert.equal(
      skillText.includes('swarmDensity'),
      false,
      'Nonexistent field swarmDensity must not appear in SKILL.md'
    );
  });

  it('verifies bin/ launchers (permissions, line endings, agy-node fallback) and all 7 prebuilt dist bundles', () => {
    const shLauncher = readFileSync(path.join(REPO_ROOT, 'bin/agy-pulse'), 'utf8');
    assert.equal(shLauncher.includes('\r\n'), false, 'bin/agy-pulse must use LF');
    assert.ok(shLauncher.includes('agy-node'));
    if (process.platform !== 'win32') {
      assert.equal((statSync(path.join(REPO_ROOT, 'bin/agy-pulse')).mode & 0o111) !== 0, true);
    }

    const cmdLauncher = readFileSync(path.join(REPO_ROOT, 'bin/agy-pulse.cmd'), 'utf8');
    assert.equal(cmdLauncher.includes('\r\n'), true, 'bin/agy-pulse.cmd must use CRLF');
    assert.ok(cmdLauncher.includes('agy-node.exe'));

    const ps1Launcher = readFileSync(path.join(REPO_ROOT, 'bin/agy-pulse.ps1'), 'utf8');
    assert.equal(ps1Launcher.includes('\r\n'), true, 'bin/agy-pulse.ps1 must use CRLF');
    assert.ok(ps1Launcher.includes('agy-node.exe'));

    const expectedBundles = [
      'dist/hook-probe.cjs',
      'dist/mcp.cjs',
      'dist/cli.cjs',
      'dist/mcp-app-cockpit.html',
      'dist/mcp-app-card.html',
      'sidecars/pulse_cockpit/dist/server.mjs',
      'sidecars/pulse_cockpit/dist/ui.js',
    ];
    for (const rel of expectedBundles) {
      const full = path.join(REPO_ROOT, rel);
      assert.equal(existsSync(full), true, `Missing bundle ${rel}`);
      const content = readFileSync(full, 'utf8');
      assert.ok(content.length > 0, `Empty bundle ${rel}`);
      assert.ok(
        content.includes('Copyright (c) 2026 springtian <springtian@gmail.com>'),
        `Missing SPDX MIT copyright header in ${rel}`
      );
    }

    const hookBundle = readFileSync(path.join(REPO_ROOT, 'dist/hook-probe.cjs'), 'utf8');
    assert.equal(hookBundle.includes('node:crypto'), false, 'D-010/L-020: hook-probe must stay crypto-free');

    const htmlBudgets: Array<[string, number]> = [
      ['dist/mcp-app-cockpit.html', 250 * 1024],
      ['dist/mcp-app-card.html', 120 * 1024],
    ];
    for (const [rel, maxBytes] of htmlBudgets) {
      const html = readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      const byteLen = Buffer.byteLength(html, 'utf8');
      assert.ok(byteLen < maxBytes, `${rel} exceeds byte budget: ${byteLen} >= ${maxBytes}`);
      const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '');
      assert.equal(
        /\bfetch\s*\(/.test(withoutComments),
        false,
        `${rel} must not contain fetch( calls under default-src 'none'`
      );
      assert.equal(/\bnew\s+Function\b/.test(withoutComments), false, `${rel} must not use new Function`);
      assert.equal(
        /(?<![A-Za-z0-9_$])eval\s*\(/.test(withoutComments),
        false,
        `${rel} must not use eval(`
      );
      assert.equal(
        /<script[^>]*\bsrc=/i.test(withoutComments),
        false,
        `${rel} must not load external scripts`
      );
      assert.equal(
        /(?:src|href)\s*=\s*["']?\s*https?:\/\//i.test(withoutComments) ||
          /url\(\s*["']?\s*https?:\/\//i.test(withoutComments) ||
          /@import\s+(?:url\(\s*)?["']?\s*https?:\/\//i.test(withoutComments),
        false,
        `${rel} must not reference external http(s) resources`
      );
    }

    const serverBundle = readFileSync(
      path.join(REPO_ROOT, 'sidecars/pulse_cockpit/dist/server.mjs'),
      'utf8'
    );
    assert.match(serverBundle, /import\s*\{[^}]*SidecarApp[^}]*\}\s*from\s*["']sidecar_sdk["']/);
    assert.ok(serverBundle.includes('new Response('));
    assert.ok(serverBundle.includes("default-src 'self'; script-src 'self';"));
  });
});

describe('runtime smoke tests: hook-probe, cli, mcp & inode-preserving installer', () => {
  it('hook-probe.cjs fails open cleanly and emits {"decision":"allow"} for PreToolUse and {} otherwise', () => {
    const stateDir = makeTempDir('pulse-hook-state-');
    const hookBundle = path.join(REPO_ROOT, 'dist/hook-probe.cjs');
    const env = { ...process.env, ANTIGRAVITY_PULSE_STATE_DIR: stateDir };

    const preToolOut = execFileSync(process.execPath, [hookBundle], {
      input: JSON.stringify({
        hookEventName: 'PreToolUse',
        conversationId: '198d5aa0-44bb-4273-9a52-b83805a34a3a',
        toolName: 'run_command',
      }),
      encoding: 'utf8',
      env,
    }).trim();
    assert.deepEqual(JSON.parse(preToolOut), { decision: 'allow' });

    for (const input of [
      JSON.stringify({ hookEventName: 'Stop', conversationId: '198d5aa0-44bb-4273-9a52-b83805a34a3a' }),
      JSON.stringify({ hookEventName: 'PreInvocation', conversationId: '198d5aa0-44bb-4273-9a52-b83805a34a3a' }),
      JSON.stringify({ hookEventName: 'PostToolUse', conversationId: '198d5aa0-44bb-4273-9a52-b83805a34a3a' }),
      '{corrupt-json',
      '',
    ]) {
      const out = execFileSync(process.execPath, [hookBundle], {
        input,
        encoding: 'utf8',
        env,
      }).trim();
      assert.deepEqual(JSON.parse(out), {});
    }
  });

  it('cli.cjs and mcp.cjs Stage 3 entrypoints respond with production contracts', () => {
    const stateDir = makeTempDir('pulse-cli-state-');
    const env = {
      ...process.env,
      ANTIGRAVITY_PULSE_STATE_DIR: stateDir,
      ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS: '',
      PLUGIN_ROOT: '',
      ANTIGRAVITY_LS_ADDRESS: '',
      ANTIGRAVITY_CSRF_TOKEN: '',
      ANTIGRAVITY_CONVERSATION_ID: '',
    };

    const ver = execFileSync(process.execPath, [path.join(REPO_ROOT, 'dist/cli.cjs'), '--version'], {
      encoding: 'utf8',
      env,
    }).trim();
    assert.equal(ver, 'antigravity-pulse v1.0.0');

    const statusRaw = execFileSync(
      process.execPath,
      [path.join(REPO_ROOT, 'dist/cli.cjs'), 'status', '--format', 'json'],
      { encoding: 'utf8', env }
    );
    const statusJson = JSON.parse(statusRaw) as {
      schemaVersion: number;
      hostConnected: boolean;
      statusClass: string;
    };
    assert.equal(statusJson.schemaVersion, 1);
    assert.equal(statusJson.hostConnected, false);
    assert.equal(statusJson.statusClass, 'disconnected');

    const mcpOut = execFileSync(process.execPath, [path.join(REPO_ROOT, 'dist/mcp.cjs')], {
      input: [
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
        JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
        JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' }),
      ].join('\n') + '\n',
      encoding: 'utf8',
      env,
    });
    const responses = mcpOut
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { id: number; result?: Record<string, unknown> });
    assert.equal(responses.length, 3);
    assert.equal(responses[0].id, 1);
    assert.deepEqual(responses[1].result, {});
    const tools =
      (
        responses[2].result as {
          tools?: Array<{
            name: string;
            _meta?: {
              ui?: { visibility?: string[]; resourceUri?: string };
              'com.google.antigravity/ui'?: {
                entrypoints?: Array<{ type: string; title: string; hideFloatingComposer?: boolean }>;
              };
            };
          }>;
        }
      )?.tools ?? [];
    assert.deepEqual(
      tools.map((t) => t.name).sort(),
      [
        'pulse_app_poll_snapshot',
        'pulse_app_set_config',
        'pulse_get_compute_budget',
        'pulse_open_cockpit',
        'pulse_set_preference',
        'pulse_status_card',
      ]
    );
    const modelVisible = tools
      .filter((t) => {
        const vis = t._meta?.ui?.visibility;
        return !vis || vis.includes('model');
      })
      .map((t) => t.name)
      .sort();
    assert.deepEqual(modelVisible, [
      'pulse_get_compute_budget',
      'pulse_open_cockpit',
      'pulse_set_preference',
      'pulse_status_card',
    ]);
    const appOnly = tools
      .filter((t) => {
        const vis = t._meta?.ui?.visibility;
        return Array.isArray(vis) && vis.length === 1 && vis[0] === 'app';
      })
      .map((t) => t.name)
      .sort();
    assert.deepEqual(appOnly, ['pulse_app_poll_snapshot', 'pulse_app_set_config']);
    const cockpitTool = tools.find((t) => t.name === 'pulse_open_cockpit');
    assert.equal(cockpitTool?._meta?.ui?.resourceUri, 'ui://model-pulse/cockpit.html');
    assert.deepEqual(cockpitTool?._meta?.ui?.visibility, ['model', 'app']);
    assert.equal(
      cockpitTool?._meta?.['com.google.antigravity/ui'],
      undefined,
      'D-016: Track A dist/mcp.cjs (with sidecars/pulse_cockpit/sidecar.json) must omit duplicate entrypoints'
    );

    // Explicit env override ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS=track-b forces entrypoints ON
    const forcedMcpOut = execFileSync(process.execPath, [path.join(REPO_ROOT, 'dist/mcp.cjs')], {
      input: [
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      ].join('\n') + '\n',
      encoding: 'utf8',
      env: { ...env, ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS: 'track-b' },
    });
    const forcedTools =
      (
        forcedMcpOut
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line) as { id: number; result?: Record<string, unknown> })
          .find((r) => r.id === 2)?.result as {
          tools?: Array<{
            name: string;
            _meta?: {
              'com.google.antigravity/ui'?: {
                entrypoints?: Array<{ type: string; title: string; hideFloatingComposer?: boolean }>;
              };
            };
          }>;
        }
      )?.tools ?? [];
    const forcedCockpit = forcedTools.find((t) => t.name === 'pulse_open_cockpit');
    const forcedEntrypoints = forcedCockpit?._meta?.['com.google.antigravity/ui']?.entrypoints ?? [];
    assert.ok(
      forcedEntrypoints.some((ep) => ep.type === 'aux_pane' && ep.title === 'Model Pulse' && ep.hideFloatingComposer === true),
      'track-b override must expose aux_pane entrypoint with hideFloatingComposer: true'
    );
    assert.ok(
      forcedEntrypoints.some((ep) => ep.type === 'global' && ep.title === 'Pulse Fleet'),
      'track-b override must expose global entrypoint'
    );
  });

  it('install.mjs preserves directory inode across reinstalls, passes strict agy validation, and patches installed-only on --force-patch', () => {
    const sandbox = makeTempDir('pulse-install-');
    const targetDir = path.join(sandbox, 'plugin');
    const binDir = path.join(sandbox, 'bin');
    const installScript = path.join(REPO_ROOT, 'scripts/install.mjs');

    execFileSync(
      process.execPath,
      [installScript, '--target-dir', targetDir, '--bin-dir', binDir],
      { encoding: 'utf8' }
    );
    const firstIno = statSync(targetDir).ino;
    const markerPath = path.join(targetDir, 'runtime-marker.txt');
    writeFileSync(markerPath, 'alive', 'utf8');

    execFileSync(
      process.execPath,
      [installScript, '--target-dir', targetDir, '--bin-dir', binDir],
      { encoding: 'utf8' }
    );
    const secondIno = statSync(targetDir).ino;
    assert.equal(secondIno, firstIno, 'Directory inode MUST be preserved across reinstalls (D-006)');
    assert.equal(readFileSync(markerPath, 'utf8'), 'alive');

    assert.equal(existsSync(path.join(targetDir, 'AGENTS.md')), false);
    assert.equal(existsSync(path.join(targetDir, '.agents')), false);
    assert.equal(existsSync(path.join(targetDir, '.antigravity-plugin')), false);
    assert.equal(existsSync(path.join(targetDir, 'rules')), false);
    assert.equal(existsSync(path.join(targetDir, 'dist/mcp-app-cockpit.html')), true);
    assert.equal(existsSync(path.join(targetDir, 'dist/mcp-app-card.html')), true);

    // D-016: Installed Track A mcp.cjs omits duplicate com.google.antigravity/ui entrypoints
    const installedStateDir = makeTempDir('pulse-installed-mcp-state-');
    const installedMcpEnv: NodeJS.ProcessEnv = {
      ...process.env,
      ANTIGRAVITY_PULSE_STATE_DIR: installedStateDir,
    };
    delete installedMcpEnv.PLUGIN_ROOT;
    delete installedMcpEnv.ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS;
    const installedMcpOut = execFileSync(process.execPath, [path.join(targetDir, 'dist/mcp.cjs')], {
      input: [
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      ].join('\n') + '\n',
      encoding: 'utf8',
      env: installedMcpEnv,
    });
    const installedTools =
      (
        installedMcpOut
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line) as { id: number; result?: Record<string, unknown> })
          .find((r) => r.id === 2)?.result as {
          tools?: Array<{
            name: string;
            _meta?: {
              ui?: { resourceUri?: string; visibility?: string[] };
              'com.google.antigravity/ui'?: unknown;
            };
          }>;
        }
      )?.tools ?? [];
    const installedCockpit = installedTools.find((t) => t.name === 'pulse_open_cockpit');
    assert.equal(installedCockpit?._meta?.ui?.resourceUri, 'ui://model-pulse/cockpit.html');
    assert.equal(installedCockpit?._meta?.['com.google.antigravity/ui'], undefined);

    if (process.platform !== 'win32') {
      const symlinkPath = path.join(binDir, 'agy-pulse');
      assert.equal(lstatSync(symlinkPath).isSymbolicLink(), true);
      assert.equal(
        realpathSync(symlinkPath),
        realpathSync(path.join(targetDir, 'bin/agy-pulse'))
      );
    }

    // Strict agy validation on installed plugin directory (if agy CLI is installed on host)
    let hasAgy = false;
    try {
      execFileSync('agy', ['--version'], { stdio: 'ignore' });
      hasAgy = true;
    } catch {
      hasAgy = false;
    }
    if (hasAgy) {
      const validateOut = execFileSync(
        'agy',
        ['plugin', 'validate', targetDir, '--strict', '--json'],
        { encoding: 'utf8' }
      );
      const report = JSON.parse(validateOut) as {
        findings: unknown[];
        components: { rules: number; hooks: number; mcpServers: number; sidecars: number; skills: number };
      };
      assert.deepEqual(report.findings, []);
      assert.equal(report.components.rules, 0);
      assert.equal(report.components.hooks, 1);
      assert.equal(report.components.mcpServers, 1);
      assert.equal(report.components.sidecars, 1);
      assert.equal(report.components.skills, 1);
    }

    // Verify --node-path + --force-patch mutates ONLY installed manifests, never repo root
    const repoHooksBefore = readFileSync(path.join(REPO_ROOT, 'hooks.json'), 'utf8');
    execFileSync(
      process.execPath,
      [
        installScript,
        '--target-dir',
        targetDir,
        '--bin-dir',
        binDir,
        '--node-path',
        '/custom/agy-node',
        '--force-patch',
      ],
      { encoding: 'utf8' }
    );
    const repoHooksAfter = readFileSync(path.join(REPO_ROOT, 'hooks.json'), 'utf8');
    assert.equal(repoHooksAfter, repoHooksBefore, 'Source repo hooks.json MUST NOT be mutated');

    const installedHooks = JSON.parse(
      readFileSync(path.join(targetDir, 'hooks.json'), 'utf8')
    ) as {
      'pulse-telemetry': {
        PreToolUse: Array<{ hooks: Array<{ command: string }> }>;
        PreInvocation: Array<{ command: string }>;
      };
    };
    assert.equal(
      installedHooks['pulse-telemetry'].PreToolUse[0].hooks[0].command,
      '/custom/agy-node ./dist/hook-probe.cjs'
    );
    assert.equal(
      installedHooks['pulse-telemetry'].PreInvocation[0].command,
      '/custom/agy-node ./dist/hook-probe.cjs'
    );

    const installedMcp = JSON.parse(
      readFileSync(path.join(targetDir, 'mcp_config.json'), 'utf8')
    ) as { mcpServers: Record<string, { command: string }> };
    assert.equal(Object.hasOwn(installedMcp.mcpServers, 'antigravity-pulse'), false);
    assert.equal(installedMcp.mcpServers['pulse'].command, '/custom/agy-node');

    const installedSidecar = JSON.parse(
      readFileSync(path.join(targetDir, 'sidecars/pulse_cockpit/sidecar.json'), 'utf8')
    ) as { command: string };
    assert.equal(installedSidecar.command, '/custom/agy-node');
  });

  it('preview-ui.mjs accepts --port 0, --port=0, and PORT=0, logs bound port > 0, and serves assets + stub API', async () => {
    const previewScript = path.join(REPO_ROOT, 'scripts/preview-ui.mjs');

    const withPreviewServer = async (
      args: string[],
      extraEnv: Record<string, string>,
      check: (baseUrl: string) => Promise<void>
    ) => {
      const child = spawn(process.execPath, [previewScript, ...args], {
        cwd: REPO_ROOT,
        env: { ...process.env, ...extraEnv },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      try {
        const boundPort = await new Promise<number>((resolve, reject) => {
          let stdoutBuf = '';
          let stderrBuf = '';
          let settled = false;

          const cleanupListeners = () => {
            clearTimeout(timer);
            child.stdout?.off('data', onStdout);
            child.stderr?.off('data', onStderr);
            child.off('exit', onExit);
            child.off('error', onError);
          };

          const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanupListeners();
            reject(
              new Error(
                `Timed out waiting for preview-ui stdout URL. stdout=${JSON.stringify(stdoutBuf)} stderr=${JSON.stringify(stderrBuf)}`
              )
            );
          }, 5000);

          const onStdout = (chunk: Buffer) => {
            stdoutBuf += chunk.toString('utf8');
            const match = /http:\/\/127\.0\.0\.1:(\d+)\/hud/.exec(stdoutBuf);
            if (match) {
              const port = Number(match[1]);
              if (settled) return;
              settled = true;
              cleanupListeners();
              if (!Number.isInteger(port) || port <= 0) {
                reject(new Error(`preview-ui logged invalid bound port: ${stdoutBuf.trim()}`));
                return;
              }
              resolve(port);
            }
          };

          const onStderr = (chunk: Buffer) => {
            stderrBuf += chunk.toString('utf8');
          };

          const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
            if (settled) return;
            settled = true;
            cleanupListeners();
            reject(
              new Error(
                `preview-ui exited prematurely (code=${String(code)}, signal=${String(signal)}): ${stderrBuf}`
              )
            );
          };

          const onError = (err: Error) => {
            if (settled) return;
            settled = true;
            cleanupListeners();
            reject(err);
          };

          child.stdout?.on('data', onStdout);
          child.stderr?.on('data', onStderr);
          child.once('exit', onExit);
          child.once('error', onError);
        });

        await check(`http://127.0.0.1:${boundPort}`);
      } finally {
        if (child.exitCode === null && child.signalCode === null) {
          await new Promise<void>((resolve) => {
            const killTimer = setTimeout(() => {
              try {
                child.kill('SIGKILL');
              } catch {
                // ignore already dead process
              }
            }, 1500);
            child.once('exit', () => {
              clearTimeout(killTimer);
              resolve();
            });
            child.kill('SIGTERM');
          });
        }
        child.stdout?.destroy();
        child.stderr?.destroy();
      }
    };

    await withPreviewServer(['--port', '0'], {}, async (baseUrl) => {
      const hudRes = await fetch(`${baseUrl}/hud`);
      assert.equal(hudRes.status, 200);
      assert.match(hudRes.headers.get('content-type') ?? '', /^text\/html\b/i);
      const hudBody = await hudRes.text();
      assert.ok(hudBody.length > 0 && hudBody.includes('id="pulse-app"'));

      const cssRes = await fetch(`${baseUrl}/styles.css`);
      assert.equal(cssRes.status, 200);
      assert.match(cssRes.headers.get('content-type') ?? '', /^text\/css\b/i);
      const cssBody = await cssRes.text();
      assert.ok(cssBody.length > 0 && cssBody.includes('.pulse-app'));

      const jsRes = await fetch(`${baseUrl}/dist/ui.js`);
      assert.equal(jsRes.status, 200);
      assert.match(jsRes.headers.get('content-type') ?? '', /^application\/javascript\b/i);
      const jsBody = await jsRes.text();
      assert.ok(jsBody.length > 0);

      const apiRes = await fetch(`${baseUrl}/api/hud`);
      assert.equal(apiRes.status, 200);
      assert.match(apiRes.headers.get('content-type') ?? '', /^application\/json\b/i);
      const apiBody = (await apiRes.json()) as {
        etag: string;
        hostConnected: boolean;
        treeNodes: unknown[];
        warnings: string[];
      };
      assert.equal(typeof apiBody.etag, 'string');
      assert.equal(apiBody.etag.length, 6);
      assert.equal(typeof apiBody.hostConnected, 'boolean');
      assert.ok(Array.isArray(apiBody.treeNodes) && apiBody.treeNodes.length > 0);
      assert.ok(Array.isArray(apiBody.warnings));
    });

    await withPreviewServer(['--port=0'], {}, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/health`);
      assert.equal(res.status, 200);
      const json = (await res.json()) as { ok: boolean; preview: boolean };
      assert.equal(json.ok, true);
      assert.equal(json.preview, true);
    });

    await withPreviewServer([], { PORT: '0' }, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/health`);
      assert.equal(res.status, 200);
      const json = (await res.json()) as { ok: boolean; preview: boolean };
      assert.equal(json.ok, true);
      assert.equal(json.preview, true);
    });
  });
});

describe('UI Shell & Flexoki CSS contracts (S0-B artifacts)', () => {
  it('validates index.html CSP hygiene, asset load order, DOM mounts, and styles.css Flexoki tokens', () => {
    assert.equal(existsSync(path.join(REPO_ROOT, 'DESIGN.md')), true, 'Missing DESIGN.md');
    const html = readFileSync(path.join(REPO_ROOT, 'sidecars/pulse_cockpit/index.html'), 'utf8');
    const css = readFileSync(path.join(REPO_ROOT, 'sidecars/pulse_cockpit/styles.css'), 'utf8');

    assert.match(html, /<meta\s+name=["']color-scheme["']\s+content=["']light dark["']/i);
    assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), false, 'Inline <script> forbidden by CSP');
    assert.equal(/https?:\/\/[^"'\s>]+/i.test(html.replace(/<!--[\s\S]*?-->/g, '')), false, 'External CDN URLs forbidden');

    const idxPreload = html.indexOf('/preload.js');
    const idxStyles = html.indexOf('/styles.css');
    const idxUi = html.indexOf('/dist/ui.js');
    assert.ok(idxPreload !== -1 && idxStyles !== -1 && idxUi !== -1, 'Missing required local assets');
    assert.ok(idxPreload < idxStyles && idxStyles < idxUi, 'Load order must be /preload.js -> /styles.css -> /dist/ui.js');

    assert.ok(html.includes('id="pulse-app"'));
    assert.match(html, /<main\s+[^>]*id=["']app["']/i);

    const flexokiHexes = [
      '#5e409d',
      '#8b7ec8',
      '#205ea6',
      '#4385be',
      '#24837b',
      '#3aa99f',
      '#ad8301',
      '#d0a215',
      '#af3029',
      '#d14d41',
    ];
    const cssLower = css.toLowerCase();
    for (const hex of flexokiHexes) {
      assert.ok(cssLower.includes(hex), `styles.css missing Flexoki hex ${hex}`);
    }

    assert.ok(css.includes('tabular-nums'), 'styles.css must enforce tabular-nums');
    assert.equal(
      /::-webkit-progress-value\s*,\s*::-moz-progress-bar/i.test(css),
      false,
      'Must NOT group ::-webkit-progress-value and ::-moz-progress-bar in a single rule'
    );

    for (const cls of [
      '.pulse-app',
      '.pulse-main',
      '.pulse-tabs',
      '.pulse-tab',
      '.pulse-tabpanel',
      '.pulse-hero',
      '.pulse-health-row',
      '.pulse-progress',
      '.pulse-matrix',
      '.pulse-node-card',
      '.pulse-pill',
      '.pulse-tier-apex',
      '.pulse-tier-workhorse',
      '.pulse-tier-fast',
      '.pulse-tier-orchestrator',
      '.pulse-tier-alert',
      '.pulse-banner',
      '.pulse-fuel-bar',
      '.pulse-timeline-bar',
      '.pulse-fleet-grid',
      '.pulse-popover',
      '.tabular-nums',
    ]) {
      assert.ok(css.includes(cls), `styles.css missing required class ${cls}`);
    }
  });
});
