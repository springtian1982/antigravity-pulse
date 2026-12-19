import { existsSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { QuotaBucketRaw, RetrieveUserQuotaSummaryResponse } from '../types/rpc';
import type { BillingRegimeView, QuotaBucketView } from '../types/telemetry';

export interface DetectBillingRegimeInput {
  quotaRaw?: RetrieveUserQuotaSummaryResponse | null;
  quotaBuckets?: QuotaBucketView[];
  apiProviders?: string[];
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  /** DI seam for unit tests — production checks filesystem metadata only. */
  fileExists?: (absPath: string) => boolean;
  fileStat?: (absPath: string) => { size: number; mtimeMs: number } | null;
}

const BYOK_PROVIDER_RE = /gemini[-_ ]?(?:api|direct|byok)/i;
const PAYG_LABEL_RE = /\b(?:payg|pay[-_ ]?as[-_ ]?you[-_ ]?go|vertex|workspace\s+ai\s+credits)\b/i;
const TEAM_LABEL_RE = /\b(?:teams?|business|enterprise|shared[-_ ]?quota)\b/i;
const ROLLING_WINDOW_RE = /(?:5h|week(?:ly)?)/i;
const UNDECREMENTED_THRESHOLD = 0.999999;

export function getByokSecretsPath(homeDir?: string): string {
  const baseHome = homeDir?.trim() || os.homedir();
  return path.join(baseHome, '.config', 'antigravity', 'byok-secrets.json');
}

function isTruthyEnvFlag(raw: string | undefined): boolean {
  if (typeof raw !== 'string') {
    return false;
  }
  const normalized = raw.trim().toLowerCase();
  return normalized.length > 0 && normalized !== '0' && normalized !== 'false';
}

function parseRemainingAmount(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw.trim());
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function probeByokSecretsMetadata(input: DetectBillingRegimeInput): {
  exists: boolean;
  sizeBytes: number | null;
} {
  const secretsPath = getByokSecretsPath(input.homeDir);
  try {
    if (input.fileExists && input.fileStat) {
      if (!input.fileExists(secretsPath)) {
        return { exists: false, sizeBytes: null };
      }
      const st = input.fileStat(secretsPath);
      return st !== null
        ? { exists: true, sizeBytes: st.size }
        : { exists: false, sizeBytes: null };
    }
    if (input.fileExists) {
      return { exists: input.fileExists(secretsPath), sizeBytes: null };
    }
    if (input.fileStat) {
      const st = input.fileStat(secretsPath);
      return st !== null
        ? { exists: true, sizeBytes: st.size }
        : { exists: false, sizeBytes: null };
    }
    if (!existsSync(secretsPath)) {
      return { exists: false, sizeBytes: null };
    }
    const st = statSync(secretsPath);
    if (!st.isFile()) {
      return { exists: false, sizeBytes: null };
    }
    return { exists: true, sizeBytes: st.size };
  } catch {
    return { exists: false, sizeBytes: null };
  }
}

interface NormalizedBucketSignal {
  labelText: string;
  windowText: string;
  hasNumericFraction: boolean;
  remainingFraction: number | null;
  hasRemainingAmount: boolean;
  remainingAmount: number | null;
  isTeamOrPayg: boolean;
}

function collectBucketSignals(
  quotaRaw: RetrieveUserQuotaSummaryResponse | null | undefined,
  quotaBuckets: QuotaBucketView[] | undefined
): {
  bucketSignals: NormalizedBucketSignal[];
  labelTexts: string[];
} {
  const bucketSignals: NormalizedBucketSignal[] = [];
  const labelTexts: string[] = [];

  const groups = quotaRaw?.response?.groups ?? quotaRaw?.groups ?? [];
  const hasRawBuckets = groups.some((g) => Array.isArray(g.buckets) && g.buckets.length > 0);

  for (const group of groups) {
    const groupText = `${group.groupId ?? ''} ${group.displayName ?? ''}`.trim();
    if (groupText) {
      labelTexts.push(groupText);
    }
    for (const rawBucket of group.buckets ?? []) {
      const b: QuotaBucketRaw = rawBucket;
      const bucketText = `${b.bucketId ?? ''} ${b.displayName ?? ''}`.trim();
      const combined = `${groupText} ${bucketText}`.trim();
      if (bucketText) {
        labelTexts.push(bucketText);
      }
      const hasNumericFraction =
        typeof b.remainingFraction === 'number' && Number.isFinite(b.remainingFraction);
      const hasRemainingAmount = b.remainingAmount !== undefined;
      bucketSignals.push({
        labelText: combined,
        windowText: `${b.window ?? ''} ${b.bucketId ?? ''} ${b.displayName ?? ''}`,
        hasNumericFraction,
        remainingFraction: hasNumericFraction ? Math.min(1, Math.max(0, b.remainingFraction!)) : null,
        hasRemainingAmount,
        remainingAmount: parseRemainingAmount(b.remainingAmount),
        isTeamOrPayg: PAYG_LABEL_RE.test(combined) || TEAM_LABEL_RE.test(combined),
      });
    }
  }

  if (!hasRawBuckets && Array.isArray(quotaBuckets)) {
    for (const b of quotaBuckets) {
      const combined = `${b.groupId ?? ''} ${b.bucketId ?? ''} ${b.displayName ?? ''}`.trim();
      if (combined) {
        labelTexts.push(combined);
      }
      const hasRemainingAmount = b.remainingAmount !== undefined;
      const hasNumericFraction =
        !hasRemainingAmount &&
        typeof b.remainingFraction === 'number' &&
        Number.isFinite(b.remainingFraction);
      bucketSignals.push({
        labelText: combined,
        windowText: `${b.window ?? ''} ${b.bucketId ?? ''} ${b.displayName ?? ''}`,
        hasNumericFraction,
        remainingFraction: hasNumericFraction ? Math.min(1, Math.max(0, b.remainingFraction)) : null,
        hasRemainingAmount,
        remainingAmount: parseRemainingAmount(b.remainingAmount),
        isTeamOrPayg: PAYG_LABEL_RE.test(combined) || TEAM_LABEL_RE.test(combined),
      });
    }
  }

  return { bucketSignals, labelTexts };
}

export function detectBillingRegime(input: DetectBillingRegimeInput): BillingRegimeView {
  const env = input.env ?? process.env;
  const { bucketSignals, labelTexts } = collectBucketSignals(input.quotaRaw, input.quotaBuckets);

  const consumerRollingBuckets = bucketSignals.filter(
    (b) => b.hasNumericFraction && !b.isTeamOrPayg && ROLLING_WINDOW_RE.test(b.windowText)
  );
  const hasConsumerRolling = consumerRollingBuckets.length > 0;
  const allConsumerUndecremented =
    !hasConsumerRolling ||
    consumerRollingBuckets.every(
      (b) => b.remainingFraction !== null && b.remainingFraction >= UNDECREMENTED_THRESHOLD
    );

  // 1. BYOK Gemini API Key (presence & metadata only; never inspects secret file contents)
  const hasGeminiApiKeyEnv = Boolean(env.GEMINI_API_KEY?.trim());
  const hasByokProvider = (input.apiProviders ?? []).some(
    (p) => typeof p === 'string' && BYOK_PROVIDER_RE.test(p)
  );
  const secretsMeta = probeByokSecretsMetadata(input);

  if ((hasGeminiApiKeyEnv || hasByokProvider || secretsMeta.exists) && allConsumerUndecremented) {
    const signals: string[] = [];
    if (hasGeminiApiKeyEnv) signals.push('GEMINI_API_KEY env present');
    if (hasByokProvider) signals.push('BYOK/Direct API provider detected');
    if (secretsMeta.exists) {
      signals.push(
        secretsMeta.sizeBytes !== null
          ? `byok-secrets.json present (${secretsMeta.sizeBytes}B metadata only)`
          : 'byok-secrets.json present (metadata only)'
      );
    }
    return {
      regime: 'byok_gemini_api',
      label: 'BYOK Gemini API Key',
      showConsumerCountdowns: false,
      showCreditsUpsell: false,
      thirdPartyAvailable: false,
      noQuotaFallbackWarning: true,
      reason: signals.join('; '),
    };
  }

  // 2. Workspace or GCP PAYG / Vertex billing
  const hasAdcAuth = isTruthyEnvFlag(env.AGY_ADC_AUTH);
  const hasPaygLabel = labelTexts.some((text) => PAYG_LABEL_RE.test(text));
  if ((hasAdcAuth || hasPaygLabel) && !hasConsumerRolling) {
    const reasons: string[] = [];
    if (hasAdcAuth) reasons.push('AGY_ADC_AUTH enabled');
    if (hasPaygLabel) reasons.push('PAYG/Vertex quota group label matched');
    return {
      regime: 'workspace_or_gcp_payg',
      label: 'PAYG 按量计费',
      showConsumerCountdowns: false,
      showCreditsUpsell: false,
      thirdPartyAvailable: true,
      noQuotaFallbackWarning: false,
      reason: reasons.join('; '),
    };
  }

  // 3. Workspace shared team quota
  const hasTeamLabel = labelTexts.some((text) => TEAM_LABEL_RE.test(text));
  if (hasTeamLabel && !hasConsumerRolling) {
    return {
      regime: 'workspace_shared_team',
      label: 'Gemini Teams Quota（共享配额）',
      showConsumerCountdowns: false,
      showCreditsUpsell: false,
      thirdPartyAvailable: true,
      noQuotaFallbackWarning: false,
      reason: 'Workspace shared team quota group detected',
    };
  }

  // 4. Count-metered / trial bucket or unavailable quota buckets
  const countBuckets = bucketSignals.filter((b) => b.hasRemainingAmount && !b.hasNumericFraction);
  if (countBuckets.length > 0 || bucketSignals.length === 0) {
    const firstAmount =
      countBuckets.find((b) => b.remainingAmount !== null)?.remainingAmount ?? null;
    const label = firstAmount !== null ? `${firstAmount} remaining` : 'Quota info unavailable';
    return {
      regime: 'count_metered_or_trial',
      label,
      showConsumerCountdowns: false,
      showCreditsUpsell: false,
      thirdPartyAvailable: true,
      noQuotaFallbackWarning: false,
      reason:
        countBuckets.length > 0
          ? 'Count-metered remainingAmount bucket without fraction'
          : 'No quota buckets reported',
    };
  }

  // 5. Standard consumer rolling quota plan
  return {
    regime: 'consumer_metered',
    label: 'Consumer Plan (5h / Weekly)',
    showConsumerCountdowns: true,
    showCreditsUpsell: false,
    thirdPartyAvailable: true,
    noQuotaFallbackWarning: false,
    reason: 'Consumer rolling quota buckets with remainingFraction',
  };
}
