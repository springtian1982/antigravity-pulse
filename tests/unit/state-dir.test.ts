import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  ConfigValidationError,
  DEFAULT_CONFIG,
  DEFAULT_PULSE_USER_CONFIG,
  loadConfig,
  mergeConfig,
  saveConfig,
  updateConfigPartial,
  validateConfigPatch,
} from '../../src/state/config-store';
import {
  appendFinopsLedgerLine,
  appendRingLine,
  assertValidUuid,
  ensureStateDir,
  FINOPS_LEDGER_MAX_BYTES,
  getStatePaths,
  isValidUuid,
  readFinopsLedgerEntries,
  readJsonSafe,
  resolveStateDir,
  RING_MAX_BYTES,
  rotateFinopsLedgerIfNeeded,
  rotateRingIfNeeded,
  UUID_REGEX,
  writeJsonAtomic,
} from '../../src/state/state-dir';
import type { FinOpsLedgerEntry, HookRingEvent } from '../../src/types/telemetry';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'pulse-state-test-'): string {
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

describe('state-dir resolution, atomicity, permissions, UUIDs & ring rotation', () => {
  it('resolves $PULSE_STATE_DIR priority: override > ANTIGRAVITY_PULSE_STATE_DIR > PLUGIN_DATA > existing antigravity-pulse > model-pulse', () => {
    const prevPulse = process.env.ANTIGRAVITY_PULSE_STATE_DIR;
    const prevPluginData = process.env.PLUGIN_DATA;
    const prevAppData = process.env.ANTIGRAVITY_APP_DATA_DIR;
    const prevDataDir = process.env.ANTIGRAVITY_DATA_DIR;
    const fakeDataDir = makeTempDir('pulse-data-dir-');
    const fakeAppDataDir = makeTempDir('pulse-app-data-dir-');
    const fakeLegacyDataDir = makeTempDir('pulse-legacy-data-dir-');
    const fakeLegacyAppDataDir = makeTempDir('pulse-legacy-app-data-dir-');
    const fakeLegacyDir = path.join(fakeLegacyDataDir, 'plugin_data', 'antigravity-pulse');
    const fakeLegacyAppDir = path.join(fakeLegacyAppDataDir, 'plugin_data', 'antigravity-pulse');
    try {
      delete process.env.ANTIGRAVITY_PULSE_STATE_DIR;
      delete process.env.PLUGIN_DATA;
      delete process.env.ANTIGRAVITY_APP_DATA_DIR;
      delete process.env.ANTIGRAVITY_DATA_DIR;
      const defaultLegacy = path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'antigravity-pulse');
      const expectedDefault = existsSync(defaultLegacy)
        ? defaultLegacy
        : path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'model-pulse');
      assert.equal(resolveStateDir(), expectedDefault);

      // Fresh ANTIGRAVITY_DATA_DIR (no legacy dir) -> model-pulse
      process.env.ANTIGRAVITY_DATA_DIR = fakeDataDir;
      assert.equal(
        resolveStateDir(),
        path.join(path.resolve(fakeDataDir), 'plugin_data', 'model-pulse')
      );

      // Existing legacy antigravity-pulse dir wins over model-pulse (zero split-brain, D-011/D-015)
      ensureStateDir(fakeLegacyDir);
      process.env.ANTIGRAVITY_DATA_DIR = fakeLegacyDataDir;
      assert.equal(resolveStateDir(), path.resolve(fakeLegacyDir));

      // Fresh ANTIGRAVITY_APP_DATA_DIR overrides ANTIGRAVITY_DATA_DIR and falls back to model-pulse
      process.env.ANTIGRAVITY_APP_DATA_DIR = fakeAppDataDir;
      assert.equal(
        resolveStateDir(),
        path.join(path.resolve(fakeAppDataDir), 'plugin_data', 'model-pulse')
      );

      // Existing legacy dir under ANTIGRAVITY_APP_DATA_DIR wins over model-pulse
      ensureStateDir(fakeLegacyAppDir);
      process.env.ANTIGRAVITY_APP_DATA_DIR = fakeLegacyAppDataDir;
      assert.equal(resolveStateDir(), path.resolve(fakeLegacyAppDir));

      process.env.PLUGIN_DATA = '/tmp/plugin-data-dir';
      assert.equal(resolveStateDir(), path.resolve('/tmp/plugin-data-dir'));

      process.env.ANTIGRAVITY_PULSE_STATE_DIR = '/tmp/pulse-override-dir';
      assert.equal(resolveStateDir(), path.resolve('/tmp/pulse-override-dir'));

      assert.equal(resolveStateDir('/tmp/explicit-arg-dir'), path.resolve('/tmp/explicit-arg-dir'));
    } finally {
      if (prevPulse === undefined) delete process.env.ANTIGRAVITY_PULSE_STATE_DIR;
      else process.env.ANTIGRAVITY_PULSE_STATE_DIR = prevPulse;

      if (prevPluginData === undefined) delete process.env.PLUGIN_DATA;
      else process.env.PLUGIN_DATA = prevPluginData;

      if (prevAppData === undefined) delete process.env.ANTIGRAVITY_APP_DATA_DIR;
      else process.env.ANTIGRAVITY_APP_DATA_DIR = prevAppData;

      if (prevDataDir === undefined) delete process.env.ANTIGRAVITY_DATA_DIR;
      else process.env.ANTIGRAVITY_DATA_DIR = prevDataDir;
    }
  });

  it('exposes exact frozen StateDirPaths keys', () => {
    const base = makeTempDir();
    const paths = getStatePaths(base);
    assert.deepEqual(Object.keys(paths).sort(), [
      'configPath',
      'eventsRing',
      'eventsRingPrev',
      'finopsLedger',
      'finopsLedgerPrev',
      'liveSnapshot',
      'modelMap',
      'quotaCache',
      'stampDedup',
      'stateDir',
    ]);
    assert.equal(paths.stateDir, base);
    assert.equal(paths.eventsRing, path.join(base, 'events.ring.jsonl'));
    assert.equal(paths.eventsRingPrev, path.join(base, 'events.ring.prev.jsonl'));
    assert.equal(paths.finopsLedger, path.join(base, 'finops-ledger.jsonl'));
    assert.equal(paths.finopsLedgerPrev, path.join(base, 'finops-ledger.prev.jsonl'));
    assert.equal(paths.liveSnapshot, path.join(base, 'live-snapshot.json'));
    assert.equal(paths.modelMap, path.join(base, 'model-map.json'));
    assert.equal(paths.quotaCache, path.join(base, 'quota-cache.json'));
    assert.equal(paths.configPath, path.join(base, 'config.json'));
    assert.equal(paths.stampDedup, path.join(base, 'stamp-dedup.json'));
  });

  it('enforces 0700 dir / 0600 file permissions and atomic writes with zero residual .tmp files', () => {
    const base = path.join(makeTempDir(), 'nested-state');
    const createdDir = ensureStateDir(base);
    assert.equal(createdDir, base);

    const targetFile = getStatePaths(base).liveSnapshot;
    const payload = { schemaVersion: 1, hello: 'world', count: 42 };
    writeJsonAtomic(targetFile, payload);

    if (process.platform !== 'win32') {
      assert.equal(statSync(base).mode & 0o777, 0o700);
      assert.equal(statSync(targetFile).mode & 0o777, 0o600);
    }

    assert.deepEqual(readJsonSafe(targetFile, null), payload);
    const files = readdirSync(base);
    assert.deepEqual(
      files.filter((f) => f.endsWith('.tmp')),
      []
    );
  });

  it('readJsonSafe returns exact fallback on missing, empty, or corrupted JSON', () => {
    const base = makeTempDir();
    const missing = path.join(base, 'missing.json');
    const empty = path.join(base, 'empty.json');
    const corrupt = path.join(base, 'corrupt.json');

    writeFileSync(empty, '   \n', 'utf8');
    writeFileSync(corrupt, '{bad json', 'utf8');

    const fallback = { ok: false, items: [] as string[] };
    assert.equal(readJsonSafe(missing, fallback), fallback);
    assert.equal(readJsonSafe(empty, fallback), fallback);
    assert.equal(readJsonSafe(corrupt, fallback), fallback);
  });

  it('validates 36-char UUIDs strictly and rejects traversal / invalid strings', () => {
    assert.equal(UUID_REGEX.source, '^[0-9a-f-]{36}$');
    assert.equal(isValidUuid('198d5aa0-44bb-4273-9a52-b83805a34a3a'), true);
    assert.equal(isValidUuid('198D5AA0-44BB-4273-9A52-B83805A34A3A'), true);
    assert.equal(assertValidUuid('198d5aa0-44bb-4273-9a52-b83805a34a3a'), '198d5aa0-44bb-4273-9a52-b83805a34a3a');

    for (const bad of [
      '',
      '../escape',
      '198d5aa0-44bb-4273-9a52-b83805a34a3',   // 35 chars
      '198d5aa0-44bb-4273-9a52-b83805a34a3aa', // 37 chars
      '198d5aa0 44bb-4273-9a52-b83805a34a3a',  // whitespace
      '198d5aa0-44bb-4273-9a52-b83805a34a3z',  // non-hex
      null,
      undefined,
      123,
    ]) {
      assert.equal(isValidUuid(bad), false);
      assert.throws(() => assertValidUuid(bad), RangeError);
    }
  });

  it('appends NDJSON events and rotates only when exceeding 512 KiB', () => {
    const base = makeTempDir();
    const paths = getStatePaths(base);

    const sampleEvent: HookRingEvent = {
      ts: 1_700_000_000_000,
      iso: '2026-11-14T10:00:00.000Z',
      event: 'PreInvocation',
      conversationId: '198d5aa0-44bb-4273-9a52-b83805a34a3a',
      invocationNum: 1,
      modelRaw: 'MODEL_PLACEHOLDER_M427',
    };

    const writtenPath = appendRingLine(sampleEvent, base);
    assert.equal(writtenPath, paths.eventsRing);
    assert.deepEqual(JSON.parse(readFileSync(paths.eventsRing, 'utf8').trim()), sampleEvent);

    const smallCheck = rotateRingIfNeeded(base);
    assert.equal(smallCheck.rotated, false);
    assert.equal(existsSync(paths.eventsRingPrev), false);

    // Exceed 512 KiB
    assert.equal(RING_MAX_BYTES, 512 * 1024);
    writeFileSync(paths.eventsRing, Buffer.alloc(RING_MAX_BYTES + 64, 'a'));
    const rotated = rotateRingIfNeeded(base);
    assert.equal(rotated.rotated, true);
    assert.equal(rotated.prevPath, paths.eventsRingPrev);
    assert.equal(rotated.sizeBytes, RING_MAX_BYTES + 64);
    assert.equal(existsSync(paths.eventsRing), false);
    assert.equal(existsSync(paths.eventsRingPrev), true);
  });

  it('appends FinOps ledger lines with 0600 mode, rotates at 1 MiB, skips malformed lines, and avoids node:crypto (D-010/D-014)', () => {
    const stateDirSrc = readFileSync(
      path.resolve(__dirname, existsSync(path.resolve(__dirname, '..', 'package.json')) ? '../src/state/state-dir.ts' : '../../src/state/state-dir.ts'),
      'utf8'
    );
    assert.equal(stateDirSrc.includes('node:crypto'), false);

    const base = makeTempDir('pulse-ledger-test-');
    const paths = getStatePaths(base);
    assert.equal(FINOPS_LEDGER_MAX_BYTES, 1024 * 1024);

    const makeEntry = (turnKey: string, ts: string, shadowCostUsd: number): FinOpsLedgerEntry => ({
      turnKey,
      ts,
      cascadeId: '198d5aa0-44bb-4273-9a52-b83805a34a3a',
      projectKey: 'file:///repo',
      projectName: 'repo',
      modelKey: 'gemini-4-carbon',
      orchestratorRole: 'planner',
      inputTokens: 10_000,
      cacheReadTokens: 40_000,
      outputTokens: 1_200,
      thinkingOutputTokens: 900,
      responseOutputTokens: 300,
      interTurnGapMs: null,
      cacheBustKind: 'none',
      shadowCostUsd,
      cacheSavedUsd: 0.12,
      isStrictApexOverthinking: false,
      estimatedHeliumSavingsUsd: 0,
      cachePolicyApplied: 'legacy',
      pricingEstimated: false,
    });

    const e1 = makeEntry('cid:0', '2026-12-19T06:00:00.000Z', 0.15);
    const e2 = makeEntry('cid:2', '2026-12-19T06:02:00.000Z', 0.25);

    const writtenPath = appendFinopsLedgerLine(e1, base);
    assert.equal(writtenPath, paths.finopsLedger);
    if (process.platform !== 'win32') {
      assert.equal(statSync(paths.finopsLedger).mode & 0o777, 0o600);
    }

    assert.equal(rotateFinopsLedgerIfNeeded(base).rotated, false);

    // Trigger 1 MiB rotation
    writeFileSync(paths.finopsLedger, Buffer.alloc(FINOPS_LEDGER_MAX_BYTES + 128, 'x'));
    const rotated = rotateFinopsLedgerIfNeeded(base);
    assert.equal(rotated.rotated, true);
    assert.equal(rotated.prevPath, paths.finopsLedgerPrev);
    assert.equal(existsSync(paths.finopsLedgerPrev), true);

    // Replace prev with valid entry + malformed line, and append e2 to current
    writeFileSync(
      paths.finopsLedgerPrev,
      `${JSON.stringify(e1)}\n{broken json line\n{"missing":"fields"}\n`,
      'utf8'
    );
    appendFinopsLedgerLine(e2, base);
    writeFileSync(paths.finopsLedger, `${readFileSync(paths.finopsLedger, 'utf8')}truncated-tail`, 'utf8');

    const entries = readFinopsLedgerEntries(base);
    assert.equal(entries.length, 2);
    assert.deepEqual(entries, [e1, e2]);
  });
});

