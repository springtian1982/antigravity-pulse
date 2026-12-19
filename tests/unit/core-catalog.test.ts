import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildModelCatalog,
  canonicalBaseModel,
  classifyModelTier,
  computeContextWindow,
  decodeModelDescriptor,
  normalizeEffortTier,
  normalizeModelFamily,
  reconcileRequestedVsServed,
  resolveModelDeprecationInfo,
} from '../../src/core/model-catalog';
import type { GetCascadeModelConfigDataResponse } from '../../src/types/rpc';

const SAMPLE_LS_MODEL_CONFIG: GetCascadeModelConfigDataResponse = {
  defaultOverrideModelConfig: {
    modelOrAlias: { model: 'MODEL_PLACEHOLDER_M667' },
    label: 'Orchestrator (Carbon)',
    modelId: 'gemini-pro-orchestrator',
  },
  clientModelConfigs: [
    {
      label: 'Gemini 4 Carbon (High)',
      modelOrAlias: { model: 'MODEL_PLACEHOLDER_M427' },
      modelId: 'gemini-4-carbon-high',
      tagTitle: 'High',
      quotaInfo: { remainingFraction: 0.84972906, resetTime: '2026-11-14T15:00:00Z' },
    },
    {
      label: 'Gemini 4 Argon (Medium)',
      modelOrAlias: { model: 'MODEL_PLACEHOLDER_M418' },
      modelId: 'gemini-4-argon',
      tagTitle: 'Medium',
    },
    {
      label: 'Orchestrator (Carbon)',
      modelOrAlias: { model: 'MODEL_PLACEHOLDER_M667' },
      modelId: 'gemini-pro-orchestrator',
    },
    {
      label: 'Gemini 3.8 Flash',
      modelOrAlias: { alias: 'flash' },
      modelId: 'gemini-3.8-flash',
    },
    {
      label: 'Claude Opus 5.5 (High)',
      modelOrAlias: { model: 'claude-opus-5.5-high' },
      modelId: 'claude-opus-5.5-high',
    },
    {
      label: 'Gemini 4 Hydrogen (XHigh)',
      modelOrAlias: { model: 'gemini-4-hydrogen-xhigh' },
      modelId: 'gemini-4-hydrogen-xhigh',
    },
  ],
};

