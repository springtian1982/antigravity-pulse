import type {
  CacheBustKind,
  FinOpsLedgerEntry,
  FinOpsSummary,
  ModelPricingEntry,
  ModelTier,
  TurnFinOpsMetrics,
} from '../types/telemetry';
import { computeCacheHitPct } from './formatters';

export const CACHE_POLICY_2027_EFFECTIVE_MS = Date.parse('2027-01-12T00:00:00Z');
export const MIN_CACHE_TTL_MS = 300_000;
export const CACHE_BUST_DROP_RATIO = 0.5;
export const CACHE_BUST_MIN_INPUT_TOKENS = 8_000;
export const STRICT_APEX_THINKING_RATIO_PCT = 80;
export const STRICT_APEX_MAX_RESPONSE_TOKENS = 500;

export const LEGACY_CACHE_WRITE_MULTIPLIER = 1.0;
export const POLICY_2027_CACHE_WRITE_MULTIPLIER = 1.25;

const PROTO_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const BASELINE_MODEL_PRICING: Readonly<Record<string, ModelPricingEntry>> = {
  'gemini-4-carbon': {
    modelKey: 'gemini-4-carbon',
    inputUsdPer1M: 4.0,
    outputUsdPer1M: 20.0,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1.0,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: false,
  },
  'gemini-4-neon': {
    modelKey: 'gemini-4-neon',
    inputUsdPer1M: 3.0,
    outputUsdPer1M: 15.0,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1.0,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: false,
  },
  'gemini-helium': {
    modelKey: 'gemini-helium',
    inputUsdPer1M: 1.5,
    outputUsdPer1M: 7.5,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1.0,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: false,
  },
  'gemini-4-hydrogen': {
    modelKey: 'gemini-4-hydrogen',
    inputUsdPer1M: 1.5,
    outputUsdPer1M: 7.5,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1.0,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: false,
  },
  'gemini-3.5-flash-lite': {
    modelKey: 'gemini-3.5-flash-lite',
    inputUsdPer1M: 0.25,
    outputUsdPer1M: 1.5,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1.0,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: true,
  },
  'gemini-3.1-flash-lite': {
    modelKey: 'gemini-3.1-flash-lite',
    inputUsdPer1M: 0.25,
    outputUsdPer1M: 1.5,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1.0,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: true,
  },
  'claude-opus-5-5': {
    modelKey: 'claude-opus-5-5',
    inputUsdPer1M: 15.0,
    outputUsdPer1M: 75.0,
    cacheReadMultiplier: 0.1,
    cacheWriteMultiplier: 1.0,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: true,
  },
  'claude-sonnet-5-5': {
    modelKey: 'claude-sonnet-5-5',
    inputUsdPer1M: 3.0,
    outputUsdPer1M: 15.0,
    cacheReadMultiplier: 0.1,
    cacheWriteMultiplier: 1.0,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: true,
  },
};

function roundUsd(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value * 1e8) / 1e8;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function safeNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function isSafeOverrideKey(key: string): boolean {
  return Boolean(key) && !PROTO_POLLUTION_KEYS.has(key);
}

function canonicalizePricingKey(rawModel: string): { modelKey: string; unknownFallback: boolean } {
  const cleaned = rawModel.trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (!cleaned) {
    return { modelKey: 'gemini-helium', unknownFallback: true };
  }
  // gemini-4-argon sunset 2026-12-15 -> redirects to gemini-4-carbon rates
  if (/\bargon\b/.test(cleaned) || /argon/.test(cleaned)) {
    return { modelKey: 'gemini-4-carbon', unknownFallback: false };
  }
  if (/carbon/.test(cleaned)) {
    return { modelKey: 'gemini-4-carbon', unknownFallback: false };
  }
  if (/neon/.test(cleaned)) {
    return { modelKey: 'gemini-4-neon', unknownFallback: false };
  }
  if (/helium/.test(cleaned)) {
    return { modelKey: 'gemini-helium', unknownFallback: false };
  }
  if (/hydrogen/.test(cleaned)) {
    return { modelKey: 'gemini-4-hydrogen', unknownFallback: false };
  }
  if (/claude/.test(cleaned) || /opus/.test(cleaned) || /sonnet/.test(cleaned)) {
    if (/opus/.test(cleaned)) {
      return { modelKey: 'claude-opus-5-5', unknownFallback: false };
    }
    if (/sonnet/.test(cleaned)) {
      return { modelKey: 'claude-sonnet-5-5', unknownFallback: false };
    }
  }
  if (/3[.-]1/.test(cleaned) && /flash/.test(cleaned)) {
    return { modelKey: 'gemini-3.1-flash-lite', unknownFallback: false };
  }
  if (/3[.-]5/.test(cleaned) && /flash/.test(cleaned)) {
    return { modelKey: 'gemini-3.5-flash-lite', unknownFallback: false };
  }
  if (/flash/.test(cleaned)) {
    return { modelKey: 'gemini-3.5-flash-lite', unknownFallback: false };
  }
  return { modelKey: 'gemini-helium', unknownFallback: true };
}

