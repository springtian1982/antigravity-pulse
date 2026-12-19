import { mountPulseUi, resolvePulseViewMode, type PulseViewMode } from './state';
import {
  createSidecarHttpTransport,
  detectResolvedTheme,
  getThemeQueryOverride,
} from './transport-sidecar';

type ResolvedTheme = 'light' | 'dark';

function applyResolvedTheme(theme: ResolvedTheme, view: PulseViewMode): void {
  document.documentElement.setAttribute('data-resolved-theme', theme);
  const rootWrapper = document.getElementById('pulse-app');
  if (rootWrapper) {
    rootWrapper.setAttribute('data-resolved-theme', theme);
    rootWrapper.setAttribute('data-view', view);
  }
}

function bootstrap(): void {
  const view = resolvePulseViewMode();
  const transport = createSidecarHttpTransport();
  const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

  const initialTheme = detectResolvedTheme(
    darkMedia.matches,
    undefined,
    getThemeQueryOverride()
  );
  applyResolvedTheme(initialTheme, view);

  transport.onThemeChange((resolvedTheme) => {
    applyResolvedTheme(resolvedTheme, view);
  });

  const mountRoot = document.getElementById('app') ?? document.body;
  mountPulseUi(mountRoot, { transport, initialView: view });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
