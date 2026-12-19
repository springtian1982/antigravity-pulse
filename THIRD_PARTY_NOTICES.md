# Third-Party Notices

`antigravity-pulse` (`Model Pulse` / `agy-pulse`) is distributed under the [MIT License](LICENSE) (`Copyright (c) 2026 springtian <springtian@gmail.com>`).

---

## 1. Zero Runtime npm Dependencies & SPDX Bundle Headers

`antigravity-pulse` ships with **zero runtime `npm` dependencies** (`package.json` intentionally declares no `"dependencies"` field):

- All **seven** git-tracked prebuilt runtime bundles (`dist/hook-probe.cjs`, `dist/mcp.cjs`, `dist/cli.cjs`, `dist/mcp-app-cockpit.html`, `dist/mcp-app-card.html`, `sidecars/pulse_cockpit/dist/server.mjs`, and `sidecars/pulse_cockpit/dist/ui.js`) execute exclusively against Node.js `>= 20` built-in modules (`node:fs`, `node:path`, `node:os`, `node:http`, `node:url`, `node:child_process`, `node:crypto` — explicitly excluded from `dist/hook-probe.cjs`, `dist/cli.cjs`, `src/state/state-dir.ts`, and `dist/mcp-app-*.html` per `D-010`/`D-014`/`D-015` — and optional `node:sqlite` via `process.getBuiltinModule('node:sqlite')` read-only `?mode=ro` fallback), standard browser DOM APIs (`default-src 'none'`, zero external URLs in `dist/mcp-app-*.html`), and the host-provided Google Antigravity `sidecar_sdk` runtime (`external: ['sidecar_sdk']` in `server.mjs`).
- Every prebuilt bundle carries the explicit SPDX copyright banner:
  ```text
  /* SPDX-License-Identifier: MIT | Copyright (c) 2026 springtian <springtian@gmail.com> */
  ```
- The plugin brand emblem (`assets/logo.svg`) is an original MIT-licensed SVG authored specifically for `antigravity-pulse`.

---

## 2. Flexoki Color Scheme (Design Specification Palette)

- **Homepage**: <https://stephango.com/flexoki>
- **Author**: Steph Ango (`@kepano`)
- **License**: MIT License

`antigravity-pulse` adopts the Flexoki Light and Dark warm-paper / obsidian color palettes across `DESIGN.md`, `sidecars/pulse_cockpit/styles.css` (`/hud` `AUX_PANE` and `/fleet` `SIDEBAR`), terminal ANSI tier mappings, and `src/mcp/embed-card.ts` inline `<agent-embed>` telemetry cards:

```text
MIT License

Copyright (c) Steph Ango

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 3. Development-Only Build & Typecheck Toolchain (Not Distributed in Runtime Bundles)

Contributors working on the source repository (`npm install`) use the following `devDependencies` strictly for static typechecking (`tsc --noEmit`) and local bundle compilation (`scripts/build.mjs` / `scripts/build-tests.mjs`). None of their code is embedded into the shipped runtime bundles or copied by `scripts/install.mjs`:

| Package | Purpose (Contributor-Only) | Upstream License |
| :--- | :--- | :--- |
| [`esbuild`](https://github.com/evanw/esbuild) | Bundling TypeScript entrypoints into zero-dep `.cjs` / `.mjs` / `.js` files | MIT License |
| [`typescript`](https://github.com/microsoft/TypeScript) | Strict static type checking (`npm run typecheck`) | Apache License 2.0 |
| [`@types/node`](https://github.com/DefinitelyTyped/DefinitelyTyped) | Node.js built-in module TypeScript type definitions | MIT License |
| [`@modelcontextprotocol/ext-apps`](https://github.com/modelcontextprotocol/ext-apps) (`2.2.0`) | **`devDependency` ONLY**: TypeScript type imports and Zod wire-conformance unit tests (`tests/unit/mcp-app-transport.test.ts`) verifying Model Pulse's zero-dependency SEP-1865 `2026-01-26` `postMessage` client (`D-015` Option A). **Zero runtime code is bundled into `dist/`.** | Dual **Apache-2.0 / MIT** transition license *(see §4 below; `CC-BY-4.0` for non-spec docs)* |

---

## 4. `@modelcontextprotocol/ext-apps` (`2.2.0`) License Transition Notice (`devDependency` Only)

Although `package.json` of `@modelcontextprotocol/ext-apps@2.2.0` declares `"license": "MIT"`, its upstream `LICENSE` file documents an ongoing transition from MIT to Apache License 2.0 (plus `CC-BY-4.0` for documentation excluding specifications). Under `D-015` Option A, **zero runtime code** from `@modelcontextprotocol/ext-apps` is bundled into `dist/mcp-app-cockpit.html`, `dist/mcp-app-card.html`, or any other distributed artifact; Model Pulse uses it strictly at development/test time for TypeScript types and official Zod schema conformance tests.

```text
The MCP project is undergoing a licensing transition from the MIT License to the
Apache License, Version 2.0 ("Apache-2.0"). All new code and specification
contributions to the project are licensed under Apache-2.0. Documentation
contributions (excluding specifications) are licensed under CC-BY-4.0.

Contributions for which relicensing consent has been obtained are licensed under
Apache-2.0. Contributions made by authors who originally licensed their work
under the MIT License and who have not yet granted explicit permission to
relicense remain licensed under the MIT License.

No rights beyond those granted by the applicable original license are conveyed
for such contributions.

MIT Notice:
Copyright (c) 2024-2025 Model Context Protocol a Series of LF Projects, LLC.

Apache-2.0 Text: https://www.apache.org/licenses/LICENSE-2.0
CC-BY-4.0 Text:  https://creativecommons.org/licenses/by/4.0/legalcode
```
