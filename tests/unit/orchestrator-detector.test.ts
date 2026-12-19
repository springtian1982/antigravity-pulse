import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildModelCatalog, reconcileRequestedVsServed } from '../../src/core/model-catalog';
import {
  detectOrchestratorSessionTurns,
  extractTurnStepSignals,
  isNormalOrchestratorTransition,
  isOrchestratorRequestedModel,
  ORCHESTRATOR_MODEL_ENUMS,
  type TurnBoundarySignalInput,
} from '../../src/core/orchestrator-detector';
import type { TrajectoryStepRaw } from '../../src/types/rpc';

function makeSignal(overrides: Partial<TurnBoundarySignalInput> = {}): TurnBoundarySignalInput {
  return {
    cascadeId: overrides.cascadeId ?? '11111111-1111-4111-8111-111111111111',
    requestedRaw: overrides.requestedRaw ?? 'MODEL_PLACEHOLDER_M537',
    requestedDisplayName: overrides.requestedDisplayName ?? 'Orchestrator (Neon)',
    servedDisplayName: overrides.servedDisplayName ?? 'Gemini Neon (High)',
    responseModel: overrides.responseModel ?? 'gemini-4-neon',
    tier: overrides.tier ?? 'apex',
    effortTier: overrides.effortTier ?? 'high',
    retryCount: overrides.retryCount ?? 0,
    routingStatus: overrides.routingStatus ?? 'routed',
    stepIndices: overrides.stepIndices ?? [0],
    totalMs: overrides.totalMs ?? 1000,
    totalTokens: overrides.totalTokens ?? 5000,
    ...(overrides.prevTurnStepNames ? { prevTurnStepNames: overrides.prevTurnStepNames } : {}),
    ...(overrides.currTurnStepNames ? { currTurnStepNames: overrides.currTurnStepNames } : {}),
    ...(overrides.currTurnTextHint !== undefined
      ? { currTurnTextHint: overrides.currTurnTextHint }
      : {}),
  };
}

