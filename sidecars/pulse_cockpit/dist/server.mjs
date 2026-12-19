/* SPDX-License-Identifier: MIT | Copyright (c) 2026 springtian <springtian@gmail.com> */

// src/sidecar/server.ts
import { existsSync as existsSync5, readFileSync as readFileSync3, realpathSync, statSync as statSync4 } from "node:fs";
import path5 from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Response, SidecarApp } from "sidecar_sdk";

// src/state/state-dir.ts
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import os from "node:os";
import path from "node:path";
var UUID_REGEX = /^[0-9a-f-]{36}$/i;
var RING_MAX_BYTES = 512 * 1024;
var FINOPS_LEDGER_MAX_BYTES = 1024 * 1024;
var atomicTmpSeq = 0;
function tryChmod(targetPath, mode) {
  if (process.platform === "win32") return;
  try {
    chmodSync(targetPath, mode);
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
  const appDataDir = process.env.ANTIGRAVITY_APP_DATA_DIR?.trim() || process.env.ANTIGRAVITY_DATA_DIR?.trim() || path.join(os.homedir(), ".gemini", "antigravity");
  if (trimmedOverride) return path.resolve(trimmedOverride);
  if (envStateDir) return path.resolve(envStateDir);
  if (pluginData) return path.resolve(pluginData);
  const legacyDir = path.join(appDataDir, "plugin_data", "antigravity-pulse");
  if (existsSync(legacyDir)) {
    return path.resolve(legacyDir);
  }
  return path.resolve(path.join(appDataDir, "plugin_data", "model-pulse"));
}
function getStatePaths(overrideDir) {
  const stateDir = resolveStateDir(overrideDir);
  return {
    stateDir,
    eventsRing: path.join(stateDir, "events.ring.jsonl"),
    eventsRingPrev: path.join(stateDir, "events.ring.prev.jsonl"),
    finopsLedger: path.join(stateDir, "finops-ledger.jsonl"),
    finopsLedgerPrev: path.join(stateDir, "finops-ledger.prev.jsonl"),
    liveSnapshot: path.join(stateDir, "live-snapshot.json"),
    modelMap: path.join(stateDir, "model-map.json"),
    quotaCache: path.join(stateDir, "quota-cache.json"),
    configPath: path.join(stateDir, "config.json"),
    stampDedup: path.join(stateDir, "stamp-dedup.json")
  };
}
function ensureStateDir(overrideDir) {
  const stateDir = resolveStateDir(overrideDir);
  mkdirSync(stateDir, { recursive: true, mode: 448 });
  tryChmod(stateDir, 448);
  return stateDir;
}
function writeJsonAtomic(filePath, data) {
  const parentDir = path.dirname(filePath);
  if (!existsSync(parentDir)) {
    mkdirSync(parentDir, { recursive: true, mode: 448 });
    tryChmod(parentDir, 448);
  }
  atomicTmpSeq = atomicTmpSeq + 1 >>> 0;
  const suffix = `${process.pid}.${process.hrtime.bigint().toString(36)}.${atomicTmpSeq.toString(36)}`;
  const tmpPath = `${filePath}.${suffix}.tmp`;
  const serialized = `${JSON.stringify(data, null, 2)}
`;
  try {
    writeFileSync(tmpPath, serialized, { encoding: "utf8", mode: 384 });
    tryChmod(tmpPath, 384);
    renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (existsSync(tmpPath)) {
        unlinkSync(tmpPath);
      }
    } catch {
    }
    throw err;
  }
}
function readJsonSafe(filePath, fallback) {
  try {
    if (!existsSync(filePath)) {
      return fallback;
    }
    const raw = readFileSync(filePath, "utf8");
    if (!raw.trim()) {
      return fallback;
    }
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function rotateRingIfNeeded(overrideDir, maxBytes = RING_MAX_BYTES) {
  const paths = getStatePaths(overrideDir);
  if (!existsSync(paths.eventsRing)) {
    return { rotated: false, sizeBytes: 0 };
  }
  const sizeBytes = statSync(paths.eventsRing).size;
  if (sizeBytes <= maxBytes) {
    return { rotated: false, sizeBytes };
  }
  renameSync(paths.eventsRing, paths.eventsRingPrev);
  return {
    rotated: true,
    prevPath: paths.eventsRingPrev,
    sizeBytes
  };
}
function appendFinopsLedgerLine(entry, overrideDir) {
  ensureStateDir(overrideDir);
  const { finopsLedger } = getStatePaths(overrideDir);
  const line = `${JSON.stringify(entry)}
`;
  appendFileSync(finopsLedger, line, { encoding: "utf8", mode: 384 });
  tryChmod(finopsLedger, 384);
  return finopsLedger;
}
function rotateFinopsLedgerIfNeeded(overrideDir, maxBytes = FINOPS_LEDGER_MAX_BYTES) {
  const paths = getStatePaths(overrideDir);
  if (!existsSync(paths.finopsLedger)) {
    return { rotated: false, sizeBytes: 0 };
  }
  const sizeBytes = statSync(paths.finopsLedger).size;
  if (sizeBytes <= maxBytes) {
    return { rotated: false, sizeBytes };
  }
  renameSync(paths.finopsLedger, paths.finopsLedgerPrev);
  return {
    rotated: true,
    prevPath: paths.finopsLedgerPrev,
    sizeBytes
  };
}
function parseFinopsLedgerFile(filePath) {
  if (!existsSync(filePath)) {
    return [];
  }
  let raw;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch {
    return [];
  }
  const out = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && typeof parsed.turnKey === "string" && typeof parsed.ts === "string" && typeof parsed.cascadeId === "string" && typeof parsed.shadowCostUsd === "number" && Number.isFinite(parsed.shadowCostUsd)) {
        out.push(parsed);
      }
    } catch {
    }
  }
  return out;
}
function readFinopsLedgerEntries(overrideDir) {
  const paths = getStatePaths(overrideDir);
  const prevEntries = parseFinopsLedgerFile(paths.finopsLedgerPrev);
  const currEntries = parseFinopsLedgerFile(paths.finopsLedger);
  return [...prevEntries, ...currEntries];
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
var PROTO_POLLUTION_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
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
    if (PROTO_POLLUTION_KEYS.has(key)) {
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
      const validatedEntry = {};
      for (const field of Object.getOwnPropertyNames(rawEntry)) {
        if (PROTO_POLLUTION_KEYS.has(field)) {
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
      if (PROTO_POLLUTION_KEYS.has(key)) {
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
      if (PROTO_POLLUTION_KEYS.has(key)) {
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
    if (PROTO_POLLUTION_KEYS.has(key)) {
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
      if (PROTO_POLLUTION_KEYS.has(key)) {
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

// src/sidecar/telemetry-engine.ts
import {
  closeSync,
  existsSync as existsSync4,
  openSync,
  readSync,
  statSync as statSync3,
  watch
} from "node:fs";
import os3 from "node:os";
import path4 from "node:path";

// src/core/billing-regime.ts
import { existsSync as existsSync2, statSync as statSync2 } from "node:fs";
import os2 from "node:os";
import path2 from "node:path";
var BYOK_PROVIDER_RE = /gemini[-_ ]?(?:api|direct|byok)/i;
var PAYG_LABEL_RE = /\b(?:payg|pay[-_ ]?as[-_ ]?you[-_ ]?go|vertex|workspace\s+ai\s+credits)\b/i;
var TEAM_LABEL_RE = /\b(?:teams?|business|enterprise|shared[-_ ]?quota)\b/i;
var ROLLING_WINDOW_RE = /(?:5h|week(?:ly)?)/i;
var UNDECREMENTED_THRESHOLD = 0.999999;
function getByokSecretsPath(homeDir) {
  const baseHome = homeDir?.trim() || os2.homedir();
  return path2.join(baseHome, ".config", "antigravity", "byok-secrets.json");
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
    if (!existsSync2(secretsPath)) {
      return { exists: false, sizeBytes: null };
    }
    const st = statSync2(secretsPath);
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
import { createHash } from "node:crypto";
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
  return createHash("sha256").update(canonicalJson).digest("base64url").slice(0, 6);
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

// src/core/finops-calculator.ts
var CACHE_POLICY_2027_EFFECTIVE_MS = Date.parse("2027-01-12T00:00:00Z");
var MIN_CACHE_TTL_MS = 3e5;
var CACHE_BUST_DROP_RATIO = 0.5;
var CACHE_BUST_MIN_INPUT_TOKENS = 8e3;
var STRICT_APEX_THINKING_RATIO_PCT = 80;
var STRICT_APEX_MAX_RESPONSE_TOKENS = 500;
var LEGACY_CACHE_WRITE_MULTIPLIER = 1;
var POLICY_2027_CACHE_WRITE_MULTIPLIER = 1.25;
var PROTO_POLLUTION_KEYS2 = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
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
  return Boolean(key) && !PROTO_POLLUTION_KEYS2.has(key);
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
import { existsSync as existsSync3, readdirSync, readFileSync as readFileSync2 } from "node:fs";
import path3 from "node:path";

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
  const pbtxtPath = path3.join(antigravityDataDir, "annotations", `${cascadeId}.pbtxt`);
  if (!existsSync3(pbtxtPath)) {
    return null;
  }
  try {
    const content = readFileSync2(pbtxtPath, "utf8");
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
  if (!existsSync3(dbPath) || typeof process.getBuiltinModule !== "function") {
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
    const sysGenDir = path3.join(input.antigravityDataDir, "brain", parentCid, ".system_generated");
    if (!existsSync3(sysGenDir)) {
      continue;
    }
    const subagentsDir = path3.join(sysGenDir, "subagents");
    if (existsSync3(subagentsDir)) {
      try {
        const files = readdirSync(subagentsDir).filter((name) => name.endsWith(".json")).sort();
        for (const fileName of files) {
          const fullPath = path3.join(subagentsDir, fileName);
          try {
            const parsed = JSON.parse(readFileSync2(fullPath, "utf8"));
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
    const swarmMembersPath = path3.join(sysGenDir, "swarm", "members.json");
    if (existsSync3(swarmMembersPath)) {
      try {
        const parsed = JSON.parse(readFileSync2(swarmMembersPath, "utf8"));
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
      const dbPath = path3.join(input.antigravityDataDir, "conversations", `${cid}.db`);
      if (existsSync3(dbPath)) {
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

// src/sidecar/telemetry-engine.ts
var RECENT_REQUEST_TTL_MS = 6e4;
var RECENT_HOOK_ACTIVITY_WINDOW_MS = 5e3;
var HOOK_EVENT_RETENTION_MS = 12e4;
var BURN_SAMPLE_RETENTION_MS = 10 * 60 * 1e3;
var MAX_HOOKS_PER_CASCADE = 32;
var FS_WATCH_DEBOUNCE_MS = 50;
var MAX_CONCURRENT_META_RPCS = 6;
var LEDGER_DEDUP_MAX_KEYS = 2048;
async function runWithConcurrency(items, concurrency, worker) {
  if (items.length === 0) {
    return;
  }
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;
  const runners = Array.from({ length: limit }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      await worker(items[idx]);
    }
  });
  await Promise.all(runners);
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
function createEmptyQuotaSummary(fetchedAt = (/* @__PURE__ */ new Date(0)).toISOString()) {
  return {
    fetchedAt,
    buckets: [],
    gemini5h: null,
    geminiWeekly: null,
    thirdParty5h: null,
    thirdPartyWeekly: null,
    treeNetDelta5hPct: null,
    burnRate5hPctPerMin: null
  };
}
function sumGeneratorTokens(entries) {
  if (!entries || entries.length === 0) {
    return 0;
  }
  let total = 0;
  for (const entry of entries) {
    const usage = entry.chatModel?.usage;
    if (!usage) continue;
    total += toIntToken(usage.inputTokens) + toIntToken(usage.outputTokens);
  }
  return total;
}
var TelemetryEngine = class {
  lsClient;
  statePaths;
  antigravityDataDir;
  onWarning;
  enableSqliteFallback;
  initialConfigPatch;
  config;
  started = false;
  stopped = false;
  pollTimer = null;
  debounceTimer = null;
  watcher = null;
  inFlightRefresh = null;
  pendingRefresh = false;
  ringByteOffset = 0;
  hooksByCascade = /* @__PURE__ */ new Map();
  lastHookEventTsMs = 0;
  latestHookCid = null;
  hostConnected = false;
  warnings = [];
  modelCatalog = buildModelCatalog(null);
  lastModelConfigAtMs = 0;
  trajectories = {};
  prevStatuses = {};
  cachedGenMetaStepCount = {};
  generatorMetadataByCascade = {};
  stepsByCascade = {};
  stepOffsetByCascade = {};
  prevTokensByCascade = {};
  ledgerDedupKeys = [];
  ledgerDedupSet = /* @__PURE__ */ new Set();
  quotaCache;
  lastQuotaAtMs = 0;
  lastQuotaRaw = null;
  burnSamples = [];
  topology = {
    nodesByCascadeId: {},
    rootByCascadeId: {},
    treesByRootId: {},
    warnings: []
  };
  lastRequestedCid = null;
  lastRequestedCidAtMs = 0;
  activeConversationId = null;
  lastPersistedModelKey = "";
  lastConfigSignature = "";
  turnDeltaQuotaByKey = {};
  constructor(options = {}) {
    this.lsClient = options.lsClient ?? new ReadOnlyLsClient();
    this.statePaths = options.statePaths ?? getStatePaths(options.stateDir);
    this.antigravityDataDir = options.antigravityDataDir?.trim() || process.env.ANTIGRAVITY_APP_DATA_DIR?.trim() || process.env.ANTIGRAVITY_DATA_DIR?.trim() || path4.join(os3.homedir(), ".gemini", "antigravity");
    this.onWarning = options.onWarning;
    this.enableSqliteFallback = Boolean(options.enableSqliteFallback);
    this.initialConfigPatch = options.initialConfig;
    this.config = loadConfig(this.statePaths.stateDir);
    this.recordCurrentConfigSignature();
    this.quotaCache = {
      schemaVersion: 1,
      updatedAt: (/* @__PURE__ */ new Date(0)).toISOString(),
      quota: createEmptyQuotaSummary(),
      cascadeBaselines: {}
    };
  }
  recordCurrentConfigSignature() {
    try {
      if (!existsSync4(this.statePaths.configPath)) {
        this.lastConfigSignature = "";
        return;
      }
      const st = statSync3(this.statePaths.configPath);
      this.lastConfigSignature = `${st.mtimeMs}:${st.size}`;
    } catch {
    }
  }
  syncConfigIfModified() {
    try {
      if (!existsSync4(this.statePaths.configPath)) {
        return;
      }
      const st = statSync3(this.statePaths.configPath);
      const sig = `${st.mtimeMs}:${st.size}`;
      if (sig !== this.lastConfigSignature) {
        this.lastConfigSignature = sig;
        this.config = loadConfig(this.statePaths.stateDir);
      }
    } catch {
    }
  }
  async start() {
    if (this.started) {
      return;
    }
    this.stopped = false;
    this.started = true;
    ensureStateDir(this.statePaths.stateDir);
    if (this.initialConfigPatch) {
      this.config = updateConfigPartial(this.initialConfigPatch, this.statePaths.stateDir);
    } else {
      this.config = loadConfig(this.statePaths.stateDir);
    }
    this.recordCurrentConfigSignature();
    this.hydratePersistedCaches();
    await this.refreshOnce();
    this.startWatcher();
    this.scheduleNextPoll();
  }
  stop() {
    this.stopped = true;
    this.started = false;
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch {
      }
      this.watcher = null;
    }
  }
  hydratePersistedCaches() {
    const savedModels = readJsonSafe(this.statePaths.modelMap, null);
    if (savedModels && savedModels.schemaVersion === 1 && savedModels.modelsByEnum) {
      const modelsById = {};
      for (const entry of Object.values(savedModels.modelsByEnum)) {
        if (entry?.modelId) {
          modelsById[entry.modelId] = entry;
        }
      }
      this.modelCatalog = {
        defaultModelEnum: savedModels.defaultModelEnum ?? null,
        modelsByEnum: savedModels.modelsByEnum,
        modelsById
      };
      this.lastPersistedModelKey = JSON.stringify({
        defaultModelEnum: this.modelCatalog.defaultModelEnum,
        modelsByEnum: this.modelCatalog.modelsByEnum
      });
    }
    const savedQuota = readJsonSafe(this.statePaths.quotaCache, null);
    if (savedQuota && savedQuota.schemaVersion === 1 && savedQuota.quota) {
      this.quotaCache = {
        schemaVersion: 1,
        updatedAt: savedQuota.updatedAt ?? (/* @__PURE__ */ new Date(0)).toISOString(),
        quota: savedQuota.quota,
        cascadeBaselines: savedQuota.cascadeBaselines ?? {}
      };
    }
    const ledgerEntries = readFinopsLedgerEntries(this.statePaths.stateDir);
    const tail = ledgerEntries.slice(-LEDGER_DEDUP_MAX_KEYS);
    for (const entry of tail) {
      this.recordLedgerKey(entry.turnKey);
    }
  }
  recordLedgerKey(turnKey) {
    if (this.ledgerDedupSet.has(turnKey)) {
      const idx = this.ledgerDedupKeys.indexOf(turnKey);
      if (idx !== -1) {
        this.ledgerDedupKeys.splice(idx, 1);
      }
      this.ledgerDedupKeys.push(turnKey);
      return;
    }
    this.ledgerDedupSet.add(turnKey);
    this.ledgerDedupKeys.push(turnKey);
    while (this.ledgerDedupKeys.length > LEDGER_DEDUP_MAX_KEYS) {
      const evicted = this.ledgerDedupKeys.shift();
      if (evicted !== void 0) {
        this.ledgerDedupSet.delete(evicted);
      }
    }
  }
  collectApiProviders() {
    const providers = /* @__PURE__ */ new Set();
    for (const entries of Object.values(this.generatorMetadataByCascade)) {
      for (const entry of entries) {
        const provider = entry?.chatModel?.usage?.apiProvider;
        if (typeof provider === "string" && provider.trim()) {
          providers.add(provider.trim());
        }
      }
    }
    return Array.from(providers);
  }
  resolveProjectMetaForCascade(cascadeId) {
    const rootId = this.topology.rootByCascadeId[cascadeId] ?? cascadeId;
    const workspaces = this.trajectories[rootId]?.workspaces ?? this.trajectories[cascadeId]?.workspaces ?? [];
    const uris = [];
    const repoNames = [];
    for (const ws of workspaces) {
      const uri = ws.workspaceFolderAbsoluteUri?.trim() || ws.gitRootAbsoluteUri?.trim() || "";
      if (uri && !uris.includes(uri)) {
        uris.push(uri);
      }
      const repoName = ws.repository?.computedName?.trim() || "";
      if (repoName && !repoNames.includes(repoName)) {
        repoNames.push(repoName);
      }
    }
    if (uris.length > 0) {
      const normalized = Array.from(
        new Set(uris.map((u) => u.trim().replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()))
      ).sort();
      return {
        projectKey: normalized.join("|"),
        projectName: extractWorkspaceBasename(uris[0]) || repoNames[0] || "Workspace Unavailable"
      };
    }
    if (repoNames.length > 0) {
      return {
        projectKey: `repo:${repoNames[0].toLowerCase()}`,
        projectName: repoNames[0]
      };
    }
    return {
      projectKey: "__global__",
      projectName: "Workspace Unavailable"
    };
  }
  appendUnseenFinopsLedgerEntries(nowMs, candidateCascadeIds) {
    const ids = candidateCascadeIds ? Array.from(candidateCascadeIds) : Object.keys(this.generatorMetadataByCascade);
    let appendedAny = false;
    for (const cid of ids) {
      const entries = this.generatorMetadataByCascade[cid];
      if (!Array.isArray(entries) || entries.length === 0) {
        continue;
      }
      const node = this.topology.nodesByCascadeId[cid];
      const projectMeta = this.resolveProjectMetaForCascade(cid);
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
        continue;
      }
      const parsed = ordered.map(({ entry, entryIndex }) => {
        const cm = entry.chatModel;
        const stepIndices = Array.isArray(entry.stepIndices) ? entry.stepIndices.filter((idx) => typeof idx === "number" && Number.isFinite(idx)).map((idx) => Math.trunc(idx)) : [];
        const firstStepKey = stepIndices.length > 0 ? String(stepIndices[0]) : `idx-${entryIndex}`;
        const turnKey = `${cid}:${firstStepKey}`;
        const rawTs = cm.chatStartMetadata?.createdAt ?? cm.createdAt ?? cm.timestamp ?? null;
        const parsedMs = rawTs ? Date.parse(rawTs) : Number.NaN;
        const tsMs = Number.isFinite(parsedMs) ? parsedMs : null;
        const tsIso = tsMs !== null ? new Date(tsMs).toISOString() : new Date(nowMs).toISOString();
        const reqRaw = cm.customMetadata?.model_enum?.trim() || (node?.requestedModel?.raw && node.requestedModel.raw !== "unknown" ? node.requestedModel.raw : null);
        const routing = reconcileRequestedVsServed({
          catalog: this.modelCatalog,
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
        const totalMs = parseDurationMs(cm.timeToFirstToken) + parseDurationMs(cm.streamingDuration);
        return {
          hasUsage: Boolean(usage),
          turnKey,
          tsMs,
          tsIso,
          reqRaw,
          routing,
          inputTokens,
          cacheReadTokens,
          outputTokens,
          thinkingOutputTokens,
          responseOutputTokens,
          thinkingRatioPct,
          stepIndices,
          totalMs
        };
      });
      const signals = parsed.map((rec) => ({
        cascadeId: cid,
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
      let prevTsMs = null;
      let prevCacheRead = null;
      for (let i = 0; i < parsed.length; i += 1) {
        const rec = parsed[i];
        const finOps = computeTurnFinOpsMetrics({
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
          policyMode: "auto",
          preview2027CachePricing: this.config.preview2027CachePricing,
          pricingOverrides: this.config.pricingOverrides
        });
        prevTsMs = rec.tsMs;
        prevCacheRead = rec.cacheReadTokens;
        if (!rec.hasUsage || this.ledgerDedupSet.has(rec.turnKey)) {
          continue;
        }
        const ledgerEntry = {
          turnKey: rec.turnKey,
          ts: rec.tsIso,
          cascadeId: cid,
          projectKey: projectMeta.projectKey,
          projectName: projectMeta.projectName,
          modelKey: finOps.modelKey,
          orchestratorRole: detected.perTurn[i]?.meta.orchestratorRole ?? "standalone",
          inputTokens: rec.inputTokens,
          cacheReadTokens: rec.cacheReadTokens,
          outputTokens: rec.outputTokens,
          thinkingOutputTokens: rec.thinkingOutputTokens,
          responseOutputTokens: rec.responseOutputTokens,
          interTurnGapMs: finOps.interTurnGapMs,
          cacheBustKind: finOps.cacheBustKind,
          shadowCostUsd: finOps.shadowCostUsd,
          cacheSavedUsd: finOps.cacheSavedUsd,
          isStrictApexOverthinking: finOps.isStrictApexOverthinking,
          estimatedHeliumSavingsUsd: finOps.estimatedHeliumSavingsUsd,
          cachePolicyApplied: finOps.cachePolicyApplied,
          pricingEstimated: finOps.pricingEstimated
        };
        try {
          appendFinopsLedgerLine(ledgerEntry, this.statePaths.stateDir);
          this.recordLedgerKey(rec.turnKey);
          appendedAny = true;
        } catch (err) {
          this.emitWarning(
            `FinOps ledger write failed: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    }
    if (appendedAny) {
      try {
        rotateFinopsLedgerIfNeeded(this.statePaths.stateDir);
      } catch (err) {
        this.emitWarning(
          `FinOps ledger rotate failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }
  emitWarning(message) {
    if (!this.warnings.includes(message)) {
      this.warnings.push(message);
    }
    this.onWarning?.(message);
  }
  startWatcher() {
    if (this.stopped || this.watcher) {
      return;
    }
    try {
      this.watcher = watch(this.statePaths.stateDir, (_eventType, filename) => {
        const name = filename ? String(filename) : "";
        if (name && name !== "events.ring.jsonl" && name !== "config.json") {
          return;
        }
        if (this.debounceTimer) {
          clearTimeout(this.debounceTimer);
        }
        this.debounceTimer = setTimeout(() => {
          this.debounceTimer = null;
          if (name === "config.json") {
            this.config = loadConfig(this.statePaths.stateDir);
            this.recordCurrentConfigSignature();
          }
          void this.refreshOnce().catch((err) => {
            this.emitWarning(`State watcher refresh error: ${err instanceof Error ? err.message : String(err)}`);
          });
        }, FS_WATCH_DEBOUNCE_MS);
      });
    } catch (err) {
      this.emitWarning(
        `fs.watch unavailable (${err instanceof Error ? err.message : String(err)}); falling back to polling`
      );
    }
  }
  scheduleNextPoll() {
    if (this.stopped || !this.started) {
      return;
    }
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
    }
    const hasRunning = Object.values(this.trajectories).some(
      (s) => s.status === "CASCADE_RUN_STATUS_RUNNING"
    );
    const hasRecentHook = Date.now() - this.lastHookEventTsMs < RECENT_HOOK_ACTIVITY_WINDOW_MS;
    const intervalMs = hasRunning || hasRecentHook ? this.config.pollIntervalsMs.active : this.config.pollIntervalsMs.idle;
    this.pollTimer = setTimeout(() => {
      this.pollTimer = null;
      void this.refreshOnce().catch((err) => {
        this.emitWarning(`Poll refresh error: ${err instanceof Error ? err.message : String(err)}`);
      }).finally(() => {
        this.scheduleNextPoll();
      });
    }, intervalMs);
  }
  async refreshOnce(nowMs = Date.now()) {
    if (this.inFlightRefresh) {
      this.pendingRefresh = true;
      await this.inFlightRefresh;
      return;
    }
    const run = async () => {
      try {
        await this.executeRefreshCycle(nowMs);
      } finally {
        this.inFlightRefresh = null;
      }
      if (this.pendingRefresh && !this.stopped) {
        this.pendingRefresh = false;
        await this.refreshOnce(Date.now());
      }
    };
    this.inFlightRefresh = run();
    await this.inFlightRefresh;
  }
  tailEventsRing(nowMs) {
    const ringPath = this.statePaths.eventsRing;
    if (!existsSync4(ringPath)) {
      this.ringByteOffset = 0;
      return;
    }
    let size = 0;
    try {
      size = statSync3(ringPath).size;
    } catch {
      return;
    }
    if (size < this.ringByteOffset) {
      this.ringByteOffset = 0;
    }
    if (size > this.ringByteOffset) {
      const bytesToRead = size - this.ringByteOffset;
      const buffer = Buffer.allocUnsafe(bytesToRead);
      const fd = openSync(ringPath, "r");
      let bytesRead = 0;
      try {
        bytesRead = readSync(fd, buffer, 0, bytesToRead, this.ringByteOffset);
      } finally {
        closeSync(fd);
      }
      if (bytesRead > 0) {
        const slice = buffer.subarray(0, bytesRead);
        const lastNewlineIdx = slice.lastIndexOf(10);
        if (lastNewlineIdx !== -1) {
          const completeChunk = slice.subarray(0, lastNewlineIdx + 1).toString("utf8");
          this.ringByteOffset += lastNewlineIdx + 1;
          for (const rawLine of completeChunk.split("\n")) {
            const trimmed = rawLine.trim();
            if (!trimmed) continue;
            try {
              const event = JSON.parse(trimmed);
              if (event && typeof event.event === "string" && typeof event.conversationId === "string") {
                this.recordHookEvent(event);
              }
            } catch {
            }
          }
        }
      }
    }
    const rotation = rotateRingIfNeeded(this.statePaths.stateDir, RING_MAX_BYTES);
    if (rotation.rotated) {
      this.ringByteOffset = 0;
    }
    const cutoff = nowMs - HOOK_EVENT_RETENTION_MS;
    for (const [cid, list] of this.hooksByCascade.entries()) {
      const kept = list.filter((ev) => ev.ts >= cutoff).slice(-MAX_HOOKS_PER_CASCADE);
      if (kept.length === 0) {
        this.hooksByCascade.delete(cid);
      } else {
        this.hooksByCascade.set(cid, kept);
      }
    }
  }
  recordHookEvent(event) {
    const cid = event.conversationId;
    if (event.ts > this.lastHookEventTsMs) {
      this.lastHookEventTsMs = event.ts;
      if (isValidUuid(cid)) {
        this.latestHookCid = cid;
      }
    }
    const existing = this.hooksByCascade.get(cid) ?? [];
    existing.push(event);
    if (existing.length > MAX_HOOKS_PER_CASCADE) {
      existing.splice(0, existing.length - MAX_HOOKS_PER_CASCADE);
    }
    this.hooksByCascade.set(cid, existing);
  }
  collectRecentHookEvents() {
    const all = [];
    for (const list of this.hooksByCascade.values()) {
      all.push(...list);
    }
    all.sort((a, b) => a.ts - b.ts);
    return all;
  }
  async refreshModelCatalog(nowMs) {
    const raw = await this.lsClient.getCascadeModelConfigData();
    this.modelCatalog = buildModelCatalog(raw);
    this.lastModelConfigAtMs = nowMs;
    const payload = {
      schemaVersion: 1,
      updatedAt: new Date(nowMs).toISOString(),
      defaultModelEnum: this.modelCatalog.defaultModelEnum,
      modelsByEnum: this.modelCatalog.modelsByEnum
    };
    const serializedKey = JSON.stringify({
      defaultModelEnum: payload.defaultModelEnum,
      modelsByEnum: payload.modelsByEnum
    });
    if (serializedKey !== this.lastPersistedModelKey) {
      this.lastPersistedModelKey = serializedKey;
      writeJsonAtomic(this.statePaths.modelMap, payload);
    }
  }
  hasUnseenModelEnum(entries) {
    for (const entry of entries) {
      const chat = entry.chatModel;
      if (!chat) continue;
      for (const candidate of [chat.customMetadata?.model_enum, chat.model]) {
        const trimmed = candidate?.trim();
        if (trimmed && !this.modelCatalog.modelsByEnum[trimmed] && !this.modelCatalog.modelsById[trimmed]) {
          return true;
        }
      }
    }
    return false;
  }
  async executeRefreshCycle(nowMs) {
    this.warnings = [];
    this.tailEventsRing(nowMs);
    this.syncConfigIfModified();
    let anyStepIncremented = false;
    let anyRunningToIdle = false;
    const stepIncrementedCids = /* @__PURE__ */ new Set();
    const runningToIdleCids = /* @__PURE__ */ new Set();
    const updatedMetaCids = /* @__PURE__ */ new Set();
    let modelConfigRefreshedThisCycle = false;
    let shouldRefreshQuotaNow = this.lastQuotaRaw === null || nowMs - this.lastQuotaAtMs >= this.config.pollIntervalsMs.quota;
    if (!this.lsClient.isConfigured()) {
      this.hostConnected = false;
      this.emitWarning("Language Server not configured (ANTIGRAVITY_LS_ADDRESS / ANTIGRAVITY_CSRF_TOKEN missing)");
    } else {
      try {
        if (this.lastModelConfigAtMs === 0 || nowMs - this.lastModelConfigAtMs >= this.config.pollIntervalsMs.modelConfig) {
          await this.refreshModelCatalog(nowMs);
          modelConfigRefreshedThisCycle = true;
        }
        const trajResp = await this.lsClient.getAllCascadeTrajectories();
        const summaries = trajResp.trajectorySummaries ?? {};
        this.trajectories = summaries;
        this.hostConnected = true;
        const cidsToFetchMeta = [];
        const cidsToFetchSteps = [];
        for (const [cid, summary] of Object.entries(summaries)) {
          const stepCount = typeof summary.stepCount === "number" && Number.isFinite(summary.stepCount) ? summary.stepCount : 0;
          const prevStepCount = this.cachedGenMetaStepCount[cid];
          const prevStatus = this.prevStatuses[cid];
          const isRunning = summary.status === "CASCADE_RUN_STATUS_RUNNING";
          if (prevStepCount !== void 0 && stepCount > prevStepCount) {
            anyStepIncremented = true;
            stepIncrementedCids.add(cid);
          }
          if (prevStatus === "CASCADE_RUN_STATUS_RUNNING" && !isRunning) {
            anyRunningToIdle = true;
            runningToIdleCids.add(cid);
          }
          this.prevStatuses[cid] = summary.status;
          if (!this.generatorMetadataByCascade[cid] || prevStepCount === void 0 || stepCount > prevStepCount) {
            cidsToFetchMeta.push(cid);
          }
          if (isRunning) {
            cidsToFetchSteps.push({ cid, stepCount });
          } else {
            delete this.stepsByCascade[cid];
            delete this.stepOffsetByCascade[cid];
          }
        }
        for (const cachedCid of Object.keys(this.stepsByCascade)) {
          if (!summaries[cachedCid]) {
            delete this.stepsByCascade[cachedCid];
            delete this.stepOffsetByCascade[cachedCid];
          }
        }
        cidsToFetchMeta.sort((a, b) => {
          const aRun = summaries[a]?.status === "CASCADE_RUN_STATUS_RUNNING" ? 1 : 0;
          const bRun = summaries[b]?.status === "CASCADE_RUN_STATUS_RUNNING" ? 1 : 0;
          if (bRun !== aRun) return bRun - aRun;
          const aMod = Date.parse(summaries[a]?.lastModifiedTime ?? "") || 0;
          const bMod = Date.parse(summaries[b]?.lastModifiedTime ?? "") || 0;
          return bMod - aMod;
        });
        let spottedUnseenModel = false;
        const updatedMetaCids2 = /* @__PURE__ */ new Set();
        await runWithConcurrency(cidsToFetchMeta, MAX_CONCURRENT_META_RPCS, async (cid) => {
          try {
            const metaResp = await this.lsClient.getCascadeTrajectoryGeneratorMetadata(cid);
            const entries = metaResp.generatorMetadata ?? [];
            this.generatorMetadataByCascade[cid] = entries;
            this.cachedGenMetaStepCount[cid] = summaries[cid]?.stepCount ?? 0;
            updatedMetaCids2.add(cid);
            if (this.hasUnseenModelEnum(entries)) {
              spottedUnseenModel = true;
            }
          } catch (err) {
            this.emitWarning(
              `GeneratorMetadata RPC failed for ${cid}: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        });
        if (spottedUnseenModel && !modelConfigRefreshedThisCycle) {
          try {
            await this.refreshModelCatalog(nowMs);
          } catch (err) {
            this.emitWarning(
              `ModelConfig refresh failed: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }
        await Promise.all(
          cidsToFetchSteps.map(async ({ cid, stepCount }) => {
            try {
              const stepsResp = await this.lsClient.getCascadeTrajectorySteps(cid, stepCount);
              this.stepsByCascade[cid] = stepsResp.steps ?? [];
              this.stepOffsetByCascade[cid] = Math.max(0, stepCount - 4);
            } catch (err) {
              this.emitWarning(
                `TrajectorySteps RPC failed for ${cid}: ${err instanceof Error ? err.message : String(err)}`
              );
            }
          })
        );
        if (anyStepIncremented || anyRunningToIdle) {
          shouldRefreshQuotaNow = true;
        }
        if (shouldRefreshQuotaNow) {
          try {
            const quotaRaw = await this.lsClient.retrieveUserQuotaSummary();
            this.lastQuotaRaw = quotaRaw;
            this.lastQuotaAtMs = nowMs;
            const activeSignals = [];
            for (const [cid, summary] of Object.entries(summaries)) {
              const isRunning = summary.status === "CASCADE_RUN_STATUS_RUNNING";
              const stepInc = stepIncrementedCids.has(cid);
              const justFinished = runningToIdleCids.has(cid);
              const currentTokens = sumGeneratorTokens(this.generatorMetadataByCascade[cid]);
              const prevTokens = this.prevTokensByCascade[cid] ?? 0;
              const tokenDelta = Math.max(0, currentTokens - prevTokens);
              this.prevTokensByCascade[cid] = currentTokens;
              if (isRunning || stepInc || justFinished || tokenDelta > 0) {
                activeSignals.push({
                  cascadeId: cid,
                  isRunning: isRunning || justFinished,
                  stepCountIncremented: stepInc,
                  tokenDelta
                });
              }
            }
            const nowIso = new Date(nowMs).toISOString();
            const billingInput = {
              apiProviders: this.collectApiProviders(),
              env: process.env
            };
            const preliminaryNormalized = normalizeQuotaSummary(
              quotaRaw,
              this.quotaCache,
              Object.keys(summaries),
              nowIso,
              this.burnSamples,
              activeSignals,
              billingInput
            );
            const g5Fraction = preliminaryNormalized.quota.gemini5h?.remainingFraction;
            if (typeof g5Fraction === "number" && Number.isFinite(g5Fraction)) {
              this.burnSamples.push({ tsMs: nowMs, remainingFraction: g5Fraction });
              const burnCutoff = nowMs - BURN_SAMPLE_RETENTION_MS;
              this.burnSamples = this.burnSamples.filter((s) => s.tsMs >= burnCutoff);
            }
            const finalNormalized = normalizeQuotaSummary(
              quotaRaw,
              this.quotaCache,
              Object.keys(summaries),
              nowIso,
              this.burnSamples,
              activeSignals,
              billingInput
            );
            const prevBaselines = this.quotaCache.cascadeBaselines;
            for (const [cid, nextEntry] of Object.entries(finalNormalized.cascadeBaselines)) {
              const prevDelta = prevBaselines[cid]?.delta5hPct ?? 0;
              const deltaGain = Math.round(Math.max(0, nextEntry.delta5hPct - prevDelta) * 1e8) / 1e8;
              if (deltaGain <= 0) {
                continue;
              }
              const entries = this.generatorMetadataByCascade[cid];
              if (!entries || entries.length === 0) {
                continue;
              }
              let latestTurnKey = null;
              for (let i = entries.length - 1; i >= 0; i -= 1) {
                const entry = entries[i];
                if (!entry?.chatModel) continue;
                const indices = Array.isArray(entry.stepIndices) ? entry.stepIndices.filter(
                  (n) => typeof n === "number" && Number.isFinite(n)
                ) : [];
                latestTurnKey = indices.length > 0 ? `${cid}:${Math.min(...indices)}` : `${cid}:${i}`;
                break;
              }
              if (latestTurnKey) {
                const prevTurnDelta = this.turnDeltaQuotaByKey[latestTurnKey] ?? 0;
                this.turnDeltaQuotaByKey[latestTurnKey] = Math.round((prevTurnDelta + deltaGain) * 1e8) / 1e8;
              }
            }
            this.quotaCache = {
              schemaVersion: 1,
              updatedAt: nowIso,
              quota: finalNormalized.quota,
              cascadeBaselines: finalNormalized.cascadeBaselines
            };
            writeJsonAtomic(this.statePaths.quotaCache, this.quotaCache);
          } catch (err) {
            this.emitWarning(
              `RetrieveUserQuotaSummary RPC failed: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }
      } catch (err) {
        this.hostConnected = false;
        this.emitWarning(
          `Language Server unreachable: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
    this.topology = buildTopologyGraph({
      antigravityDataDir: this.antigravityDataDir,
      trajectories: this.trajectories,
      generatorMetadataByCascade: this.generatorMetadataByCascade,
      stepsByCascade: this.stepsByCascade,
      stepOffsetByCascade: this.stepOffsetByCascade,
      recentHookEvents: this.collectRecentHookEvents(),
      modelCatalog: this.modelCatalog,
      quotaBaselines: this.quotaCache.cascadeBaselines,
      prevNodesByCascadeId: this.topology.nodesByCascadeId,
      smartThresholds: this.config.smartThresholds,
      lsConnected: this.hostConnected,
      nowMs,
      enableSqliteFallback: this.enableSqliteFallback
    });
    for (const topoWarn of this.topology.warnings) {
      this.emitWarning(topoWarn);
    }
    this.activeConversationId = this.resolveActiveConversationId(null, nowMs);
    this.appendUnseenFinopsLedgerEntries(nowMs, updatedMetaCids);
    this.persistLiveSnapshot(nowMs);
  }
  resolveActiveConversationId(requestedCid, nowMs) {
    const nodes = this.topology.nodesByCascadeId;
    if (requestedCid && isValidUuid(requestedCid)) {
      if (nodes[requestedCid] || this.trajectories[requestedCid] || this.generatorMetadataByCascade[requestedCid]) {
        return requestedCid;
      }
    }
    if (this.lastRequestedCid && nowMs - this.lastRequestedCidAtMs <= RECENT_REQUEST_TTL_MS && (nodes[this.lastRequestedCid] || this.trajectories[this.lastRequestedCid] || this.generatorMetadataByCascade[this.lastRequestedCid])) {
      return this.lastRequestedCid;
    }
    if (this.latestHookCid && (nodes[this.latestHookCid] || this.trajectories[this.latestHookCid] || this.generatorMetadataByCascade[this.latestHookCid])) {
      return this.latestHookCid;
    }
    const allNodes = Object.values(nodes);
    const runningRoot = allNodes.filter((n) => n.parentCascadeId === null && n.status === "CASCADE_RUN_STATUS_RUNNING").sort((a, b) => Date.parse(b.lastModifiedTime) - Date.parse(a.lastModifiedTime))[0];
    if (runningRoot) {
      return runningRoot.cascadeId;
    }
    const latestRoot = allNodes.filter((n) => n.parentCascadeId === null).sort((a, b) => Date.parse(b.lastModifiedTime) - Date.parse(a.lastModifiedTime))[0];
    if (latestRoot) {
      return latestRoot.cascadeId;
    }
    return allNodes[0]?.cascadeId ?? null;
  }
  buildQuotaViewForTree(treeNodeIds) {
    const uniqueIds = Array.from(new Set(treeNodeIds.filter(Boolean)));
    let treeNetDelta5hPct = null;
    if (uniqueIds.length > 0) {
      let hasBaseline = false;
      let sum = 0;
      for (const cid of uniqueIds) {
        const b = this.quotaCache.cascadeBaselines[cid];
        if (b) {
          hasBaseline = true;
          sum += Math.max(0, b.delta5hPct);
        }
      }
      if (hasBaseline) {
        treeNetDelta5hPct = Math.round(sum * 1e8) / 1e8;
      }
    }
    const billingRegime = this.quotaCache.quota.billingRegime ?? detectBillingRegime({
      quotaRaw: this.lastQuotaRaw,
      quotaBuckets: this.quotaCache.quota.buckets,
      apiProviders: this.collectApiProviders(),
      env: process.env
    });
    return {
      ...this.quotaCache.quota,
      billingRegime,
      treeNetDelta5hPct
    };
  }
  buildCurrentFleetSnapshot(nowMs) {
    const quota = this.quotaCache.quota.billingRegime ? this.quotaCache.quota : {
      ...this.quotaCache.quota,
      billingRegime: detectBillingRegime({
        quotaRaw: this.lastQuotaRaw,
        quotaBuckets: this.quotaCache.quota.buckets,
        apiProviders: this.collectApiProviders(),
        env: process.env
      })
    };
    const fleetCore = buildFleetSnapshot({
      nowMs,
      hostConnected: this.hostConnected,
      trajectories: this.trajectories,
      nodesByCascadeId: this.topology.nodesByCascadeId,
      quota,
      cascadeBaselines: this.quotaCache.cascadeBaselines,
      generatorMetadataByCascade: this.generatorMetadataByCascade,
      modelCatalog: this.modelCatalog,
      preview2027CachePricing: this.config.preview2027CachePricing,
      pricingOverrides: this.config.pricingOverrides,
      cachePolicy: this.config.preview2027CachePricing ? "2027-01-12" : "auto"
    });
    const etag = computeDeterministicEtag(stripVolatileFleetFields(fleetCore));
    return {
      etag,
      ...fleetCore
    };
  }
  persistLiveSnapshot(nowMs) {
    const nowIso = new Date(nowMs).toISOString();
    const activeCid = this.activeConversationId;
    const rootId = activeCid ? this.topology.rootByCascadeId[activeCid] ?? activeCid : null;
    const treeNodes = rootId ? this.topology.treesByRootId[rootId] ?? [] : [];
    const quotaView = this.buildQuotaViewForTree(treeNodes.map((n) => n.cascadeId));
    const filePayload = {
      schemaVersion: 1,
      updatedAt: nowIso,
      hostConnected: this.hostConnected,
      activeConversationId: activeCid,
      nodesByCascadeId: this.topology.nodesByCascadeId,
      fleet: this.buildCurrentFleetSnapshot(nowMs),
      quota: quotaView
    };
    writeJsonAtomic(this.statePaths.liveSnapshot, filePayload);
  }
  getConfig() {
    this.syncConfigIfModified();
    return this.config;
  }
  updateConfig(patch) {
    this.config = updateConfigPartial(patch, this.statePaths.stateDir);
    this.recordCurrentConfigSignature();
    const nowMs = Date.now();
    this.topology = buildTopologyGraph({
      antigravityDataDir: this.antigravityDataDir,
      trajectories: this.trajectories,
      generatorMetadataByCascade: this.generatorMetadataByCascade,
      stepsByCascade: this.stepsByCascade,
      stepOffsetByCascade: this.stepOffsetByCascade,
      recentHookEvents: this.collectRecentHookEvents(),
      modelCatalog: this.modelCatalog,
      quotaBaselines: this.quotaCache.cascadeBaselines,
      prevNodesByCascadeId: this.topology.nodesByCascadeId,
      smartThresholds: this.config.smartThresholds,
      lsConnected: this.hostConnected,
      nowMs,
      enableSqliteFallback: this.enableSqliteFallback
    });
    this.persistLiveSnapshot(nowMs);
    return this.config;
  }
  getHudSnapshot(conversationId, clientEtag) {
    const nowMs = Date.now();
    if (conversationId && isValidUuid(conversationId)) {
      this.lastRequestedCid = conversationId;
      this.lastRequestedCidAtMs = nowMs;
    }
    const effectiveCid = this.resolveActiveConversationId(conversationId, nowMs);
    const activeNode = effectiveCid ? this.topology.nodesByCascadeId[effectiveCid] ?? null : null;
    const rootCascadeId = effectiveCid ? this.topology.rootByCascadeId[effectiveCid] ?? effectiveCid : null;
    const treeNodes = rootCascadeId ? this.topology.treesByRootId[rootCascadeId] ?? (activeNode ? [activeNode] : []) : [];
    const breadcrumb = buildBreadcrumb(
      rootCascadeId,
      effectiveCid,
      this.topology.nodesByCascadeId
    );
    const quota = this.buildQuotaViewForTree(treeNodes.map((n) => n.cascadeId));
    const smartGovernanceBanner = evaluateSmartGovernanceBanner(
      treeNodes,
      quota.gemini5h?.remainingPct ?? null,
      quota.burnRate5hPctPerMin,
      this.config
    );
    const semanticInput = {
      hostConnected: this.hostConnected,
      activeConversationId: effectiveCid,
      rootCascadeId,
      breadcrumb,
      activeNode,
      treeNodes,
      smartGovernanceBanner,
      quota,
      config: this.config,
      warnings: [...this.warnings]
    };
    const etag = computeHudSemanticEtag(semanticInput);
    if (isEtagMatch(clientEtag, etag)) {
      return makeUnchangedResponse(etag);
    }
    return {
      etag,
      generatedAt: new Date(nowMs).toISOString(),
      ...semanticInput
    };
  }
  getTimelineSnapshot(conversationId, scope, clientEtag) {
    this.syncConfigIfModified();
    const nowMs = Date.now();
    const resolvedScope = scope ?? this.config.timelineScope;
    const effectiveCid = this.resolveActiveConversationId(conversationId ?? null, nowMs);
    const result = buildTimelineTurns({
      activeConversationId: effectiveCid ?? "",
      scope: resolvedScope,
      nodesByCascadeId: this.topology.nodesByCascadeId,
      generatorMetadataByCascade: this.generatorMetadataByCascade,
      modelCatalog: this.modelCatalog,
      turnDeltaQuotaByKey: this.turnDeltaQuotaByKey,
      stepsByCascade: this.stepsByCascade,
      stepOffsetByCascade: this.stepOffsetByCascade,
      preview2027CachePricing: this.config.preview2027CachePricing,
      pricingOverrides: this.config.pricingOverrides,
      cachePolicy: this.config.preview2027CachePricing ? "2027-01-12" : "auto"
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
      generatedAt: new Date(nowMs).toISOString(),
      ...semanticPayload
    };
  }
  getFleetSnapshot(clientEtag) {
    const snapshot = this.buildCurrentFleetSnapshot(Date.now());
    if (isEtagMatch(clientEtag, snapshot.etag)) {
      return makeUnchangedResponse(snapshot.etag);
    }
    return snapshot;
  }
  getHealthInfo() {
    return {
      lsConnected: this.hostConnected,
      stateDir: this.statePaths.stateDir,
      activeConversationId: this.activeConversationId
    };
  }
  // Stage 2 (S2-A) Extension Getters
  getAllGeneratorMetadataByCascade() {
    return this.generatorMetadataByCascade;
  }
  getCachedModelCatalog() {
    return this.modelCatalog;
  }
  getCachedTrajectories() {
    return this.trajectories;
  }
  getCachedQuotaState() {
    return this.quotaCache.quota;
  }
  getCascadeBaselines() {
    return this.quotaCache.cascadeBaselines;
  }
  getCascadeDelta5hPct(cid) {
    return this.quotaCache.cascadeBaselines[cid]?.delta5hPct ?? null;
  }
  getCachedNodesByCascadeId() {
    return this.topology.nodesByCascadeId;
  }
  getRootByCascadeId() {
    return this.topology.rootByCascadeId;
  }
  getAntigravityDataDir() {
    return this.antigravityDataDir;
  }
};

// src/sidecar/server.ts
var STRICT_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors *";
function resolveSidecarRoot() {
  const here = path5.dirname(fileURLToPath(import.meta.url));
  const parentDir = path5.resolve(here, "..");
  if (existsSync5(path5.join(parentDir, "index.html"))) {
    return parentDir;
  }
  return path5.resolve(here, "..", "..", "sidecars", "pulse_cockpit");
}
function make400Json(message) {
  return new Response(JSON.stringify({ error: message }), {
    status: 400,
    contentType: "application/json",
    headers: {
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store"
    }
  });
}
function injectHtmlViewAttribute(html, view) {
  if (/data-view="(?:hud|fleet)"/.test(html)) {
    return html.replace(/data-view="(?:hud|fleet)"/, `data-view="${view}"`);
  }
  return html.replace(/<div\s+id="pulse-app"/, `<div id="pulse-app" data-view="${view}"`);
}
function validateAllowedConfigPostKeys(payload) {
  const keys = Object.getOwnPropertyNames(payload);
  if (keys.length === 0) {
    throw new ConfigValidationError("Empty config patch");
  }
  const allowedPostKeys = /* @__PURE__ */ new Set([
    "inlineStampMode",
    "hudSortMode",
    "timelineScope",
    "stampOnOrchestratorHandoff",
    "preview2027CachePricing",
    "smartThresholds",
    "pollIntervalsMs"
  ]);
  for (const key of keys) {
    if (!allowedPostKeys.has(key)) {
      throw new ConfigValidationError(`Disallowed or unknown config patch field: ${key}`);
    }
  }
}
async function createPulseSidecarServer(options = {}) {
  const startedAt = Date.now();
  const sidecarRoot = resolveSidecarRoot();
  const app = new SidecarApp();
  const engine = new TelemetryEngine(options);
  const readAsset = (relPath) => {
    const fullPath = path5.join(sidecarRoot, relPath);
    if (!existsSync5(fullPath)) {
      return null;
    }
    return readFileSync3(fullPath, "utf8");
  };
  const serveHtmlPage = (view) => {
    const rawHtml = readAsset("index.html") ?? '<!doctype html><html><head><meta charset="utf-8"><title>Model Pulse</title></head><body><div id="pulse-app" class="pulse-app" data-view="hud" data-theme-mode="auto"><main id="app" class="pulse-main" aria-live="polite">Model Pulse loading...</main></div></body></html>';
    const html = injectHtmlViewAttribute(rawHtml, view);
    return new Response(html, {
      status: 200,
      contentType: "text/html; charset=utf-8",
      headers: {
        "Content-Security-Policy": STRICT_CSP,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store"
      }
    });
  };
  app.page("/", () => serveHtmlPage("hud"));
  app.page("/hud", () => serveHtmlPage("hud"));
  app.page("/fleet", () => serveHtmlPage("fleet"));
  app.page("/styles.css", () => {
    const css = readAsset("styles.css");
    if (css === null) {
      return new Response("/* styles.css not found */", {
        status: 404,
        contentType: "text/css; charset=utf-8",
        headers: { "X-Content-Type-Options": "nosniff" }
      });
    }
    return new Response(css, {
      status: 200,
      contentType: "text/css; charset=utf-8",
      headers: {
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store"
      }
    });
  });
  app.page("/dist/ui.js", () => {
    const js = readAsset(path5.join("dist", "ui.js"));
    if (js === null) {
      return new Response("// ui.js not found", {
        status: 404,
        contentType: "application/javascript; charset=utf-8",
        headers: { "X-Content-Type-Options": "nosniff" }
      });
    }
    return new Response(js, {
      status: 200,
      contentType: "application/javascript; charset=utf-8",
      headers: {
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store"
      }
    });
  });
  app.api(
    "/api/health",
    () => {
      const health = engine.getHealthInfo();
      return {
        ok: true,
        version: "1.0.0",
        lsConnected: health.lsConnected,
        stateDir: health.stateDir,
        activeConversationId: health.activeConversationId,
        uptimeMs: Date.now() - startedAt
      };
    },
    "GET"
  );
  app.api("/api/config", () => engine.getConfig(), "GET");
  app.api(
    "/api/config",
    (data) => {
      try {
        if (!data || typeof data !== "object" || Array.isArray(data)) {
          return make400Json("Config patch must be a JSON object");
        }
        validateAllowedConfigPostKeys(data);
        validateConfigPatch(data);
        return engine.updateConfig(data);
      } catch (err) {
        if (err instanceof ConfigValidationError) {
          return make400Json(err.message);
        }
        return make400Json(err instanceof Error ? err.message : "Invalid config payload");
      }
    },
    "POST"
  );
  app.api(
    "/api/hud",
    (data) => {
      const rawCid = typeof data.conversationId === "string" ? data.conversationId.trim() : "";
      if (rawCid && !isValidUuid(rawCid)) {
        return make400Json("Invalid conversationId UUID");
      }
      const hostCid = app.config.conversationId?.trim() ?? "";
      const requestedCid = rawCid || (isValidUuid(hostCid) ? hostCid : null);
      const clientEtag = typeof data.etag === "string" ? data.etag.trim() : void 0;
      return engine.getHudSnapshot(requestedCid, clientEtag);
    },
    "GET"
  );
  app.api(
    "/api/timeline",
    (data) => {
      if (data.conversationId !== void 0 && typeof data.conversationId !== "string") {
        return make400Json("Invalid conversationId UUID");
      }
      const rawCid = typeof data.conversationId === "string" ? data.conversationId.trim() : "";
      if (rawCid && !isValidUuid(rawCid)) {
        return make400Json("Invalid conversationId UUID");
      }
      let requestedScope;
      if (data.scope !== void 0) {
        const rawScope = typeof data.scope === "string" ? data.scope.trim() : "";
        if (rawScope !== "conversation" && rawScope !== "tree") {
          return make400Json("Invalid timeline scope: expected conversation | tree");
        }
        requestedScope = rawScope;
      }
      const hostCid = app.config.conversationId?.trim() ?? "";
      const requestedCid = rawCid || (isValidUuid(hostCid) ? hostCid : null);
      const clientEtag = typeof data.etag === "string" ? data.etag.trim() : void 0;
      return engine.getTimelineSnapshot(requestedCid, requestedScope, clientEtag);
    },
    "GET"
  );
  app.api(
    "/api/fleet",
    (data) => {
      const clientEtag = typeof data.etag === "string" ? data.etag.trim() : void 0;
      return engine.getFleetSnapshot(clientEtag);
    },
    "GET"
  );
  if (options.autoStartEngine !== false) {
    await engine.start();
  }
  return {
    app,
    engine,
    async start() {
      await engine.start();
      return app.run();
    },
    async stop() {
      engine.stop();
      await app.close();
    }
  };
}
function watchBundleForRestart(bundlePath, onBundleChanged, pollMs = 3e3) {
  let initialSig = "";
  try {
    const st = statSync4(bundlePath);
    initialSig = `${st.ino}:${st.mtimeMs}:${st.size}`;
  } catch {
    return () => {
    };
  }
  const safePollMs = Number.isFinite(pollMs) ? Math.max(10, pollMs) : 3e3;
  let stopped = false;
  const timer = setInterval(() => {
    if (stopped) {
      return;
    }
    try {
      const st = statSync4(bundlePath);
      const sig = `${st.ino}:${st.mtimeMs}:${st.size}`;
      if (sig !== initialSig) {
        stopped = true;
        clearInterval(timer);
        onBundleChanged();
      }
    } catch {
    }
  }, safePollMs);
  timer.unref?.();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
function isServerEntryPoint() {
  const argv1 = process.argv[1];
  if (!argv1) {
    return false;
  }
  try {
    const resolved = realpathSync(argv1);
    return import.meta.url === pathToFileURL(resolved).href && /(?:^|[\\/])server\.(?:m?js|cjs|ts)$/i.test(resolved);
  } catch {
    return false;
  }
}
if (isServerEntryPoint()) {
  const selfBundlePath = realpathSync(process.argv[1]);
  createPulseSidecarServer({ autoStartEngine: false }).then(async (handle) => {
    let shuttingDown = false;
    let stopBundleWatch = () => {
    };
    let restartTimer = null;
    const shutdown = () => {
      if (shuttingDown) {
        return;
      }
      shuttingDown = true;
      stopBundleWatch();
      if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
      }
      void handle.stop().finally(() => {
        process.exit(0);
      });
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    stopBundleWatch = watchBundleForRestart(
      selfBundlePath,
      () => {
        restartTimer = setTimeout(() => {
          console.log("[pulse_cockpit] Bundle updated on disk; exiting for supervisor restart.");
          shutdown();
        }, 400);
        restartTimer.unref?.();
      },
      3e3
    );
    await handle.start();
  }).catch((err) => {
    console.error("[pulse_cockpit] Fatal startup error:", err);
    process.exit(1);
  });
}
export {
  STRICT_CSP,
  createPulseSidecarServer,
  watchBundleForRestart
};
