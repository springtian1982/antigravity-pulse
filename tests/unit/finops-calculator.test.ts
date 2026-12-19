import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  aggregateFinOpsSummary,
  CACHE_POLICY_2027_EFFECTIVE_MS,
  computeTurnFinOpsMetrics,
  MIN_CACHE_TTL_MS,
  resolveEffectiveCachePolicy,
  resolveModelPricing,
} from '../../src/core/finops-calculator';

describe('core/finops-calculator — 2026-12 pricing, 2027-01-12 cache policy, bust diag & strict overthinking (D-014)', () => {
  it('enforces exact 2027-01-12T00:00:00Z policy cutoff and explicit overrides', () => {
    const preBoundary = Date.parse('2027-01-11T23:59:59Z');
    const atBoundary = Date.parse('2027-01-12T00:00:00Z');
    assert.equal(CACHE_POLICY_2027_EFFECTIVE_MS, atBoundary);
    assert.equal(MIN_CACHE_TTL_MS, 300_000);

    assert.equal(resolveEffectiveCachePolicy(preBoundary, 'auto', false), 'legacy');
    assert.equal(resolveEffectiveCachePolicy(preBoundary, 'auto', true), '2027-01-12');
    assert.equal(resolveEffectiveCachePolicy(atBoundary, 'auto', false), '2027-01-12');
    assert.equal(resolveEffectiveCachePolicy(atBoundary, 'legacy', true), 'legacy');
    assert.equal(resolveEffectiveCachePolicy(preBoundary, '2027-01-12', false), '2027-01-12');
  });

  it('resolves versioned 2026-12 rates, Argon->Carbon redirect, Claude estimates, unknown fallback & pricingOverrides', () => {
    const carbon = resolveModelPricing('gemini-4-carbon');
    assert.equal(carbon.modelKey, 'gemini-4-carbon');
    assert.equal(carbon.inputUsdPer1M, 4.0);
    assert.equal(carbon.outputUsdPer1M, 20.0);
    assert.equal(carbon.cacheReadMultiplier, 0.05);
    assert.equal(carbon.pricingEstimated, false);

    // Argon sunset redirects to Carbon pricing
    const argon = resolveModelPricing('gemini-4-argon-medium');
    assert.equal(argon.modelKey, 'gemini-4-carbon');
    assert.equal(argon.inputUsdPer1M, 4.0);
    assert.equal(argon.outputUsdPer1M, 20.0);
    assert.equal(argon.pricingEstimated, false);

    // Helium / Neon / Hydrogen / Flash-Lite
    assert.equal(resolveModelPricing('gemini-4-helium').modelKey, 'gemini-helium');
    assert.equal(resolveModelPricing('gemini-helium').inputUsdPer1M, 1.5);
    assert.equal(resolveModelPricing('gemini-4-neon').inputUsdPer1M, 3.0);
    assert.equal(resolveModelPricing('gemini-4-hydrogen').outputUsdPer1M, 7.5);
    const flashLite = resolveModelPricing('gemini-3.5-flash-lite');
    assert.equal(flashLite.inputUsdPer1M, 0.25);
    assert.equal(flashLite.pricingEstimated, true);

    // Claude public list estimates (0.10x cache read)
    const opus = resolveModelPricing('claude-opus-5-5-high');
    assert.equal(opus.modelKey, 'claude-opus-5-5');
    assert.equal(opus.inputUsdPer1M, 15.0);
    assert.equal(opus.outputUsdPer1M, 75.0);
    assert.equal(opus.cacheReadMultiplier, 0.1);
    assert.equal(opus.pricingEstimated, true);

    const sonnet = resolveModelPricing('claude-sonnet-5-5');
    assert.equal(sonnet.modelKey, 'claude-sonnet-5-5');
    assert.equal(sonnet.cacheReadMultiplier, 0.1);
    assert.equal(sonnet.pricingEstimated, true);

    // Unknown model falls back to gemini-helium with pricingEstimated=true
    const unknown = resolveModelPricing('mystery-model-x');
    assert.equal(unknown.modelKey, 'gemini-helium');
    assert.equal(unknown.inputUsdPer1M, 1.5);
    assert.equal(unknown.outputUsdPer1M, 7.5);
    assert.equal(unknown.pricingEstimated, true);

    // Safe pricingOverrides applied field-by-field; ignores bad values and __proto__
    const overridden = resolveModelPricing('gemini-4-carbon', {
      'gemini-4-carbon': {
        inputUsdPer1M: 6.0,
        outputUsdPer1M: -5, // ignored
        pricingEstimated: true,
      },
    });
    assert.equal(overridden.inputUsdPer1M, 6.0);
    assert.equal(overridden.outputUsdPer1M, 20.0);
    assert.equal(overridden.pricingEstimated, true);
  });

  it('allows negative cacheSavedUsd under 2027 1.25x cold-write premium vs legacy 1.0x', () => {
    // 100k uncached input, 0 cache read, 0 output on Carbon ($4/1M)
    const legacy = computeTurnFinOpsMetrics({
      responseModel: 'gemini-4-carbon',
      tier: 'apex',
      inputTokens: 100_000,
      cacheReadTokens: 0,
      outputTokens: 0,
      thinkingOutputTokens: 0,
      responseOutputTokens: 0,
      thinkingRatioPct: 0,
      tsMs: Date.parse('2027-01-11T23:59:59Z'),
      prevTurnTsMs: null,
      prevTurnCacheReadTokens: null,
      policyMode: 'auto',
    });
    assert.equal(legacy.cachePolicyApplied, 'legacy');
    assert.equal(legacy.writeCostUsd, 0.4);
    assert.equal(legacy.readCostUsd, 0);
    assert.equal(legacy.shadowCostUsd, 0.4);
    assert.equal(legacy.cacheSavedUsd, 0);

    const policy2027 = computeTurnFinOpsMetrics({
      responseModel: 'gemini-4-carbon',
      tier: 'apex',
      inputTokens: 100_000,
      cacheReadTokens: 0,
      outputTokens: 0,
      thinkingOutputTokens: 0,
      responseOutputTokens: 0,
      thinkingRatioPct: 0,
      tsMs: Date.parse('2027-01-12T00:00:00Z'),
      prevTurnTsMs: null,
      prevTurnCacheReadTokens: null,
      policyMode: 'auto',
    });
    assert.equal(policy2027.cachePolicyApplied, '2027-01-12');
    assert.equal(policy2027.writeCostUsd, 0.5); // 1.25x
    assert.equal(policy2027.shadowCostUsd, 0.5);
    assert.equal(policy2027.cacheSavedUsd, -0.1); // negative cold-write premium!

    // Heavily cached turn saves strongly even under 1.25x write
    const warm = computeTurnFinOpsMetrics({
      responseModel: 'gemini-4-carbon',
      tier: 'apex',
      inputTokens: 10_000,
      cacheReadTokens: 90_000,
      outputTokens: 1_000,
      thinkingOutputTokens: 200,
      responseOutputTokens: 800,
      thinkingRatioPct: 20,
      tsMs: Date.parse('2027-01-12T00:05:00Z'),
      prevTurnTsMs: null,
      prevTurnCacheReadTokens: null,
      policyMode: 'auto',
    });
    // write: 0.01*4*1.25 = 0.05; read: 0.09*4*0.05 = 0.018; out: 0.001*20 = 0.02
    assert.equal(warm.writeCostUsd, 0.05);
    assert.equal(warm.readCostUsd, 0.018);
    assert.equal(warm.outputCostUsd, 0.02);
    assert.equal(warm.shadowCostUsd, 0.088);
    // noCacheBaseline = 0.1*4 = 0.40; saved = 0.40 - (0.05 + 0.018) = 0.332
    assert.equal(warm.cacheSavedUsd, 0.332);
  });

  it('diagnoses cache busts strictly at 300_000ms TTL, >50% drop, and >8_000 uncached input tokens', () => {
    const baseTs = Date.parse('2026-12-19T10:00:00Z');
    const common = {
      responseModel: 'gemini-4-carbon',
      tier: 'apex' as const,
      outputTokens: 500,
      thinkingOutputTokens: 100,
      responseOutputTokens: 400,
      thinkingRatioPct: 20,
      prevTurnTsMs: baseTs,
      prevTurnCacheReadTokens: 50_000,
      policyMode: 'legacy' as const,
    };

    // Exactly 300_000ms -> prefix_mutation_bust
    const atTtl = computeTurnFinOpsMetrics({
      ...common,
      tsMs: baseTs + 300_000,
      inputTokens: 8_001,
      cacheReadTokens: 24_999, // < 25_000 (50%)
    });
    assert.equal(atTtl.interTurnGapMs, 300_000);
    assert.equal(atTtl.cacheBustKind, 'prefix_mutation_bust');

    // 300_001ms -> ttl_cold_rewrite
    const pastTtl = computeTurnFinOpsMetrics({
      ...common,
      tsMs: baseTs + 300_001,
      inputTokens: 8_001,
      cacheReadTokens: 24_999,
    });
    assert.equal(pastTtl.interTurnGapMs, 300_001);
    assert.equal(pastTtl.cacheBustKind, 'ttl_cold_rewrite');

    // Drop exactly 50% (cacheRead === 25_000) -> none
    const halfDrop = computeTurnFinOpsMetrics({
      ...common,
      tsMs: baseTs + 400_000,
      inputTokens: 12_000,
      cacheReadTokens: 25_000,
    });
    assert.equal(halfDrop.cacheBustKind, 'none');

    // inputTokens exactly 8_000 -> none
    const smallInput = computeTurnFinOpsMetrics({
      ...common,
      tsMs: baseTs + 400_000,
      inputTokens: 8_000,
      cacheReadTokens: 5_000,
    });
    assert.equal(smallInput.cacheBustKind, 'none');
  });

  it('enforces strict apex overthinking boundary (tier===apex, >=80%, <=500 response, >0 output) and Helium savings', () => {
    const base = {
      responseModel: 'gemini-4-carbon',
      inputTokens: 10_000,
      cacheReadTokens: 40_000,
      outputTokens: 2_500,
      thinkingOutputTokens: 2_000,
      tsMs: Date.parse('2026-12-19T10:00:00Z'),
      prevTurnTsMs: null,
      prevTurnCacheReadTokens: null,
      policyMode: 'legacy' as const,
    };

    // Boundary pass: apex, 80.0%, response 500
    const strictPass = computeTurnFinOpsMetrics({
      ...base,
      tier: 'apex',
      responseOutputTokens: 500,
      thinkingRatioPct: 80.0,
    });
    assert.equal(strictPass.isStrictApexOverthinking, true);
    assert.ok(strictPass.estimatedHeliumSavingsUsd > 0);
    // Carbon: (0.01*4 + 0.04*4*0.05 + 0.0025*20) = 0.04 + 0.008 + 0.05 = 0.098
    // Helium: (0.01*1.5 + 0.04*1.5*0.05 + 0.0025*7.5) = 0.015 + 0.003 + 0.01875 = 0.03675
    // Savings: 0.098 - 0.03675 = 0.06125
    assert.equal(strictPass.estimatedHeliumSavingsUsd, 0.06125);

    // 79.9% -> false
    assert.equal(
      computeTurnFinOpsMetrics({
        ...base,
        tier: 'apex',
        responseOutputTokens: 500,
        thinkingRatioPct: 79.9,
      }).isStrictApexOverthinking,
      false
    );

    // 501 response tokens -> false
    assert.equal(
      computeTurnFinOpsMetrics({
        ...base,
        tier: 'apex',
        responseOutputTokens: 501,
        thinkingRatioPct: 85.0,
      }).isStrictApexOverthinking,
      false
    );

    // non-apex -> false
    assert.equal(
      computeTurnFinOpsMetrics({
        ...base,
        tier: 'workhorse',
        responseOutputTokens: 300,
        thinkingRatioPct: 90.0,
      }).isStrictApexOverthinking,
      false
    );

    // 0 output tokens -> false
    assert.equal(
      computeTurnFinOpsMetrics({
        ...base,
        tier: 'apex',
        outputTokens: 0,
        thinkingOutputTokens: 0,
        responseOutputTokens: 0,
        thinkingRatioPct: 85.0,
      }).isStrictApexOverthinking,
      false
    );
  });

  it('aggregates FinOpsSummary with planner/executor split, negative saved USD, bust counts & L-002 cache hit pct', () => {
    const summary = aggregateFinOpsSummary(
      [
        {
          inputTokens: 10_000,
          cacheReadTokens: 90_000,
          cacheBustKind: 'none',
          shadowCostUsd: 0.3,
          cacheSavedUsd: 0.25,
          isStrictApexOverthinking: false,
          estimatedHeliumSavingsUsd: 0,
          orchestratorRole: 'planner',
          pricingEstimated: false,
        },
        {
          inputTokens: 20_000,
          cacheReadTokens: 0,
          cacheBustKind: 'ttl_cold_rewrite',
          shadowCostUsd: 0.5,
          cacheSavedUsd: -0.4,
          isStrictApexOverthinking: true,
          estimatedHeliumSavingsUsd: 0.12,
          orchestratorRole: 'executor',
          pricingEstimated: true,
        },
        {
          inputTokens: 10_000,
          cacheReadTokens: 10_000,
          cacheBustKind: 'prefix_mutation_bust',
          shadowCostUsd: 0.2,
          cacheSavedUsd: 0.05,
          isStrictApexOverthinking: true,
          estimatedHeliumSavingsUsd: 0.08,
          orchestratorRole: 'standalone',
          pricingEstimated: false,
        },
      ],
      '24h Window',
      '2027-01-12'
    );

    assert.equal(summary.windowLabel, '24h Window');
    assert.equal(summary.cachePolicy, '2027-01-12');
    assert.equal(summary.totalShadowCostUsd, 1.0);
    assert.equal(summary.totalCacheSavedUsd, -0.1);
    // totalIn=40_000, totalCacheRead=100_000 -> 100_000 / 140_000 * 100 = 71.428571...
    assert.ok(Math.abs(summary.avgCacheHitPct - (100_000 / 140_000) * 100) < 1e-6);
    assert.equal(summary.ttlColdRewriteCount, 1);
    assert.equal(summary.prefixMutationBustCount, 1);
    assert.equal(summary.overthinkingTurnCount, 2);
    assert.equal(summary.estimatedHeliumSavingsUsd, 0.2);
    assert.equal(summary.plannerShadowCostUsd, 0.3);
    assert.equal(summary.executorShadowCostUsd, 0.5);
    assert.equal(summary.hasEstimatedPricing, true);
  });
});
