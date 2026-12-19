import type { TrajectoryStepRaw } from '../types/rpc';
import type {
  EffortTier,
  ModelTier,
  OrchestratorRole,
  OrchestratorSplitSummary,
  OrchestratorTurnMeta,
  TurnTransitionKind,
} from '../types/telemetry';

export const ORCHESTRATOR_MODEL_ENUMS: ReadonlySet<string> = new Set([
  'MODEL_PLACEHOLDER_M537', // Orchestrator (Neon)
  'MODEL_PLACEHOLDER_M667', // Orchestrator (Carbon)
  'MODEL_PLACEHOLDER_M669', // Orchestrator (Plan-Execute)
  'MODEL_PLACEHOLDER_M681', // Orchestrator (Argon, legacy)
]);

const PLAN_REVIEW_RE = /\[plan review due\]/i;

const EFFORT_RANK: Record<EffortTier, number> = {
  xhigh: 4,
  high: 3,
  medium: 2,
  low: 1,
  minimal: 0,
  flash: 0,
  auto: 0,
  unknown: 0,
};

const TIER_RANK: Record<ModelTier, number> = {
  apex: 3,
  orchestrator: 2,
  workhorse: 2,
  fast: 1,
  alert: 0,
};

export interface TurnBoundarySignalInput {
  cascadeId: string;
  requestedRaw: string | null;
  requestedDisplayName: string | null;
  servedDisplayName: string;
  responseModel: string;
  tier: ModelTier;
  effortTier: EffortTier;
  retryCount: number;
  routingStatus: 'matched' | 'routed' | 'mismatch_or_fallback' | 'retrying' | 'unknown';
  stepIndices: number[];
  totalMs: number;
  totalTokens: number; // inputTokens + cacheReadTokens + outputTokens
  prevTurnStepNames?: string[];
  currTurnStepNames?: string[];
  currTurnTextHint?: string | null; // e.g. '[plan review due]'
}

export interface TurnAttributionOutput {
  meta: OrchestratorTurnMeta;
  isOrchestratorSession: boolean;
}

export function isOrchestratorRequestedModel(rawOrLabel: string | null | undefined): boolean {
  if (!rawOrLabel || typeof rawOrLabel !== 'string') {
    return false;
  }
  const trimmed = rawOrLabel.trim();
  if (!trimmed) {
    return false;
  }
  return (
    ORCHESTRATOR_MODEL_ENUMS.has(trimmed) ||
    ORCHESTRATOR_MODEL_ENUMS.has(trimmed.toUpperCase()) ||
    /orchestrator/i.test(trimmed)
  );
}

export function isNormalOrchestratorTransition(kind: TurnTransitionKind | undefined): boolean {
  return kind === 'orchestrator_handoff' || kind === 'orchestrator_review';
}

function stepContainsPlanReviewHint(step: TrajectoryStepRaw): boolean {
  if (typeof step.metadata?.toolCall?.argumentsJson === 'string') {
    if (PLAN_REVIEW_RE.test(step.metadata.toolCall.argumentsJson)) {
      return true;
    }
  }
  if (typeof step.type === 'string' && PLAN_REVIEW_RE.test(step.type)) {
    return true;
  }
  const record = step as Record<string, unknown>;
  for (const field of ['text', 'content', 'summary', 'message', 'prompt', 'userInput', 'plannerResponse']) {
    const val = record[field];
    if (typeof val === 'string' && PLAN_REVIEW_RE.test(val)) {
      return true;
    }
  }
  return false;
}

export function extractTurnStepSignals(
  steps: TrajectoryStepRaw[] | undefined,
  stepIndices: number[]
): { toolNames: string[]; hasPlanReviewHint: boolean } {
  if (!Array.isArray(steps) || steps.length === 0 || !Array.isArray(stepIndices) || stepIndices.length === 0) {
    return { toolNames: [], hasPlanReviewHint: false };
  }

  const seenTools = new Set<string>();
  const toolNames: string[] = [];
  let hasPlanReviewHint = false;

  for (const rawIdx of stepIndices) {
    if (typeof rawIdx !== 'number' || !Number.isFinite(rawIdx)) {
      continue;
    }
    const idx = Math.trunc(rawIdx);
    if (idx < 0 || idx >= steps.length) {
      continue;
    }
    const step = steps[idx];
    if (!step || typeof step !== 'object') {
      continue;
    }
    const toolName = step.metadata?.toolCall?.name;
    if (typeof toolName === 'string') {
      const normalized = toolName.trim().toLowerCase();
      if (normalized && !seenTools.has(normalized)) {
        seenTools.add(normalized);
        toolNames.push(normalized);
      }
    }
    if (!hasPlanReviewHint && stepContainsPlanReviewHint(step)) {
      hasPlanReviewHint = true;
    }
  }

  return { toolNames, hasPlanReviewHint };
}