describe('core/orchestrator-detector — RTM-37 (D-013)', () => {
  it('recognizes all 4 Orchestrator placeholder enums and transition helpers', () => {
    for (const enumId of ['MODEL_PLACEHOLDER_M537', 'MODEL_PLACEHOLDER_M667', 'MODEL_PLACEHOLDER_M669', 'MODEL_PLACEHOLDER_M681']) {
      assert.equal(ORCHESTRATOR_MODEL_ENUMS.has(enumId), true);
      assert.equal(isOrchestratorRequestedModel(enumId), true);
      assert.equal(isOrchestratorRequestedModel(enumId.toLowerCase()), true);
    }
    assert.equal(isOrchestratorRequestedModel('Orchestrator (Neon)'), true);
    assert.equal(isOrchestratorRequestedModel('MODEL_PLACEHOLDER_M427'), false);
    assert.equal(isOrchestratorRequestedModel('Gemini 4 Carbon (High)'), false);
    assert.equal(isOrchestratorRequestedModel(null), false);

    assert.equal(isNormalOrchestratorTransition('orchestrator_handoff'), true);
    assert.equal(isNormalOrchestratorTransition('orchestrator_review'), true);
    assert.equal(isNormalOrchestratorTransition('fallback_downgrade'), false);
    assert.equal(isNormalOrchestratorTransition('manual_or_auto_switch'), false);
    assert.equal(isNormalOrchestratorTransition('none'), false);
    assert.equal(isNormalOrchestratorTransition(undefined), false);
  });

  it('extracts tool names and [plan review due] hints cleanly from TrajectoryStepRaw', () => {
    const steps: TrajectoryStepRaw[] = [
      { metadata: { toolCall: { name: 'exit_plan_mode' } } },
      { metadata: { toolCall: { name: 'read_file', argumentsJson: '{"path":"a.ts"}' } } },
      { metadata: { toolCall: { name: 'ENTER_PLAN_MODE', argumentsJson: '{"note":"[plan review due]"}' } } },
    ];
    const sig1 = extractTurnStepSignals(steps, [0, 1, 99, -1]);
    assert.deepEqual(sig1.toolNames, ['exit_plan_mode', 'read_file']);
    assert.equal(sig1.hasPlanReviewHint, false);

    const sig2 = extractTurnStepSignals(steps, [2]);
    assert.deepEqual(sig2.toolNames, ['enter_plan_mode']);
    assert.equal(sig2.hasPlanReviewHint, true);

    assert.deepEqual(extractTurnStepSignals(undefined, [0]), {
      toolNames: [],
      hasPlanReviewHint: false,
    });
  });

  it('attributes Tier 1 explicit exit_plan_mode, enter_plan_mode, and [plan review due] boundaries', () => {
    const result = detectOrchestratorSessionTurns([
      makeSignal({
        requestedRaw: 'MODEL_PLACEHOLDER_M427',
        requestedDisplayName: 'Gemini 4 Carbon (High)',
        servedDisplayName: 'Gemini 4 Carbon (High)',
        responseModel: 'gemini-4-carbon',
        stepIndices: [0, 1],
        currTurnStepNames: ['exit_plan_mode'],
        totalMs: 2500,
        totalTokens: 12000,
      }),
      makeSignal({
        requestedRaw: 'MODEL_PLACEHOLDER_M427',
        requestedDisplayName: 'Gemini 4 Carbon (High)',
        servedDisplayName: 'Gemini 4 Carbon (High)',
        responseModel: 'gemini-4-carbon',
        stepIndices: [2, 3],
        totalMs: 1200,
        totalTokens: 8000,
      }),
      makeSignal({
        requestedRaw: 'MODEL_PLACEHOLDER_M427',
        requestedDisplayName: 'Gemini 4 Carbon (High)',
        servedDisplayName: 'Gemini 4 Carbon (High)',
        responseModel: 'gemini-4-carbon',
        stepIndices: [4],
        currTurnStepNames: ['enter_plan_mode'],
        totalMs: 1800,
        totalTokens: 6000,
      }),
      makeSignal({
        requestedRaw: 'MODEL_PLACEHOLDER_M427',
        requestedDisplayName: 'Gemini 4 Carbon (High)',
        servedDisplayName: 'Gemini 4 Carbon (High)',
        responseModel: 'gemini-4-carbon',
        stepIndices: [5],
        prevTurnStepNames: ['exit_plan_mode'],
        totalMs: 900,
        totalTokens: 4000,
      }),
      makeSignal({
        requestedRaw: 'MODEL_PLACEHOLDER_M427',
        requestedDisplayName: 'Gemini 4 Carbon (High)',
        servedDisplayName: 'Gemini 4 Carbon (High)',
        responseModel: 'gemini-4-carbon',
        stepIndices: [6],
        currTurnTextHint: 'Context checkpoint [plan review due] before next phase',
        totalMs: 1500,
        totalTokens: 7000,
      }),
    ]);

    assert.equal(result.splitSummary.isOrchestratorSession, true);
    assert.deepEqual(
      result.perTurn.map((t) => [t.meta.orchestratorRole, t.meta.transitionKind]),
      [
        ['planner', 'none'],
        ['executor', 'orchestrator_handoff'], // inferred prev exit_plan_mode
        ['planner', 'orchestrator_review'],   // enter_plan_mode
        ['executor', 'orchestrator_handoff'], // explicit prevTurnStepNames exit_plan_mode
        ['planner', 'orchestrator_review'],   // [plan review due]
      ]
    );
    assert.equal(result.splitSummary.plannerTurns, 3);
    assert.equal(result.splitSummary.executorTurns, 2);
    assert.equal(result.splitSummary.plannerMs, 5800);
    assert.equal(result.splitSummary.executorMs, 2100);
    assert.equal(result.splitSummary.plannerTokens, 25000);
    assert.equal(result.splitSummary.executorTokens, 12000);
    assert.equal(result.splitSummary.handoffCount, 2);
    assert.equal(result.splitSummary.reviewCount, 2);
    assert.equal(result.splitSummary.activeRole, 'planner');
  });

  it('uses Tier 2 dual-model weight & effort fallback (Carbon > Neon > Helium) inside Orchestrator sessions', () => {
    const res = detectOrchestratorSessionTurns([
      makeSignal({
        servedDisplayName: 'Gemini Neon (High)',
        responseModel: 'gemini-4-neon',
        tier: 'apex',
        effortTier: 'high',
        totalMs: 2000,
        totalTokens: 10000,
      }),
      makeSignal({
        servedDisplayName: 'Gemini Helium (High)',
        responseModel: 'gemini-4-helium',
        tier: 'workhorse',
        effortTier: 'high',
        totalMs: 800,
        totalTokens: 4000,
      }),
      makeSignal({
        servedDisplayName: 'Gemini Helium (High)',
        responseModel: 'gemini-4-helium',
        tier: 'workhorse',
        effortTier: 'high',
        totalMs: 700,
        totalTokens: 3000,
      }),
      makeSignal({
        servedDisplayName: 'Gemini Neon (High)',
        responseModel: 'gemini-4-neon',
        tier: 'apex',
        effortTier: 'high',
        totalMs: 1500,
        totalTokens: 9000,
      }),
    ]);

    assert.equal(res.splitSummary.isOrchestratorSession, true);
    assert.equal(res.splitSummary.plannerModel, 'Gemini Neon (High)');
    assert.equal(res.splitSummary.executorModel, 'Gemini Helium (High)');
    assert.deepEqual(
      res.perTurn.map((t) => [t.meta.orchestratorRole, t.meta.transitionKind]),
      [
        ['planner', 'none'],
        ['executor', 'orchestrator_handoff'],
        ['executor', 'none'],
        ['planner', 'orchestrator_review'],
      ]
    );
    assert.equal(res.splitSummary.plannerTurns, 2);
    assert.equal(res.splitSummary.executorTurns, 2);
    assert.equal(res.splitSummary.plannerMs, 3500);
    assert.equal(res.splitSummary.executorMs, 1500);
    assert.equal(res.splitSummary.plannerTokens, 19000);
    assert.equal(res.splitSummary.executorTokens, 7000);
    assert.equal(res.splitSummary.handoffCount, 1);
    assert.equal(res.splitSummary.reviewCount, 1);

    // Carbon beats Neon; effort tier breaks ties within same model family
    const carbonVsNeon = detectOrchestratorSessionTurns([
      makeSignal({
        requestedRaw: 'MODEL_PLACEHOLDER_M667',
        servedDisplayName: 'Gemini Neon (High)',
        responseModel: 'gemini-4-neon',
        effortTier: 'high',
      }),
      makeSignal({
        requestedRaw: 'MODEL_PLACEHOLDER_M667',
        servedDisplayName: 'Gemini 4 Carbon (High)',
        responseModel: 'gemini-4-carbon',
        effortTier: 'high',
      }),
    ]);
    assert.equal(carbonVsNeon.splitSummary.plannerModel, 'Gemini 4 Carbon (High)');
    assert.equal(carbonVsNeon.splitSummary.executorModel, 'Gemini Neon (High)');
    assert.equal(carbonVsNeon.perTurn[0].meta.orchestratorRole, 'executor');
    assert.equal(carbonVsNeon.perTurn[1].meta.orchestratorRole, 'planner');

    const effortTieBreak = detectOrchestratorSessionTurns([
      makeSignal({
        servedDisplayName: 'Gemini Neon (High)',
        responseModel: 'gemini-4-neon',
        effortTier: 'high',
      }),
      makeSignal({
        servedDisplayName: 'Gemini Neon (Medium)',
        responseModel: 'gemini-4-neon',
        tier: 'workhorse',
        effortTier: 'medium',
      }),
    ]);
    assert.equal(effortTieBreak.splitSummary.plannerModel, 'Gemini Neon (High)');
    assert.equal(effortTieBreak.splitSummary.executorModel, 'Gemini Neon (Medium)');
  });

  it('defaults non-Orchestrator sessions to standalone and flags retries/mismatches as fallback_downgrade', () => {
    const standalone = detectOrchestratorSessionTurns([
      makeSignal({
        requestedRaw: 'MODEL_PLACEHOLDER_M427',
        requestedDisplayName: 'Gemini 4 Carbon (High)',
        servedDisplayName: 'Gemini 4 Carbon (High)',
        responseModel: 'gemini-4-carbon',
        routingStatus: 'matched',
      }),
      makeSignal({
        requestedRaw: 'MODEL_PLACEHOLDER_M556',
        requestedDisplayName: 'Gemini Helium (High)',
        servedDisplayName: 'Gemini Helium (High)',
        responseModel: 'gemini-4-helium',
        tier: 'workhorse',
        routingStatus: 'matched',
      }),
      makeSignal({
        requestedRaw: 'MODEL_PLACEHOLDER_M556',
        requestedDisplayName: 'Gemini Helium (High)',
        servedDisplayName: 'Gemini Helium (Medium)',
        responseModel: 'gemini-4-helium',
        tier: 'workhorse',
        effortTier: 'medium',
        routingStatus: 'mismatch_or_fallback',
      }),
    ]);

    assert.equal(standalone.splitSummary.isOrchestratorSession, false);
    assert.equal(standalone.splitSummary.activeRole, 'standalone');
    assert.equal(standalone.splitSummary.plannerModel, null);
    assert.equal(standalone.splitSummary.executorModel, null);
    assert.deepEqual(
      standalone.perTurn.map((t) => [t.meta.orchestratorRole, t.meta.transitionKind]),
      [
        ['standalone', 'none'],
        ['standalone', 'manual_or_auto_switch'],
        ['standalone', 'fallback_downgrade'],
      ]
    );

    // Retry overrides explicit Tier 1 handoff to fallback_downgrade
    const retriedHandoff = detectOrchestratorSessionTurns([
      makeSignal({
        servedDisplayName: 'Gemini Neon (High)',
        responseModel: 'gemini-4-neon',
        currTurnStepNames: ['exit_plan_mode'],
      }),
      makeSignal({
        servedDisplayName: 'Gemini Helium (High)',
        responseModel: 'gemini-4-helium',
        tier: 'workhorse',
        retryCount: 1,
        routingStatus: 'retrying',
      }),
    ]);
    assert.equal(retriedHandoff.perTurn[1].meta.orchestratorRole, 'executor');
    assert.equal(retriedHandoff.perTurn[1].meta.transitionKind, 'fallback_downgrade');
    assert.equal(retriedHandoff.splitSummary.handoffCount, 0);
  });

  it('reconciles Orchestrator relays in model-catalog without false mismatch_or_fallback alarms', () => {
    const catalog = buildModelCatalog(null);
    const neonExecRelay = reconcileRequestedVsServed({
      catalog,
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
    assert.equal(neonExecRelay.routingStatus, 'routed');

    const exactOrchestratorMatch = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M537',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M537',
          modelDisplayName: 'Orchestrator (Neon)',
          responseModel: 'gemini-pro-orchestrator-neon',
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(exactOrchestratorMatch.routingStatus, 'matched');

    const subRoleRelay = reconcileRequestedVsServed({
      catalog,
      requestedModelRaw: 'MODEL_PLACEHOLDER_M427',
      requestedSource: 'orchestrator',
      latestGenMeta: {
        chatModel: {
          model: 'MODEL_PLACEHOLDER_M556',
          modelDisplayName: 'Gemini Helium (High)',
          responseModel: 'gemini-4-helium',
          customMetadata: { model_enum: 'MODEL_PLACEHOLDER_M537' },
          retryInfos: [{ attempt: 1 }],
        },
      },
    });
    assert.equal(subRoleRelay.routingStatus, 'routed');
  });
});
