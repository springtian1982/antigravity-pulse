import type { InlineStampMode, ModelPricingEntry, PulseUserConfig } from '../types/telemetry';
import { ensureStateDir, getStatePaths, readJsonSafe, writeJsonAtomic } from './state-dir';

export class ConfigValidationError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigValidationError';
  }
}

export interface PulseUserConfigPatch {
  version?: 1;
  inlineStampMode?: InlineStampMode;
  hudSortMode?: PulseUserConfig['hudSortMode'];
  timelineScope?: PulseUserConfig['timelineScope'];
  stampOnOrchestratorHandoff?: boolean;
  preview2027CachePricing?: boolean;
  pricingOverrides?: Record<string, Partial<ModelPricingEntry>>;
  smartThresholds?: Partial<PulseUserConfig['smartThresholds']>;
  pollIntervalsMs?: Partial<PulseUserConfig['pollIntervalsMs']>;
}

const VALID_STAMP_MODES = new Set<InlineStampMode>(['smart', 'every-turn', 'off']);
const VALID_HUD_SORT_MODES = new Set<PulseUserConfig['hudSortMode']>([
  'active-first',
  'topology-tree',
]);
const VALID_TIMELINE_SCOPES = new Set<PulseUserConfig['timelineScope']>([
  'conversation',
  'tree',
]);

const PROTO_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SAFE_MODEL_KEY_RE = /^[a-z0-9._-]{1,64}$/i;
const ALLOWED_ROOT_KEYS = new Set([
  'version',
  'updatedAt',
  'inlineStampMode',
  'hudSortMode',
  'timelineScope',
  'stampOnOrchestratorHandoff',
  'preview2027CachePricing',
  'pricingOverrides',
  'smartThresholds',
  'pollIntervalsMs',
]);
const ALLOWED_PRICING_OVERRIDE_KEYS = new Set<keyof ModelPricingEntry>([
  'inputUsdPer1M',
  'outputUsdPer1M',
  'cacheReadMultiplier',
  'cacheWriteMultiplier',
  'minCacheTtlMs',
  'pricingEstimated',
]);
const PCT_THRESHOLD_KEYS = new Set<keyof PulseUserConfig['smartThresholds']>([
  'contextWarnPct',
  'contextCriticalPct',
  'stampContextTriggerPct',
  'quotaLowTriggerPct',
  'heavyQuotaThresholdPct',
]);
const POLL_INTERVAL_KEYS = new Set<keyof PulseUserConfig['pollIntervalsMs']>([
  'active',
  'idle',
  'quota',
  'modelConfig',
]);

export const DEFAULT_PULSE_USER_CONFIG: PulseUserConfig = {
  version: 1,
  inlineStampMode: 'smart',
  hudSortMode: 'active-first',
  timelineScope: 'tree',
  stampOnOrchestratorHandoff: false,
  preview2027CachePricing: false,
  pricingOverrides: {},
  smartThresholds: {
    contextWarnPct: 70,
    contextCriticalPct: 85,
    stampContextTriggerPct: 75,
    quotaLowTriggerPct: 20,
    heavyConcurrentAlertCount: 3,
    heavyQuotaThresholdPct: 40,
  },
  pollIntervalsMs: {
    active: 1000,
    idle: 3000,
    quota: 30_000,
    modelConfig: 30_000,
  },
  updatedAt: new Date(0).toISOString(),
};

export const DEFAULT_CONFIG = DEFAULT_PULSE_USER_CONFIG;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertBoundedNumber(
  value: unknown,
  label: string,
  min: number,
  max: number,
  requireInteger = false
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ConfigValidationError(`Invalid ${label}: expected finite number`);
  }
  if (requireInteger && !Number.isInteger(value)) {
    throw new ConfigValidationError(`Invalid ${label}: expected integer`);
  }
  if (value < min || value > max) {
    throw new ConfigValidationError(`Invalid ${label}: must be between ${min} and ${max}`);
  }
  return value;
}