function getModelFamilyWeight(turn: TurnBoundarySignalInput): number {
  const normalized = `${turn.servedDisplayName} ${turn.responseModel}`
    .toLowerCase()
    .replace(/[\s._-]+/g, ' ');
  if (/\bcarbon\b/.test(normalized)) return 4;
  if (/\bneon\b/.test(normalized)) return 3;
  if (/\bopus\b/.test(normalized)) return 3;
  if (/\bargon\b/.test(normalized)) return 3;
  if (/\bhydrogen\b/.test(normalized)) return 2;
  if (/\bhelium\b/.test(normalized)) return 2;
  if (/\bsonnet\b/.test(normalized)) return 2;
  if (/\bhaiku\b/.test(normalized)) return 1;
  if (/\bflash\b/.test(normalized)) return 1;
  return 0;
}

function getTurnModelKey(turn: TurnBoundarySignalInput): string {
  const label = turn.servedDisplayName?.trim() || '';
  const resp = turn.responseModel?.trim() || '';
  return (label || resp || 'unknown').toLowerCase();
}

function getTurnModelDisplay(turn: TurnBoundarySignalInput): string | null {
  const label = turn.servedDisplayName?.trim() || '';
  const resp = turn.responseModel?.trim() || '';
  return label || resp || null;
}

function normalizeToolNames(names: string[] | undefined): string[] {
  if (!Array.isArray(names) || names.length === 0) {
    return [];
  }
  const out: string[] = [];
  for (const name of names) {
    if (typeof name === 'string') {
      const normalized = name.trim().toLowerCase();
      if (normalized) {
        out.push(normalized);
      }
    }
  }
  return out;
}

interface ModelRankEntry {
  key: string;
  label: string;
  modelWeight: number;
  effortWeight: number;
  tierWeight: number;
  count: number;
  lastIndex: number;
}

