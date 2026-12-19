import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { detectBillingRegime, getByokSecretsPath } from '../../src/core/billing-regime';
import type { RetrieveUserQuotaSummaryResponse } from '../../src/types/rpc';
import type { QuotaBucketView } from '../../src/types/telemetry';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'pulse-billing-test-'): string {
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

function makeConsumerQuota(gemini5hFrac = 0.86, geminiWeeklyFrac = 0.408): RetrieveUserQuotaSummaryResponse {
  return {
    response: {
      groups: [
        {
          groupId: 'gemini',
          displayName: 'Gemini',
          buckets: [
            {
              bucketId: 'gemini-5h',
              displayName: 'Gemini 5h',
              window: '5h',
              remainingFraction: gemini5hFrac,
              resetTime: '2026-12-19T12:00:00Z',
            },
            {
              bucketId: 'gemini-weekly',
              displayName: 'Gemini Weekly',
              window: 'weekly',
              remainingFraction: geminiWeeklyFrac,
              resetTime: '2026-12-25T00:00:00Z',
            },
          ],
        },
      ],
    },
  };
}

describe('core/billing-regime — 5-state zero-secret billing detector (D-014, RTM-41/42)', () => {
  it('computes canonical byok-secrets.json path under ~/.config/antigravity/', () => {
    const fakeHome = path.join(os.tmpdir(), 'fake-home');
    assert.equal(
      getByokSecretsPath(fakeHome),
      path.join(fakeHome, '.config', 'antigravity', 'byok-secrets.json')
    );
  });

  it('detects byok_gemini_api via GEMINI_API_KEY, apiProvider, or secrets file metadata when consumer buckets are absent or undecremented', () => {
    // 1. GEMINI_API_KEY env with no buckets
    const byEnv = detectBillingRegime({
      quotaRaw: null,
      quotaBuckets: [],
      env: { GEMINI_API_KEY: 'AIza-dummy-test-flag' },
      fileExists: () => false,
    });
    assert.equal(byEnv.regime, 'byok_gemini_api');
    assert.equal(byEnv.label, 'BYOK Gemini API Key');
    assert.equal(byEnv.showConsumerCountdowns, false);
    assert.equal(byEnv.showCreditsUpsell, false);
    assert.equal(byEnv.thirdPartyAvailable, false);
    assert.equal(byEnv.noQuotaFallbackWarning, true);

    // 2. GEMINI_API_KEY env with un-decremented 1.0 consumer buckets still detects BYOK
    const byEnvUndecremented = detectBillingRegime({
      quotaRaw: makeConsumerQuota(1.0, 1.0),
      env: { GEMINI_API_KEY: 'non-empty' },
      fileExists: () => false,
    });
    assert.equal(byEnvUndecremented.regime, 'byok_gemini_api');

    // 3. GEMINI_API_KEY env with actively decremented consumer buckets yields to consumer_metered
    const envWithActiveConsumer = detectBillingRegime({
      quotaRaw: makeConsumerQuota(0.86, 0.408),
      env: { GEMINI_API_KEY: 'shell-only-key' },
      fileExists: () => false,
    });
    assert.equal(envWithActiveConsumer.regime, 'consumer_metered');
    assert.equal(envWithActiveConsumer.showConsumerCountdowns, true);
    assert.equal(envWithActiveConsumer.showCreditsUpsell, false);

    // 4. apiProvider hint
    const byProvider = detectBillingRegime({
      quotaRaw: null,
      quotaBuckets: [],
      apiProviders: ['gemini-api-direct'],
      env: {},
      fileExists: () => false,
    });
    assert.equal(byProvider.regime, 'byok_gemini_api');

    // 5. Real byok-secrets.json present on disk (metadata check only)
    const fakeHome = makeTempDir('pulse-byok-home-');
    const secretsDir = path.join(fakeHome, '.config', 'antigravity');
    mkdirSync(secretsDir, { recursive: true });
    writeFileSync(path.join(secretsDir, 'byok-secrets.json'), '{"apiKey":"DO_NOT_READ_SENTINEL"}', 'utf8');
    const byFile = detectBillingRegime({
      quotaRaw: null,
      quotaBuckets: [],
      env: {},
      homeDir: fakeHome,
    });
    assert.equal(byFile.regime, 'byok_gemini_api');
    assert.equal(JSON.stringify(byFile).includes('DO_NOT_READ_SENTINEL'), false);
    assert.ok(byFile.reason.includes('metadata only'));

    // 6. DI seam fileExists=true + fileStat=null -> not treated as BYOK
    const missingStat = detectBillingRegime({
      quotaRaw: makeConsumerQuota(0.75, 0.8),
      env: {},
      fileExists: () => true,
      fileStat: () => null,
    });
    assert.equal(missingStat.regime, 'consumer_metered');
  });

  it('detects workspace_or_gcp_payg via AGY_ADC_AUTH (ignoring false/0) and PAYG/Vertex labels', () => {
    // AGY_ADC_AUTH=false and AGY_ADC_AUTH=0 must be ignored
    for (const ignoredVal of ['0', 'false', 'FALSE', '   ']) {
      const ignored = detectBillingRegime({
        quotaRaw: null,
        quotaBuckets: [],
        env: { AGY_ADC_AUTH: ignoredVal },
        fileExists: () => false,
      });
      assert.equal(ignored.regime, 'count_metered_or_trial');
    }

    // Truthy AGY_ADC_AUTH without consumer rolling buckets -> PAYG
    const byAdc = detectBillingRegime({
      quotaRaw: null,
      quotaBuckets: [],
      env: { AGY_ADC_AUTH: 'true' },
      fileExists: () => false,
    });
    assert.equal(byAdc.regime, 'workspace_or_gcp_payg');
    assert.equal(byAdc.label, 'PAYG 按量计费');
    assert.equal(byAdc.showConsumerCountdowns, false);
    assert.equal(byAdc.showCreditsUpsell, false);
    assert.equal(byAdc.thirdPartyAvailable, true);
    assert.equal(byAdc.noQuotaFallbackWarning, false);

    // Group/bucket label match for Vertex / Workspace AI Credits / PAYG
    const byLabel = detectBillingRegime({
      quotaRaw: {
        response: {
          groups: [
            {
              groupId: 'vertex-payg',
              displayName: 'Vertex AI Pay-As-You-Go',
              buckets: [
                {
                  bucketId: 'vertex-usage',
                  displayName: 'Workspace AI Credits',
                  window: 'monthly',
                  remainingFraction: 0.72,
                },
              ],
            },
          ],
        },
      },
      env: {},
      fileExists: () => false,
    });
    assert.equal(byLabel.regime, 'workspace_or_gcp_payg');
    assert.equal(byLabel.showConsumerCountdowns, false);
    assert.equal(byLabel.showCreditsUpsell, false);

    // Precedence: PAYG beats Teams if both appear without consumer rolling buckets
    const paygOverTeam = detectBillingRegime({
      quotaRaw: {
        response: {
          groups: [
            { groupId: 'teams', displayName: 'Teams Enterprise', buckets: [] },
            { groupId: 'payg', displayName: 'Vertex PAYG', buckets: [] },
          ],
        },
      },
      env: {},
      fileExists: () => false,
    });
    assert.equal(paygOverTeam.regime, 'workspace_or_gcp_payg');
  });

  it('detects workspace_shared_team with zero consumer countdowns or credits upsells', () => {
    const team = detectBillingRegime({
      quotaRaw: {
        response: {
          groups: [
            {
              groupId: 'gemini-teams',
              displayName: 'Gemini Teams Shared Quota',
              buckets: [
                {
                  bucketId: 'shared-quota',
                  displayName: 'Business Shared Pool',
                  window: '5h',
                  remainingFraction: 0.65,
                },
              ],
            },
          ],
        },
      },
      env: {},
      fileExists: () => false,
    });
    assert.equal(team.regime, 'workspace_shared_team');
    assert.equal(team.label, 'Gemini Teams Quota（共享配额）');
    assert.equal(team.showConsumerCountdowns, false);
    assert.equal(team.showCreditsUpsell, false);
    assert.equal(team.thirdPartyAvailable, true);
    assert.equal(team.noQuotaFallbackWarning, false);
  });

  it('detects count_metered_or_trial for remainingAmount-only buckets and empty buckets without false 0% alerts', () => {
    const rawCount = detectBillingRegime({
      quotaRaw: {
        response: {
          groups: [
            {
              groupId: 'trial',
              displayName: 'Trial',
              buckets: [
                {
                  bucketId: 'trial-prompts',
                  displayName: 'Trial Prompts',
                  remainingAmount: 42,
                },
              ],
            },
          ],
        },
      },
      env: {},
      fileExists: () => false,
    });
    assert.equal(rawCount.regime, 'count_metered_or_trial');
    assert.equal(rawCount.label, '42 remaining');
    assert.equal(rawCount.showConsumerCountdowns, false);
    assert.equal(rawCount.showCreditsUpsell, false);

    // Normalized QuotaBucketView[] carrying remainingAmount
    const bucketViews: QuotaBucketView[] = [
      {
        bucketId: 'trial-count',
        displayName: 'Trial Count',
        window: '5h',
        remainingFraction: 0,
        remainingAmount: 19,
        remainingPct: 0,
        resetTime: null,
        resetInSeconds: null,
        resetInLabel: '—',
        isLowAlert: false,
      },
    ];
    const fromNormalized = detectBillingRegime({
      quotaBuckets: bucketViews,
      env: {},
      fileExists: () => false,
    });
    assert.equal(fromNormalized.regime, 'count_metered_or_trial');
    assert.equal(fromNormalized.label, '19 remaining');

    // Empty buckets -> Quota info unavailable
    const empty = detectBillingRegime({
      quotaRaw: { response: { groups: [] } },
      quotaBuckets: [],
      env: {},
      fileExists: () => false,
    });
    assert.equal(empty.regime, 'count_metered_or_trial');
    assert.equal(empty.label, 'Quota info unavailable');
    assert.equal(empty.showConsumerCountdowns, false);
    assert.equal(empty.showCreditsUpsell, false);
  });

  it('detects consumer_metered for standard 5h/weekly rolling buckets with remainingFraction', () => {
    const consumer = detectBillingRegime({
      quotaRaw: makeConsumerQuota(0.86, 0.408),
      env: {},
      fileExists: () => false,
    });
    assert.equal(consumer.regime, 'consumer_metered');
    assert.equal(consumer.label, 'Consumer Plan (5h / Weekly)');
    assert.equal(consumer.showConsumerCountdowns, true);
    assert.equal(consumer.showCreditsUpsell, false);
    assert.equal(consumer.thirdPartyAvailable, true);
    assert.equal(consumer.noQuotaFallbackWarning, false);
  });
});