export function validateConfigPatch(patch: unknown): PulseUserConfigPatch {
  if (!isPlainRecord(patch)) {
    throw new ConfigValidationError('Config patch must be a plain JSON object');
  }

  const out: PulseUserConfigPatch = {};
  for (const key of Object.getOwnPropertyNames(patch)) {
    if (PROTO_POLLUTION_KEYS.has(key)) {
      continue;
    }
    if (!ALLOWED_ROOT_KEYS.has(key)) {
      throw new ConfigValidationError(`Unknown config field: ${key}`);
    }
  }

  if (Object.hasOwn(patch, 'version') && patch.version !== undefined) {
    if (patch.version !== 1) {
      throw new ConfigValidationError('Invalid version: only version 1 is supported');
    }
    out.version = 1;
  }

  if (Object.hasOwn(patch, 'inlineStampMode') && patch.inlineStampMode !== undefined) {
    const mode = patch.inlineStampMode;
    if (typeof mode !== 'string' || !VALID_STAMP_MODES.has(mode as InlineStampMode)) {
      throw new ConfigValidationError(
        `Invalid inlineStampMode: expected smart | every-turn | off`
      );
    }
    out.inlineStampMode = mode as InlineStampMode;
  }

  if (Object.hasOwn(patch, 'hudSortMode') && patch.hudSortMode !== undefined) {
    const mode = patch.hudSortMode;
    if (
      typeof mode !== 'string' ||
      !VALID_HUD_SORT_MODES.has(mode as PulseUserConfig['hudSortMode'])
    ) {
      throw new ConfigValidationError(
        `Invalid hudSortMode: expected active-first | topology-tree`
      );
    }
    out.hudSortMode = mode as PulseUserConfig['hudSortMode'];
  }

  if (Object.hasOwn(patch, 'timelineScope') && patch.timelineScope !== undefined) {
    const scope = patch.timelineScope;
    if (
      typeof scope !== 'string' ||
      !VALID_TIMELINE_SCOPES.has(scope as PulseUserConfig['timelineScope'])
    ) {
      throw new ConfigValidationError(
        `Invalid timelineScope: expected conversation | tree`
      );
    }
    out.timelineScope = scope as PulseUserConfig['timelineScope'];
  }

  if (
    Object.hasOwn(patch, 'stampOnOrchestratorHandoff') &&
    patch.stampOnOrchestratorHandoff !== undefined
  ) {
    if (typeof patch.stampOnOrchestratorHandoff !== 'boolean') {
      throw new ConfigValidationError('Invalid stampOnOrchestratorHandoff: expected boolean');
    }
    out.stampOnOrchestratorHandoff = patch.stampOnOrchestratorHandoff;
  }

  if (
    Object.hasOwn(patch, 'preview2027CachePricing') &&
    patch.preview2027CachePricing !== undefined
  ) {
    if (typeof patch.preview2027CachePricing !== 'boolean') {
      throw new ConfigValidationError('Invalid preview2027CachePricing: expected boolean');
    }
    out.preview2027CachePricing = patch.preview2027CachePricing;
  }

  if (Object.hasOwn(patch, 'pricingOverrides') && patch.pricingOverrides !== undefined) {
    if (!isPlainRecord(patch.pricingOverrides)) {
      throw new ConfigValidationError('pricingOverrides must be a plain JSON object');
    }
    const rawOverrides = patch.pricingOverrides;
    const validatedOverrides: Record<string, Partial<ModelPricingEntry>> = {};
    for (const modelKey of Object.getOwnPropertyNames(rawOverrides)) {
      if (PROTO_POLLUTION_KEYS.has(modelKey)) {
        continue;
      }
      if (!SAFE_MODEL_KEY_RE.test(modelKey)) {
        throw new ConfigValidationError(`Invalid pricingOverrides model key: ${modelKey}`);
      }
      const rawEntry = rawOverrides[modelKey];
      if (!isPlainRecord(rawEntry)) {
        throw new ConfigValidationError(
          `Invalid pricingOverrides.${modelKey}: expected plain object`
        );
      }
      const validatedEntry: Partial<ModelPricingEntry> = {};
      for (const field of Object.getOwnPropertyNames(rawEntry)) {
        if (PROTO_POLLUTION_KEYS.has(field)) {
          continue;
        }
        if (!ALLOWED_PRICING_OVERRIDE_KEYS.has(field as keyof ModelPricingEntry)) {
          throw new ConfigValidationError(
            `Unknown pricingOverrides.${modelKey} field: ${field}`
          );
        }
        const rawVal = rawEntry[field];
        if (rawVal === undefined) {
          continue;
        }
        if (field === 'pricingEstimated') {
          if (typeof rawVal !== 'boolean') {
            throw new ConfigValidationError(
              `Invalid pricingOverrides.${modelKey}.pricingEstimated: expected boolean`
            );
          }
          validatedEntry.pricingEstimated = rawVal;
        } else if (field === 'inputUsdPer1M' || field === 'outputUsdPer1M') {
          if (typeof rawVal !== 'number' || !Number.isFinite(rawVal) || rawVal < 0) {
            throw new ConfigValidationError(
              `Invalid pricingOverrides.${modelKey}.${field}: expected finite non-negative number`
            );
          }
          validatedEntry[field] = rawVal;
        } else if (field === 'cacheReadMultiplier' || field === 'cacheWriteMultiplier') {
          validatedEntry[field] = assertBoundedNumber(
            rawVal,
            `pricingOverrides.${modelKey}.${field}`,
            0,
            10
          );
        } else if (field === 'minCacheTtlMs') {
          validatedEntry.minCacheTtlMs = assertBoundedNumber(
            rawVal,
            `pricingOverrides.${modelKey}.minCacheTtlMs`,
            0,
            86_400_000
          );
        }
      }
      validatedOverrides[modelKey] = validatedEntry;
    }
    out.pricingOverrides = validatedOverrides;
  }

  if (Object.hasOwn(patch, 'smartThresholds') && patch.smartThresholds !== undefined) {
    if (!isPlainRecord(patch.smartThresholds)) {
      throw new ConfigValidationError('smartThresholds must be an object');
    }
    const rawThresholds = patch.smartThresholds;
    const validatedThresholds: Partial<PulseUserConfig['smartThresholds']> = {};
    for (const key of Object.getOwnPropertyNames(rawThresholds)) {
      if (PROTO_POLLUTION_KEYS.has(key)) {
        continue;
      }
      if (key === 'heavyConcurrentAlertCount') {
        validatedThresholds.heavyConcurrentAlertCount = assertBoundedNumber(
          rawThresholds[key],
          'smartThresholds.heavyConcurrentAlertCount',
          1,
          100,
          true
        );
      } else if (PCT_THRESHOLD_KEYS.has(key as keyof PulseUserConfig['smartThresholds'])) {
        const typedKey = key as Exclude<
          keyof PulseUserConfig['smartThresholds'],
          'heavyConcurrentAlertCount'
        >;
        validatedThresholds[typedKey] = assertBoundedNumber(
          rawThresholds[key],
          `smartThresholds.${key}`,
          1,
          100
        );
      } else {
        throw new ConfigValidationError(`Unknown smartThresholds field: ${key}`);
      }
    }
    out.smartThresholds = validatedThresholds;
  }

  if (Object.hasOwn(patch, 'pollIntervalsMs') && patch.pollIntervalsMs !== undefined) {
    if (!isPlainRecord(patch.pollIntervalsMs)) {
      throw new ConfigValidationError('pollIntervalsMs must be an object');
    }
    const rawPolls = patch.pollIntervalsMs;
    const validatedPolls: Partial<PulseUserConfig['pollIntervalsMs']> = {};
    for (const key of Object.getOwnPropertyNames(rawPolls)) {
      if (PROTO_POLLUTION_KEYS.has(key)) {
        continue;
      }
      if (POLL_INTERVAL_KEYS.has(key as keyof PulseUserConfig['pollIntervalsMs'])) {
        const typedKey = key as keyof PulseUserConfig['pollIntervalsMs'];
        validatedPolls[typedKey] = assertBoundedNumber(
          rawPolls[key],
          `pollIntervalsMs.${key}`,
          50,
          3_600_000
        );
      } else {
        throw new ConfigValidationError(`Unknown pollIntervalsMs field: ${key}`);
      }
    }
    out.pollIntervalsMs = validatedPolls;
  }

  return out;
}