function compareRankDesc(a: ModelRankEntry, b: ModelRankEntry): number {
  if (a.modelWeight !== b.modelWeight) {
    return b.modelWeight - a.modelWeight;
  }
  if (a.effortWeight !== b.effortWeight) {
    return b.effortWeight - a.effortWeight;
  }
  if (a.tierWeight !== b.tierWeight) {
    return b.tierWeight - a.tierWeight;
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function safeNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function makeEmptySplitSummary(): OrchestratorSplitSummary {
  return {
    isOrchestratorSession: false,
    activeRole: 'standalone',
    plannerModel: null,
    executorModel: null,
    plannerTurns: 0,
    executorTurns: 0,
    plannerMs: 0,
    executorMs: 0,
    plannerTokens: 0,
    executorTokens: 0,
    handoffCount: 0,
    reviewCount: 0,
  };
}

function detectSingleCascadeGroup(
  turns: TurnBoundarySignalInput[]
): TurnAttributionOutput[] {
  let isOrchestratorSession = false;
  const modelRanks = new Map<string, ModelRankEntry>();

  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i];
    const prevSteps = normalizeToolNames(turn.prevTurnStepNames);
    const currSteps = normalizeToolNames(turn.currTurnStepNames);
    const hasHint = typeof turn.currTurnTextHint === 'string' && PLAN_REVIEW_RE.test(turn.currTurnTextHint);

    if (
      isOrchestratorRequestedModel(turn.requestedRaw) ||
      isOrchestratorRequestedModel(turn.requestedDisplayName) ||
      prevSteps.includes('exit_plan_mode') ||
      prevSteps.includes('enter_plan_mode') ||
      currSteps.includes('exit_plan_mode') ||
      currSteps.includes('enter_plan_mode') ||
      hasHint
    ) {
      isOrchestratorSession = true;
    }

    const key = getTurnModelKey(turn);
    const label = getTurnModelDisplay(turn) ?? key;
    const modelWeight = getModelFamilyWeight(turn);
    const effortWeight = EFFORT_RANK[turn.effortTier] ?? 0;
    const tierWeight = TIER_RANK[turn.tier] ?? 0;

    const existing = modelRanks.get(key);
    if (existing) {
      existing.count += 1;
      existing.lastIndex = i;
      if (modelWeight > existing.modelWeight) existing.modelWeight = modelWeight;
      if (effortWeight > existing.effortWeight) existing.effortWeight = effortWeight;
      if (tierWeight > existing.tierWeight) existing.tierWeight = tierWeight;
    } else {
      modelRanks.set(key, {
        key,
        label,
        modelWeight,
        effortWeight,
        tierWeight,
        count: 1,
        lastIndex: i,
      });
    }
  }

  const rankedModels = Array.from(modelRanks.values()).sort(compareRankDesc);
  const hasDualModelPair = isOrchestratorSession && rankedModels.length >= 2;
  const highestModelKey = hasDualModelPair ? rankedModels[0].key : null;

  const assignedRoles: OrchestratorRole[] = new Array(turns.length);
  const assignedTransitions: TurnTransitionKind[] = new Array(turns.length);
  let prevRole: OrchestratorRole | null = null;
  let prevModelKey: string | null = null;

  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i];
    const prevTurn = i > 0 ? turns[i - 1] : null;
    const prevSteps = normalizeToolNames(turn.prevTurnStepNames ?? prevTurn?.currTurnStepNames);
    const currSteps = normalizeToolNames(turn.currTurnStepNames);
    const hasEnterPlan = currSteps.includes('enter_plan_mode');
    const hasPlanReviewHint =
      typeof turn.currTurnTextHint === 'string' && PLAN_REVIEW_RE.test(turn.currTurnTextHint);
    const hasExitPlanPrev = prevSteps.includes('exit_plan_mode');
    const hasExitPlanCurr = currSteps.includes('exit_plan_mode');
    const isDowngradeOrRetry =
      turn.retryCount > 0 ||
      turn.routingStatus === 'retrying' ||
      turn.routingStatus === 'mismatch_or_fallback';

    const currModelKey = getTurnModelKey(turn);
    const modelSwitched = prevModelKey !== null && currModelKey !== prevModelKey;

    let role: OrchestratorRole;
    let transitionKind: TurnTransitionKind;

    // Tier 1: Explicit tool/step boundary signals (highest confidence)
    if (hasEnterPlan || hasPlanReviewHint) {
      role = 'planner';
      transitionKind = isDowngradeOrRetry ? 'fallback_downgrade' : 'orchestrator_review';
    } else if (hasExitPlanPrev) {
      role = 'executor';
      transitionKind = isDowngradeOrRetry ? 'fallback_downgrade' : 'orchestrator_handoff';
    } else if (isOrchestratorSession) {
      // Tier 2: Dual-model signature fallback inside Orchestrator sessions
      if (hasDualModelPair) {
        role = currModelKey === highestModelKey ? 'planner' : 'executor';
      } else if (hasExitPlanCurr) {
        role = 'planner';
      } else {
        role = 'standalone';
      }

      if (isDowngradeOrRetry) {
        transitionKind = 'fallback_downgrade';
      } else if (prevRole === 'planner' && role === 'executor') {
        transitionKind = 'orchestrator_handoff';
      } else if (prevRole === 'executor' && role === 'planner') {
        transitionKind = 'orchestrator_review';
      } else if (role === 'standalone' && modelSwitched) {
        transitionKind = 'manual_or_auto_switch';
      } else {
        transitionKind = 'none';
      }
    } else {
      // Tier 3: Standalone default
      role = 'standalone';
      if (isDowngradeOrRetry) {
        transitionKind = 'fallback_downgrade';
      } else if (modelSwitched) {
        transitionKind = 'manual_or_auto_switch';
      } else {
        transitionKind = 'none';
      }
    }

    assignedRoles[i] = role;
    assignedTransitions[i] = transitionKind;
    prevRole = role;
    prevModelKey = currModelKey;
  }

  let plannerModelLabel: string | null = null;
  let executorModelLabel: string | null = null;

  if (isOrchestratorSession) {
    if (hasDualModelPair) {
      plannerModelLabel = rankedModels[0].label;
      const executorCandidates = rankedModels.slice(1).sort((a, b) => {
        if (a.count !== b.count) return b.count - a.count;
        if (a.lastIndex !== b.lastIndex) return b.lastIndex - a.lastIndex;
        return compareRankDesc(a, b);
      });
      executorModelLabel = executorCandidates[0]?.label ?? null;
    }
    if (!plannerModelLabel) {
      for (let i = turns.length - 1; i >= 0; i -= 1) {
        if (assignedRoles[i] === 'planner') {
          plannerModelLabel = getTurnModelDisplay(turns[i]);
          if (plannerModelLabel) break;
        }
      }
    }
    if (!executorModelLabel) {
      for (let i = turns.length - 1; i >= 0; i -= 1) {
        if (assignedRoles[i] === 'executor') {
          executorModelLabel = getTurnModelDisplay(turns[i]);
          if (executorModelLabel) break;
        }
      }
    }
  }

  const out: TurnAttributionOutput[] = new Array(turns.length);
  for (let i = 0; i < turns.length; i += 1) {
    out[i] = {
      isOrchestratorSession,
      meta: {
        orchestratorRole: assignedRoles[i],
        transitionKind: assignedTransitions[i],
        plannerModelLabel,
        executorModelLabel,
      },
    };
  }
  return out;
}

