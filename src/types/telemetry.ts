/**
 * Frozen cross-module telemetry domain, state machine, snapshot, config, and budget contracts.
 * Canonical source: docs/plans/00_MASTER_IMPLEMENTATION_BLUEPRINT.md §3.1 &
 * docs/plans/01_V2_MASTER_UPGRADE_BLUEPRINT.md §3.1–§3.3 (D-012, D-013, D-014).
 * Any modification requires an approved [CONTRACT_CHANGE_REQUEST] in DECISION_LOG.md.
 */

/** Semantic visual tier aligned with Flexoki Light/Dark tokens. */
export type ModelTier = 'apex' | 'workhorse' | 'fast' | 'orchestrator' | 'alert';

/** 7-state single-node real-time execution lifecycle phase. */
export type LifecyclePhase =
  | 'IDLE'
  | 'PRE_FLIGHT'
  | 'THINKING'
  | 'STREAMING'
  | 'TOOL_RUNNING'
  | 'BLOCKED_APPROVAL'
  | 'ERROR_OR_QUOTA';

/** Inline zero-token user_markdown stamp mode. */
export type InlineStampMode = 'smart' | 'every-turn' | 'off';

export type ModelFamily = 'gemini' | 'claude' | 'openai' | 'auto' | 'unknown';

export type EffortTier =
  | 'xhigh'
  | 'high'
  | 'medium'
  | 'low'
  | 'minimal'
  | 'flash'
  | 'auto'
  | 'unknown';

/** Orchestrator dual-model relay role attribution (D-013). */
export type OrchestratorRole = 'planner' | 'executor' | 'standalone';

/** Turn-to-turn routing transition classification (D-013). */
export type TurnTransitionKind =
  | 'none'
  | 'orchestrator_handoff'   // Planner -> Executor (e.g. after exit_plan_mode)
  | 'orchestrator_review'    // Executor -> Planner (e.g. enter_plan_mode / [plan review due])
  | 'manual_or_auto_switch'  // Non-Orchestrator model switch
  | 'fallback_downgrade';    // Retry / tier downgrade / unexpected mismatch

/** Per-node or per-turn Orchestrator relay metadata (D-013). */
export interface OrchestratorTurnMeta {
  orchestratorRole: OrchestratorRole;
  transitionKind: TurnTransitionKind;
  plannerModelLabel: string | null;
  executorModelLabel: string | null;
}

/** Aggregated Planner vs Executor split ledger for a session/timeline (D-013). */
export interface OrchestratorSplitSummary {
  isOrchestratorSession: boolean;
  activeRole: OrchestratorRole;
  plannerModel: string | null;
  executorModel: string | null;
  plannerTurns: number;
  executorTurns: number;
  plannerMs: number;
  executorMs: number;
  plannerTokens: number;
  executorTokens: number;
  handoffCount: number;
  reviewCount: number;
}

/** Sunset / redirect notice for deprecated models (e.g. gemini-4-argon). */
export interface ModelDeprecationInfo {
  deprecated: true;
  sunsetDate: string;
  redirectTo: string;
  note: string;
}

/** Resolved model catalog entry from GetCascadeModelConfigData. */
export interface ModelConfigEntry {
  modelEnum: string;
  modelId: string;
  label: string;
  family: ModelFamily;
  effortTier: EffortTier;
  tier: ModelTier;
  tagTitle?: string;
  isOrchestrator: boolean;
  deprecationInfo?: ModelDeprecationInfo;
  quotaInfo?: {
    remainingFraction: number;
    resetTime: string | null;
  };
}

/** 5-state account billing regime identifier (D-014). */
export type BillingRegimeId =
  | 'consumer_metered'
  | 'byok_gemini_api'
  | 'workspace_shared_team'
  | 'workspace_or_gcp_payg'
  | 'count_metered_or_trial';

/** Normalized account billing regime metadata & honesty guardrails (D-014). */
export interface BillingRegimeView {
  regime: BillingRegimeId;
  label: string;                   // e.g. 'Gemini Teams Quota（共享配额）'
  showConsumerCountdowns: boolean; // MUST be false for team/payg/byok/trial
  showCreditsUpsell: boolean;      // MUST be false for workspace/payg/byok/trial
  thirdPartyAvailable: boolean;    // false for byok_gemini_api
  noQuotaFallbackWarning: boolean; // true for byok_gemini_api
  reason: string;
}