describe('config-store defaults, validation, persistence & prototype-pollution defense', () => {
  it('exposes canonical DEFAULT_PULSE_USER_CONFIG & DEFAULT_CONFIG defaults', () => {
    assert.equal(DEFAULT_CONFIG, DEFAULT_PULSE_USER_CONFIG);
    assert.equal(DEFAULT_PULSE_USER_CONFIG.version, 1);
    assert.equal(DEFAULT_PULSE_USER_CONFIG.inlineStampMode, 'smart');
    assert.equal(DEFAULT_PULSE_USER_CONFIG.hudSortMode, 'active-first');
    assert.equal(DEFAULT_PULSE_USER_CONFIG.timelineScope, 'tree');
    assert.equal(DEFAULT_PULSE_USER_CONFIG.stampOnOrchestratorHandoff, false);
    assert.equal(DEFAULT_PULSE_USER_CONFIG.preview2027CachePricing, false);
    assert.deepEqual(DEFAULT_PULSE_USER_CONFIG.pricingOverrides, {});
    assert.deepEqual(DEFAULT_PULSE_USER_CONFIG.smartThresholds, {
      contextWarnPct: 70,
      contextCriticalPct: 85,
      stampContextTriggerPct: 75,
      quotaLowTriggerPct: 20,
      heavyConcurrentAlertCount: 3,
      heavyQuotaThresholdPct: 40,
    });
    assert.deepEqual(DEFAULT_PULSE_USER_CONFIG.pollIntervalsMs, {
      active: 1000,
      idle: 3000,
      quota: 30_000,
      modelConfig: 30_000,
    });
  });

  it('persists partial updates atomically and merges nested thresholds without clobbering siblings', () => {
    const base = makeTempDir();
    const initial = loadConfig(base);
    assert.equal(initial.inlineStampMode, 'smart');

    const updated1 = updateConfigPartial(
      {
        inlineStampMode: 'every-turn',
        smartThresholds: { contextWarnPct: 68 },
      },
      base
    );
    assert.equal(updated1.inlineStampMode, 'every-turn');
    assert.equal(updated1.smartThresholds.contextWarnPct, 68);
    assert.equal(updated1.smartThresholds.contextCriticalPct, 85);

    const updated2 = updateConfigPartial({ hudSortMode: 'topology-tree' }, base);
    assert.equal(updated2.inlineStampMode, 'every-turn');
    assert.equal(updated2.hudSortMode, 'topology-tree');
    assert.equal(updated2.smartThresholds.contextWarnPct, 68);

    const reloaded = loadConfig(base);
    assert.equal(reloaded.inlineStampMode, 'every-turn');
    assert.equal(reloaded.hudSortMode, 'topology-tree');
    assert.equal(reloaded.smartThresholds.contextWarnPct, 68);

    const saved = saveConfig(mergeConfig(DEFAULT_PULSE_USER_CONFIG, { timelineScope: 'conversation' }), base);
    assert.equal(saved.timelineScope, 'conversation');
  });

  it('rejects non-objects, invalid enums, out-of-range numbers, unknown keys & blocks __proto__ pollution', () => {
    const base = makeTempDir();

    assert.throws(() => validateConfigPatch(null), ConfigValidationError);
    assert.throws(() => validateConfigPatch(['smart']), ConfigValidationError);
    assert.throws(() => validateConfigPatch({ inlineStampMode: 'always' }), ConfigValidationError);
    assert.throws(() => validateConfigPatch({ hudSortMode: 'random' }), ConfigValidationError);
    assert.throws(() => validateConfigPatch({ timelineScope: 'all' }), ConfigValidationError);
    assert.throws(() => validateConfigPatch({ unknownKey: true }), ConfigValidationError);
    assert.throws(
      () => validateConfigPatch({ smartThresholds: { contextWarnPct: 0 } }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ smartThresholds: { contextCriticalPct: 120 } }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ smartThresholds: { heavyConcurrentAlertCount: 1.5 } }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ pollIntervalsMs: { active: 10 } }),
      ConfigValidationError
    );

    const malicious = JSON.parse(
      '{"inlineStampMode":"off","__proto__":{"polluted":"yes"},"constructor":{"prototype":{"hacked":true}},"smartThresholds":{"contextWarnPct":72,"__proto__":{"nestedPolluted":true}}}'
    ) as unknown;

    const updated = updateConfigPartial(malicious, base);
    assert.equal(updated.inlineStampMode, 'off');
    assert.equal(updated.smartThresholds.contextWarnPct, 72);

    const probe: Record<string, unknown> = {};
    assert.equal(probe.polluted, undefined);
    assert.equal(probe.hacked, undefined);
    assert.equal(probe.nestedPolluted, undefined);

    const rawConfigText = readFileSync(getStatePaths(base).configPath, 'utf8');
    assert.equal(rawConfigText.includes('polluted'), false);
    assert.equal(rawConfigText.includes('hacked'), false);

    // Wave 3: backfills preview2027CachePricing & pricingOverrides on legacy v0.1/v0.2 config files
    const legacyDir = makeTempDir('pulse-legacy-cfg-');
    writeFileSync(
      getStatePaths(legacyDir).configPath,
      JSON.stringify({
        version: 1,
        inlineStampMode: 'smart',
        hudSortMode: 'active-first',
        timelineScope: 'tree',
        updatedAt: '2026-11-14T00:00:00.000Z',
      }),
      'utf8'
    );
    const backfilled = loadConfig(legacyDir);
    assert.equal(backfilled.version, 1);
    assert.equal(backfilled.stampOnOrchestratorHandoff, false);
    assert.equal(backfilled.preview2027CachePricing, false);
    assert.deepEqual(backfilled.pricingOverrides, {});

    // Wave 3: strict validation for preview2027CachePricing & pricingOverrides
    assert.throws(
      () => validateConfigPatch({ preview2027CachePricing: 'true' }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ pricingOverrides: [] }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ pricingOverrides: { 'bad key!': { inputUsdPer1M: 1 } } }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ pricingOverrides: { 'gemini-4-carbon': { inputUsdPer1M: -1 } } }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ pricingOverrides: { 'gemini-4-carbon': { cacheReadMultiplier: 11 } } }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ pricingOverrides: { 'gemini-4-carbon': { cacheWriteMultiplier: 11 } } }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ pricingOverrides: { 'gemini-4-carbon': { minCacheTtlMs: 86_400_001 } } }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ pricingOverrides: { 'gemini-4-carbon': { extraBadField: 1 } } }),
      ConfigValidationError
    );
    assert.throws(
      () => validateConfigPatch({ pricingOverrides: { 'gemini-4-carbon': { pricingEstimated: 'yes' } } }),
      ConfigValidationError
    );

    const maliciousPricing = JSON.parse(
      '{"preview2027CachePricing":true,"pricingOverrides":{"__proto__":{"polluted":true},"gemini-4-carbon":{"inputUsdPer1M":5.5,"__proto__":{"inner":true}}}}'
    ) as unknown;
    const savedPricing = updateConfigPartial(maliciousPricing, legacyDir);
    assert.equal(savedPricing.preview2027CachePricing, true);
    assert.equal(savedPricing.pricingOverrides['gemini-4-carbon']?.inputUsdPer1M, 5.5);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    assert.equal(({} as Record<string, unknown>).inner, undefined);
  });
});
