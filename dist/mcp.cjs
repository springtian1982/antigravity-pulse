#!/usr/bin/env node
/* SPDX-License-Identifier: MIT | Copyright (c) 2026 springtian <springtian@gmail.com> */
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/mcp/server.ts
var server_exports = {};
__export(server_exports, {
  COCKPIT_UI_ENTRYPOINTS: () => COCKPIT_UI_ENTRYPOINTS,
  DEFAULT_PROTOCOL_VERSION: () => DEFAULT_PROTOCOL_VERSION,
  MCP_SERVER_NAME: () => MCP_SERVER_NAME,
  MCP_SERVER_VERSION: () => MCP_SERVER_VERSION,
  MCP_TOOL_DEFINITIONS: () => MCP_TOOL_DEFINITIONS,
  McpFrameDecoder: () => McpFrameDecoder,
  SIDECAR_MANIFEST_REL_PATH: () => SIDECAR_MANIFEST_REL_PATH,
  SIDECAR_PILL_MARKDOWN: () => SIDECAR_PILL_MARKDOWN,
  dispatchToolCall: () => dispatchToolCall,
  evaluateComputeBudget: () => evaluateComputeBudget,
  findBottleneckBucket: () => findBottleneckBucket,
  getMcpToolDefinitions: () => getMcpToolDefinitions,
  handleJsonRpcMessage: () => handleJsonRpcMessage,
  loadMcpTelemetry: () => loadMcpTelemetry,
  resolveMcpPluginRoot: () => resolveMcpPluginRoot,
  serializeJsonRpcMessage: () => serializeJsonRpcMessage,
  shouldExposeMcpCockpitEntrypoints: () => shouldExposeMcpCockpitEntrypoints,
  startMcpServer: () => startMcpServer
});
module.exports = __toCommonJS(server_exports);
var import_node_fs6 = require("node:fs");
var import_node_os3 = __toESM(require("node:os"), 1);
var import_node_path6 = __toESM(require("node:path"), 1);

// src/core/billing-regime.ts
var import_node_fs = require("node:fs");
var import_node_os = __toESM(require("node:os"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var BYOK_PROVIDER_RE = /gemini[-_ ]?(?:api|direct|byok)/i;
var PAYG_LABEL_RE = /\b(?:payg|pay[-_ ]?as[-_ ]?you[-_ ]?go|vertex|workspace\s+ai\s+credits)\b/i;
var TEAM_LABEL_RE = /\b(?:teams?|business|enterprise|shared[-_ ]?quota)\b/i;
var ROLLING_WINDOW_RE = /(?:5h|week(?:ly)?)/i;
var UNDECREMENTED_THRESHOLD = 0.999999;
function getByokSecretsPath(homeDir) {
  const baseHome = homeDir?.trim() || import_node_os.default.homedir();
  return import_node_path.default.join(baseHome, ".config", "antigravity", "byok-secrets.json");
}
function isTruthyEnvFlag(raw) {
  if (typeof raw !== "string") {
    return false;
  }
  const normalized = raw.trim().toLowerCase();
  return normalized.length > 0 && normalized !== "0" && normalized !== "false";
}
function parseRemainingAmount(raw) {
  if (raw === null || raw === void 0) {
    return null;
  }
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number(raw.trim());
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}
function probeByokSecretsMetadata(input) {
  const secretsPath = getByokSecretsPath(input.homeDir);
  try {
    if (input.fileExists && input.fileStat) {
      if (!input.fileExists(secretsPath)) {
        return { exists: false, sizeBytes: null };
      }
      const st2 = input.fileStat(secretsPath);
      return st2 !== null ? { exists: true, sizeBytes: st2.size } : { exists: false, sizeBytes: null };
    }
    if (input.fileExists) {
      return { exists: input.fileExists(secretsPath), sizeBytes: null };
    }
    if (input.fileStat) {
      const st2 = input.fileStat(secretsPath);
      return st2 !== null ? { exists: true, sizeBytes: st2.size } : { exists: false, sizeBytes: null };
    }
    if (!(0, import_node_fs.existsSync)(secretsPath)) {
      return { exists: false, sizeBytes: null };
    }
    const st = (0, import_node_fs.statSync)(secretsPath);
    if (!st.isFile()) {
      return { exists: false, sizeBytes: null };
    }
    return { exists: true, sizeBytes: st.size };
  } catch {
    return { exists: false, sizeBytes: null };
  }
}
function collectBucketSignals(quotaRaw, quotaBuckets) {
  const bucketSignals = [];
  const labelTexts = [];
  const groups = quotaRaw?.response?.groups ?? quotaRaw?.groups ?? [];
  const hasRawBuckets = groups.some((g) => Array.isArray(g.buckets) && g.buckets.length > 0);
  for (const group of groups) {
    const groupText = `${group.groupId ?? ""} ${group.displayName ?? ""}`.trim();
    if (groupText) {
      labelTexts.push(groupText);
    }
    for (const rawBucket of group.buckets ?? []) {
      const b = rawBucket;
      const bucketText = `${b.bucketId ?? ""} ${b.displayName ?? ""}`.trim();
      const combined = `${groupText} ${bucketText}`.trim();
      if (bucketText) {
        labelTexts.push(bucketText);
      }
      const hasNumericFraction = typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction);
      const hasRemainingAmount = b.remainingAmount !== void 0;
      bucketSignals.push({
        labelText: combined,
        windowText: `${b.window ?? ""} ${b.bucketId ?? ""} ${b.displayName ?? ""}`,
        hasNumericFraction,
        remainingFraction: hasNumericFraction ? Math.min(1, Math.max(0, b.remainingFraction)) : null,
        hasRemainingAmount,
        remainingAmount: parseRemainingAmount(b.remainingAmount),
        isTeamOrPayg: PAYG_LABEL_RE.test(combined) || TEAM_LABEL_RE.test(combined)
      });
    }
  }
  if (!hasRawBuckets && Array.isArray(quotaBuckets)) {
    for (const b of quotaBuckets) {
      const combined = `${b.groupId ?? ""} ${b.bucketId ?? ""} ${b.displayName ?? ""}`.trim();
      if (combined) {
        labelTexts.push(combined);
      }
      const hasRemainingAmount = b.remainingAmount !== void 0;
      const hasNumericFraction = !hasRemainingAmount && typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction);
      bucketSignals.push({
        labelText: combined,
        windowText: `${b.window ?? ""} ${b.bucketId ?? ""} ${b.displayName ?? ""}`,
        hasNumericFraction,
        remainingFraction: hasNumericFraction ? Math.min(1, Math.max(0, b.remainingFraction)) : null,
        hasRemainingAmount,
        remainingAmount: parseRemainingAmount(b.remainingAmount),
        isTeamOrPayg: PAYG_LABEL_RE.test(combined) || TEAM_LABEL_RE.test(combined)
      });
    }
  }
  return { bucketSignals, labelTexts };
}
function detectBillingRegime(input) {
  const env = input.env ?? process.env;
  const { bucketSignals, labelTexts } = collectBucketSignals(input.quotaRaw, input.quotaBuckets);
  const consumerRollingBuckets = bucketSignals.filter(
    (b) => b.hasNumericFraction && !b.isTeamOrPayg && ROLLING_WINDOW_RE.test(b.windowText)
  );
  const hasConsumerRolling = consumerRollingBuckets.length > 0;
  const allConsumerUndecremented = !hasConsumerRolling || consumerRollingBuckets.every(
    (b) => b.remainingFraction !== null && b.remainingFraction >= UNDECREMENTED_THRESHOLD
  );
  const hasGeminiApiKeyEnv = Boolean(env.GEMINI_API_KEY?.trim());
  const hasByokProvider = (input.apiProviders ?? []).some(
    (p) => typeof p === "string" && BYOK_PROVIDER_RE.test(p)
  );
  const secretsMeta = probeByokSecretsMetadata(input);
  if ((hasGeminiApiKeyEnv || hasByokProvider || secretsMeta.exists) && allConsumerUndecremented) {
    const signals = [];
    if (hasGeminiApiKeyEnv) signals.push("GEMINI_API_KEY env present");
    if (hasByokProvider) signals.push("BYOK/Direct API provider detected");
    if (secretsMeta.exists) {
      signals.push(
        secretsMeta.sizeBytes !== null ? `byok-secrets.json present (${secretsMeta.sizeBytes}B metadata only)` : "byok-secrets.json present (metadata only)"
      );
    }
    return {
      regime: "byok_gemini_api",
      label: "BYOK Gemini API Key",
      showConsumerCountdowns: false,
      showCreditsUpsell: false,
      thirdPartyAvailable: false,
      noQuotaFallbackWarning: true,
      reason: signals.join("; ")
    };
  }
  const hasAdcAuth = isTruthyEnvFlag(env.AGY_ADC_AUTH);
  const hasPaygLabel = labelTexts.some((text) => PAYG_LABEL_RE.test(text));
  if ((hasAdcAuth || hasPaygLabel) && !hasConsumerRolling) {
    const reasons = [];
    if (hasAdcAuth) reasons.push("AGY_ADC_AUTH enabled");
    if (hasPaygLabel) reasons.push("PAYG/Vertex quota group label matched");
    return {
      regime: "workspace_or_gcp_payg",
      label: "PAYG \u6309\u91CF\u8BA1\u8D39",
      showConsumerCountdowns: false,
      showCreditsUpsell: false,
      thirdPartyAvailable: true,
      noQuotaFallbackWarning: false,
      reason: reasons.join("; ")
    };
  }
  const hasTeamLabel = labelTexts.some((text) => TEAM_LABEL_RE.test(text));
  if (hasTeamLabel && !hasConsumerRolling) {
    return {
      regime: "workspace_shared_team",
      label: "Gemini Teams Quota\uFF08\u5171\u4EAB\u914D\u989D\uFF09",
      showConsumerCountdowns: false,
      showCreditsUpsell: false,
      thirdPartyAvailable: true,
      noQuotaFallbackWarning: false,
      reason: "Workspace shared team quota group detected"
    };
  }
  const countBuckets = bucketSignals.filter((b) => b.hasRemainingAmount && !b.hasNumericFraction);
  if (countBuckets.length > 0 || bucketSignals.length === 0) {
    const firstAmount = countBuckets.find((b) => b.remainingAmount !== null)?.remainingAmount ?? null;
    const label = firstAmount !== null ? `${firstAmount} remaining` : "Quota info unavailable";
    return {
      regime: "count_metered_or_trial",
      label,
      showConsumerCountdowns: false,
      showCreditsUpsell: false,
      thirdPartyAvailable: true,
      noQuotaFallbackWarning: false,
      reason: countBuckets.length > 0 ? "Count-metered remainingAmount bucket without fraction" : "No quota buckets reported"
    };
  }
  return {
    regime: "consumer_metered",
    label: "Consumer Plan (5h / Weekly)",
    showConsumerCountdowns: true,
    showCreditsUpsell: false,
    thirdPartyAvailable: true,
    noQuotaFallbackWarning: false,
    reason: "Consumer rolling quota buckets with remainingFraction"
  };
}

// src/core/etag.ts
var import_node_crypto = require("node:crypto");
function canonicalize(value, seen = /* @__PURE__ */ new WeakSet()) {
  if (value === null || value === void 0) {
    return null;
  }
  const t = typeof value;
  if (t === "boolean" || t === "string") {
    return value;
  }
  if (t === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (t === "bigint") {
    return String(value);
  }
  if (t !== "object") {
    return null;
  }
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  }
  if (seen.has(value)) {
    return "[Circular]";
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => item === void 0 ? null : canonicalize(item, seen));
    }
    const sorted = {};
    for (const [key, prop] of Object.entries(value).sort(
      ([a], [b]) => a < b ? -1 : a > b ? 1 : 0
    )) {
      if (prop === void 0 || typeof prop === "function" || typeof prop === "symbol") {
        continue;
      }
      sorted[key] = canonicalize(prop, seen);
    }
    return sorted;
  } finally {
    seen.delete(value);
  }
}
function computeDeterministicEtag(payload) {
  const canonicalJson = JSON.stringify(canonicalize(payload));
  return (0, import_node_crypto.createHash)("sha256").update(canonicalJson).digest("base64url").slice(0, 6);
}
function makeUnchangedResponse(etag) {
  return { unchanged: true, etag };
}
function isEtagMatch(clientEtag, serverEtag) {
  if (typeof clientEtag !== "string") {
    return false;
  }
  const trimmed = clientEtag.trim();
  return trimmed.length > 0 && trimmed === serverEtag;
}
function stripNodeVolatileFields(node) {
  const { phaseElapsedMs: _ignored, ...rest } = node;
  return rest;
}
function stripBucketVolatileFields(bucket) {
  if (!bucket) {
    return null;
  }
  const { resetInSeconds: _ignored, ...rest } = bucket;
  return rest;
}
function stripQuotaVolatileFields(quota) {
  const {
    fetchedAt: _ignoredFetchedAt,
    buckets,
    gemini5h,
    geminiWeekly,
    thirdParty5h,
    thirdPartyWeekly,
    ...rest
  } = quota;
  return {
    ...rest,
    buckets: buckets.map((bucket) => stripBucketVolatileFields(bucket)),
    gemini5h: stripBucketVolatileFields(gemini5h),
    geminiWeekly: stripBucketVolatileFields(geminiWeekly),
    thirdParty5h: stripBucketVolatileFields(thirdParty5h),
    thirdPartyWeekly: stripBucketVolatileFields(thirdPartyWeekly)
  };
}
function stripVolatileHudFields(snapshot) {
  return {
    hostConnected: snapshot.hostConnected,
    activeConversationId: snapshot.activeConversationId,
    rootCascadeId: snapshot.rootCascadeId,
    breadcrumb: snapshot.breadcrumb,
    activeNode: snapshot.activeNode ? stripNodeVolatileFields(snapshot.activeNode) : null,
    treeNodes: snapshot.treeNodes.map(stripNodeVolatileFields),
    smartGovernanceBanner: snapshot.smartGovernanceBanner,
    quota: stripQuotaVolatileFields(snapshot.quota),
    config: snapshot.config,
    warnings: snapshot.warnings
  };
}
function computeHudSemanticEtag(snapshot) {
  return computeDeterministicEtag(stripVolatileHudFields(snapshot));
}

// src/core/formatters.ts
var CANONICAL_HUD_URI = "sidecar://antigravity-pulse/pulse_cockpit/hud";
function toIntToken(v) {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.trim()) : 0;
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0;
}
function computeCacheHitPct(inputTokens, cacheReadTokens) {
  const safeIn = Number.isFinite(inputTokens) && inputTokens > 0 ? inputTokens : 0;
  const safeCache = Number.isFinite(cacheReadTokens) && cacheReadTokens > 0 ? cacheReadTokens : 0;
  const totalIn = safeIn + safeCache;
  return totalIn > 0 ? safeCache / totalIn * 100 : 0;
}
function computeRetryCount(retryInfos) {
  const len = Array.isArray(retryInfos) ? retryInfos.length : 0;
  return Math.max(0, len - 1);
}
var DURATION_SEGMENT_RE = /(\d+(?:\.\d+)?)(ns|us|µs|ms|s|m|h)/gi;
var FULL_DURATION_RE = /^(?:\d+(?:\.\d+)?(?:ns|us|µs|ms|s|m|h))+$/i;
function parseDurationMs(raw) {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 0;
  }
  if (typeof raw !== "string") {
    return 0;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("-")) {
    return 0;
  }
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) && num >= 0 ? Math.round(num) : 0;
  }
  if (!FULL_DURATION_RE.test(trimmed)) {
    return 0;
  }
  let totalMs = 0;
  DURATION_SEGMENT_RE.lastIndex = 0;
  let match = DURATION_SEGMENT_RE.exec(trimmed);
  while (match !== null) {
    const value = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (!Number.isFinite(value) || value < 0) {
      return 0;
    }
    switch (unit) {
      case "h":
        totalMs += value * 36e5;
        break;
      case "m":
        totalMs += value * 6e4;
        break;
      case "s":
        totalMs += value * 1e3;
        break;
      case "ms":
        totalMs += value;
        break;
      case "us":
      case "\xB5s":
        totalMs += value / 1e3;
        break;
      case "ns":
        totalMs += value / 1e6;
        break;
      default:
        break;
    }
    match = DURATION_SEGMENT_RE.exec(trimmed);
  }
  return Number.isFinite(totalMs) && totalMs >= 0 ? Math.round(totalMs) : 0;
}
function formatDurationCompact(ms) {
  const safeMs = Number.isFinite(ms) && ms >= 0 ? ms : 0;
  const roundedMs = Math.round(safeMs);
  if (roundedMs < 1e3) {
    return `${roundedMs}ms`;
  }
  if (safeMs < 6e4) {
    return `${(safeMs / 1e3).toFixed(1)}s`;
  }
  if (safeMs < 36e5) {
    const mins2 = Math.floor(safeMs / 6e4);
    const secs = Math.floor(safeMs % 6e4 / 1e3);
    return `${mins2}m ${secs}s`;
  }
  const hours = Math.floor(safeMs / 36e5);
  const mins = Math.floor(safeMs % 36e5 / 6e4);
  return `${hours}h ${mins}m`;
}
function formatTokensCompact(tokens) {
  const safe = Number.isFinite(tokens) && tokens >= 0 ? tokens : 0;
  if (safe < 1e3) {
    return `${Math.round(safe)}`;
  }
  if (safe < 1e5) {
    const formatted = (safe / 1e3).toFixed(1).replace(/\.0$/, "");
    return `${formatted}k`;
  }
  if (safe < 1e6) {
    return `${Math.round(safe / 1e3)}k`;
  }
  return `${(safe / 1e6).toFixed(2)}M`;
}
function formatPct(pct, decimals = 1) {
  if (pct === null || pct === void 0 || !Number.isFinite(pct)) {
    return "\u2014";
  }
  return `${pct.toFixed(decimals)}%`;
}
function formatDeltaQuotaPct(consumedPct) {
  if (consumedPct === null || consumedPct === void 0 || !Number.isFinite(consumedPct)) {
    return "\u2014";
  }
  if (consumedPct <= 0) {
    return "0.00%";
  }
  const formatted = consumedPct.toFixed(2);
  return formatted === "0.00" ? "0.00%" : `-${formatted}%`;
}
function escapeHtml(raw) {
  const str = raw === null || raw === void 0 ? "" : String(raw);
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// src/core/finops-calculator.ts
var CACHE_POLICY_2027_EFFECTIVE_MS = Date.parse("2027-01-12T00:00:00Z");
var MIN_CACHE_TTL_MS = 3e5;
var CACHE_BUST_DROP_RATIO = 0.5;
var CACHE_BUST_MIN_INPUT_TOKENS = 8e3;
var STRICT_APEX_THINKING_RATIO_PCT = 80;
var STRICT_APEX_MAX_RESPONSE_TOKENS = 500;
var LEGACY_CACHE_WRITE_MULTIPLIER = 1;
var POLICY_2027_CACHE_WRITE_MULTIPLIER = 1.25;
var PROTO_POLLUTION_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var BASELINE_MODEL_PRICING = {
  "gemini-4-carbon": {
    modelKey: "gemini-4-carbon",
    inputUsdPer1M: 4,
    outputUsdPer1M: 20,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: false
  },
  "gemini-4-neon": {
    modelKey: "gemini-4-neon",
    inputUsdPer1M: 3,
    outputUsdPer1M: 15,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: false
  },
  "gemini-helium": {
    modelKey: "gemini-helium",
    inputUsdPer1M: 1.5,
    outputUsdPer1M: 7.5,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: false
  },
  "gemini-4-hydrogen": {
    modelKey: "gemini-4-hydrogen",
    inputUsdPer1M: 1.5,
    outputUsdPer1M: 7.5,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: false
  },
  "gemini-3.5-flash-lite": {
    modelKey: "gemini-3.5-flash-lite",
    inputUsdPer1M: 0.25,
    outputUsdPer1M: 1.5,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: true
  },
  "gemini-3.1-flash-lite": {
    modelKey: "gemini-3.1-flash-lite",
    inputUsdPer1M: 0.25,
    outputUsdPer1M: 1.5,
    cacheReadMultiplier: 0.05,
    cacheWriteMultiplier: 1,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: true
  },
  "claude-opus-5-5": {
    modelKey: "claude-opus-5-5",
    inputUsdPer1M: 15,
    outputUsdPer1M: 75,
    cacheReadMultiplier: 0.1,
    cacheWriteMultiplier: 1,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: true
  },
  "claude-sonnet-5-5": {
    modelKey: "claude-sonnet-5-5",
    inputUsdPer1M: 3,
    outputUsdPer1M: 15,
    cacheReadMultiplier: 0.1,
    cacheWriteMultiplier: 1,
    minCacheTtlMs: MIN_CACHE_TTL_MS,
    pricingEstimated: true
  }
};
function roundUsd(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value * 1e8) / 1e8;
  return Object.is(rounded, -0) ? 0 : rounded;
}
function safeNonNegative(value) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}
function isSafeOverrideKey(key) {
  return Boolean(key) && !PROTO_POLLUTION_KEYS.has(key);
}
function canonicalizePricingKey(rawModel) {
  const cleaned = rawModel.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (!cleaned) {
    return { modelKey: "gemini-helium", unknownFallback: true };
  }
  if (/\bargon\b/.test(cleaned) || /argon/.test(cleaned)) {
    return { modelKey: "gemini-4-carbon", unknownFallback: false };
  }
  if (/carbon/.test(cleaned)) {
    return { modelKey: "gemini-4-carbon", unknownFallback: false };
  }
  if (/neon/.test(cleaned)) {
    return { modelKey: "gemini-4-neon", unknownFallback: false };
  }
  if (/helium/.test(cleaned)) {
    return { modelKey: "gemini-helium", unknownFallback: false };
  }
  if (/hydrogen/.test(cleaned)) {
    return { modelKey: "gemini-4-hydrogen", unknownFallback: false };
  }
  if (/claude/.test(cleaned) || /opus/.test(cleaned) || /sonnet/.test(cleaned)) {
    if (/opus/.test(cleaned)) {
      return { modelKey: "claude-opus-5-5", unknownFallback: false };
    }
    if (/sonnet/.test(cleaned)) {
      return { modelKey: "claude-sonnet-5-5", unknownFallback: false };
    }
  }
  if (/3[.-]1/.test(cleaned) && /flash/.test(cleaned)) {
    return { modelKey: "gemini-3.1-flash-lite", unknownFallback: false };
  }
  if (/3[.-]5/.test(cleaned) && /flash/.test(cleaned)) {
    return { modelKey: "gemini-3.5-flash-lite", unknownFallback: false };
  }
  if (/flash/.test(cleaned)) {
    return { modelKey: "gemini-3.5-flash-lite", unknownFallback: false };
  }
  return { modelKey: "gemini-helium", unknownFallback: true };
}
function getSafeOverride(overrides, key) {
  if (!overrides || !isSafeOverrideKey(key) || !Object.hasOwn(overrides, key)) {
    return void 0;
  }
  const entry = overrides[key];
  return entry && typeof entry === "object" && !Array.isArray(entry) ? entry : void 0;
}
function applyPricingOverride(base, override) {
  if (!override) {
    return { ...base };
  }
  const out = { ...base };
  if (typeof override.inputUsdPer1M === "number" && Number.isFinite(override.inputUsdPer1M) && override.inputUsdPer1M >= 0) {
    out.inputUsdPer1M = override.inputUsdPer1M;
  }
  if (typeof override.outputUsdPer1M === "number" && Number.isFinite(override.outputUsdPer1M) && override.outputUsdPer1M >= 0) {
    out.outputUsdPer1M = override.outputUsdPer1M;
  }
  if (typeof override.cacheReadMultiplier === "number" && Number.isFinite(override.cacheReadMultiplier) && override.cacheReadMultiplier >= 0 && override.cacheReadMultiplier <= 10) {
    out.cacheReadMultiplier = override.cacheReadMultiplier;
  }
  if (typeof override.cacheWriteMultiplier === "number" && Number.isFinite(override.cacheWriteMultiplier) && override.cacheWriteMultiplier >= 0 && override.cacheWriteMultiplier <= 10) {
    out.cacheWriteMultiplier = override.cacheWriteMultiplier;
  }
  if (typeof override.minCacheTtlMs === "number" && Number.isFinite(override.minCacheTtlMs) && override.minCacheTtlMs >= 0 && override.minCacheTtlMs <= 864e5) {
    out.minCacheTtlMs = override.minCacheTtlMs;
  }
  if (typeof override.pricingEstimated === "boolean") {
    out.pricingEstimated = override.pricingEstimated;
  }
  return out;
}
function hasExplicitWriteMultiplierOverride(rawModel, canonicalKey, overrides) {
  const candidates = [rawModel.trim(), rawModel.trim().toLowerCase(), canonicalKey];
  for (const key of candidates) {
    const ov = getSafeOverride(overrides, key);
    if (ov && typeof ov.cacheWriteMultiplier === "number" && Number.isFinite(ov.cacheWriteMultiplier) && ov.cacheWriteMultiplier >= 0 && ov.cacheWriteMultiplier <= 10) {
      return true;
    }
  }
  return false;
}
function resolveEffectiveCachePolicy(tsMs, policyMode, preview2027CachePricing) {
  if (policyMode === "legacy") {
    return "legacy";
  }
  if (policyMode === "2027-01-12") {
    return "2027-01-12";
  }
  if (preview2027CachePricing === true) {
    return "2027-01-12";
  }
  return Number.isFinite(tsMs) && tsMs >= CACHE_POLICY_2027_EFFECTIVE_MS ? "2027-01-12" : "legacy";
}
function resolveModelPricing(rawModel, overrides) {
  const trimmed = rawModel.trim();
  const lower = trimmed.toLowerCase();
  const { modelKey, unknownFallback } = canonicalizePricingKey(trimmed);
  const baseTemplate = BASELINE_MODEL_PRICING[modelKey] ?? BASELINE_MODEL_PRICING["gemini-helium"];
  const base = {
    ...baseTemplate,
    pricingEstimated: unknownFallback ? true : baseTemplate.pricingEstimated
  };
  const canonicalOverride = getSafeOverride(overrides, modelKey);
  const lowerOverride = lower !== modelKey ? getSafeOverride(overrides, lower) : void 0;
  const exactOverride = trimmed !== modelKey && trimmed !== lower ? getSafeOverride(overrides, trimmed) : void 0;
  let resolved = applyPricingOverride(base, canonicalOverride);
  resolved = applyPricingOverride(resolved, lowerOverride);
  resolved = applyPricingOverride(resolved, exactOverride);
  return resolved;
}
function computeTurnFinOpsMetrics(input) {
  const lookupName = input.responseModel?.trim() || input.modelDisplayName?.trim() || "";
  const pricing = resolveModelPricing(lookupName, input.pricingOverrides);
  const policyMode = input.policyMode ?? "auto";
  const effectiveTsMs = input.tsMs !== null && Number.isFinite(input.tsMs) ? input.tsMs : Number.NaN;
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
  const effectiveWriteMult = explicitWriteMult ? pricing.cacheWriteMultiplier : cachePolicyApplied === "2027-01-12" ? POLICY_2027_CACHE_WRITE_MULTIPLIER : LEGACY_CACHE_WRITE_MULTIPLIER;
  const writeCostUsd = inputTokens / 1e6 * pricing.inputUsdPer1M * effectiveWriteMult;
  const readCostUsd = cacheReadTokens / 1e6 * pricing.inputUsdPer1M * pricing.cacheReadMultiplier;
  const outputCostUsd = outputTokens / 1e6 * pricing.outputUsdPer1M;
  const shadowCostUsd = writeCostUsd + readCostUsd + outputCostUsd;
  const noCacheBaselineUsd = (inputTokens + cacheReadTokens) / 1e6 * pricing.inputUsdPer1M;
  const cacheSavedUsd = noCacheBaselineUsd - (writeCostUsd + readCostUsd);
  const interTurnGapMs = input.tsMs !== null && input.prevTurnTsMs !== null && Number.isFinite(input.tsMs) && Number.isFinite(input.prevTurnTsMs) && input.tsMs >= input.prevTurnTsMs ? input.tsMs - input.prevTurnTsMs : null;
  let cacheBustKind = "none";
  if (input.prevTurnCacheReadTokens !== null && Number.isFinite(input.prevTurnCacheReadTokens) && input.prevTurnCacheReadTokens > 0 && cacheReadTokens < input.prevTurnCacheReadTokens * CACHE_BUST_DROP_RATIO && inputTokens > CACHE_BUST_MIN_INPUT_TOKENS) {
    const ttlMs = pricing.minCacheTtlMs || MIN_CACHE_TTL_MS;
    cacheBustKind = interTurnGapMs !== null && interTurnGapMs > ttlMs ? "ttl_cold_rewrite" : "prefix_mutation_bust";
  }
  const isStrictApexOverthinking = input.tier === "apex" && Number.isFinite(input.thinkingRatioPct) && input.thinkingRatioPct >= STRICT_APEX_THINKING_RATIO_PCT && responseOutputTokens <= STRICT_APEX_MAX_RESPONSE_TOKENS && outputTokens > 0;
  let estimatedHeliumSavingsUsd = 0;
  if (isStrictApexOverthinking) {
    const heliumPricing = resolveModelPricing("gemini-helium", input.pricingOverrides);
    const heliumExplicitWrite = hasExplicitWriteMultiplierOverride(
      "gemini-helium",
      heliumPricing.modelKey,
      input.pricingOverrides
    );
    const heliumWriteMult = heliumExplicitWrite ? heliumPricing.cacheWriteMultiplier : cachePolicyApplied === "2027-01-12" ? POLICY_2027_CACHE_WRITE_MULTIPLIER : LEGACY_CACHE_WRITE_MULTIPLIER;
    const heliumCostUsd = inputTokens / 1e6 * heliumPricing.inputUsdPer1M * heliumWriteMult + cacheReadTokens / 1e6 * heliumPricing.inputUsdPer1M * heliumPricing.cacheReadMultiplier + outputTokens / 1e6 * heliumPricing.outputUsdPer1M;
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
    pricingEstimated: Boolean(pricing.pricingEstimated)
  };
}
function aggregateFinOpsSummary(entries, windowLabel, cachePolicy) {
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
    if (entry.cacheBustKind === "ttl_cold_rewrite") {
      ttlColdRewriteCount += 1;
    } else if (entry.cacheBustKind === "prefix_mutation_bust") {
      prefixMutationBustCount += 1;
    }
    if (entry.isStrictApexOverthinking) {
      overthinkingTurnCount += 1;
      estimatedHeliumSavingsUsd += safeNonNegative(entry.estimatedHeliumSavingsUsd);
    }
    if (entry.orchestratorRole === "planner") {
      plannerShadowCostUsd += shadow;
    } else if (entry.orchestratorRole === "executor") {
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
    hasEstimatedPricing
  };
}

// src/core/orchestrator-detector.ts
var ORCHESTRATOR_MODEL_ENUMS = /* @__PURE__ */ new Set([
  "MODEL_PLACEHOLDER_M537",
  // Orchestrator (Neon)
  "MODEL_PLACEHOLDER_M667",
  // Orchestrator (Carbon)
  "MODEL_PLACEHOLDER_M669",
  // Orchestrator (Plan-Execute)
  "MODEL_PLACEHOLDER_M681"
  // Orchestrator (Argon, legacy)
]);
var PLAN_REVIEW_RE = /\[plan review due\]/i;
var EFFORT_RANK = {
  xhigh: 4,
  high: 3,
  medium: 2,
  low: 1,
  minimal: 0,
  flash: 0,
  auto: 0,
  unknown: 0
};
var TIER_RANK = {
  apex: 3,
  orchestrator: 2,
  workhorse: 2,
  fast: 1,
  alert: 0
};
function isOrchestratorRequestedModel(rawOrLabel) {
  if (!rawOrLabel || typeof rawOrLabel !== "string") {
    return false;
  }
  const trimmed = rawOrLabel.trim();
  if (!trimmed) {
    return false;
  }
  return ORCHESTRATOR_MODEL_ENUMS.has(trimmed) || ORCHESTRATOR_MODEL_ENUMS.has(trimmed.toUpperCase()) || /orchestrator/i.test(trimmed);
}
function stepContainsPlanReviewHint(step) {
  if (typeof step.metadata?.toolCall?.argumentsJson === "string") {
    if (PLAN_REVIEW_RE.test(step.metadata.toolCall.argumentsJson)) {
      return true;
    }
  }
  if (typeof step.type === "string" && PLAN_REVIEW_RE.test(step.type)) {
    return true;
  }
  const record = step;
  for (const field of ["text", "content", "summary", "message", "prompt", "userInput", "plannerResponse"]) {
    const val = record[field];
    if (typeof val === "string" && PLAN_REVIEW_RE.test(val)) {
      return true;
    }
  }
  return false;
}
function extractTurnStepSignals(steps, stepIndices) {
  if (!Array.isArray(steps) || steps.length === 0 || !Array.isArray(stepIndices) || stepIndices.length === 0) {
    return { toolNames: [], hasPlanReviewHint: false };
  }
  const seenTools = /* @__PURE__ */ new Set();
  const toolNames = [];
  let hasPlanReviewHint = false;
  for (const rawIdx of stepIndices) {
    if (typeof rawIdx !== "number" || !Number.isFinite(rawIdx)) {
      continue;
    }
    const idx = Math.trunc(rawIdx);
    if (idx < 0 || idx >= steps.length) {
      continue;
    }
    const step = steps[idx];
    if (!step || typeof step !== "object") {
      continue;
    }
    const toolName = step.metadata?.toolCall?.name;
    if (typeof toolName === "string") {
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
function getModelFamilyWeight(turn) {
  const normalized = `${turn.servedDisplayName} ${turn.responseModel}`.toLowerCase().replace(/[\s._-]+/g, " ");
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
function getTurnModelKey(turn) {
  const label = turn.servedDisplayName?.trim() || "";
  const resp = turn.responseModel?.trim() || "";
  return (label || resp || "unknown").toLowerCase();
}
function getTurnModelDisplay(turn) {
  const label = turn.servedDisplayName?.trim() || "";
  const resp = turn.responseModel?.trim() || "";
  return label || resp || null;
}
function normalizeToolNames(names) {
  if (!Array.isArray(names) || names.length === 0) {
    return [];
  }
  const out = [];
  for (const name of names) {
    if (typeof name === "string") {
      const normalized = name.trim().toLowerCase();
      if (normalized) {
        out.push(normalized);
      }
    }
  }
  return out;
}
function compareRankDesc(a, b) {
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
function safeNonNegative2(value) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}
function makeEmptySplitSummary() {
  return {
    isOrchestratorSession: false,
    activeRole: "standalone",
    plannerModel: null,
    executorModel: null,
    plannerTurns: 0,
    executorTurns: 0,
    plannerMs: 0,
    executorMs: 0,
    plannerTokens: 0,
    executorTokens: 0,
    handoffCount: 0,
    reviewCount: 0
  };
}
function detectSingleCascadeGroup(turns) {
  let isOrchestratorSession = false;
  const modelRanks = /* @__PURE__ */ new Map();
  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i];
    const prevSteps = normalizeToolNames(turn.prevTurnStepNames);
    const currSteps = normalizeToolNames(turn.currTurnStepNames);
    const hasHint = typeof turn.currTurnTextHint === "string" && PLAN_REVIEW_RE.test(turn.currTurnTextHint);
    if (isOrchestratorRequestedModel(turn.requestedRaw) || isOrchestratorRequestedModel(turn.requestedDisplayName) || prevSteps.includes("exit_plan_mode") || prevSteps.includes("enter_plan_mode") || currSteps.includes("exit_plan_mode") || currSteps.includes("enter_plan_mode") || hasHint) {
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
        lastIndex: i
      });
    }
  }
  const rankedModels = Array.from(modelRanks.values()).sort(compareRankDesc);
  const hasDualModelPair = isOrchestratorSession && rankedModels.length >= 2;
  const highestModelKey = hasDualModelPair ? rankedModels[0].key : null;
  const assignedRoles = new Array(turns.length);
  const assignedTransitions = new Array(turns.length);
  let prevRole = null;
  let prevModelKey = null;
  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i];
    const prevTurn = i > 0 ? turns[i - 1] : null;
    const prevSteps = normalizeToolNames(turn.prevTurnStepNames ?? prevTurn?.currTurnStepNames);
    const currSteps = normalizeToolNames(turn.currTurnStepNames);
    const hasEnterPlan = currSteps.includes("enter_plan_mode");
    const hasPlanReviewHint = typeof turn.currTurnTextHint === "string" && PLAN_REVIEW_RE.test(turn.currTurnTextHint);
    const hasExitPlanPrev = prevSteps.includes("exit_plan_mode");
    const hasExitPlanCurr = currSteps.includes("exit_plan_mode");
    const isDowngradeOrRetry = turn.retryCount > 0 || turn.routingStatus === "retrying" || turn.routingStatus === "mismatch_or_fallback";
    const currModelKey = getTurnModelKey(turn);
    const modelSwitched = prevModelKey !== null && currModelKey !== prevModelKey;
    let role;
    let transitionKind;
    if (hasEnterPlan || hasPlanReviewHint) {
      role = "planner";
      transitionKind = isDowngradeOrRetry ? "fallback_downgrade" : "orchestrator_review";
    } else if (hasExitPlanPrev) {
      role = "executor";
      transitionKind = isDowngradeOrRetry ? "fallback_downgrade" : "orchestrator_handoff";
    } else if (isOrchestratorSession) {
      if (hasDualModelPair) {
        role = currModelKey === highestModelKey ? "planner" : "executor";
      } else if (hasExitPlanCurr) {
        role = "planner";
      } else {
        role = "standalone";
      }
      if (isDowngradeOrRetry) {
        transitionKind = "fallback_downgrade";
      } else if (prevRole === "planner" && role === "executor") {
        transitionKind = "orchestrator_handoff";
      } else if (prevRole === "executor" && role === "planner") {
        transitionKind = "orchestrator_review";
      } else if (role === "standalone" && modelSwitched) {
        transitionKind = "manual_or_auto_switch";
      } else {
        transitionKind = "none";
      }
    } else {
      role = "standalone";
      if (isDowngradeOrRetry) {
        transitionKind = "fallback_downgrade";
      } else if (modelSwitched) {
        transitionKind = "manual_or_auto_switch";
      } else {
        transitionKind = "none";
      }
    }
    assignedRoles[i] = role;
    assignedTransitions[i] = transitionKind;
    prevRole = role;
    prevModelKey = currModelKey;
  }
  let plannerModelLabel = null;
  let executorModelLabel = null;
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
        if (assignedRoles[i] === "planner") {
          plannerModelLabel = getTurnModelDisplay(turns[i]);
          if (plannerModelLabel) break;
        }
      }
    }
    if (!executorModelLabel) {
      for (let i = turns.length - 1; i >= 0; i -= 1) {
        if (assignedRoles[i] === "executor") {
          executorModelLabel = getTurnModelDisplay(turns[i]);
          if (executorModelLabel) break;
        }
      }
    }
  }
  const out = new Array(turns.length);
  for (let i = 0; i < turns.length; i += 1) {
    out[i] = {
      isOrchestratorSession,
      meta: {
        orchestratorRole: assignedRoles[i],
        transitionKind: assignedTransitions[i],
        plannerModelLabel,
        executorModelLabel
      }
    };
  }
  return out;
}
function detectOrchestratorSessionTurns(chronologicalTurns) {
  if (!Array.isArray(chronologicalTurns) || chronologicalTurns.length === 0) {
    return {
      perTurn: [],
      splitSummary: makeEmptySplitSummary()
    };
  }
  const indicesByCascade = /* @__PURE__ */ new Map();
  for (let i = 0; i < chronologicalTurns.length; i += 1) {
    const cid = chronologicalTurns[i].cascadeId;
    const list = indicesByCascade.get(cid);
    if (list) {
      list.push(i);
    } else {
      indicesByCascade.set(cid, [i]);
    }
  }
  const perTurn = new Array(chronologicalTurns.length);
  for (const indices of indicesByCascade.values()) {
    const groupTurns = indices.map((idx) => chronologicalTurns[idx]);
    const groupResults = detectSingleCascadeGroup(groupTurns);
    for (let j = 0; j < indices.length; j += 1) {
      perTurn[indices[j]] = groupResults[j];
    }
  }
  let isOrchestratorSession = false;
  let plannerModel = null;
  let executorModel = null;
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
    if (attr.meta.orchestratorRole === "planner") {
      plannerTurns += 1;
      plannerMs += safeNonNegative2(turn.totalMs);
      plannerTokens += safeNonNegative2(turn.totalTokens);
    } else if (attr.meta.orchestratorRole === "executor") {
      executorTurns += 1;
      executorMs += safeNonNegative2(turn.totalMs);
      executorTokens += safeNonNegative2(turn.totalTokens);
    }
    if (attr.meta.transitionKind === "orchestrator_handoff") {
      handoffCount += 1;
    } else if (attr.meta.transitionKind === "orchestrator_review") {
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
      reviewCount
    }
  };
}