/** Versioned per-model token pricing entry (USD / 1M tokens, D-014). */
export interface ModelPricingEntry {
  modelKey: string;
  inputUsdPer1M: number;
  outputUsdPer1M: number;          // includes thinkingOutputTokens
  cacheReadMultiplier: number;     // 0.05 for Gemini 4 (95% discount); 0.10 for Claude
  cacheWriteMultiplier: number;    // 1.0 pre-2027-01-12; 1.25 from 2027-01-12 UTC
  minCacheTtlMs: number;           // 300_000 (5 min guaranteed TTL)
  pricingEstimated?: boolean;      // true for 3P public list / fallback estimates
}

/** Prompt cache invalidation diagnostic classification (D-014). */
export type CacheBustKind = 'none' | 'ttl_cold_rewrite' | 'prefix_mutation_bust';

/** Per-turn shadow USD FinOps metrics (D-014). */
export interface TurnFinOpsMetrics {
  modelKey: string;
  cachePolicyApplied: 'legacy' | '2027-01-12';
  writeCostUsd: number;
  readCostUsd: number;
  outputCostUsd: number;
  shadowCostUsd: number;
  cacheSavedUsd: number;           // may be negative under 1.25x cold-write premium
  interTurnGapMs: number | null;
  cacheBustKind: CacheBustKind;
  isStrictApexOverthinking: boolean; // tier==='apex' && thinkingRatioPct>=80 && responseOutputTokens<=500
  estimatedHeliumSavingsUsd: number;
  pricingEstimated: boolean;
}

/** Aggregated FinOps metrics for a rolling window or CLI report (D-014). */
export interface FinOpsSummary {
  windowLabel: string;
  cachePolicy: 'auto' | 'legacy' | '2027-01-12';
  totalShadowCostUsd: number;
  totalCacheSavedUsd: number;
  avgCacheHitPct: number;
  ttlColdRewriteCount: number;
  prefixMutationBustCount: number;
  overthinkingTurnCount: number;
  estimatedHeliumSavingsUsd: number;
  plannerShadowCostUsd: number;
  executorShadowCostUsd: number;
  hasEstimatedPricing: boolean;
}

/** Metadata-only row persisted to $PULSE_STATE_DIR/finops-ledger.jsonl (zero prompt body, D-014). */
export interface FinOpsLedgerEntry {
  turnKey: string;                 // '<cascadeId>:<firstStepIndex>' dedup key
  ts: string;
  cascadeId: string;
  projectKey: string;
  projectName: string;
  modelKey: string;
  orchestratorRole: OrchestratorRole;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  thinkingOutputTokens: number;
  responseOutputTokens: number;
  interTurnGapMs: number | null;
  cacheBustKind: CacheBustKind;
  shadowCostUsd: number;
  cacheSavedUsd: number;
  isStrictApexOverthinking: boolean;
  estimatedHeliumSavingsUsd: number;
  cachePolicyApplied: 'legacy' | '2027-01-12';
  pricingEstimated: boolean;
}

/** Single quota bucket from RetrieveUserQuotaSummary. */
export interface QuotaBucketView {
  bucketId: string;
  groupId?: string;
  displayName: string;
  window: '5h' | 'weekly' | string;
  remainingFraction: number;
  remainingAmount?: number | null;
  remainingPct: number;
  resetTime: string | null;
  resetInSeconds: number | null;
  resetInLabel: string;
  isLowAlert: boolean;
}

/** Normalized quota summary + active tree net consumption. */
export interface QuotaSummaryView {
  fetchedAt: string;
  buckets: QuotaBucketView[];
  gemini5h: QuotaBucketView | null;
  geminiWeekly: QuotaBucketView | null;
  thirdParty5h: QuotaBucketView | null;
  thirdPartyWeekly: QuotaBucketView | null;
  treeNetDelta5hPct: number | null;
  burnRate5hPctPerMin: number | null;
  billingRegime?: BillingRegimeView;
}