export function detectOrchestratorSessionTurns(
  chronologicalTurns: TurnBoundarySignalInput[]
): {
  perTurn: TurnAttributionOutput[];
  splitSummary: OrchestratorSplitSummary;
} {
  if (!Array.isArray(chronologicalTurns) || chronologicalTurns.length === 0) {
    return {
      perTurn: [],
      splitSummary: makeEmptySplitSummary(),
    };
  }

  const indicesByCascade = new Map<string, number[]>();
  for (let i = 0; i < chronologicalTurns.length; i += 1) {
    const cid = chronologicalTurns[i].cascadeId;
    const list = indicesByCascade.get(cid);
    if (list) {
      list.push(i);
    } else {
      indicesByCascade.set(cid, [i]);
    }
  }

  const perTurn: TurnAttributionOutput[] = new Array(chronologicalTurns.length);
  for (const indices of indicesByCascade.values()) {
    const groupTurns = indices.map((idx) => chronologicalTurns[idx]);
    const groupResults = detectSingleCascadeGroup(groupTurns);
    for (let j = 0; j < indices.length; j += 1) {
      perTurn[indices[j]] = groupResults[j];
    }
  }

  let isOrchestratorSession = false;
  let plannerModel: string | null = null;
  let executorModel: string | null = null;
  let plannerTurns = 0;
  let executorTurns = 0;
  let plannerMs = 0;
  let executorMs = 0;
  let plannerTokens = 0;
  let executorTokens = 0;
  let handoffCount = 0;
  let reviewCount = 0;

  for (let i = 0; i < chronologicalTurns.length; i += 1) {
    const turn = chronologicalTurns[i];
    const attr = perTurn[i];
    if (attr.isOrchestratorSession) {
      isOrchestratorSession = true;
    }
    if (!plannerModel && attr.meta.plannerModelLabel) {
      plannerModel = attr.meta.plannerModelLabel;
    }
    if (!executorModel && attr.meta.executorModelLabel) {
      executorModel = attr.meta.executorModelLabel;
    }
    if (attr.meta.orchestratorRole === 'planner') {
      plannerTurns += 1;
      plannerMs += safeNonNegative(turn.totalMs);
      plannerTokens += safeNonNegative(turn.totalTokens);
    } else if (attr.meta.orchestratorRole === 'executor') {
      executorTurns += 1;
      executorMs += safeNonNegative(turn.totalMs);
      executorTokens += safeNonNegative(turn.totalTokens);
    }
    if (attr.meta.transitionKind === 'orchestrator_handoff') {
      handoffCount += 1;
    } else if (attr.meta.transitionKind === 'orchestrator_review') {
      reviewCount += 1;
    }
  }

  const lastMeta = perTurn[perTurn.length - 1].meta;
  const activeRole = lastMeta.orchestratorRole;
  if (lastMeta.plannerModelLabel) {
    plannerModel = lastMeta.plannerModelLabel;
  }
  if (lastMeta.executorModelLabel) {
    executorModel = lastMeta.executorModelLabel;
  }

  return {
    perTurn,
    splitSummary: {
      isOrchestratorSession,
      activeRole,
      plannerModel: isOrchestratorSession ? plannerModel : null,
      executorModel: isOrchestratorSession ? executorModel : null,
      plannerTurns,
      executorTurns,
      plannerMs,
      executorMs,
      plannerTokens,
      executorTokens,
      handoffCount,
      reviewCount,
    },
  };
}