function getSafeOverride(
  overrides: Record<string, Partial<ModelPricingEntry>> | undefined,
  key: string
): Partial<ModelPricingEntry> | undefined {
  if (!overrides || !isSafeOverrideKey(key) || !Object.hasOwn(overrides, key)) {
    return undefined;
  }
  const entry = overrides[key];
  return entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : undefined;
}

function applyPricingOverride(
  base: ModelPricingEntry,
  override: Partial<ModelPricingEntry> | undefined
): ModelPricingEntry {
  if (!override) {
    return { ...base };
  }
  const out: ModelPricingEntry = { ...base };
  if (
    typeof override.inputUsdPer1M === 'number' &&
    Number.isFinite(override.inputUsdPer1M) &&
    override.inputUsdPer1M >= 0
  ) {
    out.inputUsdPer1M = override.inputUsdPer1M;
  }
  if (
    typeof override.outputUsdPer1M === 'number' &&
    Number.isFinite(override.outputUsdPer1M) &&
    override.outputUsdPer1M >= 0
  ) {
    out.outputUsdPer1M = override.outputUsdPer1M;
  }
  if (
    typeof override.cacheReadMultiplier === 'number' &&
    Number.isFinite(override.cacheReadMultiplier) &&
    override.cacheReadMultiplier >= 0 &&
    override.cacheReadMultiplier <= 10
  ) {
    out.cacheReadMultiplier = override.cacheReadMultiplier;
  }
  if (
    typeof override.cacheWriteMultiplier === 'number' &&
    Number.isFinite(override.cacheWriteMultiplier) &&
    override.cacheWriteMultiplier >= 0 &&
    override.cacheWriteMultiplier <= 10
  ) {
    out.cacheWriteMultiplier = override.cacheWriteMultiplier;
  }
  if (
    typeof override.minCacheTtlMs === 'number' &&
    Number.isFinite(override.minCacheTtlMs) &&
    override.minCacheTtlMs >= 0 &&
    override.minCacheTtlMs <= 86_400_000
  ) {
    out.minCacheTtlMs = override.minCacheTtlMs;
  }
  if (typeof override.pricingEstimated === 'boolean') {
    out.pricingEstimated = override.pricingEstimated;
  }
  return out;
}

function hasExplicitWriteMultiplierOverride(
  rawModel: string,
  canonicalKey: string,
  overrides: Record<string, Partial<ModelPricingEntry>> | undefined
): boolean {
  const candidates = [rawModel.trim(), rawModel.trim().toLowerCase(), canonicalKey];
  for (const key of candidates) {
    const ov = getSafeOverride(overrides, key);
    if (
      ov &&
      typeof ov.cacheWriteMultiplier === 'number' &&
      Number.isFinite(ov.cacheWriteMultiplier) &&
      ov.cacheWriteMultiplier >= 0 &&
      ov.cacheWriteMultiplier <= 10
    ) {
      return true;
    }
  }
  return false;
}

export function resolveEffectiveCachePolicy(
  tsMs: number,
  policyMode: 'auto' | 'legacy' | '2027-01-12',
  preview2027CachePricing?: boolean
): 'legacy' | '2027-01-12' {
  if (policyMode === 'legacy') {
    return 'legacy';
  }
  if (policyMode === '2027-01-12') {
    return '2027-01-12';
  }
  if (preview2027CachePricing === true) {
    return '2027-01-12';
  }
  return Number.isFinite(tsMs) && tsMs >= CACHE_POLICY_2027_EFFECTIVE_MS
    ? '2027-01-12'
    : 'legacy';
}

export function resolveModelPricing(
  rawModel: string,
  overrides?: Record<string, Partial<ModelPricingEntry>>
): ModelPricingEntry {
  const trimmed = rawModel.trim();
  const lower = trimmed.toLowerCase();
  const { modelKey, unknownFallback } = canonicalizePricingKey(trimmed);
  const baseTemplate = BASELINE_MODEL_PRICING[modelKey] ?? BASELINE_MODEL_PRICING['gemini-helium'];
  const base: ModelPricingEntry = {
    ...baseTemplate,
    pricingEstimated: unknownFallback ? true : baseTemplate.pricingEstimated,
  };

  const canonicalOverride = getSafeOverride(overrides, modelKey);
  const lowerOverride = lower !== modelKey ? getSafeOverride(overrides, lower) : undefined;
  const exactOverride =
    trimmed !== modelKey && trimmed !== lower ? getSafeOverride(overrides, trimmed) : undefined;

  let resolved = applyPricingOverride(base, canonicalOverride);
  resolved = applyPricingOverride(resolved, lowerOverride);
  resolved = applyPricingOverride(resolved, exactOverride);
  return resolved;
}

