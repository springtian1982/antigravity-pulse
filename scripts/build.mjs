#!/usr/bin/env node
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const SPDX_BANNER =
  '/* SPDX-License-Identifier: MIT | Copyright (c) 2026 springtian <springtian@gmail.com> */';
const SPDX_HTML_COMMENT =
  '<!-- SPDX-License-Identifier: MIT | Copyright (c) 2026 springtian <springtian@gmail.com> -->';

const MCP_APP_COCKPIT_MAX_BYTES = 250 * 1024;
const MCP_APP_CARD_MAX_BYTES = 120 * 1024;

const CARD_RESET_CSS =
  '*,*::before,*::after{box-sizing:border-box}html,body{margin:0;padding:0}';

function assertSafeMcpAppBundle(label, html, jsText, maxBytes) {
  const byteLength = Buffer.byteLength(html, 'utf8');
  if (byteLength >= maxBytes) {
    throw new Error(
      `[build] ${label} exceeds byte budget: ${byteLength} B >= ${maxBytes} B`
    );
  }
  if (/(?<![A-Za-z0-9_$])fetch\s*\(/.test(jsText)) {
    throw new Error(
      `[build] ${label} contains disallowed fetch( call under default-src 'none'`
    );
  }
  if (/\bnew\s+Function\b/.test(jsText) || /(?<![A-Za-z0-9_$])eval\s*\(/.test(jsText)) {
    throw new Error(
      `[build] ${label} contains disallowed dynamic code evaluation (eval / new Function)`
    );
  }
  if (/node:crypto/.test(jsText)) {
    throw new Error(`[build] ${label} contains disallowed node:crypto reference`);
  }
  const htmlWithoutComments = html.replace(/<!--[\s\S]*?-->/g, '');
  if (/<script[^>]*\bsrc=/i.test(htmlWithoutComments)) {
    throw new Error(`[build] ${label} contains disallowed external <script src=...>`);
  }
  if (
    /(?:src|href)\s*=\s*["']?\s*https?:\/\//i.test(htmlWithoutComments) ||
    /url\(\s*["']?\s*https?:\/\//i.test(htmlWithoutComments) ||
    /@import\s+(?:url\(\s*)?["']?\s*https?:\/\//i.test(htmlWithoutComments)
  ) {
    throw new Error(
      `[build] ${label} contains disallowed external http(s) URL under default-src 'none'`
    );
  }
  return byteLength;
}

function renderMcpAppHtml({ title, css, js, rootClass, mainClass, dataView }) {
  const safeCss = css.replace(/<\/style/gi, '<\\/style');
  const safeJs = js.replace(/<\/script/gi, '<\\/script');
  return [
    SPDX_HTML_COMMENT,
    '<!doctype html>',
    '<html lang="zh-CN">',
    '  <head>',
    '    <meta charset="utf-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    '    <meta name="color-scheme" content="light dark" />',
    `    <title>${title}</title>`,
    `    <style>${safeCss}</style>`,
    '  </head>',
    '  <body>',
    `    <div id="pulse-app" class="${rootClass}" data-view="${dataView}" data-theme-mode="auto">`,
    `      <main id="app" class="${mainClass}" aria-live="polite"></main>`,
    '    </div>',
    `    <script>${safeJs}</script>`,
    '  </body>',
    '</html>',
    '',
  ].join('\n');
}

async function buildMcpAppHtml() {
  const rawCockpitCss = readFileSync(
    path.join(REPO_ROOT, 'sidecars', 'pulse_cockpit', 'styles.css'),
    'utf8'
  );

  const [cockpitCssRes, cockpitJsRes, cardJsRes] = await Promise.all([
    esbuild.transform(rawCockpitCss, {
      loader: 'css',
      minify: true,
    }),
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src', 'apps', 'mcp-cockpit-entry.ts')],
      bundle: true,
      write: false,
      platform: 'browser',
      target: 'es2022',
      format: 'iife',
      minify: true,
      sourcemap: false,
      legalComments: 'none',
    }),
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src', 'apps', 'mcp-card-entry.ts')],
      bundle: true,
      write: false,
      platform: 'browser',
      target: 'es2022',
      format: 'iife',
      minify: true,
      sourcemap: false,
      legalComments: 'none',
    }),
  ]);

  const cockpitJs = cockpitJsRes.outputFiles[0].text;
  const cardJs = cardJsRes.outputFiles[0].text;

  const cockpitHtml = renderMcpAppHtml({
    title: 'Model Pulse',
    css: cockpitCssRes.code.trim(),
    js: cockpitJs,
    rootClass: 'pulse-app',
    mainClass: 'pulse-main',
    dataView: 'hud',
  });
  // mcp-card-entry.ts injects its own compact card stylesheet so card.html avoids unused HUD/Fleet CSS.
  const cardHtml = renderMcpAppHtml({
    title: 'Model Pulse',
    css: CARD_RESET_CSS,
    js: cardJs,
    rootClass: 'pulse-card-app',
    mainClass: 'pulse-card-main',
    dataView: 'card',
  });

  const cockpitBytes = assertSafeMcpAppBundle(
    'dist/mcp-app-cockpit.html',
    cockpitHtml,
    cockpitJs,
    MCP_APP_COCKPIT_MAX_BYTES
  );
  const cardBytes = assertSafeMcpAppBundle(
    'dist/mcp-app-card.html',
    cardHtml,
    cardJs,
    MCP_APP_CARD_MAX_BYTES
  );

  writeFileSync(path.join(REPO_ROOT, 'dist', 'mcp-app-cockpit.html'), cockpitHtml, 'utf8');
  writeFileSync(path.join(REPO_ROOT, 'dist', 'mcp-app-card.html'), cardHtml, 'utf8');

  return { cockpitBytes, cardBytes };
}

async function buildAll() {
  mkdirSync(path.join(REPO_ROOT, 'dist'), { recursive: true });
  mkdirSync(path.join(REPO_ROOT, 'sidecars', 'pulse_cockpit', 'dist'), { recursive: true });

  await Promise.all([
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src', 'hook', 'hook-probe.ts')],
      outfile: path.join(REPO_ROOT, 'dist', 'hook-probe.cjs'),
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'cjs',
      minify: false,
      sourcemap: false,
      banner: { js: SPDX_BANNER },
    }),
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src', 'mcp', 'server.ts')],
      outfile: path.join(REPO_ROOT, 'dist', 'mcp.cjs'),
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'cjs',
      minify: false,
      sourcemap: false,
      banner: { js: `#!/usr/bin/env node\n${SPDX_BANNER}` },
    }),
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src', 'cli', 'main.ts')],
      outfile: path.join(REPO_ROOT, 'dist', 'cli.cjs'),
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'cjs',
      minify: false,
      sourcemap: false,
      banner: { js: `#!/usr/bin/env node\n${SPDX_BANNER}` },
    }),
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src', 'sidecar', 'server.ts')],
      outfile: path.join(REPO_ROOT, 'sidecars', 'pulse_cockpit', 'dist', 'server.mjs'),
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'esm',
      external: ['sidecar_sdk'],
      minify: false,
      sourcemap: false,
      banner: { js: SPDX_BANNER },
    }),
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src', 'ui', 'main.ts')],
      outfile: path.join(REPO_ROOT, 'sidecars', 'pulse_cockpit', 'dist', 'ui.js'),
      bundle: true,
      platform: 'browser',
      target: 'es2022',
      format: 'iife',
      minify: false,
      sourcemap: false,
      banner: { js: SPDX_BANNER },
    }),
  ]);

  const hookText = readFileSync(path.join(REPO_ROOT, 'dist', 'hook-probe.cjs'), 'utf8');
  if (hookText.includes('node:crypto')) {
    throw new Error('[build] dist/hook-probe.cjs MUST NOT import node:crypto (D-010 / L-020)');
  }

  const { cockpitBytes, cardBytes } = await buildMcpAppHtml();

  if (process.platform !== 'win32') {
    chmodSync(path.join(REPO_ROOT, 'dist', 'cli.cjs'), 0o755);
    chmodSync(path.join(REPO_ROOT, 'dist', 'mcp.cjs'), 0o755);
  }

  const bundleSizes = [
    ['dist/hook-probe.cjs', Buffer.byteLength(hookText, 'utf8')],
    ['dist/mcp.cjs', readFileSync(path.join(REPO_ROOT, 'dist', 'mcp.cjs')).byteLength],
    ['dist/cli.cjs', readFileSync(path.join(REPO_ROOT, 'dist', 'cli.cjs')).byteLength],
    [
      'sidecars/pulse_cockpit/dist/server.mjs',
      readFileSync(path.join(REPO_ROOT, 'sidecars', 'pulse_cockpit', 'dist', 'server.mjs')).byteLength,
    ],
    [
      'sidecars/pulse_cockpit/dist/ui.js',
      readFileSync(path.join(REPO_ROOT, 'sidecars', 'pulse_cockpit', 'dist', 'ui.js')).byteLength,
    ],
    ['dist/mcp-app-cockpit.html', cockpitBytes],
    ['dist/mcp-app-card.html', cardBytes],
  ];

  console.log('[build] Compiled 7 bundles (5 JS/MJS/CJS + 2 MCP App HTML):');
  for (const [rel, bytes] of bundleSizes) {
    console.log(`  - ${rel}: ${bytes} B`);
  }
}

buildAll().catch((err) => {
  console.error('[build] Failed:', err);
  process.exit(1);
});