/** Unified node in a multi-agent cascade tree (Root, Subagent, Workflow, Swarm). */
export interface CascadeNodeView {
  cascadeId: string;
  rootCascadeId: string;
  parentCascadeId: string | null;
  kind: 'root' | 'subagent' | 'workflow' | 'swarm_member';
  title: string;
  role: string | null;
  typeName: string | null;
  depth: number;
  status: string;
  phase: LifecyclePhase;
  phaseStartedAt: string | null;
  phaseElapsedMs: number;
  requestedModel: {
    raw: string;
    displayName: string;
    modelId: string;
    source: 'user' | 'orchestrator' | 'inherited' | 'explicit' | 'swarm' | 'unknown';
  };
  servedModel: {
    responseModel: string;
    displayName: string;
    modelEnum: string;
    family: ModelFamily;
    effortTier: EffortTier;
    tier: ModelTier;
  };
  routingStatus: 'matched' | 'routed' | 'mismatch_or_fallback' | 'retrying' | 'unknown';
  retryCount: number;
  lastTool: {
    id?: string;
    name: string;
    summary?: string;
    startedAt?: string;
  } | null;
  stepCount: number;
  turnCount: number;
  streamingTokPerSec: number | null;
  contextWindow: {
    estimatedTokensUsed: number;
    maxContextTokens: number;
    pct: number;
    level: 'normal' | 'warn_70' | 'critical_85';
  };
  cacheHitPct: number;
  tokens: {
    inputTokens: number;
    cacheReadTokens: number;
    outputTokens: number;
    thinkingOutputTokens: number;
    responseOutputTokens: number;
  };
  deltaQuota5hPct: number | null;
  lastTtftMs: number | null;
  lastStreamingMs: number | null;
  lastModifiedTime: string;
  spawnStepIndex: number | null;
  swarmState?: {
    memberName: string;
    desiredState?: string;
    phase?: string;
    wakeMode?: string;
    killed?: boolean;
  };
  orchestratorMeta?: OrchestratorTurnMeta;
  childrenIds: string[];
}

export interface SmartGovernanceBanner {
  active: boolean;
  heavyConcurrentCount: number;
  gemini5hRemainingPct: number | null;
  estimatedBurnPctPerMin: number | null;
  message: string | null;
}

/** Persistent user preferences stored in $PULSE_STATE_DIR/config.json. */
export interface PulseUserConfig {
  version: 1;
  inlineStampMode: InlineStampMode;
  hudSortMode: 'active-first' | 'topology-tree';
  timelineScope: 'conversation' | 'tree';
  /** Default false: suppress normal PLAN⇄EXEC relay noise in smart inline stamp mode (D-013). */
  stampOnOrchestratorHandoff: boolean;
  /** Default false: opt-in simulation of 2027-01-12 1.25x cold cache-write pricing (D-014). */
  preview2027CachePricing: boolean;
  /** Optional per-model USD/1M token pricing overrides (D-014). */
  pricingOverrides: Record<string, Partial<ModelPricingEntry>>;
  smartThresholds: {
    contextWarnPct: number;
    contextCriticalPct: number;
    stampContextTriggerPct: number;
    quotaLowTriggerPct: number;
    heavyConcurrentAlertCount: number;
    heavyQuotaThresholdPct: number;
  };
  pollIntervalsMs: {
    active: number;
    idle: number;
    quota: number;
    modelConfig: number;
  };
  updatedAt: string;
}

/** 34-byte ETag cache hit response for /api/hud, /api/timeline, /api/fleet. */
export interface UnchangedEtagResponse {
  readonly unchanged: true;
  readonly etag: string;
}

/** GET /api/hud full payload. */
export interface HudSnapshotResponse {
  unchanged?: false;
  etag: string;
  generatedAt: string;
  hostConnected: boolean;
  activeConversationId: string | null;
  rootCascadeId: string | null;
  breadcrumb: Array<{
    cascadeId: string;
    title: string;
    role: string | null;
  }>;
  activeNode: CascadeNodeView | null;
  treeNodes: CascadeNodeView[];
  smartGovernanceBanner: SmartGovernanceBanner;
  quota: QuotaSummaryView;
  config: PulseUserConfig;
  warnings: string[];
}

/** Single LLM invocation turn extracted from generatorMetadata[]. */
export interface TimelineTurnItem {
  turnIndex: number;
  cascadeId: string;
  cascadeTitle: string;
  role: string | null;
  stepIndices: number[];
  timestamp: string | null;
  requestedLabel: string;
  servedModelDisplayName: string;
  responseModel: string;
  tier: ModelTier;
  routingChangedFromPrevTurn: boolean;
  ttftMs: number;
  streamingMs: number;
  totalMs: number;
  inputTokens: number;
  cacheReadTokens: number;
  cacheHitPct: number;
  outputTokens: number;
  thinkingOutputTokens: number;
  responseOutputTokens: number;
  thinkingRatioPct: number;
  retryCount: number;
  contextUsedTokens: number;
  contextMaxTokens: number;
  contextPct: number;
  deltaQuota5hPct: number | null;
  apiProvider: string | null;
  orchestratorRole?: OrchestratorRole;
  transitionKind?: TurnTransitionKind;
  plannerModelLabel?: string | null;
  executorModelLabel?: string | null;
  turnFinOps?: TurnFinOpsMetrics;
}