function clonePricingOverrides(
  source: Record<string, Partial<ModelPricingEntry>> | undefined
): Record<string, Partial<ModelPricingEntry>> {
  const out: Record<string, Partial<ModelPricingEntry>> = {};
  if (!source) {
    return out;
  }
  for (const key of Object.getOwnPropertyNames(source)) {
    if (PROTO_POLLUTION_KEYS.has(key)) {
      continue;
    }
    out[key] = { ...source[key] };
  }
  return out;
}

export function mergeConfig(
  base: PulseUserConfig,
  patch: PulseUserConfigPatch
): PulseUserConfig {
  const mergedOverrides = clonePricingOverrides(base.pricingOverrides);
  if (patch.pricingOverrides) {
    for (const key of Object.getOwnPropertyNames(patch.pricingOverrides)) {
      if (PROTO_POLLUTION_KEYS.has(key)) {
        continue;
      }
      mergedOverrides[key] = {
        ...(mergedOverrides[key] ?? {}),
        ...patch.pricingOverrides[key],
      };
    }
  }
  return {
    version: 1,
    inlineStampMode: patch.inlineStampMode ?? base.inlineStampMode,
    hudSortMode: patch.hudSortMode ?? base.hudSortMode,
    timelineScope: patch.timelineScope ?? base.timelineScope,
    stampOnOrchestratorHandoff:
      patch.stampOnOrchestratorHandoff ?? base.stampOnOrchestratorHandoff,
    preview2027CachePricing:
      patch.preview2027CachePricing ?? base.preview2027CachePricing,
    pricingOverrides: mergedOverrides,
    smartThresholds: {
      ...base.smartThresholds,
      ...(patch.smartThresholds ?? {}),
    },
    pollIntervalsMs: {
      ...base.pollIntervalsMs,
      ...(patch.pollIntervalsMs ?? {}),
    },
    updatedAt: new Date().toISOString(),
  };
}