// src/core/model-catalog.ts
var ARGON_DEPRECATION_INFO = {
  deprecated: true,
  sunsetDate: "2026-12-15",
  redirectTo: "gemini-4-carbon",
  note: "Deprecated 2026-12-15; legacy API calls redirect to gemini-4-carbon and bill at Carbon ($4.00/$20.00 per 1M tokens)."
};
function resolveModelDeprecationInfo(combinedRaw) {
  if (/\bargon\b/i.test(combinedRaw)) {
    return { ...ARGON_DEPRECATION_INFO };
  }
  return void 0;
}
var BUILTIN_ALIASES = {
  MODEL_PLACEHOLDER_M532: {
    modelEnum: "MODEL_PLACEHOLDER_M532",
    modelId: "gemini-4-neon-high",
    label: "Gemini Neon (High)",
    family: "gemini",
    effortTier: "high",
    tier: "apex",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M533: {
    modelEnum: "MODEL_PLACEHOLDER_M533",
    modelId: "gemini-4-neon-medium",
    label: "Gemini Neon (Medium)",
    family: "gemini",
    effortTier: "medium",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M534: {
    modelEnum: "MODEL_PLACEHOLDER_M534",
    modelId: "gemini-4-neon-low",
    label: "Gemini Neon (Low)",
    family: "gemini",
    effortTier: "low",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M535: {
    modelEnum: "MODEL_PLACEHOLDER_M535",
    modelId: "gemini-4-neon-xhigh",
    label: "Gemini Neon (XHigh)",
    family: "gemini",
    effortTier: "xhigh",
    tier: "apex",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M537: {
    modelEnum: "MODEL_PLACEHOLDER_M537",
    modelId: "gemini-pro-orchestrator-neon",
    label: "Orchestrator (Neon)",
    family: "auto",
    effortTier: "auto",
    tier: "orchestrator",
    isOrchestrator: true
  },
  MODEL_PLACEHOLDER_M556: {
    modelEnum: "MODEL_PLACEHOLDER_M556",
    modelId: "gemini-helium-high",
    label: "Gemini Helium (High)",
    family: "gemini",
    effortTier: "high",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M557: {
    modelEnum: "MODEL_PLACEHOLDER_M557",
    modelId: "gemini-helium-medium",
    label: "Gemini Helium (Medium)",
    family: "gemini",
    effortTier: "medium",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M558: {
    modelEnum: "MODEL_PLACEHOLDER_M558",
    modelId: "gemini-helium-low",
    label: "Gemini Helium (Low)",
    family: "gemini",
    effortTier: "low",
    tier: "fast",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M559: {
    modelEnum: "MODEL_PLACEHOLDER_M559",
    modelId: "gemini-helium-xhigh",
    label: "Gemini Helium (XHigh)",
    family: "gemini",
    effortTier: "xhigh",
    tier: "apex",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M525: {
    modelEnum: "MODEL_PLACEHOLDER_M525",
    modelId: "gemini-4-hydrogen-high",
    label: "Gemini Hydrogen (High)",
    family: "gemini",
    effortTier: "high",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M526: {
    modelEnum: "MODEL_PLACEHOLDER_M526",
    modelId: "gemini-4-hydrogen-medium",
    label: "Gemini Hydrogen (Medium)",
    family: "gemini",
    effortTier: "medium",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M527: {
    modelEnum: "MODEL_PLACEHOLDER_M527",
    modelId: "gemini-4-hydrogen-low",
    label: "Gemini Hydrogen (Low)",
    family: "gemini",
    effortTier: "low",
    tier: "fast",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M528: {
    modelEnum: "MODEL_PLACEHOLDER_M528",
    modelId: "gemini-4-hydrogen-xhigh",
    label: "Gemini Hydrogen (XHigh)",
    family: "gemini",
    effortTier: "xhigh",
    tier: "apex",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M427: {
    modelEnum: "MODEL_PLACEHOLDER_M427",
    modelId: "gemini-4-carbon-high",
    label: "Gemini 4 Carbon (High)",
    family: "gemini",
    effortTier: "high",
    tier: "apex",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M437: {
    modelEnum: "MODEL_PLACEHOLDER_M437",
    modelId: "gemini-4-carbon-medium",
    label: "Gemini Carbon (Medium)",
    family: "gemini",
    effortTier: "medium",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M438: {
    modelEnum: "MODEL_PLACEHOLDER_M438",
    modelId: "gemini-4-carbon-low",
    label: "Gemini Carbon (Low)",
    family: "gemini",
    effortTier: "low",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M400: {
    modelEnum: "MODEL_PLACEHOLDER_M400",
    modelId: "claude-opus-5-5-low",
    label: "Claude Opus 5.5 (Low)",
    family: "claude",
    effortTier: "low",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M401: {
    modelEnum: "MODEL_PLACEHOLDER_M401",
    modelId: "claude-opus-5-5-medium",
    label: "Claude Opus 5.5 (Medium)",
    family: "claude",
    effortTier: "medium",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M402: {
    modelEnum: "MODEL_PLACEHOLDER_M402",
    modelId: "claude-opus-5-5-high",
    label: "Claude Opus 5.5 (High)",
    family: "claude",
    effortTier: "high",
    tier: "apex",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M403: {
    modelEnum: "MODEL_PLACEHOLDER_M403",
    modelId: "claude-sonnet-5-5-low",
    label: "Claude Sonnet 5.5 (Low)",
    family: "claude",
    effortTier: "low",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M404: {
    modelEnum: "MODEL_PLACEHOLDER_M404",
    modelId: "claude-sonnet-5-5-medium",
    label: "Claude Sonnet 5.5 (Medium)",
    family: "claude",
    effortTier: "medium",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M405: {
    modelEnum: "MODEL_PLACEHOLDER_M405",
    modelId: "claude-sonnet-5-5-high",
    label: "Claude Sonnet 5.5 (High)",
    family: "claude",
    effortTier: "high",
    tier: "workhorse",
    isOrchestrator: false
  },
  MODEL_PLACEHOLDER_M418: {
    modelEnum: "MODEL_PLACEHOLDER_M418",
    modelId: "gemini-4-argon-medium",
    label: "Gemini 4 Argon (Medium)",
    family: "gemini",
    effortTier: "medium",
    tier: "apex",
    isOrchestrator: false,
    deprecationInfo: { ...ARGON_DEPRECATION_INFO }
  },
  MODEL_PLACEHOLDER_M667: {
    modelEnum: "MODEL_PLACEHOLDER_M667",
    modelId: "gemini-pro-orchestrator",
    label: "Orchestrator (Carbon)",
    family: "auto",
    effortTier: "auto",
    tier: "orchestrator",
    isOrchestrator: true
  },
  MODEL_PLACEHOLDER_M669: {
    modelEnum: "MODEL_PLACEHOLDER_M669",
    modelId: "gemini-plan-execute-orchestrator",
    label: "Orchestrator (Plan-Execute)",
    family: "auto",
    effortTier: "auto",
    tier: "orchestrator",
    isOrchestrator: true
  },
  MODEL_PLACEHOLDER_M681: {
    modelEnum: "MODEL_PLACEHOLDER_M681",
    modelId: "gemini-argon-orchestrator",
    label: "Orchestrator (Argon)",
    family: "auto",
    effortTier: "auto",
    tier: "orchestrator",
    isOrchestrator: true,
    deprecationInfo: { ...ARGON_DEPRECATION_INFO }
  },
  MODEL_PLACEHOLDER_M322: {
    modelEnum: "MODEL_PLACEHOLDER_M322",
    modelId: "gemini-flash",
    label: "Gemini Flash",
    family: "gemini",
    effortTier: "flash",
    tier: "fast",
    isOrchestrator: false
  },
  inherit: {
    modelEnum: "inherit",
    modelId: "inherit",
    label: "Inherit Parent",
    family: "auto",
    effortTier: "auto",
    tier: "orchestrator",
    isOrchestrator: true
  },
  auto: {
    modelEnum: "auto",
    modelId: "auto",
    label: "Auto",
    family: "auto",
    effortTier: "auto",
    tier: "orchestrator",
    isOrchestrator: true
  },
  pro: {
    modelEnum: "pro",
    modelId: "gemini-pro",
    label: "Gemini Pro (Auto)",
    family: "gemini",
    effortTier: "auto",
    tier: "workhorse",
    isOrchestrator: false
  },
  flash: {
    modelEnum: "flash",
    modelId: "gemini-flash",
    label: "Gemini Flash",
    family: "gemini",
    effortTier: "flash",
    tier: "fast",
    isOrchestrator: false
  },
  flash_lite: {
    modelEnum: "flash_lite",
    modelId: "gemini-flash-lite",
    label: "Gemini Flash Lite",
    family: "gemini",
    effortTier: "flash",
    tier: "fast",
    isOrchestrator: false
  }
};
function normalizeModelFamily(raw) {
  if (/orchestrator|\bauto\b/i.test(raw)) {
    return "auto";
  }
  if (/gemini/i.test(raw)) {
    return "gemini";
  }
  if (/claude|opus|sonnet|haiku/i.test(raw)) {
    return "claude";
  }
  if (/gpt|\bo[134](?:-|\b)/i.test(raw)) {
    return "openai";
  }
  return "unknown";
}
function normalizeEffortTier(raw) {
  if (/\b(?:xhigh|extra)\b|\((?:xhigh|extra)\)|_(?:xhigh|extra)\b/i.test(raw)) {
    return "xhigh";
  }
  if (/\bhigh\b|\(high\)|_high\b/i.test(raw)) {
    return "high";
  }
  if (/\bmed(?:ium)?\b|\(medium\)|\(med\)|_med(?:ium)?\b/i.test(raw)) {
    return "medium";
  }
  if (/\bminimal\b|\(minimal\)|_minimal\b/i.test(raw)) {
    return "minimal";
  }
  if (/\blow\b|\(low\)|_low\b/i.test(raw)) {
    return "low";
  }
  if (/flash/i.test(raw)) {
    return "flash";
  }
  if (/orchestrator|\bauto\b/i.test(raw)) {
    return "auto";
  }
  return "unknown";
}
function classifyModelTier(family, effortTier, isOrchestrator, label = "", modelId = "") {
  if (isOrchestrator || family === "auto" || effortTier === "auto") {
    return "orchestrator";
  }
  const combined = `${label} ${modelId}`;
  if (effortTier === "xhigh" || effortTier === "high" && /\b(neon|carbon|opus)\b/i.test(combined) || /\bargon\b/i.test(combined) && effortTier !== "low" && effortTier !== "minimal") {
    return "apex";
  }
  if (effortTier === "minimal" || effortTier === "flash" || /\b(flash|flash[-_]lite|haiku)\b/i.test(combined) || /\b(helium|hydrogen)\b/i.test(combined) && effortTier === "low" || family === "gemini" && /\bargon\b/i.test(combined) && effortTier === "low") {
    return "fast";
  }
  return "workhorse";
}
function parseClientModelConfig(raw) {
  const modelEnum = (raw.modelOrAlias?.model || raw.modelOrAlias?.alias || raw.modelId || raw.label || "").trim();
  if (!modelEnum) {
    return null;
  }
  const label = (raw.label ?? raw.modelId ?? modelEnum).trim();
  const modelId = (raw.modelId ?? modelEnum).trim();
  const combined = `${label} ${modelId} ${modelEnum}`;
  const family = normalizeModelFamily(combined);
  const effortTier = normalizeEffortTier(combined);
  const isOrchestrator = family === "auto" || /orchestrator/i.test(label) || /orchestrator/i.test(modelId);
  const tier = classifyModelTier(family, effortTier, isOrchestrator, label, modelId);
  const entry = {
    modelEnum,
    modelId,
    label,
    family,
    effortTier,
    tier,
    isOrchestrator
  };
  const deprecationInfo = resolveModelDeprecationInfo(combined);
  if (deprecationInfo) {
    entry.deprecationInfo = deprecationInfo;
  }
  if (raw.tagTitle) {
    entry.tagTitle = raw.tagTitle;
  }
  if (raw.quotaInfo && typeof raw.quotaInfo.remainingFraction === "number") {
    entry.quotaInfo = {
      remainingFraction: Math.min(1, Math.max(0, raw.quotaInfo.remainingFraction)),
      resetTime: raw.quotaInfo.resetTime ?? null
    };
  }
  return entry;
}
function buildModelCatalog(data) {
  const defaultModelEnum = data?.defaultOverrideModelConfig?.modelOrAlias?.model ?? data?.defaultOverrideModelConfig?.modelOrAlias?.alias ?? null;
  const modelsByEnum = {};
  const modelsById = {};
  for (const cfg of data?.clientModelConfigs ?? []) {
    const parsed = parseClientModelConfig(cfg);
    if (!parsed) {
      continue;
    }
    modelsByEnum[parsed.modelEnum] = parsed;
    if (parsed.modelId) {
      modelsById[parsed.modelId] = parsed;
    }
  }
  if (data?.defaultOverrideModelConfig) {
    const defParsed = parseClientModelConfig(data.defaultOverrideModelConfig);
    if (defParsed) {
      if (!modelsByEnum[defParsed.modelEnum]) {
        const aliasFallback = BUILTIN_ALIASES[defParsed.modelEnum];
        const chosen = defParsed.label === defParsed.modelEnum && aliasFallback ? aliasFallback : defParsed;
        modelsByEnum[chosen.modelEnum] = chosen;
        if (chosen.modelId && !modelsById[chosen.modelId]) {
          modelsById[chosen.modelId] = chosen;
        }
      }
    }
  }
  return {
    defaultModelEnum,
    modelsByEnum,
    modelsById
  };
}
function decodeModelDescriptor(raw, catalog) {
  if (!raw || typeof raw !== "string") {
    return null;
  }
  const key = raw.trim();
  if (!key) {
    return null;
  }
  if (catalog.modelsByEnum[key]) {
    return catalog.modelsByEnum[key];
  }
  if (catalog.modelsById[key]) {
    return catalog.modelsById[key];
  }
  const lower = key.toLowerCase();
  for (const entry2 of Object.values(catalog.modelsByEnum)) {
    if (entry2.modelEnum.toLowerCase() === lower || entry2.modelId.toLowerCase() === lower || entry2.label.toLowerCase() === lower) {
      return entry2;
    }
  }
  for (const [aliasKey, aliasEntry] of Object.entries(BUILTIN_ALIASES)) {
    if (aliasKey.toLowerCase() === lower || aliasEntry.modelId.toLowerCase() === lower || aliasEntry.label.toLowerCase() === lower) {
      return aliasEntry.deprecationInfo ? { ...aliasEntry, deprecationInfo: { ...aliasEntry.deprecationInfo } } : aliasEntry;
    }
  }
  if (/^MODEL_PLACEHOLDER_/i.test(key)) {
    return null;
  }
  const family = normalizeModelFamily(key);
  const effortTier = normalizeEffortTier(key);
  const isOrchestrator = family === "auto" || /orchestrator|\bauto\b/i.test(key);
  const tier = classifyModelTier(family, effortTier, isOrchestrator, key, key);
  const deprecationInfo = resolveModelDeprecationInfo(key);
  const entry = {
    modelEnum: key,
    modelId: key,
    label: key,
    family,
    effortTier,
    tier,
    isOrchestrator
  };
  if (deprecationInfo) {
    entry.deprecationInfo = deprecationInfo;
  }
  return entry;
}
function computeContextWindow(meta, thresholds) {
  const estimatedTokensUsed = toIntToken(meta?.estimatedTokensUsed);
  const maxContextTokens = toIntToken(meta?.maxContextTokens);
  const warnPct = thresholds?.warnPct ?? 70;
  const criticalPct = thresholds?.criticalPct ?? 85;
  const pct = maxContextTokens > 0 ? Math.min(100, Math.max(0, estimatedTokensUsed / maxContextTokens * 100)) : 0;
  let level = "normal";
  if (pct > criticalPct) {
    level = "critical_85";
  } else if (pct > warnPct) {
    level = "warn_70";
  }
  return {
    estimatedTokensUsed,
    maxContextTokens,
    pct,
    level
  };
}
var TIER_WEIGHT = {
  alert: 0,
  fast: 1,
  workhorse: 2,
  orchestrator: 2,
  apex: 3
};
var EFFORT_WEIGHT = {
  flash: 0,
  minimal: 0,
  low: 1,
  medium: 2,
  auto: 2,
  unknown: 2,
  high: 3,
  xhigh: 4
};
function canonicalBaseModel(raw) {
  return raw.trim().toLowerCase().replace(/\((xhigh|high|medium|med|low|minimal|extra)\)/gi, "").replace(/[\s._]+/g, "-").replace(/^gemini-4-(neon|carbon|helium|hydrogen|argon)(?=-|$)/i, "gemini-$1").replace(/-(xhigh|high|medium|med|low|minimal|extra)$/i, "").replace(/-+/g, "-").replace(/^-|-$/g, "");
}
function reconcileRequestedVsServed(params) {
  const chatModel = params.latestGenMeta?.chatModel;
  const customModelEnum = chatModel?.customMetadata?.model_enum?.trim() || null;
  const explicitRequested = params.requestedModelRaw?.trim() || null;
  const effectiveRequestedRaw = explicitRequested ?? customModelEnum ?? params.catalog.defaultModelEnum ?? "";
  const decodedReq = decodeModelDescriptor(effectiveRequestedRaw, params.catalog);
  const inferredSource = params.requestedSource ?? (explicitRequested ? "explicit" : customModelEnum ? "user" : params.catalog.defaultModelEnum ? decodedReq?.isOrchestrator ? "orchestrator" : "user" : "unknown");
  const requestedModel = {
    raw: effectiveRequestedRaw || "unknown",
    displayName: decodedReq?.label ?? (effectiveRequestedRaw || "Unknown"),
    modelId: decodedReq?.modelId ?? (effectiveRequestedRaw || "unknown"),
    source: inferredSource
  };
  const retryCount = computeRetryCount(chatModel?.retryInfos);
  const servedRawResponse = chatModel?.responseModel?.trim() || "";
  const servedRawDisplay = chatModel?.modelDisplayName?.trim() || "";
  const servedRawModel = chatModel?.model?.trim() || "";
  const hasServedResponse = Boolean(servedRawResponse || servedRawDisplay || servedRawModel);
  let servedModel;
  if (hasServedResponse) {
    const decodedByEnum = decodeModelDescriptor(servedRawModel, params.catalog);
    const decodedByDisplay = decodeModelDescriptor(servedRawDisplay, params.catalog);
    const decodedByResp = decodeModelDescriptor(servedRawResponse, params.catalog);
    const bestDecoded = decodedByEnum ?? decodedByDisplay ?? decodedByResp;
    const displayName = servedRawDisplay || bestDecoded?.label || servedRawResponse || servedRawModel || "Unknown";
    const responseModel = servedRawResponse || bestDecoded?.modelId || servedRawModel || "unknown";
    const modelEnum = servedRawModel || bestDecoded?.modelEnum || responseModel || "unknown";
    const combined = `${displayName} ${responseModel} ${modelEnum}`;
    const family = normalizeModelFamily(combined) !== "unknown" ? normalizeModelFamily(combined) : bestDecoded?.family ?? "unknown";
    const effortTier = normalizeEffortTier(combined) !== "unknown" ? normalizeEffortTier(combined) : bestDecoded?.effortTier ?? "unknown";
    const isOrchestrator = family === "auto" || /orchestrator/i.test(displayName) || (bestDecoded?.isOrchestrator ?? false);
    const tier = classifyModelTier(family, effortTier, isOrchestrator, displayName, responseModel);
    servedModel = {
      responseModel,
      displayName,
      modelEnum,
      family,
      effortTier,
      tier
    };
  } else if (params.provisionalServedModelRaw?.trim()) {
    const provRaw = params.provisionalServedModelRaw.trim();
    const provDecoded = decodeModelDescriptor(provRaw, params.catalog);
    servedModel = {
      responseModel: provDecoded?.modelId ?? provRaw,
      displayName: provDecoded?.label ?? provRaw,
      modelEnum: provDecoded?.modelEnum ?? provRaw,
      family: provDecoded?.family ?? "unknown",
      effortTier: provDecoded?.effortTier ?? "unknown",
      tier: provDecoded?.tier ?? "workhorse"
    };
  } else {
    servedModel = {
      responseModel: "",
      displayName: decodedReq?.label ? `${decodedReq.label} (pending)` : "Pending",
      modelEnum: requestedModel.raw,
      family: decodedReq?.family ?? "unknown",
      effortTier: decodedReq?.effortTier ?? "unknown",
      tier: decodedReq?.tier ?? "workhorse"
    };
  }
  let routingStatus;
  if (retryCount > 0) {
    routingStatus = "retrying";
  } else if (!hasServedResponse) {
    routingStatus = "unknown";
  } else {
    const reqLower = requestedModel.raw.toLowerCase();
    const isOrchestratorReq = decodedReq?.isOrchestrator === true || isOrchestratorRequestedModel(requestedModel.raw) || isOrchestratorRequestedModel(requestedModel.displayName) || params.requestedSource === "orchestrator" && isOrchestratorRequestedModel(customModelEnum);
    const isDynamicAlias = requestedModel.raw === "unknown" || isOrchestratorReq || reqLower === "auto" || reqLower === "inherit" || reqLower === "pro";
    if (isDynamicAlias) {
      routingStatus = isOrchestratorReq && servedModel.modelEnum.toLowerCase() === reqLower && reqLower !== "auto" && reqLower !== "inherit" ? "matched" : "routed";
    } else if (!decodedReq && /^MODEL_PLACEHOLDER_/i.test(requestedModel.raw)) {
      routingStatus = servedModel.modelEnum.toLowerCase() === reqLower || chatModel?.model?.trim()?.toLowerCase() === reqLower ? "matched" : "routed";
    } else if (reqLower === "flash" || reqLower === "flash_lite" || reqLower === "model_placeholder_m322" && decodedReq?.tier === "fast") {
      routingStatus = servedModel.tier === "fast" ? "matched" : "mismatch_or_fallback";
    } else {
      const reqCanonical = canonicalBaseModel(decodedReq?.modelId || requestedModel.displayName);
      const servedCanonical = canonicalBaseModel(
        servedModel.responseModel || servedModel.displayName
      );
      const baseMismatch = Boolean(reqCanonical) && Boolean(servedCanonical) && reqCanonical !== servedCanonical;
      const reqTier = decodedReq?.tier ?? "workhorse";
      const tierDowngraded = (servedModel.effortTier !== "unknown" || servedModel.tier === "fast") && TIER_WEIGHT[servedModel.tier] < TIER_WEIGHT[reqTier];
      const reqEffort = decodedReq?.effortTier ?? "unknown";
      const effortDowngraded = reqEffort !== "unknown" && servedModel.effortTier !== "unknown" && EFFORT_WEIGHT[servedModel.effortTier] < EFFORT_WEIGHT[reqEffort];
      routingStatus = baseMismatch || tierDowngraded || effortDowngraded ? "mismatch_or_fallback" : "matched";
    }
  }
  return {
    requestedModel,
    servedModel,
    routingStatus,
    retryCount
  };
}

// src/core/topology-builder.ts
var import_node_fs2 = require("node:fs");
var import_node_path2 = __toESM(require("node:path"), 1);

// src/core/state-machine.ts
var ERROR_REASON_RE = /RESOURCE_EXHAUSTED|429|QUOTA|ERROR|FAILED/i;
var STEP_ERROR_RE = /ERROR|FAILED/i;
var STEP_WAITING_RE = /WAITING|APPROVAL|PENDING_CONFIRM/i;
var PRE_FLIGHT_GRACE_MS = 1500;
var APPROVAL_WAIT_MS = 3e3;
function parseValidMs(iso) {
  if (!iso || typeof iso !== "string") {
    return null;
  }
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}
function extractToolSummary(toolCall) {
  const rawArgs = toolCall?.argumentsJson;
  if (!rawArgs || typeof rawArgs !== "string") {
    return void 0;
  }
  const trimmed = rawArgs.trim();
  if (!trimmed) {
    return void 0;
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = Object.fromEntries(Object.entries(parsed));
      for (const key of [
        "ToolSummary",
        "Description",
        "CommandLine",
        "TargetFile",
        "AbsolutePath",
        "Path",
        "SearchPath",
        "Query",
        "query",
        "Role",
        "TaskName",
        "Url",
        "url"
      ]) {
        const val = record[key];
        if (typeof val === "string" && val.trim()) {
          return val.trim().slice(0, 80);
        }
      }
    }
  } catch {
    const match = /"(?:CommandLine|TargetFile|Description|query|Query|Role)"\s*:\s*"([^"]{1,80})"/i.exec(
      trimmed
    );
    if (match?.[1]) {
      return match[1].trim().slice(0, 80);
    }
  }
  return void 0;
}
function isApprovalSignaled(step, hook) {
  if (step?.status && STEP_WAITING_RE.test(step.status)) {
    return true;
  }
  const rawArgs = step?.metadata?.toolCall?.argumentsJson;
  if (typeof rawArgs === "string" && rawArgs.trim()) {
    try {
      const parsed = JSON.parse(rawArgs);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const rec = Object.fromEntries(Object.entries(parsed));
        if (rec.SafeToAutoRun === false || rec.safeToAutoRun === false || rec.ask === true || rec.force_ask === true || rec.approvalRequired === true || rec.waitForApproval === true) {
          return true;
        }
      }
    } catch {
      if (/"(?:SafeToAutoRun|safeToAutoRun)"\s*:\s*false|"(?:ask|force_ask|approvalRequired)"\s*:\s*true/i.test(rawArgs)) {
        return true;
      }
    }
  }
  const hookSignals = `${hook?.toolSummary ?? ""} ${hook?.stopReason ?? ""}`;
  return /\b(?:ask|force_ask|approval_required|awaiting_approval)\b/i.test(hookSignals);
}
function inferSwarmFallbackPhase(member) {
  if (!member) {
    return null;
  }
  if (member.killed || member.desired_state === "killed" || member.desired_state === "stopped") {
    return "IDLE";
  }
  const raw = `${member.phase ?? ""} ${member.desired_state ?? ""}`.toLowerCase();
  if (!raw.trim()) {
    return null;
  }
  if (/error|quota|fail/.test(raw)) return "ERROR_OR_QUOTA";
  if (/block|approv|wait/.test(raw)) return "BLOCKED_APPROVAL";
  if (/stream/.test(raw)) return "STREAMING";
  if (/think/.test(raw)) return "THINKING";
  if (/tool/.test(raw)) return "TOOL_RUNNING";
  if (/run|active|start|busy/.test(raw)) return "PRE_FLIGHT";
  if (/idle|done|complete|sleep/.test(raw)) return "IDLE";
  return null;
}
function computeProvisionalTokPerSec(latestGenMeta, stepCount) {
  const chatModel = latestGenMeta?.chatModel;
  if (!chatModel) {
    return null;
  }
  const indices = latestGenMeta.stepIndices ?? [];
  if (indices.length > 0 && stepCount > 0) {
    const maxIdx = Math.max(...indices);
    if (maxIdx < Math.max(0, stepCount - 4)) {
      return null;
    }
  }
  const streamMs = parseDurationMs(chatModel.streamingDuration);
  if (streamMs <= 0) {
    return null;
  }
  const responseOut = toIntToken(chatModel.usage?.responseOutputTokens);
  const totalOut = toIntToken(chatModel.usage?.outputTokens);
  const tokens = responseOut > 0 ? responseOut : totalOut;
  if (tokens <= 0) {
    return null;
  }
  return Math.round(tokens / (streamMs / 1e3) * 10) / 10;
}
function isActiveLifecyclePhase(phase) {
  return phase === "PRE_FLIGHT" || phase === "THINKING" || phase === "STREAMING" || phase === "TOOL_RUNNING" || phase === "BLOCKED_APPROVAL";
}
function deriveCascadePhase(input) {
  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const steps = input.tailSteps ?? [];
  const latestStep = steps.length > 0 ? steps[steps.length - 1] : void 0;
  const cascadeHooks = (input.recentHookEvents ?? []).filter((ev) => ev.conversationId === input.cascadeId).sort((a, b) => a.ts - b.ts);
  const latestHook = cascadeHooks.length > 0 ? cascadeHooks[cascadeHooks.length - 1] : void 0;
  const latestPreToolHook = [...cascadeHooks].reverse().find((ev) => ev.event === "PreToolUse");
  const status = input.summary?.status ?? "";
  const isLsRunning = status === "CASCADE_RUN_STATUS_RUNNING";
  const hasErrorReason = ERROR_REASON_RE.test(
    input.summary?.latestExecutorTerminationReason ?? ""
  );
  const latestStepIsError = STEP_ERROR_RE.test(latestStep?.status ?? "");
  const stepTimestamps = [
    parseValidMs(latestStep?.metadata?.finishedGeneratingAt),
    parseValidMs(latestStep?.metadata?.viewableAt),
    parseValidMs(latestStep?.metadata?.createdAt)
  ].filter((t) => t !== null);
  const latestStepMs = stepTimestamps.length > 0 ? Math.max(...stepTimestamps) : 0;
  const summaryModifiedMs = parseValidMs(input.summary?.lastModifiedTime) ?? 0;
  let phase = "IDLE";
  let lastTool = input.prevNode?.lastTool ?? null;
  let streamingTokPerSec = null;
  let candidateStartIso = null;
  if (input.lsConnected && !isLsRunning) {
    if (hasErrorReason || latestStepIsError) {
      phase = "ERROR_OR_QUOTA";
      candidateStartIso = input.summary?.lastModifiedTime ?? null;
    } else {
      const withinPreFlightGrace = latestHook?.event === "PreInvocation" && nowMs - latestHook.ts <= PRE_FLIGHT_GRACE_MS && latestHook.ts >= summaryModifiedMs && (!input.prevNode || input.prevNode.phase === "IDLE" || input.prevNode.phase === "PRE_FLIGHT");
      if (withinPreFlightGrace && latestHook) {
        phase = "PRE_FLIGHT";
        candidateStartIso = latestHook.iso;
      } else {
        phase = "IDLE";
        candidateStartIso = input.summary?.lastModifiedTime ?? null;
      }
    }
  } else if (isLsRunning) {
    const isActionableHook = latestHook && latestHook.ts > latestStepMs && (latestHook.event === "Stop" || latestHook.event === "PreToolUse" || latestHook.event === "PostToolUse" || latestHook.event === "PreInvocation");
    if (latestStepIsError && !isActionableHook) {
      phase = "ERROR_OR_QUOTA";
      candidateStartIso = latestStep?.metadata?.createdAt ?? nowIso;
    } else if (isActionableHook && latestHook) {
      if (latestHook.event === "Stop") {
        phase = "IDLE";
        candidateStartIso = latestHook.iso;
      } else if (latestHook.event === "PreToolUse") {
        lastTool = {
          ...latestHook.toolCallId ? { id: latestHook.toolCallId } : {},
          name: latestHook.toolName || "tool",
          ...latestHook.toolSummary ? { summary: latestHook.toolSummary } : {},
          startedAt: latestHook.iso
        };
        const toolWaitMs = Math.max(0, nowMs - latestHook.ts);
        if (isApprovalSignaled(latestStep, latestHook) && (toolWaitMs > APPROVAL_WAIT_MS || STEP_WAITING_RE.test(latestStep?.status ?? "") || /force_ask|approval_required/i.test(latestHook.stopReason ?? ""))) {
          phase = "BLOCKED_APPROVAL";
        } else {
          phase = "TOOL_RUNNING";
        }
        candidateStartIso = latestHook.iso;
      } else if (latestHook.event === "PostToolUse") {
        phase = "THINKING";
        candidateStartIso = latestHook.iso;
      } else if (latestHook.event === "PreInvocation") {
        if (latestStep?.status === "CORTEX_STEP_STATUS_GENERATING") {
          if (latestStep.metadata?.viewableAt && !latestStep.metadata?.finishedGeneratingAt) {
            phase = "STREAMING";
            candidateStartIso = latestStep.metadata.viewableAt;
            streamingTokPerSec = computeProvisionalTokPerSec(
              input.latestGenMeta,
              input.summary?.stepCount ?? 0
            );
          } else {
            phase = "THINKING";
            candidateStartIso = latestStep.metadata?.createdAt ?? latestHook.iso;
          }
        } else {
          phase = "PRE_FLIGHT";
          candidateStartIso = latestHook.iso;
        }
      }
    } else if (latestStep) {
      if (latestStep.status === "CORTEX_STEP_STATUS_GENERATING") {
        if (latestStep.metadata?.viewableAt && !latestStep.metadata?.finishedGeneratingAt) {
          phase = "STREAMING";
          candidateStartIso = latestStep.metadata.viewableAt;
          streamingTokPerSec = computeProvisionalTokPerSec(
            input.latestGenMeta,
            input.summary?.stepCount ?? 0
          );
        } else {
          phase = "THINKING";
          candidateStartIso = latestStep.metadata?.createdAt ?? nowIso;
        }
      } else if (STEP_WAITING_RE.test(latestStep.status ?? "")) {
        if (latestStep.metadata?.toolCall) {
          const summary = extractToolSummary(latestStep.metadata.toolCall);
          lastTool = {
            ...latestStep.metadata.toolCall.id ? { id: latestStep.metadata.toolCall.id } : {},
            name: latestStep.metadata.toolCall.name || "tool",
            ...summary ? { summary } : {},
            ...latestStep.metadata.createdAt ? { startedAt: latestStep.metadata.createdAt } : {}
          };
        }
        phase = "BLOCKED_APPROVAL";
        candidateStartIso = latestStep.metadata?.createdAt ?? nowIso;
      } else if (latestStep.status === "CORTEX_STEP_STATUS_RUNNING" && latestStep.metadata?.toolCall) {
        const tc = latestStep.metadata.toolCall;
        const summary = extractToolSummary(tc);
        const startedAt = latestStep.metadata?.createdAt ?? latestPreToolHook?.iso ?? input.prevNode?.lastTool?.startedAt ?? nowIso;
        lastTool = {
          ...tc.id ? { id: tc.id } : {},
          name: tc.name || "tool",
          ...summary ? { summary } : {},
          startedAt
        };
        const startMs = parseValidMs(startedAt) ?? nowMs;
        const approvalSignal = isApprovalSignaled(latestStep, latestPreToolHook);
        if (approvalSignal && nowMs - startMs > APPROVAL_WAIT_MS) {
          phase = "BLOCKED_APPROVAL";
        } else {
          phase = "TOOL_RUNNING";
        }
        candidateStartIso = startedAt;
      } else {
        phase = "THINKING";
        candidateStartIso = latestStep.metadata?.createdAt ?? nowIso;
      }
    } else if (input.prevNode && isActiveLifecyclePhase(input.prevNode.phase)) {
      phase = input.prevNode.phase;
      candidateStartIso = input.prevNode.phaseStartedAt ?? nowIso;
    } else {
      phase = "PRE_FLIGHT";
      candidateStartIso = input.summary?.lastModifiedTime ?? nowIso;
    }
  } else {
    const swarmPhase = inferSwarmFallbackPhase(input.swarmMember);
    if (swarmPhase) {
      phase = swarmPhase;
      candidateStartIso = input.summary?.lastModifiedTime ?? nowIso;
    } else if (latestHook) {
      switch (latestHook.event) {
        case "PreInvocation":
          phase = "PRE_FLIGHT";
          candidateStartIso = latestHook.iso;
          break;
        case "PreToolUse":
          lastTool = {
            ...latestHook.toolCallId ? { id: latestHook.toolCallId } : {},
            name: latestHook.toolName || "tool",
            ...latestHook.toolSummary ? { summary: latestHook.toolSummary } : {},
            startedAt: latestHook.iso
          };
          phase = "TOOL_RUNNING";
          candidateStartIso = latestHook.iso;
          break;
        case "PostToolUse":
          phase = "THINKING";
          candidateStartIso = latestHook.iso;
          break;
        case "Stop":
          phase = "IDLE";
          candidateStartIso = latestHook.iso;
          break;
        default:
          phase = input.prevNode?.phase ?? "IDLE";
          candidateStartIso = input.prevNode?.phaseStartedAt ?? null;
          break;
      }
    } else if (hasErrorReason) {
      phase = "ERROR_OR_QUOTA";
      candidateStartIso = input.summary?.lastModifiedTime ?? null;
    } else {
      phase = "IDLE";
      candidateStartIso = input.summary?.lastModifiedTime ?? null;
    }
  }
  let phaseStartedAt = candidateStartIso;
  if (isActiveLifecyclePhase(phase)) {
    const samePhase = input.prevNode?.phase === phase;
    const sameTool = phase !== "TOOL_RUNNING" || (!lastTool?.id || lastTool.id === input.prevNode?.lastTool?.id) && lastTool?.name === input.prevNode?.lastTool?.name;
    if (samePhase && sameTool && input.prevNode?.phaseStartedAt) {
      phaseStartedAt = input.prevNode.phaseStartedAt;
    } else if (!phaseStartedAt) {
      phaseStartedAt = nowIso;
    }
  }
  const startedMs = parseValidMs(phaseStartedAt);
  const phaseElapsedMs = isActiveLifecyclePhase(phase) && startedMs !== null ? Math.max(0, nowMs - startedMs) : 0;
  return {
    phase,
    phaseStartedAt,
    phaseElapsedMs,
    lastTool,
    streamingTokPerSec
  };
}

// src/core/topology-builder.ts
function isSafeSegment(segment) {
  return Boolean(segment) && !segment.includes("/") && !segment.includes("\\") && !segment.includes("..") && !segment.includes("\0");
}
function unescapePbtxtString(raw) {
  return raw.replace(/\\"/g, '"').replace(/\\n/g, "\n").replace(/\\t/g, "	").replace(/\\r/g, "\r").replace(/\\\\/g, "\\");
}
function readFallbackTitleFromAnnotations(antigravityDataDir, cascadeId) {
  if (!antigravityDataDir || !isSafeSegment(cascadeId)) {
    return null;
  }
  const pbtxtPath = import_node_path2.default.join(antigravityDataDir, "annotations", `${cascadeId}.pbtxt`);
  if (!(0, import_node_fs2.existsSync)(pbtxtPath)) {
    return null;
  }
  try {
    const content = (0, import_node_fs2.readFileSync)(pbtxtPath, "utf8");
    const match = /^\s*title:\s*"((?:[^"\\]|\\.)*)"/m.exec(content);
    if (!match?.[1]) {
      return null;
    }
    const title = unescapePbtxtString(match[1]).trim();
    return title.length > 0 ? title : null;
  } catch {
    return null;
  }
}
function extractWorkspaceBasename(uri) {
  if (!uri || typeof uri !== "string") {
    return null;
  }
  let cleaned = uri.trim();
  if (!cleaned) {
    return null;
  }
  cleaned = cleaned.replace(/^file:\/\//i, "");
  try {
    cleaned = decodeURIComponent(cleaned);
  } catch {
  }
  cleaned = cleaned.replace(/[\\/]+$/, "");
  if (!cleaned) {
    return null;
  }
  const parts = cleaned.split(/[\\/]/).filter(Boolean);
  const last = parts[parts.length - 1];
  return last ? last.trim() : null;
}
function resolveCascadeTitle(summary, antigravityDataDir, cascadeId, role, extraWorkspaceUris) {
  const summaryTitle = typeof summary?.summary === "string" ? summary.summary.trim() : "";
  if (summaryTitle) {
    return summaryTitle;
  }
  const annotationTitle = readFallbackTitleFromAnnotations(antigravityDataDir, cascadeId);
  if (annotationTitle) {
    return annotationTitle;
  }
  const workspaceUri = summary?.workspaces?.[0]?.workspaceFolderAbsoluteUri ?? summary?.workspaces?.[0]?.gitRootAbsoluteUri ?? extraWorkspaceUris?.[0];
  const workspaceBase = extractWorkspaceBasename(workspaceUri);
  if (workspaceBase) {
    return workspaceBase;
  }
  const trimmedRole = typeof role === "string" ? role.trim() : "";
  if (trimmedRole) {
    return trimmedRole;
  }
  return `Cascade ${cascadeId.slice(0, 8)}`;
}
function readParentRefsFromSqliteReadOnly(dbPath) {
  if (!(0, import_node_fs2.existsSync)(dbPath) || typeof process.getBuiltinModule !== "function") {
    return null;
  }
  const sqlite = process.getBuiltinModule("node:sqlite");
  if (!sqlite?.DatabaseSync) {
    return null;
  }
  let db = null;
  try {
    db = new sqlite.DatabaseSync(`file:${dbPath}?mode=ro`, { readOnly: true });
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
    for (const table of tables) {
      const tableName = table.name;
      if (!tableName || !/^[A-Za-z0-9_]+$/.test(tableName)) {
        continue;
      }
      const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
      const colNames = new Set(cols.map((c) => c.name).filter((n) => Boolean(n)));
      if (colNames.has("parent_cascade_id") || colNames.has("root_cascade_id")) {
        const selectCols = [
          colNames.has("parent_cascade_id") ? "parent_cascade_id" : "NULL AS parent_cascade_id",
          colNames.has("root_cascade_id") ? "root_cascade_id" : "NULL AS root_cascade_id"
        ].join(", ");
        const row = db.prepare(`SELECT ${selectCols} FROM ${tableName} LIMIT 1`).get();
        if (row) {
          const parentCascadeId = typeof row.parent_cascade_id === "string" && row.parent_cascade_id.trim() ? row.parent_cascade_id.trim() : void 0;
          const rootCascadeId = typeof row.root_cascade_id === "string" && row.root_cascade_id.trim() ? row.root_cascade_id.trim() : void 0;
          if (parentCascadeId || rootCascadeId) {
            return { parentCascadeId, rootCascadeId };
          }
        }
      }
    }
  } catch {
    return null;
  } finally {
    if (db) {
      try {
        db.close();
      } catch {
      }
    }
  }
  return null;
}
function buildBreadcrumb(rootCascadeId, activeConversationId, nodesByCascadeId) {
  if (!activeConversationId) {
    return [];
  }
  const active = nodesByCascadeId[activeConversationId];
  if (!active) {
    return [];
  }
  const trail = [];
  const visited = /* @__PURE__ */ new Set();
  let curr = active;
  while (curr && !visited.has(curr.cascadeId)) {
    visited.add(curr.cascadeId);
    trail.push({
      cascadeId: curr.cascadeId,
      title: curr.title,
      role: curr.role
    });
    if (!curr.parentCascadeId || curr.cascadeId === rootCascadeId) {
      break;
    }
    curr = nodesByCascadeId[curr.parentCascadeId];
  }
  return trail.reverse();
}
function buildTopologyGraph(input) {
  const nowMs = input.nowMs ?? Date.now();
  const warnings = [];
  const discovery = /* @__PURE__ */ new Map();
  const getOrCreate = (cid) => {
    const existing = discovery.get(cid);
    if (existing) {
      return existing;
    }
    const created = {
      cascadeId: cid,
      parentCascadeId: null,
      explicitRootId: null,
      kind: "root",
      role: null,
      typeName: null,
      spawnStepIndex: null,
      workspaceUris: []
    };
    discovery.set(cid, created);
    return created;
  };
  for (const [cid, summary] of Object.entries(input.trajectories)) {
    if (!cid) continue;
    const rec = getOrCreate(cid);
    rec.summary = summary;
  }
  for (const cid of Object.keys(input.generatorMetadataByCascade)) {
    if (cid) {
      getOrCreate(cid);
    }
  }
  const brainQueue = Array.from(discovery.keys());
  const visitedBrain = /* @__PURE__ */ new Set();
  while (brainQueue.length > 0) {
    const parentCid = brainQueue.shift();
    if (!parentCid || visitedBrain.has(parentCid) || !isSafeSegment(parentCid)) {
      continue;
    }
    visitedBrain.add(parentCid);
    if (!input.antigravityDataDir) {
      continue;
    }
    const sysGenDir = import_node_path2.default.join(input.antigravityDataDir, "brain", parentCid, ".system_generated");
    if (!(0, import_node_fs2.existsSync)(sysGenDir)) {
      continue;
    }
    const subagentsDir = import_node_path2.default.join(sysGenDir, "subagents");
    if ((0, import_node_fs2.existsSync)(subagentsDir)) {
      try {
        const files = (0, import_node_fs2.readdirSync)(subagentsDir).filter((name) => name.endsWith(".json")).sort();
        for (const fileName of files) {
          const fullPath = import_node_path2.default.join(subagentsDir, fileName);
          try {
            const parsed = JSON.parse((0, import_node_fs2.readFileSync)(fullPath, "utf8"));
            const subCid = parsed.conversationId?.trim();
            if (!subCid || subCid === parentCid) {
              continue;
            }
            const childRec = getOrCreate(subCid);
            childRec.parentCascadeId = parentCid;
            childRec.kind = "subagent";
            childRec.role = parsed.subagentDescriptor?.role?.trim() || childRec.role;
            childRec.typeName = parsed.subagentDescriptor?.typeName?.trim() || childRec.typeName;
            if (typeof parsed.spawnStepIndex === "number" && Number.isFinite(parsed.spawnStepIndex)) {
              childRec.spawnStepIndex = parsed.spawnStepIndex;
            }
            if (Array.isArray(parsed.workspaceUris)) {
              childRec.workspaceUris = parsed.workspaceUris.filter(
                (u) => typeof u === "string" && u.trim().length > 0
              );
            }
            if (!visitedBrain.has(subCid)) {
              brainQueue.push(subCid);
            }
          } catch (err) {
            warnings.push(
              `Skipped malformed subagent descriptor ${fileName}: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }
      } catch (err) {
        warnings.push(
          `Failed reading subagents dir for ${parentCid}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
    const swarmMembersPath = import_node_path2.default.join(sysGenDir, "swarm", "members.json");
    if ((0, import_node_fs2.existsSync)(swarmMembersPath)) {
      try {
        const parsed = JSON.parse((0, import_node_fs2.readFileSync)(swarmMembersPath, "utf8"));
        for (const [memberName, member] of Object.entries(parsed?.members ?? {})) {
          if (!member || typeof member !== "object") {
            continue;
          }
          const subCid = member.conversation_id?.trim() || `swarm:${parentCid}:${memberName}`;
          if (!subCid || subCid === parentCid) {
            continue;
          }
          const childRec = getOrCreate(subCid);
          childRec.parentCascadeId = parentCid;
          childRec.kind = "swarm_member";
          childRec.role = member.role?.trim() || memberName;
          childRec.typeName = "swarm";
          childRec.swarmMember = member;
          childRec.swarmState = {
            memberName,
            ...member.desired_state !== void 0 ? { desiredState: member.desired_state } : {},
            ...member.phase !== void 0 ? { phase: member.phase } : {},
            ...member.wake_mode !== void 0 ? { wakeMode: member.wake_mode } : {},
            ...member.killed !== void 0 ? { killed: member.killed } : {}
          };
          const reqRaw = member.desired_model?.trim() || member.model?.trim() || member.applied_model?.trim() || null;
          if (reqRaw) {
            childRec.requestedModelRaw = reqRaw;
            childRec.requestedSource = "swarm";
          }
          const appliedRaw = member.applied_model?.trim() || member.model?.trim() || null;
          if (appliedRaw) {
            childRec.provisionalServedModelRaw = appliedRaw;
          }
          if (member.conversation_id && !visitedBrain.has(subCid)) {
            brainQueue.push(subCid);
          }
        }
      } catch (err) {
        warnings.push(
          `Failed reading swarm/members.json for ${parentCid}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }
  for (const [cid, rec] of Array.from(discovery.entries())) {
    const genList = input.generatorMetadataByCascade[cid] ?? [];
    for (let i = genList.length - 1; i >= 0; i -= 1) {
      const custom = genList[i]?.chatModel?.customMetadata;
      if (!custom) continue;
      if (!rec.parentCascadeId && typeof custom.parent_cascade_id === "string") {
        const p = custom.parent_cascade_id.trim();
        if (p && p !== cid) {
          rec.parentCascadeId = p;
        }
      }
      if (!rec.explicitRootId && typeof custom.root_cascade_id === "string") {
        const r = custom.root_cascade_id.trim();
        if (r) {
          rec.explicitRootId = r;
        }
      }
      if (rec.parentCascadeId && rec.explicitRootId) {
        break;
      }
    }
    if (!rec.parentCascadeId && input.enableSqliteFallback !== false && input.antigravityDataDir && isSafeSegment(cid)) {
      const dbPath = import_node_path2.default.join(input.antigravityDataDir, "conversations", `${cid}.db`);
      if ((0, import_node_fs2.existsSync)(dbPath)) {
        const sqliteRefs = readParentRefsFromSqliteReadOnly(dbPath);
        if (sqliteRefs?.parentCascadeId && sqliteRefs.parentCascadeId !== cid) {
          rec.parentCascadeId = sqliteRefs.parentCascadeId;
        }
        if (sqliteRefs?.rootCascadeId && !rec.explicitRootId) {
          rec.explicitRootId = sqliteRefs.rootCascadeId;
        }
      }
    }
    if (rec.parentCascadeId && rec.kind === "root") {
      const titleHint = rec.summary?.summary ?? "";
      rec.kind = /workflow/i.test(titleHint) ? "workflow" : "subagent";
    }
  }
  const hookEvents = input.recentHookEvents ?? [];
  for (const ev of hookEvents) {
    if (ev.event !== "PreToolUse" || ev.toolName !== "invoke_subagent" || !ev.subagentRequest || !ev.conversationId || ev.conversationId === "unknown") {
      continue;
    }
    if (nowMs - ev.ts > 15e3 || ev.ts > nowMs + 5e3) {
      continue;
    }
    const reqRole = ev.subagentRequest.role?.trim() || null;
    const reqType = ev.subagentRequest.typeName?.trim() || null;
    let alreadyMaterialized = false;
    for (const candidate of discovery.values()) {
      if (candidate.parentCascadeId !== ev.conversationId || candidate.isPreflightSynthetic) {
        continue;
      }
      const roleMatch = !reqRole || candidate.role === reqRole;
      const typeMatch = !reqType || candidate.typeName === reqType;
      if (roleMatch && typeMatch) {
        const createdMs = Date.parse(
          candidate.summary?.createdTime ?? candidate.summary?.lastModifiedTime ?? ""
        );
        const isActiveSummary = candidate.summary?.status === "CASCADE_RUN_STATUS_RUNNING";
        if (isActiveSummary || Number.isFinite(createdMs) && createdMs >= ev.ts - 2e3) {
          alreadyMaterialized = true;
          break;
        }
      }
    }
    if (alreadyMaterialized) {
      continue;
    }
    getOrCreate(ev.conversationId);
    const preflightId = `preflight:${ev.conversationId}:${ev.toolCallId || ev.ts}`;
    const preRec = getOrCreate(preflightId);
    preRec.parentCascadeId = ev.conversationId;
    preRec.kind = "subagent";
    preRec.role = reqRole;
    preRec.typeName = reqType;
    preRec.isPreflightSynthetic = true;
    preRec.preflightHook = ev;
    if (ev.subagentRequest.model?.trim()) {
      preRec.requestedModelRaw = ev.subagentRequest.model.trim();
      preRec.requestedSource = "explicit";
    } else {
      preRec.requestedModelRaw = "inherit";
      preRec.requestedSource = "inherited";
    }
  }
  const effectiveParentByCid = /* @__PURE__ */ new Map();
  const rootByCascadeId = {};
  const depthByCid = /* @__PURE__ */ new Map();
  const childrenByCid = /* @__PURE__ */ new Map();
  for (const cid of discovery.keys()) {
    childrenByCid.set(cid, []);
  }
  const cycleWarned = /* @__PURE__ */ new Set();
  for (const cid of Array.from(discovery.keys()).sort()) {
    const chain = [cid];
    const visited = /* @__PURE__ */ new Set([cid]);
    let curr = cid;
    while (true) {
      const parent = discovery.get(curr)?.parentCascadeId;
      if (!parent || !discovery.has(parent)) {
        break;
      }
      if (visited.has(parent)) {
        const cycleKey = [curr, parent].sort().join("<->");
        if (!cycleWarned.has(cycleKey)) {
          cycleWarned.add(cycleKey);
          warnings.push(`Cycle detected in cascade topology involving ${curr} and ${parent}; broken safely.`);
        }
        break;
      }
      visited.add(parent);
      chain.push(parent);
      curr = parent;
    }
    const effectiveParent = chain.length > 1 ? chain[1] : null;
    effectiveParentByCid.set(cid, effectiveParent);
    if (effectiveParent) {
      childrenByCid.get(effectiveParent)?.push(cid);
    }
    const rec = discovery.get(cid);
    const walkedRoot = chain[chain.length - 1];
    if (chain.length === 1 && rec?.explicitRootId && rec.explicitRootId !== cid && discovery.has(rec.explicitRootId)) {
      rootByCascadeId[cid] = rec.explicitRootId;
      depthByCid.set(cid, 1);
    } else {
      rootByCascadeId[cid] = walkedRoot;
      depthByCid.set(cid, chain.length - 1);
    }
  }
  const lsConnected = input.lsConnected ?? Object.keys(input.trajectories).length > 0;
  const nodesByCascadeId = {};
  for (const [cid, rec] of discovery.entries()) {
    const summary = rec.summary;
    const genMetas = input.generatorMetadataByCascade[cid] ?? [];
    let latestGenMeta = null;
    for (let i = genMetas.length - 1; i >= 0; i -= 1) {
      if (genMetas[i]?.chatModel) {
        latestGenMeta = genMetas[i];
        break;
      }
    }
    const latestChat = latestGenMeta?.chatModel;
    let inputTokens = 0;
    let cacheReadTokens = 0;
    let outputTokens = 0;
    let thinkingOutputTokens = 0;
    let responseOutputTokens = 0;
    let turnCount = 0;
    for (const entry of genMetas) {
      if (!entry.chatModel) continue;
      turnCount += 1;
      const usage = entry.chatModel.usage;
      if (!usage) continue;
      const turnIn = toIntToken(usage.inputTokens);
      const turnCache = toIntToken(usage.cacheReadTokens);
      const turnOut = toIntToken(usage.outputTokens);
      const turnThink = toIntToken(usage.thinkingOutputTokens);
      const turnResp = usage.responseOutputTokens !== void 0 ? toIntToken(usage.responseOutputTokens) : Math.max(0, turnOut - turnThink);
      inputTokens += turnIn;
      cacheReadTokens += turnCache;
      outputTokens += turnOut;
      thinkingOutputTokens += turnThink;
      responseOutputTokens += turnResp;
    }
    const cacheHitPct = computeCacheHitPct(inputTokens, cacheReadTokens);
    const contextWindow = computeContextWindow(
      latestChat?.chatStartMetadata?.contextWindowMetadata,
      input.smartThresholds ? {
        warnPct: input.smartThresholds.contextWarnPct,
        criticalPct: input.smartThresholds.contextCriticalPct
      } : void 0
    );
    const cascadeHooks = hookEvents.filter((ev) => ev.conversationId === cid).sort((a, b) => a.ts - b.ts);
    const latestInvocationHook = [...cascadeHooks].reverse().find((ev) => Boolean(ev.modelRaw));
    const tailSteps = input.stepsByCascade?.[cid] ?? [];
    const latestStep = tailSteps.length > 0 ? tailSteps[tailSteps.length - 1] : void 0;
    const requestedRaw = rec.requestedModelRaw ?? latestInvocationHook?.modelRaw ?? latestChat?.customMetadata?.model_enum ?? null;
    const requestedSource = rec.requestedSource ?? (latestInvocationHook?.modelRaw ? "user" : latestChat?.customMetadata?.model_enum ? "user" : rec.parentCascadeId ? "inherited" : void 0);
    const provisionalServed = rec.provisionalServedModelRaw ?? latestStep?.metadata?.generatorModel ?? null;
    const routing = reconcileRequestedVsServed({
      catalog: input.modelCatalog,
      requestedModelRaw: requestedRaw,
      requestedSource,
      latestGenMeta,
      provisionalServedModelRaw: provisionalServed
    });
    const prevNode = input.prevNodesByCascadeId?.[cid] ?? null;
    const state = rec.isPreflightSynthetic && rec.preflightHook ? {
      phase: "PRE_FLIGHT",
      phaseStartedAt: rec.preflightHook.iso,
      phaseElapsedMs: Math.max(0, nowMs - rec.preflightHook.ts),
      lastTool: null,
      streamingTokPerSec: null
    } : deriveCascadePhase({
      cascadeId: cid,
      lsConnected,
      summary,
      tailSteps,
      latestGenMeta,
      recentHookEvents: cascadeHooks,
      prevNode,
      swarmMember: rec.swarmMember,
      nowMs
    });
    const title = rec.isPreflightSynthetic ? rec.role || rec.typeName || "Spawning Subagent" : resolveCascadeTitle(
      summary,
      input.antigravityDataDir,
      cid,
      rec.role,
      rec.workspaceUris
    );
    const lastTtftMs = latestChat?.timeToFirstToken ? parseDurationMs(latestChat.timeToFirstToken) : null;
    const lastStreamingMs = latestChat?.streamingDuration ? parseDurationMs(latestChat.streamingDuration) : null;
    const lastModifiedTime = summary?.lastModifiedTime ?? rec.preflightHook?.iso ?? latestChat?.timestamp ?? latestChat?.createdAt ?? new Date(nowMs).toISOString();
    const sortedChildren = [...childrenByCid.get(cid) ?? []].sort((a, b) => {
      const aSpawn = discovery.get(a)?.spawnStepIndex ?? Number.MAX_SAFE_INTEGER;
      const bSpawn = discovery.get(b)?.spawnStepIndex ?? Number.MAX_SAFE_INTEGER;
      if (aSpawn !== bSpawn) return aSpawn - bSpawn;
      return a < b ? -1 : a > b ? 1 : 0;
    });
    let orchestratorMeta;
    const genEntriesWithChat = genMetas.map((entry, entryIndex) => ({ entry, entryIndex })).filter((item) => Boolean(item.entry?.chatModel));
    if (genEntriesWithChat.length > 0) {
      const rawOffset = input.stepOffsetByCascade?.[cid];
      const stepOffset = typeof rawOffset === "number" && Number.isFinite(rawOffset) && rawOffset > 0 ? Math.trunc(rawOffset) : 0;
      const orderedGenEntries = [...genEntriesWithChat].sort((a, b) => {
        const aChat = a.entry.chatModel;
        const bChat = b.entry.chatModel;
        const aMs = Date.parse(aChat.chatStartMetadata?.createdAt ?? aChat.createdAt ?? aChat.timestamp ?? "") || 0;
        const bMs = Date.parse(bChat.chatStartMetadata?.createdAt ?? bChat.createdAt ?? bChat.timestamp ?? "") || 0;
        if (aMs !== bMs) return aMs - bMs;
        const aFirst = Array.isArray(a.entry.stepIndices) && typeof a.entry.stepIndices[0] === "number" ? Math.trunc(a.entry.stepIndices[0]) : Number.MAX_SAFE_INTEGER;
        const bFirst = Array.isArray(b.entry.stepIndices) && typeof b.entry.stepIndices[0] === "number" ? Math.trunc(b.entry.stepIndices[0]) : Number.MAX_SAFE_INTEGER;
        if (aFirst !== bFirst) return aFirst - bFirst;
        return a.entryIndex - b.entryIndex;
      });
      const turnSignals = orderedGenEntries.map(({ entry }) => {
        const cm = entry.chatModel;
        const stepIndices = Array.isArray(entry.stepIndices) ? entry.stepIndices.filter((idx) => typeof idx === "number" && Number.isFinite(idx)).map((idx) => Math.trunc(idx)) : [];
        const localIndices = stepOffset > 0 ? stepIndices.map((idx) => idx - stepOffset) : stepIndices;
        const stepSig = extractTurnStepSignals(tailSteps, localIndices);
        const turnReqRaw = cm.customMetadata?.model_enum?.trim() || (rec.requestedModelRaw && rec.requestedModelRaw !== "unknown" ? rec.requestedModelRaw : null);
        const turnRouting = reconcileRequestedVsServed({
          catalog: input.modelCatalog,
          requestedModelRaw: turnReqRaw,
          requestedSource,
          latestGenMeta: entry
        });
        const usage = cm.usage;
        const totalTokens = toIntToken(usage?.inputTokens) + toIntToken(usage?.cacheReadTokens) + toIntToken(usage?.outputTokens);
        const totalMs = parseDurationMs(cm.timeToFirstToken) + parseDurationMs(cm.streamingDuration);
        return {
          cascadeId: cid,
          requestedRaw: turnReqRaw,
          requestedDisplayName: turnRouting.requestedModel.displayName,
          servedDisplayName: turnRouting.servedModel.displayName,
          responseModel: turnRouting.servedModel.responseModel,
          tier: turnRouting.servedModel.tier,
          effortTier: turnRouting.servedModel.effortTier,
          retryCount: turnRouting.retryCount,
          routingStatus: turnRouting.routingStatus,
          stepIndices,
          totalMs,
          totalTokens,
          currTurnStepNames: stepSig.toolNames,
          currTurnTextHint: stepSig.hasPlanReviewHint ? "[plan review due]" : null
        };
      });
      const detected = detectOrchestratorSessionTurns(turnSignals);
      if (detected.splitSummary.isOrchestratorSession && detected.perTurn.length > 0) {
        orchestratorMeta = detected.perTurn[detected.perTurn.length - 1].meta;
      }
    }
    const node = {
      cascadeId: cid,
      rootCascadeId: rootByCascadeId[cid] ?? cid,
      parentCascadeId: effectiveParentByCid.get(cid) ?? null,
      kind: rec.kind,
      title,
      role: rec.role,
      typeName: rec.typeName,
      depth: depthByCid.get(cid) ?? 0,
      status: summary?.status ?? (rec.isPreflightSynthetic ? "CASCADE_RUN_STATUS_RUNNING" : "CASCADE_RUN_STATUS_IDLE"),
      phase: state.phase,
      phaseStartedAt: state.phaseStartedAt,
      phaseElapsedMs: state.phaseElapsedMs,
      requestedModel: routing.requestedModel,
      servedModel: routing.servedModel,
      routingStatus: routing.routingStatus,
      retryCount: routing.retryCount,
      lastTool: state.lastTool,
      stepCount: summary?.stepCount ?? 0,
      turnCount,
      streamingTokPerSec: state.streamingTokPerSec,
      contextWindow,
      cacheHitPct,
      tokens: {
        inputTokens,
        cacheReadTokens,
        outputTokens,
        thinkingOutputTokens,
        responseOutputTokens
      },
      deltaQuota5hPct: input.quotaBaselines?.[cid]?.delta5hPct ?? null,
      lastTtftMs,
      lastStreamingMs,
      lastModifiedTime,
      spawnStepIndex: rec.spawnStepIndex,
      ...rec.swarmState ? { swarmState: rec.swarmState } : {},
      ...orchestratorMeta ? { orchestratorMeta } : {},
      childrenIds: sortedChildren
    };
    nodesByCascadeId[cid] = node;
  }
  const treesByRootId = {};
  const roots = Object.values(nodesByCascadeId).filter((n) => n.parentCascadeId === null).sort((a, b) => a.cascadeId < b.cascadeId ? -1 : a.cascadeId > b.cascadeId ? 1 : 0);
  for (const root of roots) {
    const ordered = [];
    const seen = /* @__PURE__ */ new Set();
    const visit = (nid) => {
      if (seen.has(nid)) return;
      seen.add(nid);
      const node = nodesByCascadeId[nid];
      if (!node) return;
      ordered.push(node);
      for (const childId of node.childrenIds) {
        visit(childId);
      }
    };
    visit(root.cascadeId);
    treesByRootId[root.cascadeId] = ordered;
  }
  for (const node of Object.values(nodesByCascadeId)) {
    const rootId = node.rootCascadeId;
    if (!treesByRootId[rootId]) {
      treesByRootId[rootId] = [];
    }
    if (!treesByRootId[rootId].some((n) => n.cascadeId === node.cascadeId)) {
      treesByRootId[rootId].push(node);
    }
  }
  return {
    nodesByCascadeId,
    rootByCascadeId,
    treesByRootId,
    warnings
  };
}

// src/core/fleet-builder.ts
var ROLLING_5H_WINDOW_MS = 5 * 60 * 60 * 1e3;
var TIER_WEIGHT2 = {
  alert: 0,
  fast: 1,
  orchestrator: 2,
  workhorse: 3,
  apex: 4
};
var EFFORT_SHORT_MAP = {
  xhigh: "(XH)",
  high: "(H)",
  medium: "(M)",
  med: "(M)",
  low: "(L)",
  minimal: "(Min)"
};
function compareStringAsc(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
function round8(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * 1e8) / 1e8;
}
function parseValidMs2(iso) {
  if (!iso || typeof iso !== "string") {
    return null;
  }
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}
function isNodeRunning(node) {
  return node.status === "CASCADE_RUN_STATUS_RUNNING" || node.phase !== "IDLE" && node.phase !== "ERROR_OR_QUOTA";
}
function isRootNode(node) {
  return node.kind === "root" || node.parentCascadeId === null;
}
function compactModelLabel(servedModel) {
  let label = (servedModel.displayName || servedModel.responseModel || servedModel.modelEnum || "Unknown").trim();
  if (!label) {
    return "Unknown";
  }
  const pendingStripped = label.replace(/\s*\(pending\)\s*$/i, "").trim();
  if (pendingStripped) {
    label = pendingStripped;
  }
  let effortSuffix = "";
  const effortMatch = /\s*\((xhigh|high|medium|med|low|minimal)\)\s*$/i.exec(label);
  if (effortMatch?.[1]) {
    effortSuffix = EFFORT_SHORT_MAP[effortMatch[1].toLowerCase()] ?? "";
    label = label.slice(0, effortMatch.index).trim();
  }
  label = label.replace(/^(?:Gemini|Claude)\s+(?:\d+(?:\.\d+)*\s+)?/i, "").replace(/^OpenAI\s+/i, "").replace(
    /^(Opus|Sonnet|Haiku|Carbon|Neon|Helium|Argon|Hydrogen|Flash(?:\s+Lite)?)\s+\d+(?:\.\d+)*$/i,
    "$1"
  ).trim();
  if (!label) {
    label = "Unknown";
  }
  return `${label}${effortSuffix}`;
}
function normalizeUriKey(uri) {
  return uri.trim().replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}
function collectWorkspacesFromNodes(rootCascadeId, treeNodes, trajectories) {
  const rootWorkspaces = trajectories[rootCascadeId]?.workspaces;
  if (Array.isArray(rootWorkspaces) && rootWorkspaces.length > 0) {
    return rootWorkspaces;
  }
  for (const node of treeNodes) {
    const childWorkspaces = trajectories[node.cascadeId]?.workspaces;
    if (Array.isArray(childWorkspaces) && childWorkspaces.length > 0) {
      return childWorkspaces;
    }
  }
  return [];
}
function resolveProjectIdentity(rootCascadeId, treeNodes, trajectories) {
  const workspaces = collectWorkspacesFromNodes(rootCascadeId, treeNodes, trajectories);
  const rawUris = [];
  const repoNames = [];
  for (const ws of workspaces) {
    const uri = ws.workspaceFolderAbsoluteUri?.trim() || ws.gitRootAbsoluteUri?.trim() || "";
    if (uri && !rawUris.includes(uri)) {
      rawUris.push(uri);
    }
    const repoName = ws.repository?.computedName?.trim() || "";
    if (repoName && !repoNames.includes(repoName)) {
      repoNames.push(repoName);
    }
  }
  if (rawUris.length > 0) {
    const normalizedKeys = Array.from(new Set(rawUris.map(normalizeUriKey))).sort(compareStringAsc);
    const projectKey = normalizedKeys.join("|");
    const firstBase = extractWorkspaceBasename(rawUris[0]);
    const projectName = firstBase || repoNames[0] || "Workspace Unavailable";
    return {
      projectKey,
      projectName,
      workspaceUris: rawUris
    };
  }
  if (repoNames.length > 0) {
    return {
      projectKey: `repo:${repoNames[0].toLowerCase()}`,
      projectName: repoNames[0],
      workspaceUris: []
    };
  }
  return {
    projectKey: "__global__",
    projectName: "Workspace Unavailable",
    workspaceUris: []
  };
}
function computeTreeDelta5hPct(treeNodes, cascadeBaselines) {
  let hasBaseline = false;
  let total = 0;
  for (const node of treeNodes) {
    const baseline = cascadeBaselines[node.cascadeId];
    if (baseline) {
      hasBaseline = true;
      total += Math.max(0, baseline.delta5hPct);
    } else if (node.deltaQuota5hPct !== null && node.deltaQuota5hPct !== void 0 && Number.isFinite(node.deltaQuota5hPct)) {
      hasBaseline = true;
      total += Math.max(0, node.deltaQuota5hPct);
    }
  }
  const rounded = round8(Math.max(0, total));
  return {
    treeDeltaQuota5hPct: hasBaseline ? rounded : null,
    positiveConsumedPct: rounded
  };
}
function nodeTotalTokens(node) {
  return Math.max(0, node.tokens.inputTokens) + Math.max(0, node.tokens.cacheReadTokens) + Math.max(0, node.tokens.outputTokens);
}
function selectDominantNode(treeNodes, rootCascadeId) {
  let best = treeNodes[0];
  for (let i = 1; i < treeNodes.length; i += 1) {
    const candidate = treeNodes[i];
    const bestTok = nodeTotalTokens(best);
    const candTok = nodeTotalTokens(candidate);
    if (candTok !== bestTok) {
      if (candTok > bestTok) {
        best = candidate;
      }
      continue;
    }
    const bestTierWeight = TIER_WEIGHT2[best.servedModel.tier] ?? 0;
    const candTierWeight = TIER_WEIGHT2[candidate.servedModel.tier] ?? 0;
    if (candTierWeight !== bestTierWeight) {
      if (candTierWeight > bestTierWeight) {
        best = candidate;
      }
      continue;
    }
    const bestIsRoot = best.cascadeId === rootCascadeId ? 1 : 0;
    const candIsRoot = candidate.cascadeId === rootCascadeId ? 1 : 0;
    if (candIsRoot !== bestIsRoot) {
      if (candIsRoot > bestIsRoot) {
        best = candidate;
      }
      continue;
    }
    if (compareStringAsc(candidate.cascadeId, best.cascadeId) < 0) {
      best = candidate;
    }
  }
  return best;
}
function computeCascadeFinOpsEntries(cascadeId, node, entries, modelCatalog, policyMode, preview2027CachePricing, pricingOverrides) {
  const ordered = entries.map((entry, entryIndex) => ({ entry, entryIndex })).filter((x) => Boolean(x.entry?.chatModel)).sort((a, b) => {
    const ac = a.entry.chatModel;
    const bc = b.entry.chatModel;
    const am = Date.parse(ac.chatStartMetadata?.createdAt ?? ac.createdAt ?? ac.timestamp ?? "") || 0;
    const bm = Date.parse(bc.chatStartMetadata?.createdAt ?? bc.createdAt ?? bc.timestamp ?? "") || 0;
    if (am !== bm) return am - bm;
    const af = Array.isArray(a.entry.stepIndices) && typeof a.entry.stepIndices[0] === "number" ? Math.trunc(a.entry.stepIndices[0]) : Number.MAX_SAFE_INTEGER;
    const bf = Array.isArray(b.entry.stepIndices) && typeof b.entry.stepIndices[0] === "number" ? Math.trunc(b.entry.stepIndices[0]) : Number.MAX_SAFE_INTEGER;
    if (af !== bf) return af - bf;
    return a.entryIndex - b.entryIndex;
  });
  if (ordered.length === 0) {
    return { items: [], shadowCostUsd: 0, cacheSavedUsd: 0 };
  }
  const parsedRecords = ordered.map(({ entry }) => {
    const cm = entry.chatModel;
    const reqRaw = cm.customMetadata?.model_enum?.trim() || (node?.requestedModel?.raw && node.requestedModel.raw !== "unknown" ? node.requestedModel.raw : null);
    const routing = reconcileRequestedVsServed({
      catalog: modelCatalog,
      requestedModelRaw: reqRaw,
      requestedSource: node?.requestedModel?.source,
      latestGenMeta: entry
    });
    const usage = cm.usage;
    const inputTokens = toIntToken(usage?.inputTokens);
    const cacheReadTokens = toIntToken(usage?.cacheReadTokens);
    const outputTokens = toIntToken(usage?.outputTokens);
    const thinkingOutputTokens = toIntToken(usage?.thinkingOutputTokens);
    const responseOutputTokens = toIntToken(usage?.responseOutputTokens) || Math.max(0, outputTokens - thinkingOutputTokens);
    const thinkingRatioPct = outputTokens > 0 ? Math.min(100, thinkingOutputTokens / outputTokens * 100) : 0;
    const rawTs = cm.chatStartMetadata?.createdAt ?? cm.createdAt ?? cm.timestamp ?? null;
    const parsedMs = rawTs ? Date.parse(rawTs) : Number.NaN;
    const tsMs = Number.isFinite(parsedMs) ? parsedMs : null;
    const stepIndices = Array.isArray(entry.stepIndices) ? entry.stepIndices.filter((idx) => typeof idx === "number" && Number.isFinite(idx)).map((idx) => Math.trunc(idx)) : [];
    const totalMs = parseDurationMs(cm.timeToFirstToken) + parseDurationMs(cm.streamingDuration);
    return {
      reqRaw,
      routing,
      inputTokens,
      cacheReadTokens,
      outputTokens,
      thinkingOutputTokens,
      responseOutputTokens,
      thinkingRatioPct,
      tsMs,
      stepIndices,
      totalMs
    };
  });
  const signals = parsedRecords.map((rec) => ({
    cascadeId,
    requestedRaw: rec.reqRaw,
    requestedDisplayName: rec.routing.requestedModel.displayName,
    servedDisplayName: rec.routing.servedModel.displayName,
    responseModel: rec.routing.servedModel.responseModel,
    tier: rec.routing.servedModel.tier,
    effortTier: rec.routing.servedModel.effortTier,
    retryCount: rec.routing.retryCount,
    routingStatus: rec.routing.routingStatus,
    stepIndices: rec.stepIndices,
    totalMs: rec.totalMs,
    totalTokens: rec.inputTokens + rec.cacheReadTokens + rec.outputTokens
  }));
  const detected = detectOrchestratorSessionTurns(signals);
  const items = [];
  let prevTsMs = null;
  let prevCacheRead = null;
  let shadowCostUsd = 0;
  let cacheSavedUsd = 0;
  for (let i = 0; i < parsedRecords.length; i += 1) {
    const rec = parsedRecords[i];
    const metrics = computeTurnFinOpsMetrics({
      responseModel: rec.routing.servedModel.responseModel,
      modelDisplayName: rec.routing.servedModel.displayName,
      tier: rec.routing.servedModel.tier,
      inputTokens: rec.inputTokens,
      cacheReadTokens: rec.cacheReadTokens,
      outputTokens: rec.outputTokens,
      thinkingOutputTokens: rec.thinkingOutputTokens,
      responseOutputTokens: rec.responseOutputTokens,
      thinkingRatioPct: rec.thinkingRatioPct,
      tsMs: rec.tsMs,
      prevTurnTsMs: prevTsMs,
      prevTurnCacheReadTokens: prevCacheRead,
      policyMode,
      preview2027CachePricing,
      pricingOverrides
    });
    prevTsMs = rec.tsMs;
    prevCacheRead = rec.cacheReadTokens;
    shadowCostUsd += metrics.shadowCostUsd;
    cacheSavedUsd += metrics.cacheSavedUsd;
    items.push({
      inputTokens: rec.inputTokens,
      cacheReadTokens: rec.cacheReadTokens,
      cacheBustKind: metrics.cacheBustKind,
      shadowCostUsd: metrics.shadowCostUsd,
      cacheSavedUsd: metrics.cacheSavedUsd,
      isStrictApexOverthinking: metrics.isStrictApexOverthinking,
      estimatedHeliumSavingsUsd: metrics.estimatedHeliumSavingsUsd,
      orchestratorRole: detected.perTurn[i]?.meta.orchestratorRole ?? "standalone",
      pricingEstimated: metrics.pricingEstimated
    });
  }
  return {
    items,
    shadowCostUsd: round8(shadowCostUsd),
    cacheSavedUsd: round8(cacheSavedUsd)
  };
}
function buildFleetSnapshot(input) {
  const nowMs = input.nowMs ?? Date.now();
  const generatedAt = new Date(nowMs).toISOString();
  const recentIdleWindowMs = input.recentIdleWindowMs ?? ROLLING_5H_WINDOW_MS;
  const maxIdleTreesPerProject = input.maxIdleTreesPerProject ?? 5;
  const allNodes = Object.values(input.nodesByCascadeId);
  const hasFinOpsSource = input.generatorMetadataByCascade !== void 0;
  const effectivePolicyMode = input.cachePolicy ?? (input.preview2027CachePricing ? "2027-01-12" : "auto");
  const effectiveCatalog = input.modelCatalog ?? buildModelCatalog(null);
  if (allNodes.length === 0) {
    return {
      generatedAt,
      hostConnected: input.hostConnected,
      activeHeadline: {
        runningRoots: 0,
        runningSubagents: 0,
        totalRunningNodes: 0,
        modelHistogram: []
      },
      projects: [],
      topQuotaBurners: [],
      ...hasFinOpsSource ? {
        topCostBurners: [],
        finOpsSummary: aggregateFinOpsSummary([], "5h Window", effectivePolicyMode)
      } : {},
      quota: input.quota
    };
  }
  let runningRoots = 0;
  let runningSubagents = 0;
  const histogramMap = /* @__PURE__ */ new Map();
  for (const node of allNodes) {
    if (!isNodeRunning(node)) {
      continue;
    }
    if (isRootNode(node)) {
      runningRoots += 1;
    } else {
      runningSubagents += 1;
    }
    const label = compactModelLabel(node.servedModel);
    const key = `${label}\0${node.servedModel.tier}`;
    const prev = histogramMap.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      histogramMap.set(key, { label, tier: node.servedModel.tier, count: 1 });
    }
  }
  const modelHistogram = Array.from(histogramMap.values()).sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    const labelCmp = compareStringAsc(a.label, b.label);
    if (labelCmp !== 0) {
      return labelCmp;
    }
    return compareStringAsc(a.tier, b.tier);
  });
  const nodesByRoot = /* @__PURE__ */ new Map();
  for (const node of allNodes) {
    const rootId = node.rootCascadeId || node.cascadeId;
    const list = nodesByRoot.get(rootId);
    if (list) {
      list.push(node);
    } else {
      nodesByRoot.set(rootId, [node]);
    }
  }
  const treeRecords = [];
  for (const [rootCascadeId, rawTreeNodes] of nodesByRoot.entries()) {
    const rootNode = rawTreeNodes.find((n) => n.cascadeId === rootCascadeId) ?? rawTreeNodes.find((n) => n.parentCascadeId === null) ?? rawTreeNodes[0];
    const activeNodes = rawTreeNodes.filter(isNodeRunning);
    const activeNodeCount = activeNodes.length;
    const totalNodeCount = rawTreeNodes.length;
    let elapsedMs = 0;
    if (activeNodeCount > 0) {
      let earliestMs = null;
      for (const active of activeNodes) {
        const tsMs = parseValidMs2(active.phaseStartedAt) ?? parseValidMs2(active.lastModifiedTime);
        if (tsMs !== null && (earliestMs === null || tsMs < earliestMs)) {
          earliestMs = tsMs;
        }
      }
      elapsedMs = earliestMs !== null ? Math.max(0, nowMs - earliestMs) : Math.max(0, ...activeNodes.map((n) => n.phaseElapsedMs));
    }
    const mixSourceNodes = activeNodeCount > 0 ? activeNodes : rawTreeNodes;
    const mixCounts = /* @__PURE__ */ new Map();
    for (const n of mixSourceNodes) {
      const label = compactModelLabel(n.servedModel);
      mixCounts.set(label, (mixCounts.get(label) ?? 0) + 1);
    }
    const modelMix = {};
    for (const label of Array.from(mixCounts.keys()).sort(compareStringAsc)) {
      modelMix[label] = mixCounts.get(label) ?? 0;
    }
    const sortedNodes = [...rawTreeNodes].sort((a, b) => {
      const activeDiff = (isNodeRunning(b) ? 1 : 0) - (isNodeRunning(a) ? 1 : 0);
      if (activeDiff !== 0) {
        return activeDiff;
      }
      if (a.depth !== b.depth) {
        return a.depth - b.depth;
      }
      const titleCmp = compareStringAsc(a.title.toLowerCase(), b.title.toLowerCase());
      if (titleCmp !== 0) {
        return titleCmp;
      }
      return compareStringAsc(a.cascadeId, b.cascadeId);
    });
    const { treeDeltaQuota5hPct, positiveConsumedPct } = computeTreeDelta5hPct(
      rawTreeNodes,
      input.cascadeBaselines
    );
    let maxLastModifiedMs = 0;
    let maxLastModifiedIso = rootNode.lastModifiedTime || generatedAt;
    let totalTokens = 0;
    for (const n of rawTreeNodes) {
      totalTokens += nodeTotalTokens(n);
      const ms = parseValidMs2(n.lastModifiedTime);
      if (ms !== null && ms > maxLastModifiedMs) {
        maxLastModifiedMs = ms;
        maxLastModifiedIso = n.lastModifiedTime;
      }
    }
    const trajModMs = parseValidMs2(input.trajectories[rootCascadeId]?.lastModifiedTime);
    if (trajModMs !== null && trajModMs > maxLastModifiedMs) {
      maxLastModifiedMs = trajModMs;
      maxLastModifiedIso = input.trajectories[rootCascadeId]?.lastModifiedTime ?? maxLastModifiedIso;
    }
    const dominantNode = selectDominantNode(rawTreeNodes, rootCascadeId);
    const projectIdentity = resolveProjectIdentity(
      rootCascadeId,
      rawTreeNodes,
      input.trajectories
    );
    let treeShadowCostUsd = 0;
    let treeCacheSavedUsd = 0;
    const treeFinOpsEntries = [];
    if (hasFinOpsSource && input.generatorMetadataByCascade) {
      for (const node of rawTreeNodes) {
        const genEntries = input.generatorMetadataByCascade[node.cascadeId];
        if (!Array.isArray(genEntries) || genEntries.length === 0) {
          continue;
        }
        const computed = computeCascadeFinOpsEntries(
          node.cascadeId,
          node,
          genEntries,
          effectiveCatalog,
          effectivePolicyMode,
          input.preview2027CachePricing,
          input.pricingOverrides
        );
        treeShadowCostUsd += computed.shadowCostUsd;
        treeCacheSavedUsd += computed.cacheSavedUsd;
        treeFinOpsEntries.push(...computed.items);
      }
      treeShadowCostUsd = round8(treeShadowCostUsd);
      treeCacheSavedUsd = round8(treeCacheSavedUsd);
    }
    treeRecords.push({
      summary: {
        rootCascadeId,
        rootTitle: rootNode.title,
        rootPhase: rootNode.phase,
        activeNodeCount,
        totalNodeCount,
        elapsedMs,
        modelMix,
        nodes: sortedNodes,
        treeDeltaQuota5hPct,
        ...hasFinOpsSource ? {
          shadowCostUsd: treeShadowCostUsd,
          cacheSavedUsd: treeCacheSavedUsd
        } : {}
      },
      projectIdentity,
      maxLastModifiedMs,
      maxLastModifiedIso,
      positiveConsumed5hPct: positiveConsumedPct,
      totalTokens,
      dominantModel: compactModelLabel(dominantNode.servedModel),
      dominantTier: dominantNode.servedModel.tier,
      shadowCostUsd: treeShadowCostUsd,
      cacheSavedUsd: treeCacheSavedUsd,
      finOpsEntries: treeFinOpsEntries
    });
  }
  const idleCutoffMs = nowMs - recentIdleWindowMs;
  const projectMap = /* @__PURE__ */ new Map();
  for (const rec of treeRecords) {
    const isTreeActive = rec.summary.activeNodeCount > 0;
    if (!isTreeActive && rec.maxLastModifiedMs < idleCutoffMs) {
      continue;
    }
    const { projectKey, projectName, workspaceUris } = rec.projectIdentity;
    let bucket = projectMap.get(projectKey);
    if (!bucket) {
      bucket = {
        projectKey,
        projectName,
        workspaceUris: /* @__PURE__ */ new Set(),
        activeTrees: [],
        idleTrees: [],
        maxLastModifiedMs: 0
      };
      projectMap.set(projectKey, bucket);
    }
    for (const uri of workspaceUris) {
      bucket.workspaceUris.add(uri);
    }
    if (rec.maxLastModifiedMs > bucket.maxLastModifiedMs) {
      bucket.maxLastModifiedMs = rec.maxLastModifiedMs;
    }
    if (isTreeActive) {
      bucket.activeTrees.push(rec);
    } else {
      bucket.idleTrees.push(rec);
    }
  }
  const sortTreesDesc = (a, b) => {
    const activeDiff = (b.summary.activeNodeCount > 0 ? 1 : 0) - (a.summary.activeNodeCount > 0 ? 1 : 0);
    if (activeDiff !== 0) {
      return activeDiff;
    }
    if (b.summary.activeNodeCount !== a.summary.activeNodeCount) {
      return b.summary.activeNodeCount - a.summary.activeNodeCount;
    }
    if (b.maxLastModifiedMs !== a.maxLastModifiedMs) {
      return b.maxLastModifiedMs - a.maxLastModifiedMs;
    }
    const titleCmp = compareStringAsc(
      a.summary.rootTitle.toLowerCase(),
      b.summary.rootTitle.toLowerCase()
    );
    if (titleCmp !== 0) {
      return titleCmp;
    }
    return compareStringAsc(a.summary.rootCascadeId, b.summary.rootCascadeId);
  };
  const projectsWithMeta = [];
  for (const bucket of projectMap.values()) {
    bucket.activeTrees.sort(sortTreesDesc);
    bucket.idleTrees.sort(sortTreesDesc);
    const cappedIdle = maxIdleTreesPerProject > 0 ? bucket.idleTrees.slice(0, maxIdleTreesPerProject) : [];
    const combinedTrees = [...bucket.activeTrees, ...cappedIdle];
    if (combinedTrees.length === 0) {
      continue;
    }
    const runningCount = combinedTrees.reduce(
      (sum, t) => sum + t.summary.activeNodeCount,
      0
    );
    const projectShadowCostUsd = round8(
      combinedTrees.reduce((sum, t) => sum + t.shadowCostUsd, 0)
    );
    const projectCacheSavedUsd = round8(
      combinedTrees.reduce((sum, t) => sum + t.cacheSavedUsd, 0)
    );
    projectsWithMeta.push({
      group: {
        projectKey: bucket.projectKey,
        projectName: bucket.projectName,
        workspaceUris: Array.from(bucket.workspaceUris),
        runningCount,
        trees: combinedTrees.map((t) => t.summary),
        ...hasFinOpsSource ? {
          shadowCostUsd: projectShadowCostUsd,
          cacheSavedUsd: projectCacheSavedUsd
        } : {}
      },
      maxLastModifiedMs: bucket.maxLastModifiedMs
    });
  }
  projectsWithMeta.sort((a, b) => {
    const activeDiff = (b.group.runningCount > 0 ? 1 : 0) - (a.group.runningCount > 0 ? 1 : 0);
    if (activeDiff !== 0) {
      return activeDiff;
    }
    if (b.group.runningCount !== a.group.runningCount) {
      return b.group.runningCount - a.group.runningCount;
    }
    if (b.maxLastModifiedMs !== a.maxLastModifiedMs) {
      return b.maxLastModifiedMs - a.maxLastModifiedMs;
    }
    const nameCmp = compareStringAsc(
      a.group.projectName.toLowerCase(),
      b.group.projectName.toLowerCase()
    );
    if (nameCmp !== 0) {
      return nameCmp;
    }
    return compareStringAsc(a.group.projectKey, b.group.projectKey);
  });
  const rollingCutoffMs = nowMs - ROLLING_5H_WINDOW_MS;
  const burnerCandidates = treeRecords.filter((rec) => {
    const in5hWindow = rec.summary.activeNodeCount > 0 || rec.maxLastModifiedMs >= rollingCutoffMs;
    const hasConsumption = rec.positiveConsumed5hPct > 0 || rec.totalTokens > 0;
    return (in5hWindow || rec.positiveConsumed5hPct > 0) && hasConsumption;
  });
  burnerCandidates.sort((a, b) => {
    if (b.positiveConsumed5hPct !== a.positiveConsumed5hPct) {
      return b.positiveConsumed5hPct - a.positiveConsumed5hPct;
    }
    if (b.totalTokens !== a.totalTokens) {
      return b.totalTokens - a.totalTokens;
    }
    if (b.maxLastModifiedMs !== a.maxLastModifiedMs) {
      return b.maxLastModifiedMs - a.maxLastModifiedMs;
    }
    return compareStringAsc(a.summary.rootCascadeId, b.summary.rootCascadeId);
  });
  const topQuotaBurners = burnerCandidates.slice(0, 5).map((rec, idx) => ({
    rank: idx + 1,
    rootCascadeId: rec.summary.rootCascadeId,
    title: rec.summary.rootTitle,
    projectName: rec.projectIdentity.projectName,
    dominantModel: rec.dominantModel,
    dominantTier: rec.dominantTier,
    consumed5hPct: rec.positiveConsumed5hPct,
    delta5hPct: rec.positiveConsumed5hPct,
    totalTokens: rec.totalTokens,
    lastActiveAt: rec.maxLastModifiedIso,
    isRunning: rec.summary.activeNodeCount > 0,
    ...hasFinOpsSource ? {
      shadowCostUsd: rec.shadowCostUsd,
      cacheSavedUsd: rec.cacheSavedUsd
    } : {}
  }));
  let topCostBurners;
  let finOpsSummary;
  if (hasFinOpsSource) {
    const windowEntries = [];
    for (const rec of treeRecords) {
      const in5hWindow = rec.summary.activeNodeCount > 0 || rec.maxLastModifiedMs >= rollingCutoffMs;
      if (in5hWindow) {
        windowEntries.push(...rec.finOpsEntries);
      }
    }
    finOpsSummary = aggregateFinOpsSummary(windowEntries, "5h Window", effectivePolicyMode);
    const costCandidates = [...burnerCandidates].sort((a, b) => {
      if (b.shadowCostUsd !== a.shadowCostUsd) {
        return b.shadowCostUsd - a.shadowCostUsd;
      }
      if (b.totalTokens !== a.totalTokens) {
        return b.totalTokens - a.totalTokens;
      }
      if (b.maxLastModifiedMs !== a.maxLastModifiedMs) {
        return b.maxLastModifiedMs - a.maxLastModifiedMs;
      }
      return compareStringAsc(a.summary.rootCascadeId, b.summary.rootCascadeId);
    });
    topCostBurners = costCandidates.slice(0, 5).map((rec, idx) => ({
      rank: idx + 1,
      rootCascadeId: rec.summary.rootCascadeId,
      title: rec.summary.rootTitle,
      projectName: rec.projectIdentity.projectName,
      dominantModel: rec.dominantModel,
      dominantTier: rec.dominantTier,
      consumed5hPct: rec.positiveConsumed5hPct,
      delta5hPct: rec.positiveConsumed5hPct,
      totalTokens: rec.totalTokens,
      lastActiveAt: rec.maxLastModifiedIso,
      isRunning: rec.summary.activeNodeCount > 0,
      shadowCostUsd: rec.shadowCostUsd,
      cacheSavedUsd: rec.cacheSavedUsd
    }));
  }
  return {
    generatedAt,
    hostConnected: input.hostConnected,
    activeHeadline: {
      runningRoots,
      runningSubagents,
      totalRunningNodes: runningRoots + runningSubagents,
      modelHistogram
    },
    projects: projectsWithMeta.map((p) => p.group),
    topQuotaBurners,
    ...topCostBurners !== void 0 ? { topCostBurners } : {},
    ...finOpsSummary !== void 0 ? { finOpsSummary } : {},
    quota: input.quota
  };
}

// src/core/quota-calculator.ts
var FIVE_MIN_MS = 5 * 60 * 1e3;
var RESET_HYSTERESIS = 5e-3;
function round82(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * 1e8) / 1e8;
}
function formatResetCountdown(resetTime, nowMs = Date.now()) {
  if (!resetTime || typeof resetTime !== "string") {
    return { resetInSeconds: null, resetInLabel: "\u2014" };
  }
  const targetMs = Date.parse(resetTime);
  if (!Number.isFinite(targetMs)) {
    return { resetInSeconds: null, resetInLabel: "\u2014" };
  }
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1e3));
  if (diffSec <= 0) {
    return { resetInSeconds: 0, resetInLabel: "0m" };
  }
  if (diffSec < 3600) {
    return { resetInSeconds: diffSec, resetInLabel: `${Math.ceil(diffSec / 60)}m` };
  }
  if (diffSec < 86400) {
    const hours2 = Math.floor(diffSec / 3600);
    const mins = Math.floor(diffSec % 3600 / 60);
    return { resetInSeconds: diffSec, resetInLabel: `${hours2}h ${mins}m` };
  }
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor(diffSec % 86400 / 3600);
  return { resetInSeconds: diffSec, resetInLabel: `${days}d ${hours}h` };
}
function computeBurnRate5hPctPerMin(samples, nowMs) {
  if (!Array.isArray(samples) || samples.length < 2) {
    return null;
  }
  const valid = samples.filter(
    (s) => Number.isFinite(s.tsMs) && Number.isFinite(s.remainingFraction) && s.remainingFraction >= 0 && s.remainingFraction <= 1
  ).sort((a, b) => a.tsMs - b.tsMs);
  if (valid.length < 2) {
    return null;
  }
  const refMs = nowMs !== void 0 && Number.isFinite(nowMs) ? nowMs : valid[valid.length - 1].tsMs;
  const windowSamples = valid.filter((s) => s.tsMs >= refMs - FIVE_MIN_MS && s.tsMs <= refMs);
  if (windowSamples.length < 2) {
    return null;
  }
  const elapsedMs = windowSamples[windowSamples.length - 1].tsMs - windowSamples[0].tsMs;
  if (elapsedMs < 1e4) {
    return null;
  }
  let positiveDropsPct = 0;
  for (let i = 1; i < windowSamples.length; i += 1) {
    const drop = windowSamples[i - 1].remainingFraction - windowSamples[i].remainingFraction;
    if (drop > 0) {
      positiveDropsPct += drop * 100;
    }
  }
  if (positiveDropsPct <= 0) {
    return null;
  }
  const elapsedMinutes = elapsedMs / 6e4;
  return elapsedMinutes > 0 ? round82(positiveDropsPct / elapsedMinutes) : null;
}
function updateCascadeQuotaBaselines(input) {
  const nextBaselines = {};
  for (const [cid, entry] of Object.entries(input.prevBaselines)) {
    nextBaselines[cid] = { ...entry };
  }
  const dedupedSignals = /* @__PURE__ */ new Map();
  for (const signal of input.activeCascades) {
    if (!signal.cascadeId) continue;
    const prev = dedupedSignals.get(signal.cascadeId);
    if (!prev) {
      dedupedSignals.set(signal.cascadeId, { ...signal });
    } else {
      dedupedSignals.set(signal.cascadeId, {
        cascadeId: signal.cascadeId,
        isRunning: prev.isRunning || signal.isRunning,
        stepCountIncremented: Boolean(prev.stepCountIncremented || signal.stepCountIncremented),
        tokenDelta: Math.max(0, prev.tokenDelta ?? 0) + Math.max(0, signal.tokenDelta ?? 0)
      });
    }
  }
  const ensureBaseline = (cid) => {
    const existing = nextBaselines[cid];
    if (existing) {
      return existing;
    }
    const created = {
      firstSeenAt: input.nowIso,
      baseline5hFraction: input.currGlobal5hFraction,
      last5hFraction: input.currGlobal5hFraction,
      delta5hPct: 0
    };
    nextBaselines[cid] = created;
    return created;
  };
  for (const cid of dedupedSignals.keys()) {
    ensureBaseline(cid);
  }
  for (const cid of input.allKnownCascadeIds ?? []) {
    if (cid) ensureBaseline(cid);
  }
  const prevGlobal = input.prevGlobal5hFraction;
  const currGlobal = input.currGlobal5hFraction;
  if (currGlobal === null || !Number.isFinite(currGlobal)) {
    return nextBaselines;
  }
  if (prevGlobal === null || !Number.isFinite(prevGlobal)) {
    for (const entry of Object.values(nextBaselines)) {
      if (entry.baseline5hFraction === null) {
        entry.baseline5hFraction = currGlobal;
      }
      entry.last5hFraction = currGlobal;
    }
    return nextBaselines;
  }
  if (currGlobal > prevGlobal + RESET_HYSTERESIS) {
    for (const entry of Object.values(nextBaselines)) {
      entry.baseline5hFraction = currGlobal;
      entry.last5hFraction = currGlobal;
      entry.delta5hPct = Math.max(0, entry.delta5hPct);
    }
    return nextBaselines;
  }
  if (currGlobal <= prevGlobal) {
    const tickDropPct = round82(Math.max(0, (prevGlobal - currGlobal) * 100));
    if (tickDropPct > 0) {
      const attributed = Array.from(dedupedSignals.values()).filter(
        (c) => c.isRunning || c.stepCountIncremented || (c.tokenDelta ?? 0) > 0
      );
      if (attributed.length > 0) {
        const totalTokenDelta = attributed.reduce(
          (sum, c) => sum + Math.max(0, c.tokenDelta ?? 0),
          0
        );
        for (const sig of attributed) {
          const entry = ensureBaseline(sig.cascadeId);
          const share = totalTokenDelta > 0 ? tickDropPct * (Math.max(0, sig.tokenDelta ?? 0) / totalTokenDelta) : tickDropPct / attributed.length;
          entry.delta5hPct = round82(Math.max(0, entry.delta5hPct + share));
        }
      }
    }
  }
  for (const entry of Object.values(nextBaselines)) {
    entry.last5hFraction = currGlobal;
  }
  return nextBaselines;
}
function toBucketView(rawBucket, groupId, nowMs) {
  const bucketId = (rawBucket.bucketId ?? "").trim();
  const displayName = (rawBucket.displayName ?? bucketId) || "Quota";
  const hasNumericFraction = typeof rawBucket.remainingFraction === "number" && Number.isFinite(rawBucket.remainingFraction);
  const rawFraction = hasNumericFraction ? rawBucket.remainingFraction : 0;
  const remainingFraction = Math.min(1, Math.max(0, rawFraction));
  const remainingPct = remainingFraction * 100;
  let remainingAmount;
  let hasAmountWithoutFraction = false;
  if (rawBucket.remainingAmount !== void 0) {
    const parsedAmount = typeof rawBucket.remainingAmount === "number" ? rawBucket.remainingAmount : typeof rawBucket.remainingAmount === "string" && rawBucket.remainingAmount.trim() !== "" ? Number(rawBucket.remainingAmount.trim()) : Number.NaN;
    remainingAmount = Number.isFinite(parsedAmount) && parsedAmount >= 0 ? parsedAmount : null;
    if (!hasNumericFraction) {
      hasAmountWithoutFraction = true;
    }
  }
  const resetTime = rawBucket.resetTime ?? null;
  const { resetInSeconds, resetInLabel } = formatResetCountdown(resetTime, nowMs);
  const inferredWindow = rawBucket.window?.trim() || (/week/i.test(`${bucketId} ${displayName}`) ? "weekly" : "5h");
  return {
    bucketId,
    ...groupId ? { groupId } : {},
    displayName,
    window: inferredWindow,
    remainingFraction,
    ...remainingAmount !== void 0 ? { remainingAmount } : {},
    remainingPct,
    resetTime,
    resetInSeconds,
    resetInLabel,
    isLowAlert: hasAmountWithoutFraction ? false : remainingPct < 15
  };
}
function normalizeQuotaSummary(raw, prevCache, activeTreeNodeIds = [], fetchedAt = (/* @__PURE__ */ new Date()).toISOString(), burnSamples = [], activeCascades, billingInput) {
  const parsedMs = Date.parse(fetchedAt);
  const nowMs = Number.isFinite(parsedMs) ? parsedMs : Date.now();
  const groups = raw?.response?.groups ?? raw?.groups ?? [];
  const buckets = [];
  for (const group of groups) {
    for (const rawBucket of group.buckets ?? []) {
      buckets.push(toBucketView(rawBucket, group.groupId, nowMs));
    }
  }
  const findSlot = (exactId, fallbackRe) => buckets.find((b) => b.bucketId === exactId) ?? buckets.find((b) => fallbackRe.test(`${b.bucketId} ${b.displayName}`)) ?? null;
  const gemini5h = findSlot("gemini-5h", /gemini.*5h/i);
  const geminiWeekly = findSlot("gemini-weekly", /gemini.*week/i);
  const thirdParty5h = findSlot("3p-5h", /(?:3p|third[-_ ]?party|claude).*5h/i);
  const thirdPartyWeekly = findSlot("3p-weekly", /(?:3p|third[-_ ]?party|claude).*week/i);
  const uniqueTreeIds = Array.from(new Set(activeTreeNodeIds.filter(Boolean)));
  const effectiveSignals = activeCascades !== void 0 ? activeCascades : uniqueTreeIds.map((cascadeId) => ({
    cascadeId,
    isRunning: true
  }));
  const prevGlobal5hFraction = prevCache?.quota?.gemini5h?.remainingFraction ?? null;
  const currGlobal5hFraction = gemini5h?.remainingFraction ?? null;
  const cascadeBaselines = updateCascadeQuotaBaselines({
    prevBaselines: prevCache?.cascadeBaselines ?? {},
    prevGlobal5hFraction,
    currGlobal5hFraction,
    activeCascades: effectiveSignals,
    allKnownCascadeIds: uniqueTreeIds,
    nowIso: fetchedAt
  });
  let treeNetDelta5hPct = null;
  if (uniqueTreeIds.length > 0) {
    let hasAnyBaseline = false;
    let totalDelta = 0;
    for (const cid of uniqueTreeIds) {
      const entry = cascadeBaselines[cid];
      if (entry) {
        hasAnyBaseline = true;
        totalDelta += Math.max(0, entry.delta5hPct);
      }
    }
    if (hasAnyBaseline) {
      treeNetDelta5hPct = round82(totalDelta);
    }
  }
  const burnRate5hPctPerMin = computeBurnRate5hPctPerMin(burnSamples, nowMs);
  const billingRegime = detectBillingRegime({
    quotaRaw: raw,
    quotaBuckets: buckets,
    ...billingInput ?? {}
  });
  return {
    quota: {
      fetchedAt,
      buckets,
      gemini5h,
      geminiWeekly,
      thirdParty5h,
      thirdPartyWeekly,
      treeNetDelta5hPct,
      burnRate5hPctPerMin,
      billingRegime
    },
    cascadeBaselines
  };
}
function evaluateSmartGovernanceBanner(treeNodes, gemini5hRemainingPct, burnRatePctPerMin, config) {
  const heavyConcurrentCount = treeNodes.filter(
    (node) => node.phase !== "IDLE" && node.phase !== "ERROR_OR_QUOTA" && node.servedModel.tier === "apex"
  ).length;
  const alertCount = config.smartThresholds.heavyConcurrentAlertCount;
  const quotaThreshold = config.smartThresholds.heavyQuotaThresholdPct;
  const effectiveRemaining = gemini5hRemainingPct ?? 100;
  const active = heavyConcurrentCount >= alertCount && effectiveRemaining < quotaThreshold;
  if (!active) {
    return {
      active: false,
      heavyConcurrentCount,
      gemini5hRemainingPct,
      estimatedBurnPctPerMin: burnRatePctPerMin,
      message: null
    };
  }
  const burnSuffix = burnRatePctPerMin !== null && Number.isFinite(burnRatePctPerMin) && burnRatePctPerMin > 0 ? `\u9884\u8BA1\u6BCF\u5206\u949F\u6D88\u8017 ~${burnRatePctPerMin.toFixed(1)}% 5h \u914D\u989D` : "\u5EFA\u8BAE\u5C06\u63A2\u7D22\u7C7B\u5B50\u4EE3\u7406\u5207\u6362\u4E3A Helium / Flash";
  return {
    active: true,
    heavyConcurrentCount,
    gemini5hRemainingPct,
    estimatedBurnPctPerMin: burnRatePctPerMin,
    message: `\u{1F4A1} \u5F53\u524D\u6709 ${heavyConcurrentCount} \u4E2A\u8282\u70B9\u5E76\u53D1\u8FD0\u884C\u4E8E Apex \u65D7\u8230\u6A21\u578B\uFF085h \u4F59\u91CF ${effectiveRemaining.toFixed(1)}%\uFF09\uFF0C${burnSuffix}`
  };
}

// src/core/timeline-builder.ts
function parseTimestamp(raw) {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) {
      return { ms: null, iso: null };
    }
    const ms = raw < 1e11 ? raw * 1e3 : raw;
    return { ms, iso: new Date(ms).toISOString() };
  }
  if (typeof raw !== "string") {
    return { ms: null, iso: null };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ms: null, iso: null };
  }
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num) && num > 0) {
      const ms = num < 1e11 ? num * 1e3 : num;
      return { ms, iso: new Date(ms).toISOString() };
    }
    return { ms: null, iso: null };
  }
  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) {
    return { ms: null, iso: null };
  }
  return { ms: parsedMs, iso: trimmed };
}
function parseValidMs3(iso) {
  if (!iso || typeof iso !== "string") {
    return null;
  }
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}
function compareStringAsc2(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
function compareSortableTurnsAsc(a, b) {
  if (a.sortTimeMs !== b.sortTimeMs) {
    return a.sortTimeMs - b.sortTimeMs;
  }
  if (a.depth !== b.depth) {
    return a.depth - b.depth;
  }
  if (a.spawnStepIndex !== b.spawnStepIndex) {
    return a.spawnStepIndex - b.spawnStepIndex;
  }
  const roleCmp = compareStringAsc2(a.roleKey, b.roleKey);
  if (roleCmp !== 0) {
    return roleCmp;
  }
  const cidCmp = compareStringAsc2(a.cascadeId, b.cascadeId);
  if (cidCmp !== 0) {
    return cidCmp;
  }
  if (a.firstStepIndex !== b.firstStepIndex) {
    return a.firstStepIndex - b.firstStepIndex;
  }
  if (a.minStepIndex !== b.minStepIndex) {
    return a.minStepIndex - b.minStepIndex;
  }
  return a.entryIndex - b.entryIndex;
}
function buildTimelineTurns(input) {
  const activeCid = input.activeConversationId?.trim() ?? "";
  if (!activeCid) {
    return {
      rootCascadeId: null,
      scope: input.scope,
      turns: []
    };
  }
  const activeNode = input.nodesByCascadeId[activeCid];
  const rootCascadeId = activeNode?.rootCascadeId ?? activeCid;
  let candidateIds;
  if (input.scope === "conversation") {
    candidateIds = [activeCid];
  } else {
    const treeIds = Object.values(input.nodesByCascadeId).filter((node) => node.rootCascadeId === rootCascadeId).map((node) => node.cascadeId);
    if (!treeIds.includes(activeCid)) {
      treeIds.push(activeCid);
    }
    candidateIds = Array.from(new Set(treeIds));
  }
  const records = [];
  for (const cascadeId of candidateIds) {
    const entries = input.generatorMetadataByCascade[cascadeId];
    if (!Array.isArray(entries) || entries.length === 0) {
      continue;
    }
    const node = input.nodesByCascadeId[cascadeId];
    const cascadeTitle = node?.title || `Cascade ${cascadeId.slice(0, 8)}`;
    const role = node?.role ?? null;
    const nodeModifiedMs = parseValidMs3(node?.lastModifiedTime) ?? 0;
    const depth = node?.depth ?? 0;
    const spawnStepIndex = node?.spawnStepIndex ?? Number.MAX_SAFE_INTEGER;
    const roleKey = (role || cascadeTitle || cascadeId).toLowerCase();
    for (let entryIndex = 0; entryIndex < entries.length; entryIndex += 1) {
      const entry = entries[entryIndex];
      const chatModel = entry?.chatModel;
      if (!chatModel) {
        continue;
      }
      const stepIndices = Array.isArray(entry.stepIndices) ? entry.stepIndices.filter((idx) => typeof idx === "number" && Number.isFinite(idx)).map((idx) => Math.trunc(idx)) : [];
      const firstStepIndex = stepIndices.length > 0 ? stepIndices[0] : Number.MAX_SAFE_INTEGER;
      const minStepIndex = stepIndices.length > 0 ? Math.min(...stepIndices) : Number.MAX_SAFE_INTEGER;
      const rawTs = chatModel.chatStartMetadata?.createdAt ?? chatModel.createdAt ?? chatModel.timestamp ?? null;
      const parsedTs = parseTimestamp(rawTs);
      const sortTimeMs = parsedTs.ms ?? nodeModifiedMs;
      const reqRaw = chatModel.customMetadata?.model_enum?.trim() || (node?.requestedModel?.raw && node.requestedModel.raw !== "unknown" ? node.requestedModel.raw : null);
      const routing = reconcileRequestedVsServed({
        catalog: input.modelCatalog,
        requestedModelRaw: reqRaw,
        requestedSource: node?.requestedModel?.source,
        latestGenMeta: entry
      });
      const requestedLabel = routing.requestedModel.raw !== "unknown" ? routing.requestedModel.displayName : node?.requestedModel?.displayName && node.requestedModel.displayName !== "Unknown" ? node.requestedModel.displayName : routing.requestedModel.displayName;
      const ttftMs = parseDurationMs(chatModel.timeToFirstToken);
      const streamingMs = parseDurationMs(chatModel.streamingDuration);
      const totalMs = ttftMs + streamingMs;
      const usage = chatModel.usage;
      const inputTokens = toIntToken(usage?.inputTokens);
      const cacheReadTokens = toIntToken(usage?.cacheReadTokens);
      const cacheHitPct = computeCacheHitPct(inputTokens, cacheReadTokens);
      const outputTokens = toIntToken(usage?.outputTokens);
      const thinkingOutputTokens = toIntToken(usage?.thinkingOutputTokens);
      const responseOutputTokens = toIntToken(usage?.responseOutputTokens) || Math.max(0, outputTokens - thinkingOutputTokens);
      const thinkingRatioPct = outputTokens > 0 ? Math.min(100, thinkingOutputTokens / outputTokens * 100) : 0;
      const ctxMeta = chatModel.chatStartMetadata?.contextWindowMetadata;
      const contextUsedTokens = toIntToken(ctxMeta?.estimatedTokensUsed);
      const contextMaxTokens = toIntToken(ctxMeta?.maxContextTokens);
      const contextPct = contextMaxTokens > 0 ? Math.min(100, Math.max(0, contextUsedTokens / contextMaxTokens * 100)) : 0;
      const deltaKey = stepIndices.length > 0 ? `${cascadeId}:${minStepIndex}` : `${cascadeId}:${entryIndex}`;
      const rawTurnDelta = input.turnDeltaQuotaByKey?.[deltaKey];
      const deltaQuota5hPct = typeof rawTurnDelta === "number" && Number.isFinite(rawTurnDelta) && rawTurnDelta >= 0 ? rawTurnDelta : null;
      const apiProvider = typeof usage?.apiProvider === "string" && usage.apiProvider.trim() ? usage.apiProvider.trim() : null;
      records.push({
        cascadeId,
        sortTimeMs,
        turnTimestampMs: parsedTs.ms,
        depth,
        spawnStepIndex,
        roleKey,
        firstStepIndex,
        minStepIndex,
        entryIndex,
        requestedRaw: reqRaw,
        effortTier: routing.servedModel.effortTier,
        routingStatus: routing.routingStatus,
        turn: {
          cascadeId,
          cascadeTitle,
          role,
          stepIndices,
          timestamp: parsedTs.iso,
          requestedLabel,
          servedModelDisplayName: routing.servedModel.displayName,
          responseModel: routing.servedModel.responseModel,
          tier: routing.servedModel.tier,
          ttftMs,
          streamingMs,
          totalMs,
          inputTokens,
          cacheReadTokens,
          cacheHitPct,
          outputTokens,
          thinkingOutputTokens,
          responseOutputTokens,
          thinkingRatioPct,
          retryCount: routing.retryCount,
          contextUsedTokens,
          contextMaxTokens,
          contextPct,
          deltaQuota5hPct,
          apiProvider
        }
      });
    }
  }
  if (records.length === 0) {
    return {
      rootCascadeId,
      scope: input.scope,
      turns: []
    };
  }
  records.sort(compareSortableTurnsAsc);
  const prevServedKeyByCascade = /* @__PURE__ */ new Map();
  const prevTurnTsMsByCascade = /* @__PURE__ */ new Map();
  const prevTurnCacheReadByCascade = /* @__PURE__ */ new Map();
  const chronologicalTurns = records.map((rec, idx) => {
    const servedKey = (rec.turn.responseModel || rec.turn.servedModelDisplayName || "").trim().toLowerCase();
    const hadPrev = prevServedKeyByCascade.has(rec.cascadeId);
    const prevKey = prevServedKeyByCascade.get(rec.cascadeId);
    const routingChangedFromPrevTurn = hadPrev && prevKey !== servedKey;
    prevServedKeyByCascade.set(rec.cascadeId, servedKey);
    const prevTurnTsMs = prevTurnTsMsByCascade.get(rec.cascadeId) ?? null;
    const prevTurnCacheReadTokens = prevTurnCacheReadByCascade.get(rec.cascadeId) ?? null;
    const turnFinOps = computeTurnFinOpsMetrics({
      responseModel: rec.turn.responseModel,
      modelDisplayName: rec.turn.servedModelDisplayName,
      tier: rec.turn.tier,
      inputTokens: rec.turn.inputTokens,
      cacheReadTokens: rec.turn.cacheReadTokens,
      outputTokens: rec.turn.outputTokens,
      thinkingOutputTokens: rec.turn.thinkingOutputTokens,
      responseOutputTokens: rec.turn.responseOutputTokens,
      thinkingRatioPct: rec.turn.thinkingRatioPct,
      tsMs: rec.turnTimestampMs,
      prevTurnTsMs,
      prevTurnCacheReadTokens,
      policyMode: input.cachePolicy ?? "auto",
      preview2027CachePricing: input.preview2027CachePricing,
      pricingOverrides: input.pricingOverrides
    });
    prevTurnTsMsByCascade.set(rec.cascadeId, rec.turnTimestampMs);
    prevTurnCacheReadByCascade.set(rec.cascadeId, rec.turn.cacheReadTokens);
    return {
      turnIndex: idx + 1,
      ...rec.turn,
      routingChangedFromPrevTurn,
      turnFinOps
    };
  });
  const indicesByCascade = /* @__PURE__ */ new Map();
  for (let i = 0; i < records.length; i += 1) {
    const cid = records[i].cascadeId;
    const list = indicesByCascade.get(cid);
    if (list) {
      list.push(i);
    } else {
      indicesByCascade.set(cid, [i]);
    }
  }
  const splitByCascade = /* @__PURE__ */ new Map();
  for (const [cid, indices] of indicesByCascade.entries()) {
    const steps = input.stepsByCascade?.[cid];
    const rawStepOffset = input.stepOffsetByCascade?.[cid];
    const stepOffset = typeof rawStepOffset === "number" && Number.isFinite(rawStepOffset) && rawStepOffset > 0 ? Math.trunc(rawStepOffset) : 0;
    const signals = indices.map((recIdx) => {
      const rec = records[recIdx];
      const localIndices = stepOffset > 0 ? rec.turn.stepIndices.map((sIdx) => sIdx - stepOffset) : rec.turn.stepIndices;
      const stepSig = extractTurnStepSignals(steps, localIndices);
      return {
        cascadeId: cid,
        requestedRaw: rec.requestedRaw,
        requestedDisplayName: rec.turn.requestedLabel,
        servedDisplayName: rec.turn.servedModelDisplayName,
        responseModel: rec.turn.responseModel,
        tier: rec.turn.tier,
        effortTier: rec.effortTier,
        retryCount: rec.turn.retryCount,
        routingStatus: rec.routingStatus,
        stepIndices: rec.turn.stepIndices,
        totalMs: rec.turn.totalMs,
        totalTokens: rec.turn.inputTokens + rec.turn.cacheReadTokens + rec.turn.outputTokens,
        currTurnStepNames: stepSig.toolNames,
        currTurnTextHint: stepSig.hasPlanReviewHint ? "[plan review due]" : null
      };
    });
    const detected = detectOrchestratorSessionTurns(signals);
    splitByCascade.set(cid, detected.splitSummary);
    for (let j = 0; j < indices.length; j += 1) {
      const recIdx = indices[j];
      const meta = detected.perTurn[j].meta;
      chronologicalTurns[recIdx].orchestratorRole = meta.orchestratorRole;
      chronologicalTurns[recIdx].transitionKind = meta.transitionKind;
      chronologicalTurns[recIdx].plannerModelLabel = meta.plannerModelLabel;
      chronologicalTurns[recIdx].executorModelLabel = meta.executorModelLabel;
    }
  }
  let orchestratorSplit;
  if (input.scope === "conversation") {
    orchestratorSplit = splitByCascade.get(activeCid);
  } else {
    const activeSplit = splitByCascade.get(activeCid);
    const rootSplit = splitByCascade.get(rootCascadeId);
    if (activeSplit?.isOrchestratorSession) {
      orchestratorSplit = activeSplit;
    } else if (rootSplit?.isOrchestratorSession) {
      orchestratorSplit = rootSplit;
    } else {
      for (const candidate of splitByCascade.values()) {
        if (candidate.isOrchestratorSession) {
          orchestratorSplit = candidate;
          break;
        }
      }
      if (!orchestratorSplit) {
        orchestratorSplit = activeSplit ?? rootSplit;
      }
    }
  }
  return {
    rootCascadeId,
    scope: input.scope,
    turns: chronologicalTurns.reverse(),
    ...orchestratorSplit ? { orchestratorSplit } : {}
  };
}

// src/rpc/ls-client.ts
var READONLY_LS_METHODS = /* @__PURE__ */ new Set([
  "GetCascadeModelConfigData",
  "RetrieveUserQuotaSummary",
  "GetAllCascadeTrajectories",
  "GetCascadeTrajectoryGeneratorMetadata",
  "GetCascadeTrajectorySteps"
]);
var FORBIDDEN_LS_METHODS = /* @__PURE__ */ new Set([
  "DeleteCascadeTrajectory",
  "UpdateConversationAnnotations",
  "JetboxWriteState",
  "DeletePlugin",
  "InstallCustomization",
  "GetCascadeTrajectory"
]);
var ReadonlyRpcViolationError = class extends Error {
  method;
  constructor(method, reason) {
    super(
      reason ?? `Blocked non-readonly or unapproved LanguageServerService RPC method: "${method}"`
    );
    this.name = "ReadonlyRpcViolationError";
    this.method = method;
  }
};
var LsConnectionError = class extends Error {
  statusCode;
  code;
  constructor(message, details) {
    super(message);
    this.name = "LsConnectionError";
    this.statusCode = details?.statusCode;
    this.code = details?.code;
    if (details?.cause !== void 0) {
      this.cause = details.cause;
    }
  }
};
function normalizeLsBaseUrl(rawAddress) {
  const trimmed = (rawAddress ?? "").trim();
  if (!trimmed) {
    return "";
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, "");
}
var ReadOnlyLsClient = class {
  baseUrl;
  csrfToken;
  timeoutMs;
  fetchFn;
  constructor(options = {}) {
    const rawAddress = options.address ?? process.env.ANTIGRAVITY_LS_ADDRESS;
    const rawCsrf = options.csrfToken ?? process.env.ANTIGRAVITY_CSRF_TOKEN;
    this.baseUrl = normalizeLsBaseUrl(rawAddress);
    this.csrfToken = (rawCsrf ?? "").trim();
    this.timeoutMs = typeof options.timeoutMs === "number" && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? Math.trunc(options.timeoutMs) : 2500;
    this.fetchFn = options.fetchFn ?? globalThis.fetch;
  }
  isConfigured() {
    return this.baseUrl.length > 0 && this.csrfToken.length > 0;
  }
  /**
   * Synchronously enforces the read-only method allowlist before constructing any URL or invoking fetch.
   */
  callReadonlyMethod(method, body = {}) {
    if (FORBIDDEN_LS_METHODS.has(method) || !READONLY_LS_METHODS.has(method)) {
      throw new ReadonlyRpcViolationError(method);
    }
    return this.dispatchReadonlyRpc(method, body);
  }
  async dispatchReadonlyRpc(method, body) {
    if (!this.isConfigured()) {
      throw new LsConnectionError("LS_NOT_CONFIGURED", { code: "LS_NOT_CONFIGURED" });
    }
    if (typeof this.fetchFn !== "function") {
      throw new LsConnectionError("FETCH_UNAVAILABLE", { code: "FETCH_UNAVAILABLE" });
    }
    const url = `${this.baseUrl}/exa.language_server_pb.LanguageServerService/${method}`;
    let response;
    try {
      response = await this.fetchFn(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-codeium-csrf-token": this.csrfToken
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs)
      });
    } catch (err) {
      throw new LsConnectionError(
        `LS RPC ${method} transport error: ${err instanceof Error ? err.message : String(err)}`,
        { code: "LS_TRANSPORT_ERROR", cause: err }
      );
    }
    if (!response.ok) {
      let snippet = "";
      try {
        snippet = (await response.text()).slice(0, 200);
      } catch {
      }
      throw new LsConnectionError(
        `LS RPC ${method} failed with HTTP ${response.status}${snippet ? `: ${snippet}` : ""}`,
        { statusCode: response.status, code: "LS_HTTP_ERROR" }
      );
    }
    try {
      return await response.json();
    } catch (err) {
      throw new LsConnectionError(`LS RPC ${method} returned invalid JSON`, {
        code: "LS_INVALID_JSON",
        cause: err
      });
    }
  }
  getCascadeModelConfigData() {
    return this.callReadonlyMethod(
      "GetCascadeModelConfigData",
      {}
    );
  }
  retrieveUserQuotaSummary() {
    return this.callReadonlyMethod(
      "RetrieveUserQuotaSummary",
      {}
    );
  }
  getAllCascadeTrajectories() {
    return this.callReadonlyMethod(
      "GetAllCascadeTrajectories",
      {}
    );
  }
  getCascadeTrajectoryGeneratorMetadata(cascadeId) {
    const req = { cascadeId };
    return this.callReadonlyMethod(
      "GetCascadeTrajectoryGeneratorMetadata",
      req
    );
  }
  /**
   * L-004: Always requests tail steps via stepOffset + disableRehydration: true (never startIndex/endIndex).
   */
  getCascadeTrajectorySteps(cascadeId, stepCount) {
    const safeStepCount = typeof stepCount === "number" && Number.isFinite(stepCount) && stepCount > 0 ? Math.trunc(stepCount) : 0;
    const req = {
      cascadeId,
      stepOffset: Math.max(0, safeStepCount - 4),
      disableRehydration: true
    };
    return this.callReadonlyMethod(
      "GetCascadeTrajectorySteps",
      req
    );
  }
};

// src/state/state-dir.ts
var import_node_fs3 = require("node:fs");
var import_node_os2 = __toESM(require("node:os"), 1);
var import_node_path3 = __toESM(require("node:path"), 1);
var UUID_REGEX = /^[0-9a-f-]{36}$/i;
var RING_MAX_BYTES = 512 * 1024;
var FINOPS_LEDGER_MAX_BYTES = 1024 * 1024;
var atomicTmpSeq = 0;
function tryChmod(targetPath, mode) {
  if (process.platform === "win32") return;
  try {
    (0, import_node_fs3.chmodSync)(targetPath, mode);
  } catch {
  }
}
function isValidUuid(value) {
  return typeof value === "string" && UUID_REGEX.test(value);
}
function resolveStateDir(overrideDir) {
  const trimmedOverride = overrideDir?.trim();
  const envStateDir = process.env.ANTIGRAVITY_PULSE_STATE_DIR?.trim();
  const pluginData = process.env.PLUGIN_DATA?.trim();
  const appDataDir = process.env.ANTIGRAVITY_APP_DATA_DIR?.trim() || process.env.ANTIGRAVITY_DATA_DIR?.trim() || import_node_path3.default.join(import_node_os2.default.homedir(), ".gemini", "antigravity");
  if (trimmedOverride) return import_node_path3.default.resolve(trimmedOverride);
  if (envStateDir) return import_node_path3.default.resolve(envStateDir);
  if (pluginData) return import_node_path3.default.resolve(pluginData);
  const legacyDir = import_node_path3.default.join(appDataDir, "plugin_data", "antigravity-pulse");
  if ((0, import_node_fs3.existsSync)(legacyDir)) {
    return import_node_path3.default.resolve(legacyDir);
  }
  return import_node_path3.default.resolve(import_node_path3.default.join(appDataDir, "plugin_data", "model-pulse"));
}
function getStatePaths(overrideDir) {
  const stateDir = resolveStateDir(overrideDir);
  return {
    stateDir,
    eventsRing: import_node_path3.default.join(stateDir, "events.ring.jsonl"),
    eventsRingPrev: import_node_path3.default.join(stateDir, "events.ring.prev.jsonl"),
    finopsLedger: import_node_path3.default.join(stateDir, "finops-ledger.jsonl"),
    finopsLedgerPrev: import_node_path3.default.join(stateDir, "finops-ledger.prev.jsonl"),
    liveSnapshot: import_node_path3.default.join(stateDir, "live-snapshot.json"),
    modelMap: import_node_path3.default.join(stateDir, "model-map.json"),
    quotaCache: import_node_path3.default.join(stateDir, "quota-cache.json"),
    configPath: import_node_path3.default.join(stateDir, "config.json"),
    stampDedup: import_node_path3.default.join(stateDir, "stamp-dedup.json")
  };
}
function ensureStateDir(overrideDir) {
  const stateDir = resolveStateDir(overrideDir);
  (0, import_node_fs3.mkdirSync)(stateDir, { recursive: true, mode: 448 });
  tryChmod(stateDir, 448);
  return stateDir;
}
function writeJsonAtomic(filePath, data) {
  const parentDir = import_node_path3.default.dirname(filePath);
  if (!(0, import_node_fs3.existsSync)(parentDir)) {
    (0, import_node_fs3.mkdirSync)(parentDir, { recursive: true, mode: 448 });
    tryChmod(parentDir, 448);
  }
  atomicTmpSeq = atomicTmpSeq + 1 >>> 0;
  const suffix = `${process.pid}.${process.hrtime.bigint().toString(36)}.${atomicTmpSeq.toString(36)}`;
  const tmpPath = `${filePath}.${suffix}.tmp`;
  const serialized = `${JSON.stringify(data, null, 2)}
`;
  try {
    (0, import_node_fs3.writeFileSync)(tmpPath, serialized, { encoding: "utf8", mode: 384 });
    tryChmod(tmpPath, 384);
    (0, import_node_fs3.renameSync)(tmpPath, filePath);
  } catch (err) {
    try {
      if ((0, import_node_fs3.existsSync)(tmpPath)) {
        (0, import_node_fs3.unlinkSync)(tmpPath);
      }
    } catch {
    }
    throw err;
  }
}
function readJsonSafe(filePath, fallback) {
  try {
    if (!(0, import_node_fs3.existsSync)(filePath)) {
      return fallback;
    }
    const raw = (0, import_node_fs3.readFileSync)(filePath, "utf8");
    if (!raw.trim()) {
      return fallback;
    }
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

// src/state/config-store.ts
var ConfigValidationError = class extends RangeError {
  constructor(message) {
    super(message);
    this.name = "ConfigValidationError";
  }
};
var VALID_STAMP_MODES = /* @__PURE__ */ new Set(["smart", "every-turn", "off"]);
var VALID_HUD_SORT_MODES = /* @__PURE__ */ new Set([
  "active-first",
  "topology-tree"
]);
var VALID_TIMELINE_SCOPES = /* @__PURE__ */ new Set([
  "conversation",
  "tree"
]);
var PROTO_POLLUTION_KEYS2 = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var SAFE_MODEL_KEY_RE = /^[a-z0-9._-]{1,64}$/i;
var ALLOWED_ROOT_KEYS = /* @__PURE__ */ new Set([
  "version",
  "updatedAt",
  "inlineStampMode",
  "hudSortMode",
  "timelineScope",
  "stampOnOrchestratorHandoff",
  "preview2027CachePricing",
  "pricingOverrides",
  "smartThresholds",
  "pollIntervalsMs"
]);
var ALLOWED_PRICING_OVERRIDE_KEYS = /* @__PURE__ */ new Set([
  "inputUsdPer1M",
  "outputUsdPer1M",
  "cacheReadMultiplier",
  "cacheWriteMultiplier",
  "minCacheTtlMs",
  "pricingEstimated"
]);
var PCT_THRESHOLD_KEYS = /* @__PURE__ */ new Set([
  "contextWarnPct",
  "contextCriticalPct",
  "stampContextTriggerPct",
  "quotaLowTriggerPct",
  "heavyQuotaThresholdPct"
]);
var POLL_INTERVAL_KEYS = /* @__PURE__ */ new Set([
  "active",
  "idle",
  "quota",
  "modelConfig"
]);
var DEFAULT_PULSE_USER_CONFIG = {
  version: 1,
  inlineStampMode: "smart",
  hudSortMode: "active-first",
  timelineScope: "tree",
  stampOnOrchestratorHandoff: false,
  preview2027CachePricing: false,
  pricingOverrides: {},
  smartThresholds: {
    contextWarnPct: 70,
    contextCriticalPct: 85,
    stampContextTriggerPct: 75,
    quotaLowTriggerPct: 20,
    heavyConcurrentAlertCount: 3,
    heavyQuotaThresholdPct: 40
  },
  pollIntervalsMs: {
    active: 1e3,
    idle: 3e3,
    quota: 3e4,
    modelConfig: 3e4
  },
  updatedAt: (/* @__PURE__ */ new Date(0)).toISOString()
};
function isPlainRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function assertBoundedNumber(value, label, min, max, requireInteger = false) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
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
function validateConfigPatch(patch) {
  if (!isPlainRecord(patch)) {
    throw new ConfigValidationError("Config patch must be a plain JSON object");
  }
  const out = {};
  for (const key of Object.getOwnPropertyNames(patch)) {
    if (PROTO_POLLUTION_KEYS2.has(key)) {
      continue;
    }
    if (!ALLOWED_ROOT_KEYS.has(key)) {
      throw new ConfigValidationError(`Unknown config field: ${key}`);
    }
  }
  if (Object.hasOwn(patch, "version") && patch.version !== void 0) {
    if (patch.version !== 1) {
      throw new ConfigValidationError("Invalid version: only version 1 is supported");
    }
    out.version = 1;
  }
  if (Object.hasOwn(patch, "inlineStampMode") && patch.inlineStampMode !== void 0) {
    const mode = patch.inlineStampMode;
    if (typeof mode !== "string" || !VALID_STAMP_MODES.has(mode)) {
      throw new ConfigValidationError(
        `Invalid inlineStampMode: expected smart | every-turn | off`
      );
    }
    out.inlineStampMode = mode;
  }
  if (Object.hasOwn(patch, "hudSortMode") && patch.hudSortMode !== void 0) {
    const mode = patch.hudSortMode;
    if (typeof mode !== "string" || !VALID_HUD_SORT_MODES.has(mode)) {
      throw new ConfigValidationError(
        `Invalid hudSortMode: expected active-first | topology-tree`
      );
    }
    out.hudSortMode = mode;
  }
  if (Object.hasOwn(patch, "timelineScope") && patch.timelineScope !== void 0) {
    const scope = patch.timelineScope;
    if (typeof scope !== "string" || !VALID_TIMELINE_SCOPES.has(scope)) {
      throw new ConfigValidationError(
        `Invalid timelineScope: expected conversation | tree`
      );
    }
    out.timelineScope = scope;
  }
  if (Object.hasOwn(patch, "stampOnOrchestratorHandoff") && patch.stampOnOrchestratorHandoff !== void 0) {
    if (typeof patch.stampOnOrchestratorHandoff !== "boolean") {
      throw new ConfigValidationError("Invalid stampOnOrchestratorHandoff: expected boolean");
    }
    out.stampOnOrchestratorHandoff = patch.stampOnOrchestratorHandoff;
  }
  if (Object.hasOwn(patch, "preview2027CachePricing") && patch.preview2027CachePricing !== void 0) {
    if (typeof patch.preview2027CachePricing !== "boolean") {
      throw new ConfigValidationError("Invalid preview2027CachePricing: expected boolean");
    }
    out.preview2027CachePricing = patch.preview2027CachePricing;
  }
  if (Object.hasOwn(patch, "pricingOverrides") && patch.pricingOverrides !== void 0) {
    if (!isPlainRecord(patch.pricingOverrides)) {
      throw new ConfigValidationError("pricingOverrides must be a plain JSON object");
    }
    const rawOverrides = patch.pricingOverrides;
    const validatedOverrides = {};
    for (const modelKey of Object.getOwnPropertyNames(rawOverrides)) {
      if (PROTO_POLLUTION_KEYS2.has(modelKey)) {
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
      const validatedEntry = {};
      for (const field of Object.getOwnPropertyNames(rawEntry)) {
        if (PROTO_POLLUTION_KEYS2.has(field)) {
          continue;
        }
        if (!ALLOWED_PRICING_OVERRIDE_KEYS.has(field)) {
          throw new ConfigValidationError(
            `Unknown pricingOverrides.${modelKey} field: ${field}`
          );
        }
        const rawVal = rawEntry[field];
        if (rawVal === void 0) {
          continue;
        }
        if (field === "pricingEstimated") {
          if (typeof rawVal !== "boolean") {
            throw new ConfigValidationError(
              `Invalid pricingOverrides.${modelKey}.pricingEstimated: expected boolean`
            );
          }
          validatedEntry.pricingEstimated = rawVal;
        } else if (field === "inputUsdPer1M" || field === "outputUsdPer1M") {
          if (typeof rawVal !== "number" || !Number.isFinite(rawVal) || rawVal < 0) {
            throw new ConfigValidationError(
              `Invalid pricingOverrides.${modelKey}.${field}: expected finite non-negative number`
            );
          }
          validatedEntry[field] = rawVal;
        } else if (field === "cacheReadMultiplier" || field === "cacheWriteMultiplier") {
          validatedEntry[field] = assertBoundedNumber(
            rawVal,
            `pricingOverrides.${modelKey}.${field}`,
            0,
            10
          );
        } else if (field === "minCacheTtlMs") {
          validatedEntry.minCacheTtlMs = assertBoundedNumber(
            rawVal,
            `pricingOverrides.${modelKey}.minCacheTtlMs`,
            0,
            864e5
          );
        }
      }
      validatedOverrides[modelKey] = validatedEntry;
    }
    out.pricingOverrides = validatedOverrides;
  }
  if (Object.hasOwn(patch, "smartThresholds") && patch.smartThresholds !== void 0) {
    if (!isPlainRecord(patch.smartThresholds)) {
      throw new ConfigValidationError("smartThresholds must be an object");
    }
    const rawThresholds = patch.smartThresholds;
    const validatedThresholds = {};
    for (const key of Object.getOwnPropertyNames(rawThresholds)) {
      if (PROTO_POLLUTION_KEYS2.has(key)) {
        continue;
      }
      if (key === "heavyConcurrentAlertCount") {
        validatedThresholds.heavyConcurrentAlertCount = assertBoundedNumber(
          rawThresholds[key],
          "smartThresholds.heavyConcurrentAlertCount",
          1,
          100,
          true
        );
      } else if (PCT_THRESHOLD_KEYS.has(key)) {
        const typedKey = key;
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
  if (Object.hasOwn(patch, "pollIntervalsMs") && patch.pollIntervalsMs !== void 0) {
    if (!isPlainRecord(patch.pollIntervalsMs)) {
      throw new ConfigValidationError("pollIntervalsMs must be an object");
    }
    const rawPolls = patch.pollIntervalsMs;
    const validatedPolls = {};
    for (const key of Object.getOwnPropertyNames(rawPolls)) {
      if (PROTO_POLLUTION_KEYS2.has(key)) {
        continue;
      }
      if (POLL_INTERVAL_KEYS.has(key)) {
        const typedKey = key;
        validatedPolls[typedKey] = assertBoundedNumber(
          rawPolls[key],
          `pollIntervalsMs.${key}`,
          50,
          36e5
        );
      } else {
        throw new ConfigValidationError(`Unknown pollIntervalsMs field: ${key}`);
      }
    }
    out.pollIntervalsMs = validatedPolls;
  }
  return out;
}
function clonePricingOverrides(source) {
  const out = {};
  if (!source) {
    return out;
  }
  for (const key of Object.getOwnPropertyNames(source)) {
    if (PROTO_POLLUTION_KEYS2.has(key)) {
      continue;
    }
    out[key] = { ...source[key] };
  }
  return out;
}
function mergeConfig(base, patch) {
  const mergedOverrides = clonePricingOverrides(base.pricingOverrides);
  if (patch.pricingOverrides) {
    for (const key of Object.getOwnPropertyNames(patch.pricingOverrides)) {
      if (PROTO_POLLUTION_KEYS2.has(key)) {
        continue;
      }
      mergedOverrides[key] = {
        ...mergedOverrides[key] ?? {},
        ...patch.pricingOverrides[key]
      };
    }
  }
  return {
    version: 1,
    inlineStampMode: patch.inlineStampMode ?? base.inlineStampMode,
    hudSortMode: patch.hudSortMode ?? base.hudSortMode,
    timelineScope: patch.timelineScope ?? base.timelineScope,
    stampOnOrchestratorHandoff: patch.stampOnOrchestratorHandoff ?? base.stampOnOrchestratorHandoff,
    preview2027CachePricing: patch.preview2027CachePricing ?? base.preview2027CachePricing,
    pricingOverrides: mergedOverrides,
    smartThresholds: {
      ...base.smartThresholds,
      ...patch.smartThresholds ?? {}
    },
    pollIntervalsMs: {
      ...base.pollIntervalsMs,
      ...patch.pollIntervalsMs ?? {}
    },
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function loadConfig(overrideDir) {
  const { configPath } = getStatePaths(overrideDir);
  const raw = readJsonSafe(configPath, null);
  if (!isPlainRecord(raw)) {
    return {
      ...DEFAULT_PULSE_USER_CONFIG,
      pricingOverrides: clonePricingOverrides(DEFAULT_PULSE_USER_CONFIG.pricingOverrides),
      smartThresholds: { ...DEFAULT_PULSE_USER_CONFIG.smartThresholds },
      pollIntervalsMs: { ...DEFAULT_PULSE_USER_CONFIG.pollIntervalsMs }
    };
  }
  try {
    const validated = validateConfigPatch(raw);
    const merged = mergeConfig(DEFAULT_PULSE_USER_CONFIG, validated);
    if (typeof raw.updatedAt === "string" && raw.updatedAt.trim()) {
      merged.updatedAt = raw.updatedAt;
    }
    return merged;
  } catch {
    return {
      ...DEFAULT_PULSE_USER_CONFIG,
      pricingOverrides: clonePricingOverrides(DEFAULT_PULSE_USER_CONFIG.pricingOverrides),
      smartThresholds: { ...DEFAULT_PULSE_USER_CONFIG.smartThresholds },
      pollIntervalsMs: { ...DEFAULT_PULSE_USER_CONFIG.pollIntervalsMs }
    };
  }
}
function updateConfigPartial(patch, overrideDir) {
  const validated = validateConfigPatch(patch);
  const current = loadConfig(overrideDir);
  const next = mergeConfig(current, validated);
  ensureStateDir(overrideDir);
  const { configPath } = getStatePaths(overrideDir);
  writeJsonAtomic(configPath, next);
  return next;
}

// src/types/mcp-app.ts
var MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";
var MCP_APP_EXTENSION_KEY = "io.modelcontextprotocol/ui";
var MCP_APP_AGY_UI_META_KEY = "com.google.antigravity/ui";
var MCP_APP_COCKPIT_URI = "ui://model-pulse/cockpit.html";
var MCP_APP_CARD_URI = "ui://model-pulse/card.html";
var MCP_APP_COCKPIT_MAX_BYTES = 250 * 1024;
var MCP_APP_CARD_MAX_BYTES = 120 * 1024;
var MCP_APP_INIT_PAYLOAD_MAX_BYTES = 1024 * 1024;

// src/mcp/app-resources.ts
var import_node_fs4 = require("node:fs");
var import_node_path4 = __toESM(require("node:path"), 1);
var MCP_RESOURCE_NOT_FOUND_CODE = -32002;
var McpResourceNotFoundError = class extends Error {
  code = MCP_RESOURCE_NOT_FOUND_CODE;
  constructor(uri) {
    super(`Resource not found: ${uri}`);
    this.name = "McpResourceNotFoundError";
  }
};
var RESOURCE_SPECS = [
  {
    descriptor: {
      uri: MCP_APP_COCKPIT_URI,
      name: "model-pulse-cockpit",
      title: "Model Pulse Cockpit",
      description: "Interactive SEP-1865 MCP App cockpit for Model Pulse HUD, Timeline, and Fleet telemetry (Flexoki Light/Dark, zero external requests).",
      mimeType: MCP_APP_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
          csp: {
            connectDomains: [],
            resourceDomains: []
          }
        }
      }
    },
    fileName: "mcp-app-cockpit.html",
    maxBytes: MCP_APP_COCKPIT_MAX_BYTES
  },
  {
    descriptor: {
      uri: MCP_APP_CARD_URI,
      name: "model-pulse-card",
      title: "Model Pulse Status Card",
      description: "Compact non-scrolling SEP-1865 inline telemetry status card for Model Pulse (Flexoki Light/Dark, zero external requests).",
      mimeType: MCP_APP_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
          csp: {
            connectDomains: [],
            resourceDomains: []
          }
        },
        [MCP_APP_AGY_UI_META_KEY]: {
          scrollable: false
        }
      }
    },
    fileName: "mcp-app-card.html",
    maxBytes: MCP_APP_CARD_MAX_BYTES
  }
];
function cloneResourceMeta(meta) {
  const cloned = {
    ui: {
      prefersBorder: meta.ui.prefersBorder,
      ...meta.ui.csp ? {
        csp: {
          connectDomains: [...meta.ui.csp.connectDomains],
          resourceDomains: [...meta.ui.csp.resourceDomains]
        }
      } : {}
    }
  };
  const agyUi = meta[MCP_APP_AGY_UI_META_KEY];
  if (agyUi) {
    cloned[MCP_APP_AGY_UI_META_KEY] = { ...agyUi };
  }
  return cloned;
}
function resolveResourceFilePath(fileName, distDirOverride) {
  const trimmedOverride = distDirOverride?.trim();
  if (trimmedOverride) {
    return import_node_path4.default.join(import_node_path4.default.resolve(trimmedOverride), fileName);
  }
  if (typeof __dirname === "string" && __dirname.length > 0) {
    const siblingCandidate = import_node_path4.default.join(import_node_path4.default.resolve(__dirname), fileName);
    if ((0, import_node_fs4.existsSync)(siblingCandidate)) {
      return siblingCandidate;
    }
  }
  return import_node_path4.default.join(import_node_path4.default.resolve(process.cwd(), "dist"), fileName);
}
function listMcpAppResources() {
  return RESOURCE_SPECS.map((spec) => ({
    ...spec.descriptor,
    _meta: cloneResourceMeta(spec.descriptor._meta)
  }));
}
function readMcpAppResource(uri, options) {
  const spec = RESOURCE_SPECS.find((entry) => entry.descriptor.uri === uri);
  if (!spec) {
    throw new McpResourceNotFoundError(uri);
  }
  const filePath = resolveResourceFilePath(spec.fileName, options?.distDir);
  if (!(0, import_node_fs4.existsSync)(filePath)) {
    throw new Error(`MCP App resource bundle missing for ${uri}: ${filePath}`);
  }
  const rawBuffer = (0, import_node_fs4.readFileSync)(filePath);
  if (rawBuffer.byteLength > spec.maxBytes) {
    throw new Error(
      `MCP App resource ${uri} exceeds byte cap (${rawBuffer.byteLength} > ${spec.maxBytes} bytes)`
    );
  }
  return {
    contents: [
      {
        uri: spec.descriptor.uri,
        mimeType: MCP_APP_MIME_TYPE,
        text: rawBuffer.toString("utf8"),
        _meta: cloneResourceMeta(spec.descriptor._meta)
      }
    ]
  };
}

// src/mcp/embed-card.ts
var import_node_crypto2 = require("node:crypto");
var import_node_fs5 = require("node:fs");
var import_node_path5 = __toESM(require("node:path"), 1);
var import_node_url = require("node:url");
var VALID_TIERS = /* @__PURE__ */ new Set(["apex", "workhorse", "fast", "orchestrator", "alert"]);
function sanitizeTier(tier) {
  return tier && VALID_TIERS.has(tier) ? tier : "workhorse";
}
function clampPct(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}
function formatEffortBadge(effort) {
  switch (effort) {
    case "xhigh":
      return "XH";
    case "high":
      return "HIGH";
    case "medium":
      return "MED";
    case "low":
      return "LOW";
    case "flash":
      return "FLASH";
    case "auto":
      return "AUTO";
    default:
      return "";
  }
}
function formatPhaseBadge(node) {
  const dur = formatDurationCompact(node.phaseElapsedMs);
  switch (node.phase) {
    case "THINKING":
      return { label: `THINKING ${dur}`, isActive: true, isAlert: false };
    case "STREAMING": {
      const rate = node.streamingTokPerSec !== null && Number.isFinite(node.streamingTokPerSec) ? ` ${Math.round(node.streamingTokPerSec)}t/s` : "";
      return { label: `STREAMING${rate} ${dur}`, isActive: true, isAlert: false };
    }
    case "TOOL_RUNNING":
      return {
        label: `TOOL ${node.lastTool?.name ? node.lastTool.name : "run"} ${dur}`,
        isActive: true,
        isAlert: false
      };
    case "PRE_FLIGHT":
      return { label: `PRE-FLIGHT ${dur}`, isActive: true, isAlert: false };
    case "BLOCKED_APPROVAL":
      return { label: `BLOCKED ${dur}`, isActive: true, isAlert: true };
    case "ERROR_OR_QUOTA":
      return { label: "ERROR / QUOTA", isActive: false, isAlert: true };
    case "IDLE":
    default:
      return { label: "IDLE", isActive: false, isAlert: false };
  }
}
function formatShortPhase(phase, elapsedMs) {
  const dur = formatDurationCompact(elapsedMs);
  switch (phase) {
    case "THINKING":
      return `THINK ${dur}`;
    case "STREAMING":
      return `STREAM ${dur}`;
    case "TOOL_RUNNING":
      return `TOOL ${dur}`;
    case "PRE_FLIGHT":
      return `INIT ${dur}`;
    case "BLOCKED_APPROVAL":
      return `WAIT ${dur}`;
    case "ERROR_OR_QUOTA":
      return "ERR";
    case "IDLE":
    default:
      return "IDLE";
  }
}
function formatKindLabel(kind) {
  switch (kind) {
    case "root":
      return "Root";
    case "subagent":
      return "Subagent";
    case "workflow":
      return "Workflow";
    case "swarm_member":
      return "Swarm";
    default:
      return String(kind || "Node");
  }
}
function formatBucketCell(label, bucket, extraSub) {
  const pct = bucket ? formatPct(bucket.remainingPct, 1) : "\u2014";
  const reset = bucket?.resetInLabel ? escapeHtml(bucket.resetInLabel) : "\u2014";
  const level = bucket && bucket.remainingPct < 15 ? "alert" : bucket && bucket.remainingPct < 25 ? "warn" : "ok";
  const sub = extraSub ? escapeHtml(extraSub) : `reset ${reset}`;
  return [
    `<div class="fuel-cell" data-fuel-level="${level}">`,
    `  <span class="fuel-label">${escapeHtml(label)}</span>`,
    `  <span class="fuel-val tabular-nums">${escapeHtml(pct)}</span>`,
    `  <span class="fuel-sub tabular-nums">${sub}</span>`,
    `</div>`
  ].join("\n");
}
function buildRoutingPill(node) {
  const req = node.requestedModel.displayName || node.requestedModel.raw || "Unknown";
  const served = node.servedModel.displayName || node.servedModel.responseModel || "Pending";
  const servedId = node.servedModel.responseModel || node.servedModel.modelEnum;
  const eff = formatEffortBadge(node.servedModel.effortTier);
  const tier = node.retryCount > 0 || node.routingStatus === "mismatch_or_fallback" ? "alert" : sanitizeTier(node.servedModel.tier);
  const sameLabel = req.trim().toLowerCase() === served.trim().toLowerCase();
  const routeText = sameLabel ? served : `${req} -> ${served}`;
  const suffix = eff ? ` [${eff}]` : "";
  const idBadge = servedId ? `<span class="mono-id">${escapeHtml(servedId)}</span>` : "";
  const retryBadge = node.retryCount > 0 ? `<span class="pill" data-tier="alert">Retry \xD7${node.retryCount}</span>` : "";
  const mismatchBadge = node.routingStatus === "mismatch_or_fallback" ? `<span class="pill" data-tier="alert">Fallback</span>` : "";
  return [
    `<div class="routing-row">`,
    `  <span class="pill" data-tier="${tier}">${escapeHtml(routeText + suffix)}</span>`,
    idBadge ? `  ${idBadge}` : "",
    retryBadge ? `  ${retryBadge}` : "",
    mismatchBadge ? `  ${mismatchBadge}` : "",
    `</div>`
  ].filter(Boolean).join("\n");
}
function formatCompactNodeModel(node) {
  const base = compactModelLabel(node.servedModel);
  const effort = formatEffortBadge(node.servedModel.effortTier);
  if (!effort) {
    return base;
  }
  if (/\((?:XH|H|M|L)\)$/i.test(base) || base.toLowerCase().includes(effort.toLowerCase())) {
    return base;
  }
  return `${base} \xB7 ${effort}`;
}
function renderNodeRow(node, isFocused) {
  const effectiveTier = node.retryCount > 0 || node.phase === "ERROR_OR_QUOTA" ? "alert" : sanitizeTier(node.servedModel.tier);
  const kindLabel = formatKindLabel(node.kind);
  const nodeName = node.role || node.title || node.cascadeId.slice(0, 8);
  const swarmSuffix = node.swarmState?.memberName ? ` (${node.swarmState.memberName})` : "";
  const modelDisplay = node.servedModel.displayName || node.servedModel.responseModel || "Pending";
  const effort = formatEffortBadge(node.servedModel.effortTier);
  const fullModelText = effort ? `${modelDisplay} \xB7 ${effort}` : modelDisplay;
  const fullModelTitle = node.servedModel.responseModel ? `${fullModelText} [${node.servedModel.responseModel}]` : fullModelText;
  const compactModelText = formatCompactNodeModel(node);
  const phaseStr = formatShortPhase(node.phase, node.phaseElapsedMs);
  const ctxPct = formatPct(node.contextWindow.pct, 0);
  const deltaStr = formatDeltaQuotaPct(node.deltaQuota5hPct);
  const actionParts = [];
  if (node.lastTool?.name) {
    actionParts.push(node.lastTool.name);
  }
  if (node.lastTool?.summary) {
    actionParts.push(node.lastTool.summary);
  }
  const actionText = actionParts.length > 0 ? actionParts.join(": ") : node.phase === "IDLE" ? "Ready" : phaseStr;
  const indentPx = Math.min(24, Math.max(0, node.depth) * 8);
  const rowCls = isFocused ? "tree-row is-focused" : "tree-row";
  const phaseTier = node.phase === "ERROR_OR_QUOTA" || node.phase === "BLOCKED_APPROVAL" ? "alert" : node.phase === "IDLE" ? "muted" : effectiveTier;
  const fallbackBadge = node.routingStatus === "mismatch_or_fallback" ? `<span class="pill pill-xs" data-tier="alert">Fallback</span>` : "";
  const retryBadge = node.retryCount > 0 ? `<span class="pill pill-xs" data-tier="alert">Retry \xD7${node.retryCount}</span>` : "";
  return [
    `<div class="${rowCls}">`,
    `  <div class="tree-row-main">`,
    `    <div class="node-cell" style="padding-left:${indentPx}px">`,
    `      <span class="kind-tag">${escapeHtml(kindLabel)}</span>`,
    `      <span class="node-name" title="${escapeHtml(nodeName + swarmSuffix)}">${escapeHtml(nodeName + swarmSuffix)}</span>`,
    `    </div>`,
    `    <div class="node-badges">`,
    `      <span class="pill pill-xs pill-model" data-tier="${effectiveTier}" title="${escapeHtml(fullModelTitle)}">${escapeHtml(compactModelText)}</span>`,
    fallbackBadge ? `      ${fallbackBadge}` : "",
    retryBadge ? `      ${retryBadge}` : "",
    `      <span class="phase-txt tabular-nums" data-phase-tier="${phaseTier}">${escapeHtml(phaseStr)}</span>`,
    `      <span class="node-metrics tabular-nums">CTX ${escapeHtml(ctxPct)} \xB7 \u0394${escapeHtml(deltaStr)}</span>`,
    `    </div>`,
    `  </div>`,
    `  <div class="tree-row-sub" style="padding-left:${indentPx}px">`,
    `    <span class="sub-model" title="${escapeHtml(fullModelTitle)}">${escapeHtml(fullModelText)}</span>`,
    `    <span class="sub-action" title="${escapeHtml(actionText)}">${escapeHtml(actionText)}</span>`,
    `  </div>`,
    `</div>`
  ].filter(Boolean).join("\n");
}
var CARD_CSS = `
:root {
  color-scheme: light dark;
  --font-sans: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  --paper: #fffcf0;
  --surface: #f2f0e5;
  --surface-alt: #e6e4d9;
  --border: #cecdc3;
  --ink: #100f0f;
  --muted: #6f6e69;
  --tier-apex: #5e409d;
  --tier-workhorse: #205ea6;
  --tier-fast: #24837b;
  --tier-orchestrator: #ad8301;
  --tier-alert: #af3029;
  --tier-apex-ink: #4b3182;
  --tier-workhorse-ink: #184b85;
  --tier-fast-ink: #19635d;
  --tier-orchestrator-ink: #5c4500;
  --tier-alert-ink: #8f241f;
  --tier-apex-bg: rgba(94, 64, 157, 0.1);
  --tier-workhorse-bg: rgba(32, 94, 166, 0.1);
  --tier-fast-bg: rgba(36, 131, 123, 0.1);
  --tier-orchestrator-bg: rgba(173, 131, 1, 0.12);
  --tier-alert-bg: rgba(175, 48, 41, 0.11);
}
@media (prefers-color-scheme: dark) {
  :root {
    --paper: #100f0f;
    --surface: #1c1b1a;
    --surface-alt: #282726;
    --border: #403e3c;
    --ink: #cecdc3;
    --muted: #878580;
    --tier-apex: #8b7ec8;
    --tier-workhorse: #4385be;
    --tier-fast: #3aa99f;
    --tier-orchestrator: #d0a215;
    --tier-alert: #d14d41;
    --tier-apex-ink: #c2b9ea;
    --tier-workhorse-ink: #8cc0ec;
    --tier-fast-ink: #76d4cc;
    --tier-orchestrator-ink: #f3da8b;
    --tier-alert-ink: #f0958d;
    --tier-apex-bg: rgba(139, 126, 200, 0.16);
    --tier-workhorse-bg: rgba(67, 133, 190, 0.16);
    --tier-fast-bg: rgba(58, 169, 159, 0.16);
    --tier-orchestrator-bg: rgba(208, 162, 21, 0.16);
    --tier-alert-bg: rgba(209, 77, 65, 0.16);
  }
}
:root[data-theme="light"] {
  color-scheme: light;
  --paper: #fffcf0;
  --surface: #f2f0e5;
  --surface-alt: #e6e4d9;
  --border: #cecdc3;
  --ink: #100f0f;
  --muted: #6f6e69;
  --tier-apex: #5e409d;
  --tier-workhorse: #205ea6;
  --tier-fast: #24837b;
  --tier-orchestrator: #ad8301;
  --tier-alert: #af3029;
  --tier-apex-ink: #4b3182;
  --tier-workhorse-ink: #184b85;
  --tier-fast-ink: #19635d;
  --tier-orchestrator-ink: #5c4500;
  --tier-alert-ink: #8f241f;
  --tier-apex-bg: rgba(94, 64, 157, 0.1);
  --tier-workhorse-bg: rgba(32, 94, 166, 0.1);
  --tier-fast-bg: rgba(36, 131, 123, 0.1);
  --tier-orchestrator-bg: rgba(173, 131, 1, 0.12);
  --tier-alert-bg: rgba(175, 48, 41, 0.11);
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --paper: #100f0f;
  --surface: #1c1b1a;
  --surface-alt: #282726;
  --border: #403e3c;
  --ink: #cecdc3;
  --muted: #878580;
  --tier-apex: #8b7ec8;
  --tier-workhorse: #4385be;
  --tier-fast: #3aa99f;
  --tier-orchestrator: #d0a215;
  --tier-alert: #d14d41;
  --tier-apex-ink: #c2b9ea;
  --tier-workhorse-ink: #8cc0ec;
  --tier-fast-ink: #76d4cc;
  --tier-orchestrator-ink: #f3da8b;
  --tier-alert-ink: #f0958d;
  --tier-apex-bg: rgba(139, 126, 200, 0.16);
  --tier-workhorse-bg: rgba(67, 133, 190, 0.16);
  --tier-fast-bg: rgba(58, 169, 159, 0.16);
  --tier-orchestrator-bg: rgba(208, 162, 21, 0.16);
  --tier-alert-bg: rgba(209, 77, 65, 0.16);
}
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: var(--paper);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: 12px;
  line-height: 1.35;
  overflow-x: hidden;
  -webkit-font-smoothing: antialiased;
}
.tabular-nums { font-variant-numeric: tabular-nums; }
.card {
  width: 100%;
  max-width: 596px;
  margin: 0 auto;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 9px;
  min-width: 0;
}
.head-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--tier-fast);
  flex-shrink: 0;
}
.dot[data-state="alert"] { background: var(--tier-alert); }
.dot[data-state="idle"] { background: var(--muted); }
.title {
  margin: 4px 0 4px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  word-break: break-word;
}
.routing-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.pill {
  display: inline-block;
  vertical-align: middle;
  line-height: 1.35;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  border: 1px solid var(--border);
  background: var(--surface-alt);
  color: var(--ink);
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pill-xs { padding: 1px 6px; font-size: 10px; line-height: 1.3; }
.pill-model { max-width: 165px; }
.pill[data-tier="apex"] { border-color: var(--tier-apex); background: var(--tier-apex-bg); color: var(--tier-apex-ink); }
.pill[data-tier="workhorse"] { border-color: var(--tier-workhorse); background: var(--tier-workhorse-bg); color: var(--tier-workhorse-ink); }
.pill[data-tier="fast"] { border-color: var(--tier-fast); background: var(--tier-fast-bg); color: var(--tier-fast-ink); }
.pill[data-tier="orchestrator"] { border-color: var(--tier-orchestrator); background: var(--tier-orchestrator-bg); color: var(--tier-orchestrator-ink); }
.pill[data-tier="alert"] { border-color: var(--tier-alert); background: var(--tier-alert-bg); color: var(--tier-alert-ink); }
.mono-id {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--muted);
  word-break: break-all;
}
.bars-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
@media (max-width: 420px) {
  .bars-grid { grid-template-columns: minmax(0, 1fr); }
}
.bar-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 6px;
  font-size: 11px;
  margin-bottom: 4px;
}
.bar-label { font-weight: 600; color: var(--ink); }
.bar-val { color: var(--muted); font-size: 10.5px; }
.bar-track {
  height: 6px;
  width: 100%;
  border-radius: 999px;
  background: var(--surface-alt);
  overflow: hidden;
}
.bar-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--tier-fast);
}
.bar-fill[data-level="warn_70"] { background: var(--tier-orchestrator); }
.bar-fill[data-level="critical_85"] { background: var(--tier-alert); }
.bar-fill[data-kind="cache"] { background: var(--tier-workhorse); }
.fuel-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.billing-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
@media (max-width: 460px) {
  .fuel-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 420px) {
  .billing-strip { grid-template-columns: minmax(0, 1fr); }
}
.fuel-cell {
  background: var(--surface-alt);
  border: 1px solid var(--border);
  border-radius: 5px;
  padding: 5px 7px;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.fuel-cell[data-fuel-level="warn"] { border-color: var(--tier-orchestrator); }
.fuel-cell[data-fuel-level="alert"] { border-color: var(--tier-alert); }
.fuel-label { font-size: 10px; color: var(--muted); font-weight: 600; }
.fuel-val { font-size: 12px; font-weight: 700; color: var(--ink); }
.fuel-cell[data-fuel-level="alert"] .fuel-val { color: var(--tier-alert-ink); }
.fuel-sub { font-size: 10px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.banner {
  border-radius: 5px;
  padding: 6px 8px;
  font-size: 11px;
  border: 1px solid var(--tier-orchestrator);
  background: var(--tier-orchestrator-bg);
  color: var(--tier-orchestrator-ink);
  word-break: break-word;
}
.banner[data-level="alert"] {
  border-color: var(--tier-alert);
  background: var(--tier-alert-bg);
  color: var(--tier-alert-ink);
}
.tree-wrap { padding: 0; overflow: hidden; }
.tree-head {
  padding: 5px 8px;
  border-bottom: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}
.tree-list {
  display: flex;
  flex-direction: column;
}
.tree-row {
  padding: 5px 8px;
  border-bottom: 1px solid var(--border);
  font-size: 11px;
}
.tree-row:last-child { border-bottom: none; }
.tree-row.is-focused { background: var(--surface-alt); }
.tree-row-main {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}
.node-cell {
  flex: 1 1 130px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 5px;
}
.kind-tag {
  flex: 0 0 auto;
  font-size: 9.5px;
  font-weight: 600;
  padding: 0 4px;
  border-radius: 3px;
  background: var(--surface-alt);
  border: 1px solid var(--border);
  color: var(--muted);
}
.node-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
.node-badges {
  flex: 0 1 auto;
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  margin-left: auto;
  max-width: 100%;
}
.node-badges .pill { flex: 0 0 auto; }
.phase-txt {
  flex: 0 0 auto;
  white-space: nowrap;
  font-size: 10.5px;
}
.node-metrics {
  flex: 0 0 auto;
  white-space: nowrap;
  font-size: 10.5px;
  color: var(--muted);
}
.tree-row-sub {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 10px;
  color: var(--muted);
  margin-top: 2px;
  min-width: 0;
}
.sub-model {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sub-action {
  flex: 0 1 auto;
  max-width: 60%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.phase-txt[data-phase-tier="apex"] { color: var(--tier-apex-ink); font-weight: 600; }
.phase-txt[data-phase-tier="workhorse"] { color: var(--tier-workhorse-ink); font-weight: 600; }
.phase-txt[data-phase-tier="fast"] { color: var(--tier-fast-ink); font-weight: 600; }
.phase-txt[data-phase-tier="alert"] { color: var(--tier-alert-ink); font-weight: 600; }
.phase-txt[data-phase-tier="muted"] { color: var(--muted); }
.empty-msg { padding: 10px; font-size: 11px; color: var(--muted); text-align: center; }
.foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 10px;
  color: var(--muted);
  padding: 0 2px;
  flex-wrap: wrap;
}
`.trim();
function buildStatusCardHtml(input) {
  const theme = input.theme === "light" || input.theme === "dark" ? input.theme : "auto";
  const includeTree = input.includeTree !== false;
  const active = input.activeNode;
  const nodes = Array.isArray(input.treeNodes) ? input.treeNodes : [];
  const titleText = active?.title || (input.hostConnected ? "Active Cascade" : "Model Pulse Offline");
  const cidLabel = input.conversationId || active?.cascadeId || "global";
  const statusPill = active ? formatPhaseBadge(active) : input.hostConnected ? { label: "NO ACTIVE CASCADE", isActive: false, isAlert: false } : { label: input.stale ? "OFFLINE / STALE" : "OFFLINE", isActive: false, isAlert: true };
  const dotState = statusPill.isAlert ? "alert" : statusPill.isActive ? "active" : "idle";
  const statusTier = statusPill.isAlert ? "alert" : active ? sanitizeTier(active.servedModel.tier) : "workhorse";
  const ctxPct = clampPct(active?.contextWindow.pct ?? 0);
  const ctxLevel = active?.contextWindow.level ?? "normal";
  const ctxLabel = active ? `${formatTokensCompact(active.contextWindow.estimatedTokensUsed)} / ${formatTokensCompact(active.contextWindow.maxContextTokens)} (${formatPct(ctxPct, 1)})` : "\u2014";
  const cachePct = clampPct(active?.cacheHitPct ?? 0);
  const cacheLabel = active ? `${formatPct(cachePct, 1)} \xB7 In ${formatTokensCompact(active.tokens.inputTokens)} / Out ${formatTokensCompact(active.tokens.outputTokens)}` : "\u2014";
  const g5h = input.quota?.gemini5h ?? null;
  const gWk = input.quota?.geminiWeekly ?? null;
  const p3 = input.quota?.thirdParty5h ?? null;
  const treeDelta = formatDeltaQuotaPct(input.quota?.treeNetDelta5hPct ?? null);
  const resetSub = g5h?.resetInLabel ? `reset ${g5h.resetInLabel}` : "reset \u2014";
  const headerHtml = [
    `<section class="panel">`,
    `  <div class="head-top">`,
    `    <span class="brand"><span class="dot" data-state="${dotState}"></span>Model Pulse</span>`,
    `    <span class="pill" data-tier="${statusTier}">${escapeHtml(statusPill.label)}</span>`,
    `  </div>`,
    `  <h1 class="title">${escapeHtml(titleText)}</h1>`,
    active ? `  ${buildRoutingPill(active)}` : `  <div class="mono-id">cid: ${escapeHtml(cidLabel)}</div>`,
    active ? `  <div class="mono-id" style="margin-top:4px">cid: ${escapeHtml(cidLabel)}</div>` : "",
    `</section>`
  ].filter(Boolean).join("\n");
  const healthHtml = [
    `<section class="panel bars-grid">`,
    `  <div>`,
    `    <div class="bar-head"><span class="bar-label">CTX Window</span><span class="bar-val tabular-nums">${escapeHtml(ctxLabel)}</span></div>`,
    `    <div class="bar-track"><div class="bar-fill" data-level="${escapeHtml(ctxLevel)}" style="width:${ctxPct.toFixed(1)}%"></div></div>`,
    `  </div>`,
    `  <div>`,
    `    <div class="bar-head"><span class="bar-label">Cache Hit</span><span class="bar-val tabular-nums">${escapeHtml(cacheLabel)}</span></div>`,
    `    <div class="bar-track"><div class="bar-fill" data-kind="cache" style="width:${cachePct.toFixed(1)}%"></div></div>`,
    `  </div>`,
    `</section>`
  ].join("\n");
  const billingRegime = input.quota?.billingRegime;
  const hideConsumerCountdowns = billingRegime?.showConsumerCountdowns === false;
  let fuelHtml;
  if (hideConsumerCountdowns && billingRegime) {
    const tokenSourceNodes = nodes.length > 0 ? nodes : active ? [active] : [];
    let totalIn = 0;
    let totalOut = 0;
    let totalCache = 0;
    for (const node of tokenSourceNodes) {
      totalIn += Math.max(0, node.tokens.inputTokens);
      totalOut += Math.max(0, node.tokens.outputTokens);
      totalCache += Math.max(0, node.tokens.cacheReadTokens);
    }
    const countBucket = (input.quota?.buckets ?? []).find(
      (b) => b.remainingAmount !== null && b.remainingAmount !== void 0
    );
    const regimeDisplayLabel = billingRegime.regime === "count_metered_or_trial" ? countBucket ? `${countBucket.remainingAmount} remaining` : "Quota info unavailable" : billingRegime.label;
    const regimeSub = billingRegime.regime === "byok_gemini_api" ? "API Key \xB7 No plan fallback" : billingRegime.regime === "workspace_shared_team" ? "Shared organization pool" : billingRegime.regime === "workspace_or_gcp_payg" ? "Per-token billing" : "Count-based balance";
    const usageVal = tokenSourceNodes.length > 0 ? `In ${formatTokensCompact(totalIn)} / Out ${formatTokensCompact(totalOut)}` : "\u2014";
    const usageSub = tokenSourceNodes.length > 0 ? `Cache ${formatTokensCompact(totalCache)} \xB7 ${tokenSourceNodes.length} node${tokenSourceNodes.length === 1 ? "" : "s"}` : "No token usage recorded";
    fuelHtml = [
      `<section class="panel billing-strip" data-regime="${escapeHtml(billingRegime.regime)}">`,
      `  <div class="fuel-cell" data-fuel-level="ok">`,
      `    <span class="fuel-label">Billing</span>`,
      `    <span class="fuel-val tabular-nums">${escapeHtml(regimeDisplayLabel)}</span>`,
      `    <span class="fuel-sub">${escapeHtml(regimeSub)}</span>`,
      `  </div>`,
      `  <div class="fuel-cell" data-fuel-level="ok">`,
      `    <span class="fuel-label">Tree Tokens</span>`,
      `    <span class="fuel-val tabular-nums">${escapeHtml(usageVal)}</span>`,
      `    <span class="fuel-sub tabular-nums">${escapeHtml(usageSub)}</span>`,
      `  </div>`,
      `</section>`
    ].join("\n");
  } else {
    fuelHtml = [
      `<section class="panel fuel-strip">`,
      formatBucketCell("Gemini 5h", g5h),
      formatBucketCell("Gemini Wk", gWk),
      formatBucketCell("3P 5h", p3),
      [
        `<div class="fuel-cell" data-fuel-level="ok">`,
        `  <span class="fuel-label">Tree \u0394Quota</span>`,
        `  <span class="fuel-val tabular-nums">${escapeHtml(treeDelta)}</span>`,
        `  <span class="fuel-sub tabular-nums">${escapeHtml(resetSub)}</span>`,
        `</div>`
      ].join("\n"),
      `</section>`
    ].join("\n");
  }
  const bannerList = [];
  if (input.smartGovernanceBanner?.active && input.smartGovernanceBanner.message) {
    bannerList.push(
      `<div class="banner" data-level="warn">${escapeHtml(input.smartGovernanceBanner.message)}</div>`
    );
  }
  for (const warn of input.warnings ?? []) {
    if (!warn) continue;
    const isCrit = /critical|< 15%|< 20%|offline|error/i.test(warn);
    bannerList.push(
      `<div class="banner" data-level="${isCrit ? "alert" : "warn"}">${escapeHtml(warn)}</div>`
    );
  }
  let treeHtml = "";
  if (includeTree) {
    const bodyHtml = nodes.length > 0 ? [
      `<div class="tree-list">`,
      nodes.map((n) => renderNodeRow(n, n.cascadeId === active?.cascadeId)).join("\n"),
      `</div>`
    ].join("\n") : `<div class="empty-msg">No active cascade nodes found in $PULSE_STATE_DIR. Start a session or open Model Pulse sidecar.</div>`;
    treeHtml = [
      `<section class="panel tree-wrap">`,
      `  <div class="tree-head"><span>Cascade Topology</span><span class="tabular-nums">${nodes.length} node${nodes.length === 1 ? "" : "s"}</span></div>`,
      bodyHtml,
      `</section>`
    ].join("\n");
  }
  const connText = input.hostConnected ? input.stale ? "Host: Stale" : "Host: Live" : "Host: Disconnected";
  const footerHtml = [
    `<footer class="foot tabular-nums">`,
    `  <span>${escapeHtml(connText)} \xB7 ${nodes.length} node${nodes.length === 1 ? "" : "s"}</span>`,
    `  <span>${escapeHtml(input.generatedAt)}</span>`,
    `</footer>`
  ].join("\n");
  const colorSchemeMeta = theme === "auto" ? "light dark" : theme;
  return [
    `<!doctype html>`,
    `<html lang="en" data-theme="${theme}">`,
    `<head>`,
    `  <meta charset="utf-8">`,
    `  <meta name="viewport" content="width=device-width, initial-scale=1">`,
    `  <meta name="color-scheme" content="${colorSchemeMeta}">`,
    `  <title>Model Pulse \u2014 ${escapeHtml(titleText)}</title>`,
    `  <style>${CARD_CSS}</style>`,
    `</head>`,
    `<body>`,
    `  <main class="card">`,
    headerHtml,
    healthHtml,
    fuelHtml,
    bannerList.join("\n"),
    treeHtml,
    footerHtml,
    `  </main>`,
    `</body>`,
    `</html>`,
    ``
  ].filter(Boolean).join("\n");
}
function tryChmod2(targetPath, mode) {
  if (process.platform === "win32") return;
  try {
    (0, import_node_fs5.chmodSync)(targetPath, mode);
  } catch {
  }
}
function resolveSafeCardConversationSegment(conversationId) {
  if (conversationId === null || conversationId === void 0) {
    return "global";
  }
  const trimmed = conversationId.trim();
  if (!trimmed || trimmed === "global") {
    return "global";
  }
  if (!isValidUuid(trimmed)) {
    throw new RangeError("Invalid conversationId: expected 36-character UUID");
  }
  return trimmed;
}
function writeStatusCardFile(input, options = {}) {
  const safeCid = resolveSafeCardConversationSegment(input.conversationId);
  const paths = getStatePaths(options.stateDir);
  const cardsDir = import_node_path5.default.join(paths.stateDir, "cards");
  (0, import_node_fs5.mkdirSync)(paths.stateDir, { recursive: true, mode: 448 });
  tryChmod2(paths.stateDir, 448);
  (0, import_node_fs5.mkdirSync)(cardsDir, { recursive: true, mode: 448 });
  tryChmod2(cardsDir, 448);
  const ts = typeof options.timestampMs === "number" && Number.isFinite(options.timestampMs) ? Math.trunc(options.timestampMs) : Date.now();
  const fileName = `${safeCid}-${ts}.html`;
  const outputPath = import_node_path5.default.join(cardsDir, fileName);
  const resolvedCardsDir = import_node_path5.default.resolve(cardsDir);
  const resolvedOut = import_node_path5.default.resolve(outputPath);
  if (!resolvedOut.startsWith(`${resolvedCardsDir}${import_node_path5.default.sep}`)) {
    throw new RangeError("Refusing to write status card outside $PULSE_STATE_DIR/cards");
  }
  const html = buildStatusCardHtml(input);
  const tmpPath = `${outputPath}.${process.pid}.${ts}.${(0, import_node_crypto2.randomBytes)(4).toString("hex")}.tmp`;
  try {
    (0, import_node_fs5.writeFileSync)(tmpPath, html, { encoding: "utf8", mode: 384 });
    tryChmod2(tmpPath, 384);
    (0, import_node_fs5.renameSync)(tmpPath, outputPath);
  } catch (err) {
    try {
      if ((0, import_node_fs5.existsSync)(tmpPath)) {
        (0, import_node_fs5.unlinkSync)(tmpPath);
      }
    } catch {
    }
    throw err;
  }
  return {
    safeConversationId: safeCid,
    outputPath,
    fileUri: (0, import_node_url.pathToFileURL)(outputPath).href,
    html
  };
}

// src/mcp/server.ts
var MCP_SERVER_NAME = "antigravity-pulse";
var MCP_SERVER_VERSION = "1.0.0";
var DEFAULT_PROTOCOL_VERSION = "2024-11-05";
var SIDECAR_PILL_MARKDOWN = `[Model Pulse](${CANONICAL_HUD_URI})`;
var SIDECAR_MANIFEST_REL_PATH = import_node_path6.default.join("sidecars", "pulse_cockpit", "sidecar.json");
var COCKPIT_UI_ENTRYPOINTS = [
  {
    type: "aux_pane",
    title: "Model Pulse",
    hideFloatingComposer: true
  },
  {
    type: "global",
    title: "Pulse Fleet"
  }
];
var MAX_CONTENT_LENGTH_BYTES = 16 * 1024 * 1024;
var BUS_FRESH_MS = 2500;
var LS_RPC_TIMEOUT_MS = 1500;
var STALE_THRESHOLD_MS = 3e4;
var MAX_LIVE_META_CASCADES = 12;
var INIT_PAYLOAD_SAFE_MAX_BYTES = MCP_APP_INIT_PAYLOAD_MAX_BYTES - 16384;
var MAX_FUTURE_CLOCK_SKEW_MS = 6e4;
var sessionUiSupportMap = /* @__PURE__ */ new WeakMap();
var MCP_TOOL_DEFINITIONS = [
  {
    name: "pulse_status_card",
    description: "Render an inline Flexoki status card (ui://model-pulse/card.html on SEP-1865 UI hosts, or <agent-embed> HTML fallback in CLI/non-UI hosts) for the active conversation, multi-agent topology, and quota buckets.",
    inputSchema: {
      type: "object",
      properties: {
        conversationId: {
          type: "string",
          description: "Optional 36-character conversation UUID. Defaults to active conversation context."
        },
        theme: {
          type: "string",
          enum: ["auto", "light", "dark"],
          description: "Card color theme polarity (defaults to auto)."
        },
        includeTree: {
          type: "boolean",
          description: "Include multi-agent subagent/workflow/swarm topology table (defaults to true)."
        }
      },
      additionalProperties: false
    },
    _meta: {
      ui: {
        resourceUri: MCP_APP_CARD_URI,
        visibility: ["model", "app"]
      }
    }
  },
  {
    name: "pulse_open_cockpit",
    description: "Open the interactive Model Pulse SEP-1865 MCP App cockpit (ui://model-pulse/cockpit.html) for live HUD, Timeline, and Fleet observability across aux_pane and global entrypoints.",
    inputSchema: {
      type: "object",
      properties: {
        view: {
          type: "string",
          enum: ["hud", "fleet"],
          description: "Optional initial cockpit view (defaults to hud)."
        },
        conversationId: {
          type: "string",
          description: "Optional 36-character conversation UUID to focus."
        },
        theme: {
          type: "string",
          enum: ["auto", "light", "dark"],
          description: "Optional color theme polarity (defaults to auto)."
        }
      },
      additionalProperties: false
    },
    _meta: {
      ui: {
        resourceUri: MCP_APP_COCKPIT_URI,
        visibility: ["model", "app"]
      },
      [MCP_APP_AGY_UI_META_KEY]: {
        entrypoints: COCKPIT_UI_ENTRYPOINTS.map((ep) => ({ ...ep }))
      }
    }
  },
  {
    name: "pulse_get_compute_budget",
    description: "Query live active model routing, context window saturation (%), and 5h/weekly quota headroom before spawning parallel subagents or swarms; recommends inherit, pro, flash, or flash_lite with recommendedDisplayModel, 4-bucket bottleneckBucket, billingRegime, and crossFamilyFallbackSuggested.",
    inputSchema: {
      type: "object",
      properties: {
        conversationId: {
          type: "string",
          description: "Optional 36-character conversation UUID."
        },
        plannedSubagentCount: {
          type: "integer",
          minimum: 0,
          description: "Optional count of parallel subagent/swarm workers planned to spawn."
        },
        taskKind: {
          type: "string",
          enum: ["exploration", "coding", "review", "general"],
          description: "Optional task category for subagent tier recommendation."
        }
      },
      additionalProperties: false
    },
    _meta: {
      ui: {
        visibility: ["model", "app"]
      }
    }
  },
  {
    name: "pulse_set_preference",
    description: "Validate and atomically persist Model Pulse user preferences in $PULSE_STATE_DIR/config.json (inlineStampMode, hudSortMode, timelineScope, smartThresholds).",
    inputSchema: {
      type: "object",
      properties: {
        inlineStampMode: {
          type: "string",
          enum: ["smart", "every-turn", "off"],
          description: "Inline chat turn stamp policy."
        },
        hudSortMode: {
          type: "string",
          enum: ["active-first", "topology-tree"],
          description: "Pulse HUD live agent list ordering mode."
        },
        timelineScope: {
          type: "string",
          enum: ["conversation", "tree"],
          description: "Timeline scope (single conversation vs whole cascade tree)."
        },
        smartThresholds: {
          type: "object",
          properties: {
            contextWarnPct: { type: "number", minimum: 1, maximum: 100 },
            contextCriticalPct: { type: "number", minimum: 1, maximum: 100 },
            stampContextTriggerPct: { type: "number", minimum: 1, maximum: 100 },
            quotaLowTriggerPct: { type: "number", minimum: 1, maximum: 100 },
            heavyConcurrentAlertCount: { type: "integer", minimum: 1, maximum: 100 },
            heavyQuotaThresholdPct: { type: "number", minimum: 1, maximum: 100 }
          },
          additionalProperties: false
        }
      },
      additionalProperties: false
    },
    _meta: {
      ui: {
        visibility: ["model", "app"]
      }
    }
  },
  {
    name: "pulse_app_poll_snapshot",
    description: "App-only zero-token telemetry poll for ui://model-pulse iframes supporting hud, timeline, and fleet views with 34B ETag cache hits.",
    inputSchema: {
      type: "object",
      properties: {
        view: {
          type: "string",
          enum: ["hud", "timeline", "fleet"],
          description: "Snapshot view to poll."
        },
        conversationId: {
          type: "string",
          description: "Optional 36-character conversation UUID (or null)."
        },
        scope: {
          type: "string",
          enum: ["conversation", "tree"],
          description: "Optional timeline scope override."
        },
        etag: {
          type: "string",
          description: "Optional client ETag for 34-byte unchanged responses (or null)."
        }
      },
      required: ["view"],
      additionalProperties: false
    },
    _meta: {
      ui: {
        visibility: ["app"]
      }
    }
  },
  {
    name: "pulse_app_set_config",
    description: "App-only zero-token atomic preference update for ui://model-pulse iframes (persists immediately without teardown events).",
    inputSchema: {
      type: "object",
      properties: {
        inlineStampMode: {
          type: "string",
          enum: ["smart", "every-turn", "off"]
        },
        hudSortMode: {
          type: "string",
          enum: ["active-first", "topology-tree"]
        },
        timelineScope: {
          type: "string",
          enum: ["conversation", "tree"]
        },
        stampOnOrchestratorHandoff: {
          type: "boolean"
        },
        preview2027CachePricing: {
          type: "boolean"
        },
        smartThresholds: {
          type: "object",
          properties: {
            contextWarnPct: { type: "number", minimum: 1, maximum: 100 },
            contextCriticalPct: { type: "number", minimum: 1, maximum: 100 },
            stampContextTriggerPct: { type: "number", minimum: 1, maximum: 100 },
            quotaLowTriggerPct: { type: "number", minimum: 1, maximum: 100 },
            heavyConcurrentAlertCount: { type: "integer", minimum: 1, maximum: 100 },
            heavyQuotaThresholdPct: { type: "number", minimum: 1, maximum: 100 }
          },
          additionalProperties: false
        }
      },
      additionalProperties: false
    },
    _meta: {
      ui: {
        visibility: ["app"]
      }
    }
  }
];
function resolveMcpPluginRoot(context = {}) {
  const explicitPluginRoot = context.pluginRoot?.trim();
  if (explicitPluginRoot) {
    return import_node_path6.default.resolve(explicitPluginRoot);
  }
  const explicitDistDir = context.distDir?.trim();
  if (explicitDistDir) {
    return import_node_path6.default.resolve(explicitDistDir, "..");
  }
  if (typeof __dirname === "string" && __dirname.length > 0) {
    const resolvedDir = import_node_path6.default.resolve(__dirname);
    const base = import_node_path6.default.basename(resolvedDir);
    if (base === "dist" || base === ".test-dist") {
      return import_node_path6.default.resolve(resolvedDir, "..");
    }
    if (import_node_path6.default.basename(import_node_path6.default.dirname(resolvedDir)) === "src" && base === "mcp") {
      return import_node_path6.default.resolve(resolvedDir, "../..");
    }
  }
  const envPluginRoot = (context.env ?? process.env).PLUGIN_ROOT?.trim();
  if (envPluginRoot) {
    return import_node_path6.default.resolve(envPluginRoot);
  }
  return process.cwd();
}
function shouldExposeMcpCockpitEntrypoints(context = {}) {
  const env = context.env ?? process.env;
  const rawOverride = env.ANTIGRAVITY_PULSE_MCP_ENTRYPOINTS?.trim().toLowerCase();
  if (rawOverride === "1" || rawOverride === "true" || rawOverride === "on" || rawOverride === "force" || rawOverride === "track-b") {
    return true;
  }
  if (rawOverride === "0" || rawOverride === "false" || rawOverride === "off" || rawOverride === "omit" || rawOverride === "track-a") {
    return false;
  }
  const pluginRoot = resolveMcpPluginRoot(context);
  return !(0, import_node_fs6.existsSync)(import_node_path6.default.join(pluginRoot, SIDECAR_MANIFEST_REL_PATH));
}
function getMcpToolDefinitions(context = {}) {
  const exposeCockpitEntrypoints = shouldExposeMcpCockpitEntrypoints(context);
  return MCP_TOOL_DEFINITIONS.map((tool) => {
    const uiMeta = tool._meta.ui;
    const clonedUiMeta = {
      ..."resourceUri" in uiMeta && uiMeta.resourceUri ? { resourceUri: uiMeta.resourceUri } : {},
      visibility: [...uiMeta.visibility]
    };
    const meta = { ui: clonedUiMeta };
    if (tool.name === "pulse_open_cockpit" && exposeCockpitEntrypoints) {
      meta[MCP_APP_AGY_UI_META_KEY] = {
        entrypoints: COCKPIT_UI_ENTRYPOINTS.map((ep) => ({ ...ep }))
      };
    }
    return {
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      _meta: meta
    };
  });
}
function isPlainRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function serializeJsonRpcMessage(payload, framing) {
  const json = JSON.stringify(payload);
  if (framing === "content-length") {
    const bytes = Buffer.byteLength(json, "utf8");
    return `Content-Length: ${bytes}\r
\r
${json}`;
  }
  return `${json}
`;
}
function isAsciiWhitespace(byte) {
  return byte === 32 || byte === 9 || byte === 13 || byte === 10;
}
function findHeaderTerminator(buf) {
  const crlfIdx = buf.indexOf("\r\n\r\n");
  const lfIdx = buf.indexOf("\n\n");
  if (crlfIdx === -1 && lfIdx === -1) {
    return null;
  }
  if (crlfIdx !== -1 && (lfIdx === -1 || crlfIdx < lfIdx)) {
    return { index: crlfIdx, length: 4 };
  }
  return { index: lfIdx, length: 2 };
}
var McpFrameDecoder = class {
  buffer = Buffer.alloc(0);
  push(chunk, eof = false) {
    if (chunk.length > 0) {
      this.buffer = this.buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([this.buffer, chunk]);
    }
    return this.drain(eof);
  }
  flushEnd() {
    return this.drain(true);
  }
  drain(eof) {
    const frames = [];
    while (this.buffer.length > 0) {
      let start = 0;
      while (start < this.buffer.length && isAsciiWhitespace(this.buffer[start])) {
        start += 1;
      }
      if (start > 0) {
        this.buffer = this.buffer.subarray(start);
      }
      if (this.buffer.length === 0) {
        break;
      }
      const firstByte = this.buffer[0];
      if (firstByte === 123 || firstByte === 91) {
        const nlIdx2 = this.buffer.indexOf(10);
        if (nlIdx2 === -1) {
          if (!eof) {
            break;
          }
          const trailing = this.buffer.toString("utf8").trim();
          this.buffer = Buffer.alloc(0);
          if (trailing) {
            frames.push({ framing: "ndjson", rawJson: trailing });
          }
          break;
        }
        const line = this.buffer.subarray(0, nlIdx2).toString("utf8").replace(/\r$/, "").trim();
        this.buffer = this.buffer.subarray(nlIdx2 + 1);
        if (line) {
          frames.push({ framing: "ndjson", rawJson: line });
        }
        continue;
      }
      const nlIdx = this.buffer.indexOf(10);
      if (nlIdx === -1) {
        if (!eof) {
          break;
        }
        const trailing = this.buffer.toString("utf8").trim();
        this.buffer = Buffer.alloc(0);
        if (trailing) {
          if (/^content-(?:length|type)\s*:/i.test(trailing)) {
            frames.push({ framing: "content-length", parseError: true });
          } else {
            frames.push({ framing: "ndjson", rawJson: trailing });
          }
        }
        break;
      }
      const firstLine = this.buffer.subarray(0, nlIdx).toString("latin1").replace(/\r$/, "");
      if (!/^content-(?:length|type)\s*:/i.test(firstLine)) {
        const line = this.buffer.subarray(0, nlIdx).toString("utf8").replace(/\r$/, "").trim();
        this.buffer = this.buffer.subarray(nlIdx + 1);
        if (line) {
          frames.push({ framing: "ndjson", rawJson: line });
        }
        continue;
      }
      const term = findHeaderTerminator(this.buffer);
      if (!term) {
        if (!eof) {
          break;
        }
        this.buffer = Buffer.alloc(0);
        frames.push({ framing: "content-length", parseError: true });
        break;
      }
      const headersRaw = this.buffer.subarray(0, term.index).toString("latin1");
      const lenMatch = /(?:^|\r?\n)\s*content-length\s*:\s*(\d+)\s*(?=\r?\n|$)/i.exec(headersRaw);
      const contentLength = lenMatch?.[1] ? Number.parseInt(lenMatch[1], 10) : Number.NaN;
      const bodyStart = term.index + term.length;
      if (!Number.isSafeInteger(contentLength) || contentLength < 0 || contentLength > MAX_CONTENT_LENGTH_BYTES) {
        this.buffer = this.buffer.subarray(bodyStart);
        frames.push({ framing: "content-length", parseError: true });
        continue;
      }
      const bodyEnd = bodyStart + contentLength;
      if (this.buffer.length < bodyEnd) {
        if (!eof) {
          break;
        }
        this.buffer = Buffer.alloc(0);
        frames.push({ framing: "content-length", parseError: true });
        break;
      }
      const rawJson = this.buffer.subarray(bodyStart, bodyEnd).toString("utf8");
      this.buffer = this.buffer.subarray(bodyEnd);
      frames.push({ framing: "content-length", rawJson });
    }
    return frames;
  }
};
function makeToolError(message) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({ ok: false, error: message }, null, 2)
      }
    ],
    isError: true
  };
}
function makeToolSuccess(payload) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2)
      }
    ]
  };
}
function parseExplicitUuidArg(args) {
  if (!Object.hasOwn(args, "conversationId") || args.conversationId === void 0 || args.conversationId === null) {
    return { provided: false, uuid: null };
  }
  if (typeof args.conversationId !== "string") {
    throw new RangeError("Invalid conversationId: expected 36-character UUID string");
  }
  const trimmed = args.conversationId.trim();
  if (!trimmed) {
    return { provided: false, uuid: null };
  }
  if (!isValidUuid(trimmed)) {
    throw new RangeError("Invalid conversationId: expected 36-character UUID");
  }
  return { provided: true, uuid: trimmed };
}
function resolveTreeNodes(nodesByCascadeId, targetCid) {
  const allNodes = Object.values(nodesByCascadeId);
  if (allNodes.length === 0) {
    return { activeNode: null, treeNodes: [] };
  }
  const activeNode = targetCid ? nodesByCascadeId[targetCid] ?? null : null;
  const rootId = activeNode?.rootCascadeId ?? targetCid;
  if (!rootId) {
    return { activeNode: null, treeNodes: [] };
  }
  const matching = allNodes.filter((n) => n.rootCascadeId === rootId || n.cascadeId === rootId);
  if (matching.length === 0) {
    return { activeNode, treeNodes: activeNode ? [activeNode] : [] };
  }
  const ordered = [];
  const seen = /* @__PURE__ */ new Set();
  const visit = (cid) => {
    if (seen.has(cid)) return;
    const node = nodesByCascadeId[cid];
    if (!node || node.rootCascadeId !== rootId && node.cascadeId !== rootId) {
      return;
    }
    seen.add(cid);
    ordered.push(node);
    for (const childId of node.childrenIds ?? []) {
      visit(childId);
    }
  };
  visit(rootId);
  const remaining = matching.filter((n) => !seen.has(n.cascadeId)).sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    const aSpawn = a.spawnStepIndex ?? Number.MAX_SAFE_INTEGER;
    const bSpawn = b.spawnStepIndex ?? Number.MAX_SAFE_INTEGER;
    if (aSpawn !== bSpawn) return aSpawn - bSpawn;
    return a.cascadeId < b.cascadeId ? -1 : a.cascadeId > b.cascadeId ? 1 : 0;
  });
  return {
    activeNode: activeNode ?? ordered[0] ?? remaining[0] ?? null,
    treeNodes: [...ordered, ...remaining]
  };
}
function pickFallbackConversationId(snapshot, nodesByCascadeId) {
  if (snapshot?.activeConversationId && isValidUuid(snapshot.activeConversationId)) {
    if (Object.keys(nodesByCascadeId).length === 0 || nodesByCascadeId[snapshot.activeConversationId]) {
      return snapshot.activeConversationId;
    }
  }
  const allNodes = Object.values(nodesByCascadeId);
  if (allNodes.length === 0) {
    return snapshot?.activeConversationId ?? null;
  }
  const byModDesc = (a, b) => {
    const aMs = Date.parse(a.lastModifiedTime) || 0;
    const bMs = Date.parse(b.lastModifiedTime) || 0;
    if (bMs !== aMs) return bMs - aMs;
    return a.cascadeId < b.cascadeId ? -1 : a.cascadeId > b.cascadeId ? 1 : 0;
  };
  const runningNode = allNodes.filter(
    (n) => n.status === "CASCADE_RUN_STATUS_RUNNING" || n.phase !== "IDLE" && n.phase !== "ERROR_OR_QUOTA"
  ).sort(byModDesc)[0];
  if (runningNode) {
    return runningNode.cascadeId;
  }
  const latestRoot = allNodes.filter((n) => n.parentCascadeId === null || n.kind === "root").sort(byModDesc)[0];
  if (latestRoot) {
    return latestRoot.cascadeId;
  }
  return allNodes.sort(byModDesc)[0]?.cascadeId ?? null;
}
function buildCatalogFromMapFile(mapFile) {
  if (!mapFile || !mapFile.modelsByEnum) {
    return buildModelCatalog(null);
  }
  const modelsById = {};
  for (const entry of Object.values(mapFile.modelsByEnum)) {
    if (entry?.modelId) {
      modelsById[entry.modelId] = entry;
    }
  }
  return {
    defaultModelEnum: mapFile.defaultModelEnum ?? null,
    modelsByEnum: mapFile.modelsByEnum,
    modelsById
  };
}
function isRunningSummary(summary) {
  return summary?.status === "CASCADE_RUN_STATUS_RUNNING";
}
async function loadMcpTelemetry(options = {}) {
  const env = options.context?.env ?? process.env;
  const nowMs = options.context?.nowMs ? options.context.nowMs() : Date.now();
  const generatedAt = new Date(nowMs).toISOString();
  const paths = getStatePaths(options.context?.stateDir);
  const config = loadConfig(paths.stateDir);
  const antigravityDataDir = options.context?.antigravityDataDir?.trim() || env.ANTIGRAVITY_APP_DATA_DIR?.trim() || env.ANTIGRAVITY_DATA_DIR?.trim() || import_node_path6.default.join(import_node_os3.default.homedir(), ".gemini", "antigravity");
  const snapshot = readJsonSafe(paths.liveSnapshot, null);
  const quotaCache = readJsonSafe(paths.quotaCache, null);
  const modelMap = readJsonSafe(paths.modelMap, null);
  let nodesByCascadeId = snapshot && isPlainRecord2(snapshot.nodesByCascadeId) ? snapshot.nodesByCascadeId : {};
  let quota = snapshot?.quota ?? quotaCache?.quota ?? null;
  let liveQuotaRaw = null;
  let hostConnected = Boolean(snapshot?.hostConnected);
  let liveRefreshSucceeded = false;
  let trajectories = {};
  let generatorMetadataByCascade = {};
  let stepsByCascade = {};
  let stepOffsetByCascade = {};
  let modelCatalog = buildCatalogFromMapFile(modelMap);
  const warnings = [];
  const apiProviders = /* @__PURE__ */ new Set();
  const metaCidRaw = typeof options.metaConversationId === "string" ? options.metaConversationId.trim() : "";
  const envCidRaw = typeof env.ANTIGRAVITY_CONVERSATION_ID === "string" ? env.ANTIGRAVITY_CONVERSATION_ID.trim() : "";
  const preferredCid = (options.explicitConversationId && isValidUuid(options.explicitConversationId) ? options.explicitConversationId : null) ?? (metaCidRaw && isValidUuid(metaCidRaw) ? metaCidRaw : null) ?? (envCidRaw && isValidUuid(envCidRaw) ? envCidRaw : null);
  const forceLsRefresh = Boolean(options.forceLsRefresh ?? options.context?.forceLsRefresh);
  const parsedBusUpdatedAt = snapshot?.updatedAt ? Date.parse(snapshot.updatedAt) : Number.NaN;
  const busAgeMs = Number.isFinite(parsedBusUpdatedAt) ? nowMs - parsedBusUpdatedAt : Number.NaN;
  const usedBusFastPath = snapshot !== null && snapshot.hostConnected === true && Number.isFinite(busAgeMs) && busAgeMs >= -MAX_FUTURE_CLOCK_SKEW_MS && busAgeMs <= BUS_FRESH_MS && !forceLsRefresh;
  const lsAddress = env.ANTIGRAVITY_LS_ADDRESS?.trim() || "";
  const lsCsrf = env.ANTIGRAVITY_CSRF_TOKEN?.trim() || "";
  if (!usedBusFastPath && lsAddress && lsCsrf) {
    const lsClient = new ReadOnlyLsClient({
      address: lsAddress,
      csrfToken: lsCsrf,
      timeoutMs: LS_RPC_TIMEOUT_MS
    });
    if (lsClient.isConfigured()) {
      const [modelRes, quotaRes, trajRes] = await Promise.allSettled([
        lsClient.getCascadeModelConfigData(),
        lsClient.retrieveUserQuotaSummary(),
        lsClient.getAllCascadeTrajectories()
      ]);
      modelCatalog = modelRes.status === "fulfilled" ? buildModelCatalog(modelRes.value) : buildCatalogFromMapFile(modelMap);
      if (trajRes.status === "fulfilled") {
        trajectories = trajRes.value.trajectorySummaries ?? {};
        liveRefreshSucceeded = true;
        hostConnected = true;
      }
      if (quotaRes.status === "fulfilled") {
        liveQuotaRaw = quotaRes.value;
        const normalized = normalizeQuotaSummary(
          quotaRes.value,
          quotaCache,
          Object.keys(trajectories),
          generatedAt,
          [],
          void 0,
          { env, homeDir: env.HOME?.trim() || import_node_os3.default.homedir() }
        );
        quota = normalized.quota;
        liveRefreshSucceeded = true;
        hostConnected = true;
      }
      const trajIds = Object.keys(trajectories);
      if (trajIds.length > 0) {
        const prioritizedIds = [...trajIds].sort((a, b) => {
          if (preferredCid) {
            if (a === preferredCid) return -1;
            if (b === preferredCid) return 1;
          }
          const aRun = isRunningSummary(trajectories[a]) ? 1 : 0;
          const bRun = isRunningSummary(trajectories[b]) ? 1 : 0;
          if (bRun !== aRun) return bRun - aRun;
          const aMod = Date.parse(trajectories[a]?.lastModifiedTime ?? "") || 0;
          const bMod = Date.parse(trajectories[b]?.lastModifiedTime ?? "") || 0;
          return bMod - aMod;
        }).slice(0, MAX_LIVE_META_CASCADES);
        generatorMetadataByCascade = {};
        stepsByCascade = {};
        stepOffsetByCascade = {};
        await Promise.all(
          prioritizedIds.map(async (cid) => {
            const summary = trajectories[cid];
            const metaPromise = lsClient.getCascadeTrajectoryGeneratorMetadata(cid).then((res) => {
              const entries = res.generatorMetadata ?? [];
              generatorMetadataByCascade[cid] = entries;
              for (const entry of entries) {
                const provider = entry?.chatModel?.usage?.apiProvider;
                if (typeof provider === "string" && provider.trim()) {
                  apiProviders.add(provider.trim());
                }
              }
            }).catch(() => {
            });
            const stepsPromise = isRunningSummary(summary) ? lsClient.getCascadeTrajectorySteps(cid, summary?.stepCount ?? 0).then((res) => {
              stepsByCascade[cid] = res.steps ?? [];
              stepOffsetByCascade[cid] = Math.max(0, (summary?.stepCount ?? 0) - 4);
            }).catch(() => {
            }) : Promise.resolve();
            await Promise.all([metaPromise, stepsPromise]);
          })
        );
        const topo = buildTopologyGraph({
          antigravityDataDir,
          trajectories,
          generatorMetadataByCascade,
          stepsByCascade,
          stepOffsetByCascade,
          modelCatalog,
          quotaBaselines: quotaCache?.cascadeBaselines,
          prevNodesByCascadeId: nodesByCascadeId,
          smartThresholds: config.smartThresholds,
          lsConnected: true,
          nowMs,
          enableSqliteFallback: false
        });
        if (Object.keys(topo.nodesByCascadeId).length > 0) {
          nodesByCascadeId = topo.nodesByCascadeId;
        }
      }
    }
  }
  let staleAgeMs = null;
  let stale = false;
  if (!liveRefreshSucceeded) {
    staleAgeMs = Number.isFinite(busAgeMs) ? Math.max(0, busAgeMs) : null;
    stale = snapshot === null || !snapshot.hostConnected || staleAgeMs === null || !Number.isFinite(staleAgeMs) || staleAgeMs > STALE_THRESHOLD_MS;
  } else {
    staleAgeMs = 0;
    stale = false;
  }
  const conversationId = preferredCid ?? pickFallbackConversationId(snapshot, nodesByCascadeId);
  const { activeNode, treeNodes } = resolveTreeNodes(nodesByCascadeId, conversationId);
  const allNodes = Object.values(nodesByCascadeId);
  if (quota && quotaCache?.cascadeBaselines && treeNodes.length > 0) {
    let hasBaseline = false;
    let sum = 0;
    for (const node of treeNodes) {
      const b = quotaCache.cascadeBaselines[node.cascadeId];
      if (b) {
        hasBaseline = true;
        sum += Math.max(0, b.delta5hPct);
      }
    }
    if (hasBaseline) {
      quota = {
        ...quota,
        treeNetDelta5hPct: Math.round(sum * 1e8) / 1e8
      };
    }
  }
  const runningApexCount = (treeNodes.length > 0 ? treeNodes : allNodes).filter(
    (n) => n.phase !== "IDLE" && n.phase !== "ERROR_OR_QUOTA" && n.servedModel.tier === "apex"
  ).length;
  const g5hPct = quota?.gemini5h?.remainingPct ?? null;
  const smartBannerActive = runningApexCount >= config.smartThresholds.heavyConcurrentAlertCount && (g5hPct ?? 100) < config.smartThresholds.heavyQuotaThresholdPct;
  const smartGovernanceBanner = smartBannerActive ? {
    active: true,
    heavyConcurrentCount: runningApexCount,
    gemini5hRemainingPct: g5hPct,
    estimatedBurnPctPerMin: quota?.burnRate5hPctPerMin ?? null,
    message: `Smart Governance: ${runningApexCount} concurrent apex nodes active at ${g5hPct !== null ? g5hPct.toFixed(1) : "\u2014"}% 5h quota.`
  } : null;
  const billingRegime = apiProviders.size > 0 || !quota?.billingRegime ? detectBillingRegime({
    quotaRaw: liveQuotaRaw,
    quotaBuckets: quota?.buckets ?? [],
    apiProviders: Array.from(apiProviders),
    env,
    homeDir: env.HOME?.trim() || import_node_os3.default.homedir()
  }) : quota.billingRegime;
  if (quota && quota.billingRegime?.regime !== billingRegime.regime) {
    quota = { ...quota, billingRegime };
  }
  return {
    nowMs,
    generatedAt,
    hostConnected,
    stale,
    staleAgeMs,
    usedBusFastPath,
    liveRefreshSucceeded,
    conversationId,
    activeNode,
    treeNodes,
    allNodes,
    nodesByCascadeId,
    snapshot,
    quotaCache,
    trajectories,
    generatorMetadataByCascade,
    stepsByCascade,
    stepOffsetByCascade,
    modelCatalog,
    quota,
    billingRegime,
    smartGovernanceBanner,
    config,
    warnings
  };
}
function findBottleneckBucket(quota) {
  if (!quota) {
    return null;
  }
  const candidates = [
    quota.gemini5h,
    quota.geminiWeekly,
    quota.thirdParty5h,
    quota.thirdPartyWeekly
  ];
  let best = null;
  let bestWindowRank = Number.POSITIVE_INFINITY;
  let bestFamilyRank = Number.POSITIVE_INFINITY;
  for (const bucket of candidates) {
    if (!bucket || typeof bucket.remainingPct !== "number" || !Number.isFinite(bucket.remainingPct)) {
      continue;
    }
    const windowRank = bucket.window === "5h" ? 0 : bucket.window === "weekly" ? 1 : 2;
    const familyRank = /gemini/i.test(bucket.bucketId) ? 0 : 1;
    if (best === null || bucket.remainingPct < best.remainingPct || bucket.remainingPct === best.remainingPct && (windowRank < bestWindowRank || windowRank === bestWindowRank && familyRank < bestFamilyRank)) {
      best = {
        bucketId: bucket.bucketId,
        window: bucket.window,
        remainingPct: bucket.remainingPct,
        resetInLabel: bucket.resetInLabel
      };
      bestWindowRank = windowRank;
      bestFamilyRank = familyRank;
    }
  }
  return best;
}
function evaluateComputeBudget(params) {
  const { telemetry, plannedSubagentCount, taskKind } = params;
  const billingRegimeView = telemetry.billingRegime ?? telemetry.quota?.billingRegime ?? detectBillingRegime({
    quotaBuckets: telemetry.quota?.buckets ?? [],
    env: {}
  });
  const billingRegime = billingRegimeView.regime;
  const isConsumer = billingRegime === "consumer_metered";
  const showCountdowns = billingRegimeView.showConsumerCountdowns;
  const isAmountOnlyBucket = (b) => Boolean(b && b.remainingAmount !== void 0);
  const g5h = isAmountOnlyBucket(telemetry.quota?.gemini5h ?? null) ? null : telemetry.quota?.gemini5h?.remainingPct ?? null;
  const gWk = isAmountOnlyBucket(telemetry.quota?.geminiWeekly ?? null) ? null : telemetry.quota?.geminiWeekly?.remainingPct ?? null;
  const p3_5h = isAmountOnlyBucket(telemetry.quota?.thirdParty5h ?? null) ? null : telemetry.quota?.thirdParty5h?.remainingPct ?? null;
  const p3_wk = isAmountOnlyBucket(telemetry.quota?.thirdPartyWeekly ?? null) ? null : telemetry.quota?.thirdPartyWeekly?.remainingPct ?? null;
  const resetInLabel = showCountdowns ? telemetry.quota?.gemini5h?.resetInLabel ?? null : null;
  const bottleneckBucket = showCountdowns ? findBottleneckBucket(telemetry.quota) : null;
  const activeIsClaude = telemetry.activeNode?.servedModel.family === "claude";
  const scopeNodes = telemetry.treeNodes.length > 0 ? telemetry.treeNodes : telemetry.allNodes;
  const runningApexNodes = scopeNodes.filter(
    (n) => n.phase !== "IDLE" && n.phase !== "ERROR_OR_QUOTA" && n.servedModel.tier === "apex"
  ).length;
  const planned = plannedSubagentCount ?? 0;
  const projectedHeavyCount = runningApexNodes + planned;
  let recommendedSubagentModel = "inherit";
  let recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
  let crossFamilyFallbackSuggested = false;
  let reason = "";
  const warnings = [];
  if (billingRegime === "byok_gemini_api") {
    if (taskKind === "exploration" && planned >= 3) {
      recommendedSubagentModel = "flash";
      recommendedDisplayModel = "Gemini Helium (Medium)";
      reason = "BYOK Gemini API Key active (direct API billing, no automatic fallback to plan quota; third-party Claude unavailable); use flash (Gemini Helium (Medium)) to limit API spend during exploration fan-out.";
    } else {
      recommendedSubagentModel = "inherit";
      recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
      reason = "BYOK Gemini API Key active: direct API billing with no automatic fallback to plan quota; third-party Claude models are unavailable.";
    }
    warnings.push(
      "BYOK Gemini API Key: billed directly to your API key with no automatic fallback to plan quota."
    );
    warnings.push("Third-party Claude models are unavailable under BYOK Gemini API billing.");
  } else if (billingRegime === "workspace_shared_team") {
    if (taskKind === "exploration" && planned >= 3) {
      recommendedSubagentModel = "flash";
      recommendedDisplayModel = "Gemini Helium (Medium)";
      reason = "Workspace shared team quota active; use flash (Gemini Helium (Medium)) for exploration fan-out.";
    } else {
      recommendedSubagentModel = "inherit";
      recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
      reason = "Workspace shared team quota active; defaulting to inherit.";
    }
    warnings.push(
      "Workspace shared team quota active; billing is managed by your organization pool."
    );
  } else if (billingRegime === "workspace_or_gcp_payg") {
    if (taskKind === "exploration" && planned >= 3) {
      recommendedSubagentModel = "flash";
      recommendedDisplayModel = "Gemini Helium (Medium)";
      reason = "PAYG / Vertex token billing active; use flash (Gemini Helium (Medium)) to reduce per-token cost during exploration fan-out.";
    } else {
      recommendedSubagentModel = "inherit";
      recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
      reason = "PAYG / Vertex token billing active; usage is billed per token.";
    }
    warnings.push(
      "PAYG / Vertex token billing active; usage is billed per token (Shadow USD is an estimate, not an invoice)."
    );
  } else if (billingRegime === "count_metered_or_trial") {
    recommendedSubagentModel = "inherit";
    recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
    if (g5h === null && billingRegimeView.label === "Quota info unavailable") {
      reason = "Live quota telemetry unavailable; defaulting to inherit.";
      warnings.push("Live quota telemetry unavailable; defaulting to inherit");
    } else {
      reason = `Count-metered or trial quota active (${billingRegimeView.label}); defaulting to inherit.`;
      warnings.push(
        `Count-metered or trial quota active (${billingRegimeView.label}); percentage depletion alerts omitted.`
      );
    }
  } else if (g5h !== null && g5h < 15 || gWk !== null && gWk < 10) {
    recommendedSubagentModel = "flash_lite";
    recommendedDisplayModel = "Gemini Helium (Low)";
    if (g5h !== null && g5h < 15 && gWk !== null && gWk < 10) {
      reason = `CRITICAL: Gemini 5h quota is ${g5h.toFixed(1)}% (< 15%) and weekly quota is ${gWk.toFixed(1)}% (< 10%); downgrade subagents to flash_lite (Gemini Helium (Low)).`;
    } else if (g5h !== null && g5h < 15) {
      reason = `CRITICAL: Gemini 5h quota is ${g5h.toFixed(1)}% (< 15%); downgrade subagents to flash_lite (Gemini Helium (Low)).`;
    } else {
      reason = `CRITICAL: Gemini weekly quota is ${(gWk ?? 0).toFixed(1)}% (< 10%); downgrade subagents to flash_lite (Gemini Helium (Low)).`;
    }
  } else if (g5h !== null && g5h < 25 || gWk !== null && gWk < 20 || runningApexNodes >= 3 && (g5h ?? 100) < 40) {
    recommendedSubagentModel = "flash";
    recommendedDisplayModel = "Gemini Helium (Medium)";
    if (g5h !== null && g5h < 25) {
      reason = `Gemini 5h quota is ${g5h.toFixed(1)}% (< 25%); downgrade non-critical subagents to flash (Gemini Helium (Medium)).`;
    } else if (gWk !== null && gWk < 20) {
      reason = `Gemini weekly quota is ${gWk.toFixed(1)}% (< 20%); downgrade non-critical subagents to flash (Gemini Helium (Medium)).`;
    } else {
      reason = `Smart Governance: ${runningApexNodes} concurrent apex nodes running with Gemini 5h quota at ${(g5h ?? 0).toFixed(1)}% (< 40%); use flash (Gemini Helium (Medium)) for subagents.`;
    }
  } else if (taskKind === "exploration" && (g5h !== null && g5h < 50 || planned >= 3)) {
    recommendedSubagentModel = "flash";
    recommendedDisplayModel = "Gemini Helium (Medium)";
    reason = g5h !== null && g5h < 50 ? `Exploration task under moderate Gemini 5h quota (${g5h.toFixed(1)}% < 50%); use flash (Gemini Helium (Medium)) for fast low-cost retrieval.` : `Exploration fan-out (${planned} planned >= 3); use flash (Gemini Helium (Medium)) for fast low-cost retrieval.`;
  } else if (planned >= 4 && (g5h ?? 100) < 55 || projectedHeavyCount >= 5 && (g5h ?? 100) < 50) {
    recommendedSubagentModel = "flash";
    recommendedDisplayModel = "Gemini Helium (Medium)";
    reason = `Heavy subagent fan-out (${planned} planned, ${runningApexNodes} active apex) with Gemini 5h quota at ${g5h !== null ? g5h.toFixed(1) : "unknown"}%; use flash (Gemini Helium (Medium)).`;
  } else if (activeIsClaude && (p3_5h !== null && p3_5h < 20 || p3_wk !== null && p3_wk < 15) && (g5h ?? 0) >= 40) {
    recommendedSubagentModel = "flash";
    recommendedDisplayModel = "Gemini Helium (High)";
    crossFamilyFallbackSuggested = true;
    const low3pDetail = p3_5h !== null && p3_5h < 20 ? `${telemetry.quota?.thirdParty5h?.bucketId || "3p-5h"} ${p3_5h.toFixed(1)}% (< 20%)` : `${telemetry.quota?.thirdPartyWeekly?.bucketId || "3p-weekly"} ${(p3_wk ?? 0).toFixed(1)}% (< 15%)`;
    reason = `Active Claude model with low third-party quota (${low3pDetail}) while Gemini 5h is ${(g5h ?? 0).toFixed(1)}% (>= 40%); suggest cross-family fallback to Gemini Helium (High).`;
  } else if (g5h !== null && g5h >= 25 && g5h < 45) {
    recommendedSubagentModel = "pro";
    recommendedDisplayModel = "Gemini Helium (High)";
    reason = `Gemini 5h quota is ${g5h.toFixed(1)}% (25%..45%); use pro (Gemini Helium (High)) for balanced cost and capability.`;
  } else if (g5h === null) {
    recommendedSubagentModel = "inherit";
    recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
    reason = "Live quota telemetry unavailable; defaulting to inherit.";
  } else {
    recommendedSubagentModel = "inherit";
    recommendedDisplayModel = telemetry.activeNode?.servedModel.displayName ?? null;
    reason = `Gemini 5h quota is healthy (${g5h.toFixed(1)}% >= 45%); safe to inherit active model.`;
  }
  const contextWindowPct = telemetry.activeNode ? Math.round(telemetry.activeNode.contextWindow.pct * 10) / 10 : null;
  if (isConsumer) {
    if (g5h === null) {
      warnings.push("Live quota telemetry unavailable; defaulting to inherit");
    } else if (g5h < 15) {
      warnings.push(
        `CRITICAL: Gemini 5h quota critically low (${g5h.toFixed(1)}% < 15%); downgrade subagents to flash_lite.`
      );
    } else if (g5h < 20) {
      warnings.push(`CRITICAL: Gemini 5h quota critically low (${g5h.toFixed(1)}% < 20%).`);
    } else if (g5h < 25) {
      warnings.push(`Low Gemini 5h quota (${g5h.toFixed(1)}% < 25%); preserve budget with flash.`);
    }
    if (gWk !== null) {
      if (gWk < 10) {
        warnings.push(
          `CRITICAL: Gemini weekly quota critically low (${gWk.toFixed(1)}% < 10%); downgrade subagents to flash_lite.`
        );
      } else if (gWk < 20) {
        warnings.push(
          `Low Gemini weekly quota (${gWk.toFixed(1)}% < 20%); preserve budget with flash.`
        );
      }
    }
    if (p3_5h !== null && p3_5h < 20) {
      const bucketId = telemetry.quota?.thirdParty5h?.bucketId || "3p-5h";
      warnings.push(`Low third-party quota (${bucketId}: ${p3_5h.toFixed(1)}% < 20%).`);
    }
    if (p3_wk !== null && p3_wk < 15) {
      const bucketId = telemetry.quota?.thirdPartyWeekly?.bucketId || "3p-weekly";
      warnings.push(`Low third-party quota (${bucketId}: ${p3_wk.toFixed(1)}% < 15%).`);
    }
  }
  const activeRespModel = telemetry.activeNode?.servedModel.responseModel ?? "";
  const activeDepInfo = resolveModelDeprecationInfo(activeRespModel);
  if (activeDepInfo) {
    warnings.push(
      `DEPRECATED MODEL: ${activeRespModel} sunset ${activeDepInfo.sunsetDate}; redirects to ${activeDepInfo.redirectTo} billing.`
    );
  }
  if (contextWindowPct !== null) {
    if (contextWindowPct > 85) {
      warnings.push(
        `Context window critical (${contextWindowPct.toFixed(1)}% > 85%); recommend /compact before spawning subagents.`
      );
    } else if (contextWindowPct > 70) {
      warnings.push(`Context window elevated (${contextWindowPct.toFixed(1)}% > 70%).`);
    }
  }
  if (!telemetry.hostConnected) {
    warnings.push("Host telemetry disconnected; using cached/offline state.");
  } else if (telemetry.stale) {
    warnings.push("Telemetry snapshot is stale (> 30s).");
  }
  return {
    generatedAt: telemetry.generatedAt,
    conversationId: telemetry.conversationId,
    billingRegime,
    activeModel: telemetry.activeNode ? {
      displayName: telemetry.activeNode.servedModel.displayName,
      responseModel: telemetry.activeNode.servedModel.responseModel || telemetry.activeNode.servedModel.modelEnum,
      tier: telemetry.activeNode.servedModel.tier
    } : null,
    contextWindowPct,
    quota: {
      gemini5hRemainingPct: showCountdowns ? g5h : null,
      geminiWeeklyRemainingPct: showCountdowns ? gWk : null,
      thirdParty5hRemainingPct: showCountdowns ? p3_5h : null,
      thirdPartyWeeklyRemainingPct: showCountdowns ? p3_wk : null,
      resetInLabel
    },
    bottleneckBucket,
    crossFamilyFallbackSuggested,
    recommendedSubagentModel,
    recommendedDisplayModel,
    reason,
    warnings
  };
}
function buildStatusCardSummary(telemetry) {
  const active = telemetry.activeNode;
  const regime = telemetry.billingRegime ?? telemetry.quota?.billingRegime;
  const g5h = telemetry.quota?.gemini5h;
  const quotaStr = regime && !regime.showConsumerCountdowns ? regime.label : g5h ? `Gemini 5h ${formatPct(g5h.remainingPct, 1)} (${g5h.resetInLabel})` : "Gemini 5h \u2014";
  if (!active) {
    const statusLabel = telemetry.hostConnected ? "No active cascade" : "Offline";
    return `Model Pulse \xB7 ${statusLabel} \xB7 ${quotaStr}`;
  }
  const activeSubagents = telemetry.treeNodes.filter(
    (n) => n.cascadeId !== active.cascadeId && n.phase !== "IDLE" && n.phase !== "ERROR_OR_QUOTA"
  ).length;
  const phaseStr = active.phase === "IDLE" ? "IDLE" : `${active.phase} ${formatDurationCompact(active.phaseElapsedMs)}`;
  const modelPart = active.servedModel.responseModel ? `${active.servedModel.displayName} [${active.servedModel.responseModel}]` : active.servedModel.displayName;
  return [
    modelPart,
    phaseStr,
    `${activeSubagents} active subagent${activeSubagents === 1 ? "" : "s"}`,
    `CTX ${formatPct(active.contextWindow.pct, 1)}`,
    `Cache ${formatPct(active.cacheHitPct, 1)}`,
    quotaStr
  ].join(" \xB7 ");
}
var ALLOWED_PREF_KEYS = /* @__PURE__ */ new Set([
  "inlineStampMode",
  "hudSortMode",
  "timelineScope",
  "smartThresholds"
]);
var ALLOWED_APP_CONFIG_KEYS = /* @__PURE__ */ new Set([
  "inlineStampMode",
  "hudSortMode",
  "timelineScope",
  "stampOnOrchestratorHandoff",
  "preview2027CachePricing",
  "smartThresholds"
]);
var ALLOWED_POLL_KEYS = /* @__PURE__ */ new Set(["view", "conversationId", "scope", "etag"]);
function resolveClientSupportsUi(context) {
  if (context.clientSupportsUi !== void 0) {
    return context.clientSupportsUi;
  }
  return sessionUiSupportMap.get(context) ?? false;
}
function createEmptyQuotaSummary(fetchedAt, billingRegime) {
  return {
    fetchedAt,
    buckets: [],
    gemini5h: null,
    geminiWeekly: null,
    thirdParty5h: null,
    thirdPartyWeekly: null,
    treeNetDelta5hPct: null,
    burnRate5hPctPerMin: null,
    ...billingRegime ? { billingRegime } : {}
  };
}
function stripVolatileFleetFields(fleet) {
  return {
    hostConnected: fleet.hostConnected,
    activeHeadline: fleet.activeHeadline,
    projects: fleet.projects.map((project) => ({
      ...project,
      trees: project.trees.map((tree) => {
        const { elapsedMs: _ignoredElapsed, nodes, ...restTree } = tree;
        return {
          ...restTree,
          nodes: nodes.map((node) => {
            const { phaseElapsedMs: _ignoredNodeElapsed, ...restNode } = node;
            return restNode;
          })
        };
      })
    })),
    topQuotaBurners: fleet.topQuotaBurners,
    ...fleet.topCostBurners !== void 0 ? { topCostBurners: fleet.topCostBurners } : {},
    ...fleet.finOpsSummary !== void 0 ? { finOpsSummary: fleet.finOpsSummary } : {},
    quota: stripQuotaVolatileFields(fleet.quota)
  };
}
function getNodesMap(telemetry) {
  if (telemetry.nodesByCascadeId) {
    return telemetry.nodesByCascadeId;
  }
  const map = {};
  for (const node of telemetry.allNodes) {
    map[node.cascadeId] = node;
  }
  return map;
}
function buildHudSnapshotFromTelemetry(telemetry, clientEtag) {
  const rootCascadeId = telemetry.activeNode?.rootCascadeId ?? telemetry.conversationId ?? null;
  const breadcrumb = buildBreadcrumb(
    rootCascadeId,
    telemetry.conversationId,
    getNodesMap(telemetry)
  );
  const quota = telemetry.quota ?? createEmptyQuotaSummary(telemetry.generatedAt, telemetry.billingRegime);
  const smartGovernanceBanner = evaluateSmartGovernanceBanner(
    telemetry.treeNodes,
    quota.gemini5h?.remainingPct ?? null,
    quota.burnRate5hPctPerMin,
    telemetry.config
  );
  const semanticInput = {
    hostConnected: telemetry.hostConnected,
    activeConversationId: telemetry.conversationId,
    rootCascadeId,
    breadcrumb,
    activeNode: telemetry.activeNode,
    treeNodes: telemetry.treeNodes,
    smartGovernanceBanner,
    quota,
    config: telemetry.config,
    warnings: [...telemetry.warnings]
  };
  const etag = computeHudSemanticEtag(semanticInput);
  if (isEtagMatch(clientEtag, etag)) {
    return makeUnchangedResponse(etag);
  }
  return {
    etag,
    generatedAt: telemetry.generatedAt,
    ...semanticInput
  };
}
function buildTimelineSnapshotFromTelemetry(telemetry, scope, clientEtag) {
  const resolvedScope = scope ?? telemetry.config.timelineScope;
  const result = buildTimelineTurns({
    activeConversationId: telemetry.conversationId ?? "",
    scope: resolvedScope,
    nodesByCascadeId: getNodesMap(telemetry),
    generatorMetadataByCascade: telemetry.generatorMetadataByCascade ?? {},
    modelCatalog: telemetry.modelCatalog ?? buildModelCatalog(null),
    stepsByCascade: telemetry.stepsByCascade ?? {},
    stepOffsetByCascade: telemetry.stepOffsetByCascade ?? {},
    preview2027CachePricing: telemetry.config.preview2027CachePricing,
    pricingOverrides: telemetry.config.pricingOverrides,
    cachePolicy: telemetry.config.preview2027CachePricing ? "2027-01-12" : "auto"
  });
  const semanticPayload = {
    rootCascadeId: result.rootCascadeId,
    scope: result.scope,
    turns: result.turns,
    ...result.orchestratorSplit ? { orchestratorSplit: result.orchestratorSplit } : {}
  };
  const etag = computeDeterministicEtag(semanticPayload);
  if (isEtagMatch(clientEtag, etag)) {
    return makeUnchangedResponse(etag);
  }
  return {
    etag,
    generatedAt: telemetry.generatedAt,
    ...semanticPayload
  };
}
function buildFleetSnapshotFromTelemetry(telemetry, clientEtag) {
  const quota = telemetry.quota ?? createEmptyQuotaSummary(telemetry.generatedAt, telemetry.billingRegime);
  let fleet;
  if (!telemetry.liveRefreshSucceeded && telemetry.snapshot?.fleet) {
    const rawFleet = telemetry.snapshot.fleet;
    const fleetQuota = telemetry.billingRegime && rawFleet.quota?.billingRegime?.regime !== telemetry.billingRegime.regime ? { ...rawFleet.quota, billingRegime: telemetry.billingRegime } : rawFleet.quota;
    const semanticFleet = {
      hostConnected: telemetry.hostConnected,
      activeHeadline: rawFleet.activeHeadline,
      projects: rawFleet.projects,
      topQuotaBurners: rawFleet.topQuotaBurners,
      ...rawFleet.topCostBurners !== void 0 ? { topCostBurners: rawFleet.topCostBurners } : {},
      ...rawFleet.finOpsSummary !== void 0 ? { finOpsSummary: rawFleet.finOpsSummary } : {},
      quota: fleetQuota
    };
    const etag = computeDeterministicEtag(stripVolatileFleetFields(semanticFleet));
    fleet = {
      etag,
      generatedAt: telemetry.generatedAt,
      ...semanticFleet
    };
  } else {
    const built = buildFleetSnapshot({
      nowMs: telemetry.nowMs,
      hostConnected: telemetry.hostConnected,
      trajectories: telemetry.trajectories ?? {},
      nodesByCascadeId: getNodesMap(telemetry),
      quota,
      cascadeBaselines: telemetry.quotaCache?.cascadeBaselines ?? {},
      generatorMetadataByCascade: telemetry.generatorMetadataByCascade ?? {},
      modelCatalog: telemetry.modelCatalog ?? buildModelCatalog(null),
      preview2027CachePricing: telemetry.config.preview2027CachePricing,
      pricingOverrides: telemetry.config.pricingOverrides,
      cachePolicy: telemetry.config.preview2027CachePricing ? "2027-01-12" : "auto"
    });
    const { generatedAt: _ignoredGen, unchanged: _ignoredUnch, ...semantic } = built;
    const etag = computeDeterministicEtag(stripVolatileFleetFields(semantic));
    fleet = {
      etag,
      generatedAt: telemetry.generatedAt,
      ...semantic
    };
  }
  if (isEtagMatch(clientEtag, fleet.etag)) {
    return makeUnchangedResponse(fleet.etag);
  }
  return fleet;
}
function getTreeOldestTimestampMs(nodes) {
  let maxMs = 0;
  for (const node of nodes) {
    const ms = Date.parse(node.lastModifiedTime);
    if (Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms;
    }
  }
  return maxMs;
}
function serializedBytes(payload) {
  return Buffer.byteLength(JSON.stringify(payload), "utf8");
}
function truncateCardPayload(payload, maxBytes) {
  if (serializedBytes(payload) <= maxBytes) {
    return payload;
  }
  const activeId = payload.activeNode?.cascadeId ?? null;
  const remaining = [...payload.treeNodes];
  let candidate = { ...payload, treeNodes: remaining };
  while (remaining.length > 0 && serializedBytes(candidate) > maxBytes) {
    let dropIdx = remaining.length - 1;
    while (dropIdx >= 0 && remaining[dropIdx].cascadeId === activeId) {
      dropIdx -= 1;
    }
    if (dropIdx < 0) {
      break;
    }
    remaining.splice(dropIdx, 1);
    candidate = { ...payload, treeNodes: remaining };
  }
  if (serializedBytes(candidate) > maxBytes && candidate.treeNodes.length > 0) {
    candidate = { ...candidate, treeNodes: [] };
  }
  return candidate;
}
function truncateCockpitPayload(payload, maxBytes) {
  if (serializedBytes(payload) <= maxBytes) {
    return payload;
  }
  let truncated = false;
  const nextHud = payload.hud ? { ...payload.hud, treeNodes: [...payload.hud.treeNodes] } : null;
  const nextFleet = payload.fleet ? {
    ...payload.fleet,
    projects: payload.fleet.projects.map((p) => ({
      ...p,
      trees: [...p.trees]
    })),
    topQuotaBurners: [...payload.fleet.topQuotaBurners],
    ...payload.fleet.topCostBurners ? { topCostBurners: [...payload.fleet.topCostBurners] } : {}
  } : null;
  let candidate = {
    ...payload,
    hud: nextHud,
    fleet: nextFleet
  };
  const markTruncated = () => {
    if (!truncated) {
      truncated = true;
      candidate = { ...candidate, truncated: true };
    }
  };
  if (nextFleet) {
    const idleRefs = [];
    for (const project of nextFleet.projects) {
      for (const tree of project.trees) {
        if (tree.rootPhase === "IDLE") {
          idleRefs.push({
            projectKey: project.projectKey,
            rootCascadeId: tree.rootCascadeId,
            lastModMs: getTreeOldestTimestampMs(tree.nodes),
            elapsedMs: tree.elapsedMs
          });
        }
      }
    }
    idleRefs.sort((a, b) => {
      if (a.lastModMs !== b.lastModMs) return a.lastModMs - b.lastModMs;
      if (b.elapsedMs !== a.elapsedMs) return b.elapsedMs - a.elapsedMs;
      return a.rootCascadeId < b.rootCascadeId ? -1 : a.rootCascadeId > b.rootCascadeId ? 1 : 0;
    });
    for (const ref of idleRefs) {
      if (serializedBytes(candidate) <= maxBytes) break;
      const projIdx = nextFleet.projects.findIndex((p) => p.projectKey === ref.projectKey);
      if (projIdx === -1) continue;
      const proj = nextFleet.projects[projIdx];
      const treeIdx = proj.trees.findIndex((t) => t.rootCascadeId === ref.rootCascadeId);
      if (treeIdx === -1) continue;
      proj.trees.splice(treeIdx, 1);
      if (proj.trees.length === 0) {
        nextFleet.projects.splice(projIdx, 1);
      }
      markTruncated();
    }
  }
  if (nextHud && serializedBytes(candidate) > maxBytes) {
    const activeId = nextHud.activeNode?.cascadeId ?? nextHud.activeConversationId;
    while (nextHud.treeNodes.length > 0 && serializedBytes(candidate) > maxBytes) {
      let dropIdx = nextHud.treeNodes.length - 1;
      while (dropIdx >= 0 && nextHud.treeNodes[dropIdx].cascadeId === activeId) {
        dropIdx -= 1;
      }
      if (dropIdx < 0) break;
      nextHud.treeNodes.splice(dropIdx, 1);
      markTruncated();
    }
  }
  if (nextFleet && serializedBytes(candidate) > maxBytes) {
    while (nextFleet.projects.length > 0 && serializedBytes(candidate) > maxBytes) {
      const lastProj = nextFleet.projects[nextFleet.projects.length - 1];
      if (lastProj.trees.length > 0) {
        lastProj.trees.pop();
        markTruncated();
      }
      if (lastProj.trees.length === 0) {
        nextFleet.projects.pop();
      }
    }
  }
  if (nextFleet && serializedBytes(candidate) > maxBytes) {
    nextFleet.topQuotaBurners = [];
    if (nextFleet.topCostBurners) {
      nextFleet.topCostBurners = [];
    }
    markTruncated();
  }
  return candidate;
}
async function handlePulseStatusCard(args, meta, context) {
  const { uuid: explicitCid } = parseExplicitUuidArg(args);
  let theme = "auto";
  if (Object.hasOwn(args, "theme") && args.theme !== void 0) {
    if (args.theme !== "auto" && args.theme !== "light" && args.theme !== "dark") {
      return makeToolError("Invalid theme: expected auto | light | dark");
    }
    theme = args.theme;
  }
  let includeTree = true;
  if (Object.hasOwn(args, "includeTree") && args.includeTree !== void 0) {
    if (typeof args.includeTree !== "boolean") {
      return makeToolError("Invalid includeTree: expected boolean");
    }
    includeTree = args.includeTree;
  }
  const telemetry = await loadMcpTelemetry({
    explicitConversationId: explicitCid,
    metaConversationId: meta?.["antigravity.google/conversation_id"],
    context
  });
  const cardWarnings = [...telemetry.warnings];
  if (!telemetry.hostConnected) {
    cardWarnings.push("Host telemetry disconnected; showing cached/offline state.");
  } else if (telemetry.stale) {
    cardWarnings.push("Telemetry snapshot is stale (> 30s).");
  }
  const summary = buildStatusCardSummary(telemetry);
  if (resolveClientSupportsUi(context)) {
    const rawCardPayload = {
      kind: "pulse_status_card",
      generatedAt: telemetry.generatedAt,
      hostConnected: telemetry.hostConnected,
      stale: telemetry.stale,
      staleAgeMs: telemetry.staleAgeMs,
      conversationId: telemetry.conversationId,
      theme,
      includeTree,
      activeNode: telemetry.activeNode,
      treeNodes: includeTree ? telemetry.treeNodes : [],
      quota: telemetry.quota,
      smartGovernanceBanner: telemetry.smartGovernanceBanner,
      summary,
      sidecarPill: SIDECAR_PILL_MARKDOWN,
      warnings: cardWarnings
    };
    const cardPayload = truncateCardPayload(rawCardPayload, INIT_PAYLOAD_SAFE_MAX_BYTES);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              ok: true,
              conversationId: telemetry.conversationId,
              sidecarPill: SIDECAR_PILL_MARKDOWN,
              summary,
              hostConnected: telemetry.hostConnected,
              stale: telemetry.stale,
              nodeCount: cardPayload.treeNodes.length
            },
            null,
            2
          )
        }
      ],
      structuredContent: cardPayload
    };
  }
  const persisted = writeStatusCardFile(
    {
      conversationId: telemetry.conversationId,
      generatedAt: telemetry.generatedAt,
      hostConnected: telemetry.hostConnected,
      stale: telemetry.stale,
      staleAgeMs: telemetry.staleAgeMs,
      activeNode: telemetry.activeNode,
      treeNodes: telemetry.treeNodes,
      quota: telemetry.quota,
      smartGovernanceBanner: telemetry.smartGovernanceBanner,
      warnings: cardWarnings,
      theme,
      includeTree
    },
    {
      stateDir: context.stateDir,
      timestampMs: telemetry.nowMs
    }
  );
  return makeToolSuccess({
    ok: true,
    conversationId: telemetry.conversationId,
    outputPath: persisted.outputPath,
    fileUri: persisted.fileUri,
    embedTag: `<agent-embed src="${persisted.fileUri}"></agent-embed>`,
    sidecarPill: SIDECAR_PILL_MARKDOWN,
    summary,
    hostConnected: telemetry.hostConnected,
    stale: telemetry.stale,
    nodeCount: telemetry.treeNodes.length
  });
}
async function handlePulseOpenCockpit(args, meta, context) {
  const { uuid: explicitCid } = parseExplicitUuidArg(args);
  let initialView = "hud";
  if (Object.hasOwn(args, "view") && args.view !== void 0) {
    if (args.view !== "hud" && args.view !== "fleet") {
      return makeToolError("Invalid view: expected hud | fleet");
    }
    initialView = args.view;
  }
  let theme = "auto";
  if (Object.hasOwn(args, "theme") && args.theme !== void 0) {
    if (args.theme !== "auto" && args.theme !== "light" && args.theme !== "dark") {
      return makeToolError("Invalid theme: expected auto | light | dark");
    }
    theme = args.theme;
  }
  const telemetry = await loadMcpTelemetry({
    explicitConversationId: explicitCid,
    metaConversationId: meta?.["antigravity.google/conversation_id"],
    context
  });
  const hud = buildHudSnapshotFromTelemetry(telemetry);
  const fleet = buildFleetSnapshotFromTelemetry(telemetry);
  const rawPayload = {
    kind: "pulse_open_cockpit",
    initialView,
    theme,
    hud,
    fleet,
    sidecarPill: SIDECAR_PILL_MARKDOWN
  };
  const payload = truncateCockpitPayload(rawPayload, INIT_PAYLOAD_SAFE_MAX_BYTES);
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(
          {
            ok: true,
            initialView,
            sidecarPill: SIDECAR_PILL_MARKDOWN,
            truncated: Boolean(payload.truncated),
            summary: buildStatusCardSummary(telemetry)
          },
          null,
          2
        )
      }
    ],
    structuredContent: payload
  };
}
async function handlePulseAppPollSnapshot(args, meta, context) {
  for (const key of Object.getOwnPropertyNames(args)) {
    if (!ALLOWED_POLL_KEYS.has(key)) {
      return makeToolError(`Unknown poll parameter: ${key}`);
    }
  }
  const view = args.view;
  if (view !== "hud" && view !== "timeline" && view !== "fleet") {
    return makeToolError("Invalid view: expected hud | timeline | fleet");
  }
  const { uuid: explicitCid } = parseExplicitUuidArg(args);
  let scope;
  if (Object.hasOwn(args, "scope") && args.scope !== void 0) {
    if (args.scope !== "conversation" && args.scope !== "tree") {
      return makeToolError("Invalid scope: expected conversation | tree");
    }
    scope = args.scope;
  }
  let clientEtag;
  if (Object.hasOwn(args, "etag") && args.etag !== void 0) {
    if (args.etag !== null && typeof args.etag !== "string") {
      return makeToolError("Invalid etag: expected string or null");
    }
    clientEtag = args.etag;
  }
  const telemetry = await loadMcpTelemetry({
    explicitConversationId: explicitCid,
    metaConversationId: meta?.["antigravity.google/conversation_id"],
    context
  });
  let result;
  if (view === "hud") {
    result = buildHudSnapshotFromTelemetry(telemetry, clientEtag);
  } else if (view === "timeline") {
    result = buildTimelineSnapshotFromTelemetry(telemetry, scope, clientEtag);
  } else {
    result = buildFleetSnapshotFromTelemetry(telemetry, clientEtag);
  }
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(result)
      }
    ],
    structuredContent: result
  };
}
function handlePulseAppSetConfig(args, context) {
  const keys = Object.getOwnPropertyNames(args);
  if (keys.length === 0) {
    return makeToolError("At least one config setting must be provided");
  }
  for (const key of keys) {
    if (!ALLOWED_APP_CONFIG_KEYS.has(key)) {
      return makeToolError(`Unknown or disallowed app config field: ${key}`);
    }
  }
  const validated = validateConfigPatch(args);
  const hasEffectiveSetting = validated.inlineStampMode !== void 0 || validated.hudSortMode !== void 0 || validated.timelineScope !== void 0 || validated.stampOnOrchestratorHandoff !== void 0 || validated.preview2027CachePricing !== void 0 || validated.smartThresholds !== void 0 && Object.keys(validated.smartThresholds).length > 0;
  if (!hasEffectiveSetting) {
    return makeToolError("At least one recognized config setting must be provided");
  }
  const config = updateConfigPartial(validated, context.stateDir);
  const payload = {
    ok: true,
    config,
    sidecarPill: SIDECAR_PILL_MARKDOWN
  };
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2)
      }
    ],
    structuredContent: payload
  };
}
async function handlePulseGetComputeBudget(args, meta, context) {
  const { uuid: explicitCid } = parseExplicitUuidArg(args);
  let plannedSubagentCount;
  if (Object.hasOwn(args, "plannedSubagentCount") && args.plannedSubagentCount !== void 0) {
    if (typeof args.plannedSubagentCount !== "number" || !Number.isInteger(args.plannedSubagentCount) || args.plannedSubagentCount < 0) {
      return makeToolError("Invalid plannedSubagentCount: expected non-negative integer");
    }
    plannedSubagentCount = args.plannedSubagentCount;
  }
  let taskKind;
  if (Object.hasOwn(args, "taskKind") && args.taskKind !== void 0) {
    if (args.taskKind !== "exploration" && args.taskKind !== "coding" && args.taskKind !== "review" && args.taskKind !== "general") {
      return makeToolError("Invalid taskKind: expected exploration | coding | review | general");
    }
    taskKind = args.taskKind;
  }
  const telemetry = await loadMcpTelemetry({
    explicitConversationId: explicitCid,
    metaConversationId: meta?.["antigravity.google/conversation_id"],
    context
  });
  const advice = evaluateComputeBudget({
    telemetry,
    plannedSubagentCount,
    taskKind
  });
  return makeToolSuccess(advice);
}
function handlePulseSetPreference(args, context) {
  const keys = Object.getOwnPropertyNames(args);
  if (keys.length === 0) {
    return makeToolError("At least one preference setting must be provided");
  }
  for (const key of keys) {
    if (!ALLOWED_PREF_KEYS.has(key)) {
      return makeToolError(`Unknown preference field: ${key}`);
    }
  }
  const validated = validateConfigPatch(args);
  const hasEffectiveSetting = validated.inlineStampMode !== void 0 || validated.hudSortMode !== void 0 || validated.timelineScope !== void 0 || validated.smartThresholds !== void 0 && Object.keys(validated.smartThresholds).length > 0;
  if (!hasEffectiveSetting) {
    return makeToolError("At least one recognized preference field must be provided");
  }
  const config = updateConfigPartial(validated, context.stateDir);
  return makeToolSuccess({
    ok: true,
    config,
    sidecarPill: SIDECAR_PILL_MARKDOWN
  });
}
async function dispatchToolCall(name, rawArgs, meta, context = {}) {
  try {
    if (rawArgs !== void 0 && rawArgs !== null && !isPlainRecord2(rawArgs)) {
      return makeToolError("Tool arguments must be a JSON object");
    }
    const args = isPlainRecord2(rawArgs) ? rawArgs : {};
    switch (name) {
      case "pulse_status_card":
        return await handlePulseStatusCard(args, meta, context);
      case "pulse_open_cockpit":
        return await handlePulseOpenCockpit(args, meta, context);
      case "pulse_get_compute_budget":
        return await handlePulseGetComputeBudget(args, meta, context);
      case "pulse_set_preference":
        return handlePulseSetPreference(args, context);
      case "pulse_app_poll_snapshot":
        return await handlePulseAppPollSnapshot(args, meta, context);
      case "pulse_app_set_config":
        return handlePulseAppSetConfig(args, context);
      default:
        return makeToolError(`Unknown tool: ${name}`);
    }
  } catch (err) {
    if (err instanceof ConfigValidationError || err instanceof RangeError) {
      return makeToolError(err.message);
    }
    return makeToolError(err instanceof Error ? err.message : String(err));
  }
}
async function handleJsonRpcMessage(parsed, context = {}) {
  if (!isPlainRecord2(parsed)) {
    return {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Invalid Request" }
    };
  }
  const rawId = Object.hasOwn(parsed, "id") ? parsed.id : void 0;
  const responseId = typeof rawId === "string" || typeof rawId === "number" || rawId === null ? rawId : null;
  const hasId = rawId !== void 0 && rawId !== null;
  if (parsed.jsonrpc !== void 0 && parsed.jsonrpc !== "2.0") {
    return {
      jsonrpc: "2.0",
      id: responseId,
      error: { code: -32600, message: "Invalid Request" }
    };
  }
  if (typeof parsed.method !== "string" || parsed.method.trim() === "") {
    return {
      jsonrpc: "2.0",
      id: responseId,
      error: { code: -32600, message: "Invalid Request" }
    };
  }
  const method = parsed.method;
  const params = isPlainRecord2(parsed.params) ? parsed.params : {};
  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }
  if (!hasId) {
    return null;
  }
  switch (method) {
    case "initialize": {
      const reqVersion = typeof params.protocolVersion === "string" && params.protocolVersion.trim() ? params.protocolVersion.trim() : DEFAULT_PROTOCOL_VERSION;
      const uiExt = isPlainRecord2(params.capabilities) && isPlainRecord2(params.capabilities.extensions) ? params.capabilities.extensions[MCP_APP_EXTENSION_KEY] : void 0;
      sessionUiSupportMap.set(context, Boolean(uiExt));
      return {
        jsonrpc: "2.0",
        id: rawId,
        result: {
          protocolVersion: reqVersion,
          capabilities: {
            tools: {
              listChanged: false
            },
            resources: {
              listChanged: false
            },
            extensions: {
              [MCP_APP_EXTENSION_KEY]: {
                mimeTypes: [MCP_APP_MIME_TYPE]
              }
            }
          },
          serverInfo: {
            name: MCP_SERVER_NAME,
            version: MCP_SERVER_VERSION
          }
        }
      };
    }
    case "ping": {
      return {
        jsonrpc: "2.0",
        id: rawId,
        result: {}
      };
    }
    case "resources/list": {
      return {
        jsonrpc: "2.0",
        id: rawId,
        result: {
          resources: listMcpAppResources()
        }
      };
    }
    case "resources/read": {
      const uri = typeof params.uri === "string" ? params.uri.trim() : "";
      if (!uri) {
        return {
          jsonrpc: "2.0",
          id: rawId,
          error: {
            code: -32602,
            message: "Invalid params: missing resource uri"
          }
        };
      }
      try {
        const readResult = readMcpAppResource(uri, { distDir: context.distDir });
        return {
          jsonrpc: "2.0",
          id: rawId,
          result: readResult
        };
      } catch (err) {
        if (err instanceof McpResourceNotFoundError) {
          return {
            jsonrpc: "2.0",
            id: rawId,
            error: {
              code: err.code,
              message: err.message
            }
          };
        }
        return {
          jsonrpc: "2.0",
          id: rawId,
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : String(err)
          }
        };
      }
    }
    case "tools/list": {
      return {
        jsonrpc: "2.0",
        id: rawId,
        result: {
          tools: getMcpToolDefinitions(context)
        }
      };
    }
    case "tools/call": {
      const toolName = typeof params.name === "string" ? params.name : "";
      if (!toolName) {
        return {
          jsonrpc: "2.0",
          id: rawId,
          result: makeToolError("Missing required parameter: params.name")
        };
      }
      const meta = isPlainRecord2(params._meta) ? params._meta : void 0;
      const result = await dispatchToolCall(toolName, params.arguments, meta, context);
      return {
        jsonrpc: "2.0",
        id: rawId,
        result
      };
    }
    default: {
      return {
        jsonrpc: "2.0",
        id: rawId,
        error: {
          code: -32601,
          message: `Method not found: ${method}`
        }
      };
    }
  }
}
function startMcpServer(context = {}) {
  const sessionContext = { ...context };
  const decoder = new McpFrameDecoder();
  let queue = Promise.resolve();
  const processFrames = (frames) => {
    for (const frame of frames) {
      queue = queue.then(async () => {
        if (frame.parseError) {
          const errPayload = {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: "Parse error" }
          };
          process.stdout.write(serializeJsonRpcMessage(errPayload, frame.framing));
          return;
        }
        let parsed;
        try {
          parsed = JSON.parse(frame.rawJson ?? "");
        } catch {
          const errPayload = {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: "Parse error" }
          };
          process.stdout.write(serializeJsonRpcMessage(errPayload, frame.framing));
          return;
        }
        const response = await handleJsonRpcMessage(parsed, sessionContext);
        if (response !== null) {
          process.stdout.write(serializeJsonRpcMessage(response, frame.framing));
        }
      });
    }
  };
  process.stdin.on("data", (chunk) => {
    const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
    const frames = decoder.push(buf, false);
    processFrames(frames);
  });
  process.stdin.on("end", () => {
    const remaining = decoder.flushEnd();
    processFrames(remaining);
  });
}
var isMcpEntrypoint = typeof require !== "undefined" && typeof module !== "undefined" && require.main === module && typeof require.main?.filename === "string" && /(?:^|[\\/])(?:server|mcp)\.(?:c?js|mjs|ts)$/i.test(require.main.filename);
if (isMcpEntrypoint) {
  startMcpServer();
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  COCKPIT_UI_ENTRYPOINTS,
  DEFAULT_PROTOCOL_VERSION,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  MCP_TOOL_DEFINITIONS,
  McpFrameDecoder,
  SIDECAR_MANIFEST_REL_PATH,
  SIDECAR_PILL_MARKDOWN,
  dispatchToolCall,
  evaluateComputeBudget,
  findBottleneckBucket,
  getMcpToolDefinitions,
  handleJsonRpcMessage,
  loadMcpTelemetry,
  resolveMcpPluginRoot,
  serializeJsonRpcMessage,
  shouldExposeMcpCockpitEntrypoints,
  startMcpServer
});