export function computeTurnFinOpsMetrics(input: {
  responseModel: string;
  modelDisplayName?: string;
  tier: ModelTier;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  thinkingOutputTokens: number;
  responseOutputTokens: number;
  thinkingRatioPct: number;
  tsMs: number | null;
  prevTurnTsMs: number | null;
  prevTurnCacheReadTokens: number | null;
  policyMode?: 'auto' | 'legacy' | '2027-01-12';
  preview2027CachePricing?: boolean;
  pricingOverrides?: Record<string, Partial<ModelPricingEntry>>;
}): TurnFinOpsMetrics {
  const lookupName = input.responseModel?.trim() || input.modelDisplayName?.trim() || '';
  const pricing = resolveModelPricing(lookupName, input.pricingOverrides);
  const policyMode = input.policyMode ?? 'auto';
  const effectiveTsMs =
    input.tsMs !== null && Number.isFinite(input.tsMs) ? input.tsMs : Number.NaN;
  const cachePolicyApplied = resolveEffectiveCachePolicy(
    effectiveTsMs,
    policyMode,
    input.preview2027CachePricing
  );

  const inputTokens = safeNonNegative(input.inputTokens);
  const cacheReadTokens = safeNonNegative(input.cacheReadTokens);
  const outputTokens = safeNonNegative(input.outputTokens);
  const responseOutputTokens = safeNonNegative(input.responseOutputTokens);

  const explicitWriteMult = hasExplicitWriteMultiplierOverride(
    lookupName,
    pricing.modelKey,
    input.pricingOverrides
  );
  const effectiveWriteMult = explicitWriteMult
    ? pricing.cacheWriteMultiplier
    : cachePolicyApplied === '2027-01-12'
      ? POLICY_2027_CACHE_WRITE_MULTIPLIER
      : LEGACY_CACHE_WRITE_MULTIPLIER;

  const writeCostUsd = (inputTokens / 1e6) * pricing.inputUsdPer1M * effectiveWriteMult;
  const readCostUsd = (cacheReadTokens / 1e6) * pricing.inputUsdPer1M * pricing.cacheReadMultiplier;
  const outputCostUsd = (outputTokens / 1e6) * pricing.outputUsdPer1M;
  const shadowCostUsd = writeCostUsd + readCostUsd + outputCostUsd;
  const noCacheBaselineUsd = ((inputTokens + cacheReadTokens) / 1e6) * pricing.inputUsdPer1M;
  const cacheSavedUsd = noCacheBaselineUsd - (writeCostUsd + readCostUsd);

  const interTurnGapMs =
    input.tsMs !== null &&
    input.prevTurnTsMs !== null &&
    Number.isFinite(input.tsMs) &&
    Number.isFinite(input.prevTurnTsMs) &&
    input.tsMs >= input.prevTurnTsMs
      ? input.tsMs - input.prevTurnTsMs
      : null;

  let cacheBustKind: CacheBustKind = 'none';
  if (
    input.prevTurnCacheReadTokens !== null &&
    Number.isFinite(input.prevTurnCacheReadTokens) &&
    input.prevTurnCacheReadTokens > 0 &&
    cacheReadTokens < input.prevTurnCacheReadTokens * CACHE_BUST_DROP_RATIO &&
    inputTokens > CACHE_BUST_MIN_INPUT_TOKENS
  ) {
    const ttlMs = pricing.minCacheTtlMs || MIN_CACHE_TTL_MS;
    cacheBustKind =
      interTurnGapMs !== null && interTurnGapMs > ttlMs
        ? 'ttl_cold_rewrite'
        : 'prefix_mutation_bust';
  }

  const isStrictApexOverthinking =
    input.tier === 'apex' &&
    Number.isFinite(input.thinkingRatioPct) &&
    input.thinkingRatioPct >= STRICT_APEX_THINKING_RATIO_PCT &&
    responseOutputTokens <= STRICT_APEX_MAX_RESPONSE_TOKENS &&
    outputTokens > 0;

  let estimatedHeliumSavingsUsd = 0;
  if (isStrictApexOverthinking) {
    const heliumPricing = resolveModelPricing('gemini-helium', input.pricingOverrides);
    const heliumExplicitWrite = hasExplicitWriteMultiplierOverride(
      'gemini-helium',
      heliumPricing.modelKey,
      input.pricingOverrides
    );
    const heliumWriteMult = heliumExplicitWrite
      ? heliumPricing.cacheWriteMultiplier
      : cachePolicyApplied === '2027-01-12'
        ? POLICY_2027_CACHE_WRITE_MULTIPLIER
        : LEGACY_CACHE_WRITE_MULTIPLIER;
    const heliumCostUsd =
      (inputTokens / 1e6) * heliumPricing.inputUsdPer1M * heliumWriteMult +
      (cacheReadTokens / 1e6) * heliumPricing.inputUsdPer1M * heliumPricing.cacheReadMultiplier +
      (outputTokens / 1e6) * heliumPricing.outputUsdPer1M;
    estimatedHeliumSavingsUsd = Math.max(0, shadowCostUsd - heliumCostUsd);
  }

  return {
    modelKey: pricing.modelKey,
    cachePolicyApplied,
    writeCostUsd: roundUsd(writeCostUsd),
    readCostUsd: roundUsd(readCostUsd),
    outputCostUsd: roundUsd(outputCostUsd),
    shadowCostUsd: roundUsd(shadowCostUsd),
    cacheSavedUsd: roundUsd(cacheSavedUsd),
    interTurnGapMs,
    cacheBustKind,
    isStrictApexOverthinking,
    estimatedHeliumSavingsUsd: roundUsd(estimatedHeliumSavingsUsd),
    pricingEstimated: Boolean(pricing.pricingEstimated),
  };
}