export function loadConfig(overrideDir?: string): PulseUserConfig {
  const { configPath } = getStatePaths(overrideDir);
  const raw = readJsonSafe<unknown>(configPath, null);
  if (!isPlainRecord(raw)) {
    return {
      ...DEFAULT_PULSE_USER_CONFIG,
      pricingOverrides: clonePricingOverrides(DEFAULT_PULSE_USER_CONFIG.pricingOverrides),
      smartThresholds: { ...DEFAULT_PULSE_USER_CONFIG.smartThresholds },
      pollIntervalsMs: { ...DEFAULT_PULSE_USER_CONFIG.pollIntervalsMs },
    };
  }
  try {
    const validated = validateConfigPatch(raw);
    const merged = mergeConfig(DEFAULT_PULSE_USER_CONFIG, validated);
    if (typeof raw.updatedAt === 'string' && raw.updatedAt.trim()) {
      merged.updatedAt = raw.updatedAt;
    }
    return merged;
  } catch {
    return {
      ...DEFAULT_PULSE_USER_CONFIG,
      pricingOverrides: clonePricingOverrides(DEFAULT_PULSE_USER_CONFIG.pricingOverrides),
      smartThresholds: { ...DEFAULT_PULSE_USER_CONFIG.smartThresholds },
      pollIntervalsMs: { ...DEFAULT_PULSE_USER_CONFIG.pollIntervalsMs },
    };
  }
}

export function saveConfig(config: PulseUserConfig, overrideDir?: string): PulseUserConfig {
  ensureStateDir(overrideDir);
  const { configPath } = getStatePaths(overrideDir);
  const validated = validateConfigPatch(config);
  const normalized = mergeConfig(DEFAULT_PULSE_USER_CONFIG, validated);
  writeJsonAtomic(configPath, normalized);
  return normalized;
}

export function updateConfigPartial(
  patch: unknown,
  overrideDir?: string
): PulseUserConfig {
  const validated = validateConfigPatch(patch);
  const current = loadConfig(overrideDir);
  const next = mergeConfig(current, validated);
  ensureStateDir(overrideDir);
  const { configPath } = getStatePaths(overrideDir);
  writeJsonAtomic(configPath, next);
  return next;
}