describe('core/model-catalog — placeholders, 5-tier classification, context & routing trust', () => {
  it('RTM-04: decodes live GetCascadeModelConfigData placeholders & defaultOverrideModelConfig', () => {
    const catalog = buildModelCatalog(SAMPLE_LS_MODEL_CONFIG);
    assert.equal(catalog.defaultModelEnum, 'MODEL_PLACEHOLDER_M667');

    const m427 = decodeModelDescriptor('MODEL_PLACEHOLDER_M427', catalog);
    assert.ok(m427);
    assert.equal(m427.label, 'Gemini 4 Carbon (High)');
    assert.equal(m427.modelId, 'gemini-4-carbon-high');
    assert.equal(m427.tier, 'apex');
    assert.equal(m427.effortTier, 'high');
    assert.equal(m427.family, 'gemini');

    const m418 = decodeModelDescriptor('MODEL_PLACEHOLDER_M418', catalog);
    assert.ok(m418);
    assert.equal(m418.label, 'Gemini 4 Argon (Medium)');
    assert.equal(m418.tier, 'apex');
    assert.equal(m418.deprecationInfo?.deprecated, true);
    assert.equal(m418.deprecationInfo?.sunsetDate, '2026-12-15');
    assert.equal(m418.deprecationInfo?.redirectTo, 'gemini-4-carbon');
    assert.match(m418.deprecationInfo?.note ?? '', /\$4\.00\/\$20\.00/);

    const m667 = decodeModelDescriptor('MODEL_PLACEHOLDER_M667', catalog);
    assert.ok(m667);
    assert.equal(m667.isOrchestrator, true);
    assert.equal(m667.tier, 'orchestrator');
    assert.equal(m667.family, 'auto');
  });

  it('decodes built-in offline aliases & placeholders when LS catalog is empty', () => {
    const emptyCatalog = buildModelCatalog(null);
    assert.equal(emptyCatalog.defaultModelEnum, null);

    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M427', emptyCatalog)?.tier, 'apex');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M437', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M438', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M532', emptyCatalog)?.tier, 'apex');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M533', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M534', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M535', emptyCatalog)?.tier, 'apex');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M537', emptyCatalog)?.tier, 'orchestrator');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M537', emptyCatalog)?.isOrchestrator, true);
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M556', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M557', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M558', emptyCatalog)?.tier, 'fast');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M559', emptyCatalog)?.tier, 'apex');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M525', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M526', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M527', emptyCatalog)?.tier, 'fast');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M528', emptyCatalog)?.tier, 'apex');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M400', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M401', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M402', emptyCatalog)?.tier, 'apex');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M403', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M404', emptyCatalog)?.tier, 'workhorse');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M405', emptyCatalog)?.tier, 'workhorse');

    const m418Offline = decodeModelDescriptor('MODEL_PLACEHOLDER_M418', emptyCatalog);
    assert.equal(m418Offline?.tier, 'apex');
    assert.equal(m418Offline?.deprecationInfo?.deprecated, true);
    assert.equal(m418Offline?.deprecationInfo?.sunsetDate, '2026-12-15');
    assert.equal(m418Offline?.deprecationInfo?.redirectTo, 'gemini-4-carbon');
    assert.equal(
      decodeModelDescriptor('MODEL_PLACEHOLDER_M667', emptyCatalog)?.tier,
      'orchestrator'
    );
    assert.equal(
      decodeModelDescriptor('MODEL_PLACEHOLDER_M669', emptyCatalog)?.label,
      'Orchestrator (Plan-Execute)'
    );
    const m681Offline = decodeModelDescriptor('MODEL_PLACEHOLDER_M681', emptyCatalog);
    assert.equal(m681Offline?.label, 'Orchestrator (Argon)');
    assert.equal(m681Offline?.deprecationInfo?.redirectTo, 'gemini-4-carbon');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M322', emptyCatalog)?.tier, 'fast');
    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M999', emptyCatalog), null);
    assert.equal(decodeModelDescriptor('inherit', emptyCatalog)?.isOrchestrator, true);
    assert.equal(decodeModelDescriptor('pro', emptyCatalog)?.family, 'gemini');
    assert.equal(decodeModelDescriptor('flash', emptyCatalog)?.tier, 'fast');
    assert.equal(decodeModelDescriptor('flash_lite', emptyCatalog)?.tier, 'fast');
    assert.equal(decodeModelDescriptor(null, emptyCatalog), null);
  });

  it('classifies all model families, effort tiers, and semantic tiers accurately', () => {
    assert.equal(
      classifyModelTier('gemini', 'xhigh', false, 'Gemini 4 Hydrogen (XHigh)', 'gemini-4-hydrogen-xhigh'),
      'apex'
    );
    assert.equal(
      classifyModelTier('gemini', 'high', false, 'Gemini 4 Carbon (High)', 'gemini-4-carbon-high'),
      'apex'
    );
    assert.equal(
      classifyModelTier('claude', 'high', false, 'Claude Opus 5.5 (High)', 'claude-opus-5.5-high'),
      'apex'
    );
    assert.equal(
      classifyModelTier('gemini', 'medium', false, 'Gemini 4 Carbon (Medium)', 'gemini-4-carbon-med'),
      'workhorse'
    );
    assert.equal(
      classifyModelTier('gemini', 'high', false, 'Gemini Neon (High)', 'gemini-4-neon-high'),
      'apex'
    );
    assert.equal(
      classifyModelTier('gemini', 'xhigh', false, 'Gemini Neon (Extra)', 'gemini-4-neon-xhigh'),
      'apex'
    );
    assert.equal(
      classifyModelTier('gemini', 'medium', false, 'Gemini Neon (Medium)', 'gemini-4-neon-medium'),
      'workhorse'
    );
    assert.equal(
      classifyModelTier('gemini', 'high', false, 'Gemini Helium (High)', 'gemini-helium-high'),
      'workhorse'
    );
    assert.equal(
      classifyModelTier('gemini', 'medium', false, 'Gemini Helium (Medium)', 'gemini-helium-medium'),
      'workhorse'
    );
    assert.equal(
      classifyModelTier('gemini', 'low', false, 'Gemini Helium (Low)', 'gemini-helium-low'),
      'fast'
    );
    assert.equal(
      classifyModelTier('gemini', 'minimal', false, 'Gemini Helium (Minimal)', 'gemini-helium-minimal'),
      'fast'
    );
    assert.equal(
      classifyModelTier('gemini', 'high', false, 'Gemini Hydrogen (High)', 'gemini-4-hydrogen-high'),
      'workhorse'
    );
    assert.equal(
      classifyModelTier('gemini', 'low', false, 'Gemini Hydrogen (Low)', 'gemini-4-hydrogen-low'),
      'fast'
    );
    assert.equal(
      classifyModelTier('gemini', 'high', false, 'Gemini 4 Argon (High)', 'gemini-4-argon-high'),
      'apex'
    );
    assert.equal(
      classifyModelTier('gemini', 'medium', false, 'Gemini 4 Argon (Medium)', 'gemini-4-argon-medium'),
      'apex'
    );
    assert.equal(
      classifyModelTier('gemini', 'unknown', false, 'gemini-4-argon', 'gemini-4-argon'),
      'apex'
    );
    assert.equal(
      classifyModelTier('claude', 'medium', false, 'Claude Sonnet 5.5', 'claude-sonnet-5.5'),
      'workhorse'
    );
    assert.equal(
      classifyModelTier('gemini', 'flash', false, 'Gemini 3.8 Flash', 'gemini-3.8-flash'),
      'fast'
    );
    assert.equal(
      classifyModelTier('gemini', 'low', false, 'Gemini 4 Argon (Low)', 'gemini-4-argon-low'),
      'fast'
    );
    assert.equal(
      classifyModelTier('gemini', 'minimal', false, 'Gemini 4 Argon (Minimal)', 'gemini-4-argon-minimal'),
      'fast'
    );
    assert.equal(
      classifyModelTier('claude', 'unknown', false, 'Claude Haiku 4.5', 'claude-haiku-4.5'),
      'fast'
    );
    assert.equal(
      classifyModelTier('auto', 'auto', true, 'Orchestrator', 'auto'),
      'orchestrator'
    );

    assert.equal(normalizeModelFamily('GPT-5.2'), 'openai');
    assert.equal(normalizeModelFamily('o3-mini'), 'openai');
    assert.equal(normalizeEffortTier('Gemini 4 Hydrogen (XHigh)'), 'xhigh');
    assert.equal(normalizeEffortTier('Gemini Neon (Extra)'), 'xhigh');
    assert.equal(normalizeEffortTier('gemini_helium_extra'), 'xhigh');
    assert.equal(normalizeEffortTier('Gemini Helium (Minimal)'), 'minimal');
    assert.equal(normalizeEffortTier('gemini_helium_minimal'), 'minimal');
  });

  it('RTM-12: computes context window boundaries (70%, 70.1%, 85%, 85.1%) and avoids fabricating 256k', () => {
    const empty = computeContextWindow(undefined);
    assert.equal(empty.maxContextTokens, 0);
    assert.equal(empty.pct, 0);
    assert.equal(empty.level, 'normal');

    const zeroMax = computeContextWindow({ estimatedTokensUsed: '5000', maxContextTokens: '0' });
    assert.equal(zeroMax.pct, 0);
    assert.equal(zeroMax.level, 'normal');

    assert.equal(
      computeContextWindow({ estimatedTokensUsed: 700, maxContextTokens: 1000 }).level,
      'normal'
    );
    assert.equal(
      computeContextWindow({ estimatedTokensUsed: 701, maxContextTokens: 1000 }).level,
      'warn_70'
    );
    assert.equal(
      computeContextWindow({ estimatedTokensUsed: 850, maxContextTokens: 1000 }).level,
      'warn_70'
    );
    assert.equal(
      computeContextWindow({ estimatedTokensUsed: 851, maxContextTokens: 1000 }).level,
      'critical_85'
    );
  });

  it('reconciles Requested vs Served across matched, routed, mismatch_or_fallback, retrying, and unknown', () => {
    const catalog = buildModelCatalog(SAMPLE_LS_MODEL_CONFIG);

    // 1. matched (exact requested M427 -> responseModel gemini-4-carbon with retryInfos length 1)
    const matched = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M427',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M427',
          modelDisplayName: 'Gemini 4 Carbon (High)',
          responseModel: 'gemini-4-carbon',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(matched.routingStatus, 'matched');
    assert.equal(matched.retryCount, 0);
    assert.equal(matched.servedModel.tier, 'apex');

    // 2. matched even when only responseModel is returned for same base model
    const matchedResponseOnly = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M427',
      latestGenMeta: {
        chatModel: {
          responseModel: 'gemini-4-carbon',
        },
      },
    });
    assert.equal(matchedResponseOnly.routingStatus, 'matched');

    // 3. routed (default Orchestrator / Auto / inherit / pro)
    const routed = reconcileRequestedVsServed({
      catalog,
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M418',
          modelDisplayName: 'Gemini 4 Argon (Medium)',
          responseModel: 'gemini-4-argon',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(routed.routingStatus, 'routed');
    assert.equal(routed.requestedModel.raw, 'MODEL_PLACEHOLDER_M667');
    assert.equal(routed.servedModel.tier, 'apex');

    const routedInherit = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'inherit',
      latestGenMeta: {
        chatModel: {
          responseModel: 'gemini-3.8-flash',
          modelDisplayName: 'Gemini 3.8 Flash',
        },
      },
    });
    assert.equal(routedInherit.routingStatus, 'routed');

    // 4. mismatch_or_fallback (different model OR downgraded tier)
    const mismatchModel = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M427',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M418',
          modelDisplayName: 'Gemini 4 Argon (Medium)',
          responseModel: 'gemini-4-argon',
        },
      },
    });
    assert.equal(mismatchModel.routingStatus, 'mismatch_or_fallback');

    const downgradedEffort = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M427',
      latestGenMeta: {
        chatModel: {
          modelDisplayName: 'Gemini 4 Carbon (Low)',
          responseModel: 'gemini-4-carbon',
        },
      },
    });
    assert.equal(downgradedEffort.routingStatus, 'mismatch_or_fallback');

    // 5. retrying (retryInfos.length > 1 supersedes matched/routed)
    const retrying = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M427',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M427',
          modelDisplayName: 'Gemini 4 Carbon (High)',
          responseModel: 'gemini-4-carbon',
          retryInfos: [{ attempt: 1 }, { attempt: 2 }, { attempt: 3 }],
        },
      },
    });
    assert.equal(retrying.routingStatus, 'retrying');
    assert.equal(retrying.retryCount, 2);

    // 6. unknown with provisional swarm/step model
    const pending = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M427',
      provisionalServedModelRaw: 'MODEL_PLACEHOLDER_M418',
      latestGenMeta: null,
    });
    assert.equal(pending.routingStatus, 'unknown');
    assert.equal(pending.servedModel.displayName, 'Gemini 4 Argon (Medium)');

    // 7. live internal placeholders omitted from clientModelConfigs (M669, M681, M322)
    //    and unmapped future placeholders (M999)
    const routedM669 = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M669',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M322',
          modelDisplayName: 'Gemini Flash',
          responseModel: 'gemini-flash-worker-agy',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(routedM669.requestedModel.displayName, 'Orchestrator (Plan-Execute)');
    assert.equal(routedM669.routingStatus, 'routed');

    const routedM681 = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M681',
      latestGenMeta: {
        chatModel: {
          modelDisplayName: 'Gemini 4 Argon (Medium)',
          responseModel: 'gemini-4-argon',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(routedM681.requestedModel.displayName, 'Orchestrator (Argon)');
    assert.equal(routedM681.routingStatus, 'routed');

    const matchedM322 = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M322',
      latestGenMeta: {
        chatModel: {
          modelDisplayName: 'Gemini Flash',
          responseModel: 'gemini-3.8-flash',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(matchedM322.requestedModel.displayName, 'Gemini Flash');
    assert.equal(matchedM322.routingStatus, 'matched');

    const fallbackM322 = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M322',
      latestGenMeta: {
        chatModel: {
          modelDisplayName: 'Gemini 4 Argon (Medium)',
          responseModel: 'gemini-4-argon',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(fallbackM322.routingStatus, 'mismatch_or_fallback');

    assert.equal(decodeModelDescriptor('MODEL_PLACEHOLDER_M999', catalog), null);
    const routedUnmappedM999 = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M999',
      latestGenMeta: {
        chatModel: {
          modelDisplayName: 'Gemini 3.8 Flash',
          responseModel: 'gemini-3.8-flash',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(routedUnmappedM999.routingStatus, 'routed');

    const matchedUnmappedM999 = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M999',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M999',
          modelDisplayName: 'Future Model',
          responseModel: 'future-model',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(matchedUnmappedM999.routingStatus, 'matched');

    // Preserve strict fallback detection for catalog-known non-orchestrator models
    assert.equal(mismatchModel.routingStatus, 'mismatch_or_fallback');
  });

  it('RTM-29 / RTM-30 (D-012): normalizes -4- infix, Neon/Helium/Hydrogen tiers, minimal/extra effort, and Argon deprecation', () => {
    const emptyCatalog = buildModelCatalog(null);

    // canonicalBaseModel -4- infix & effort stripping
    assert.equal(canonicalBaseModel('gemini-helium-xhigh'), 'gemini-helium');
    assert.equal(canonicalBaseModel('gemini-4-helium'), 'gemini-helium');
    assert.equal(canonicalBaseModel('gemini-helium-extra'), 'gemini-helium');
    assert.equal(canonicalBaseModel('Gemini 4 Helium (Minimal)'), 'gemini-helium');
    assert.equal(canonicalBaseModel('gemini-4-neon-xhigh'), 'gemini-neon');
    assert.equal(canonicalBaseModel('gemini-4-hydrogen-high'), 'gemini-hydrogen');
    assert.notEqual(canonicalBaseModel('gemini-4-argon'), canonicalBaseModel('gemini-4-carbon'));

    // Live Defect A regression: M559 (gemini-helium-xhigh) served as gemini-4-helium -> matched
    const matchedM559 = reconcileRequestedVsServed({
      catalog: emptyCatalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M559',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M559',
          modelDisplayName: 'Gemini Helium (XHigh)',
          responseModel: 'gemini-4-helium',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(matchedM559.routingStatus, 'matched');
    assert.equal(matchedM559.servedModel.tier, 'apex');
    assert.equal(matchedM559.servedModel.effortTier, 'xhigh');

    // M559 served with Extra label alias -> still matched apex/xhigh
    const matchedM559Extra = reconcileRequestedVsServed({
      catalog: emptyCatalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M559',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M559',
          modelDisplayName: 'Gemini Helium (Extra)',
          responseModel: 'gemini-4-helium',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(matchedM559Extra.routingStatus, 'matched');
    assert.equal(matchedM559Extra.servedModel.effortTier, 'xhigh');

    // M559 silently downgraded to Helium (Medium) -> mismatch_or_fallback
    const downgradedM559 = reconcileRequestedVsServed({
      catalog: emptyCatalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M559',
      latestGenMeta: {
        chatModel: {
          modelDisplayName: 'Gemini Helium (Medium)',
          responseModel: 'gemini-4-helium',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(downgradedM559.routingStatus, 'mismatch_or_fallback');

    // M558 Helium (Low) downgraded to Helium (Minimal) -> effort downgrade detected
    const downgradedMinimal = reconcileRequestedVsServed({
      catalog: emptyCatalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M558',
      latestGenMeta: {
        chatModel: {
          modelDisplayName: 'Gemini Helium (Minimal)',
          responseModel: 'gemini-4-helium',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(downgradedMinimal.servedModel.effortTier, 'minimal');
    assert.equal(downgradedMinimal.servedModel.tier, 'fast');
    assert.equal(downgradedMinimal.routingStatus, 'mismatch_or_fallback');

    // Orchestrator (Neon) M537 -> routed
    const routedM537 = reconcileRequestedVsServed({
      catalog: emptyCatalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M537',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M556',
          modelDisplayName: 'Gemini Helium (High)',
          responseModel: 'gemini-4-helium',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(routedM537.requestedModel.displayName, 'Orchestrator (Neon)');
    assert.equal(routedM537.servedModel.tier, 'workhorse');
    assert.equal(routedM537.routingStatus, 'routed');

    // Argon -> Carbon redirect preserves mismatch_or_fallback and carries deprecationInfo
    const argonEntry = decodeModelDescriptor('gemini-4-argon', emptyCatalog);
    assert.ok(argonEntry?.deprecationInfo);
    assert.equal(argonEntry.tier, 'apex');
    assert.equal(argonEntry.deprecationInfo.deprecated, true);
    assert.equal(argonEntry.deprecationInfo.sunsetDate, '2026-12-15');
    assert.equal(argonEntry.deprecationInfo.redirectTo, 'gemini-4-carbon');
    assert.match(argonEntry.deprecationInfo.note, /\$4\.00\/\$20\.00/);
    assert.equal(resolveModelDeprecationInfo('gemini-4-carbon'), undefined);

    const depA = resolveModelDeprecationInfo('gemini-4-argon');
    const depB = resolveModelDeprecationInfo('gemini-4-argon');
    assert.ok(depA && depB);
    assert.notEqual(depA, depB);

    const argonRedirected = reconcileRequestedVsServed({
      catalog: emptyCatalog,
      requestedModelRaw: 'gemini-4-argon',
      latestGenMeta: {
        chatModel: {
          modelDisplayName: 'Gemini 4 Carbon (High)',
          responseModel: 'gemini-4-carbon',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(argonRedirected.routingStatus, 'mismatch_or_fallback');

    // Live Neon M532 exact same-enum match without downgrade -> matched apex
    const matchedM532 = reconcileRequestedVsServed({
      catalog: emptyCatalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M532',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M532',
          modelDisplayName: 'Gemini Neon (High)',
          responseModel: 'gemini-4-neon',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(matchedM532.routingStatus, 'matched');
    assert.equal(matchedM532.servedModel.tier, 'apex');
  });
});