/** GET /api/timeline full payload (reverse-chronological turns). */
export interface TimelineSnapshotResponse {
  unchanged?: false;
  etag: string;
  generatedAt: string;
  rootCascadeId: string | null;
  scope: 'conversation' | 'tree';
  turns: TimelineTurnItem[];
  orchestratorSplit?: OrchestratorSplitSummary;
}

export interface FleetTreeSummary {
  rootCascadeId: string;
  rootTitle: string;
  rootPhase: LifecyclePhase;
  activeNodeCount: number;
  totalNodeCount: number;
  elapsedMs: number;
  modelMix: Record<string, number>;
  nodes: CascadeNodeView[];
  treeDeltaQuota5hPct: number | null;
  shadowCostUsd?: number;
  cacheSavedUsd?: number;
}

export interface FleetProjectGroup {
  projectKey: string;
  projectName: string;
  workspaceUris: string[];
  runningCount: number;
  trees: FleetTreeSummary[];
  shadowCostUsd?: number;
  cacheSavedUsd?: number;
}

export interface QuotaBurnerEntry {
  rank: number;
  rootCascadeId: string;
  title: string;
  projectName: string;
  dominantModel: string;
  dominantTier: ModelTier;
  consumed5hPct: number;
  delta5hPct: number;
  totalTokens: number;
  lastActiveAt: string;
  isRunning: boolean;
  shadowCostUsd?: number;
  cacheSavedUsd?: number;
}

/** GET /api/fleet full payload. */
export interface FleetSnapshotResponse {
  unchanged?: false;
  etag: string;
  generatedAt: string;
  hostConnected: boolean;
  activeHeadline: {
    runningRoots: number;
    runningSubagents: number;
    totalRunningNodes: number;
    modelHistogram: Array<{
      label: string;
      tier: ModelTier;
      count: number;
    }>;
  };
  projects: FleetProjectGroup[];
  topQuotaBurners: QuotaBurnerEntry[];
  topCostBurners?: QuotaBurnerEntry[];
  finOpsSummary?: FinOpsSummary;
  quota: QuotaSummaryView;
}

/** Single line appended to $PULSE_STATE_DIR/events.ring.jsonl by hook-probe.cjs. */
export interface HookRingEvent {
  ts: number;
  iso: string;
  event: 'PreInvocation' | 'PostInvocation' | 'PreToolUse' | 'PostToolUse' | 'Stop';
  conversationId: string;
  invocationNum?: number;
  modelRaw?: string;
  modelDisplay?: string;
  toolName?: string;
  toolCallId?: string;
  toolSummary?: string;
  subagentRequest?: {
    role?: string;
    typeName?: string;
    model?: string;
  };
  stopReason?: string;
  hookDurationUs?: number;
}

/** Lowest remaining bucket across all 4 monitored quota buckets. */
export interface QuotaBottleneckRef {
  bucketId: string;
  window: '5h' | 'weekly' | string;
  remainingPct: number;
  resetInLabel: string;
}

/** Output contract for MCP tool `pulse_get_compute_budget` (v3, D-012/D-014). */
export interface ComputeBudgetAdvice {
  generatedAt: string;
  conversationId: string | null;
  /** Required 5-state billing regime identifier (D-014). */
  billingRegime: BillingRegimeId;
  activeModel: {
    displayName: string;
    responseModel: string;
    tier: ModelTier;
  } | null;
  contextWindowPct: number | null;
  quota: {
    gemini5hRemainingPct: number | null;
    geminiWeeklyRemainingPct: number | null;
    thirdParty5hRemainingPct: number | null;
    thirdPartyWeeklyRemainingPct: number | null;
    resetInLabel: string | null;
  };
  /** Lowest remainingPct across gemini-5h, gemini-weekly, 3p-5h, 3p-weekly. */
  bottleneckBucket: QuotaBottleneckRef | null;
  /** true when active model is Claude/3P, 3p bucket is low, and Gemini 5h >= 40%. */
  crossFamilyFallbackSuggested: boolean;
  /** Strictly matches host invoke_subagent / run_workflow enum. */
  recommendedSubagentModel: 'inherit' | 'pro' | 'flash' | 'flash_lite';
  /** Human-readable / explicit subagent display model (e.g. 'Gemini Helium (High)'). */
  recommendedDisplayModel: string | null;
  reason: string;
  warnings: string[];
}