export function aggregateFinOpsSummary(
  entries: Array<
    Pick<
      FinOpsLedgerEntry,
      | 'inputTokens'
      | 'cacheReadTokens'
      | 'cacheBustKind'
      | 'shadowCostUsd'
      | 'cacheSavedUsd'
      | 'isStrictApexOverthinking'
      | 'estimatedHeliumSavingsUsd'
      | 'orchestratorRole'
      | 'pricingEstimated'
    >
  >,
  windowLabel: string,
  cachePolicy: 'auto' | 'legacy' | '2027-01-12'
): FinOpsSummary {
  let totalInputTokens = 0;
  let totalCacheReadTokens = 0;
  let totalShadowCostUsd = 0;
  let totalCacheSavedUsd = 0;
  let ttlColdRewriteCount = 0;
  let prefixMutationBustCount = 0;
  let overthinkingTurnCount = 0;
  let estimatedHeliumSavingsUsd = 0;
  let plannerShadowCostUsd = 0;
  let executorShadowCostUsd = 0;
  let hasEstimatedPricing = false;

  for (const entry of entries) {
    totalInputTokens += safeNonNegative(entry.inputTokens);
    totalCacheReadTokens += safeNonNegative(entry.cacheReadTokens);
    const shadow = Number.isFinite(entry.shadowCostUsd) ? entry.shadowCostUsd : 0;
    const saved = Number.isFinite(entry.cacheSavedUsd) ? entry.cacheSavedUsd : 0;
    totalShadowCostUsd += shadow;
    totalCacheSavedUsd += saved;

    if (entry.cacheBustKind === 'ttl_cold_rewrite') {
      ttlColdRewriteCount += 1;
    } else if (entry.cacheBustKind === 'prefix_mutation_bust') {
      prefixMutationBustCount += 1;
    }

    if (entry.isStrictApexOverthinking) {
      overthinkingTurnCount += 1;
      estimatedHeliumSavingsUsd += safeNonNegative(entry.estimatedHeliumSavingsUsd);
    }

    if (entry.orchestratorRole === 'planner') {
      plannerShadowCostUsd += shadow;
    } else if (entry.orchestratorRole === 'executor') {
      executorShadowCostUsd += shadow;
    }

    if (entry.pricingEstimated) {
      hasEstimatedPricing = true;
    }
  }

  return {
    windowLabel,
    cachePolicy,
    totalShadowCostUsd: roundUsd(totalShadowCostUsd),
    totalCacheSavedUsd: roundUsd(totalCacheSavedUsd),
    avgCacheHitPct: computeCacheHitPct(totalInputTokens, totalCacheReadTokens),
    ttlColdRewriteCount,
    prefixMutationBustCount,
    overthinkingTurnCount,
    estimatedHeliumSavingsUsd: roundUsd(estimatedHeliumSavingsUsd),
    plannerShadowCostUsd: roundUsd(plannerShadowCostUsd),
    executorShadowCostUsd: roundUsd(executorShadowCostUsd),
    hasEstimatedPricing,
  };
}
