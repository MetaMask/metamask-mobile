#!/usr/bin/env ts-node
/**
 * Production Feature Flag Sync Script
 *
 * Fetches feature flags from the production client-config API, compares them
 * to the local registry, and reports any drift:
 * - New flags in production not in registry
 * - Flags in registry no longer in production
 * - Value mismatches between registry and production
 *
 * Usage:
 * yarn feature-flags:sync - Report differences, exit 0 (manual use)
 * yarn feature-flags:sync:check - Report differences, exit 1 if drift (CI)
 * yarn feature-flags:sync:update - Report differences, auto-update registry if drift
 *
 * Exit codes (sync:check):
 * 0 - No drift
 * 1 - Drift detected
 * 2 - Script/API error (network failure, parse error, etc.)
 *
 * @see {@link https://client-config.api.cx.metamask.io/v1/flags?client=mobile&distribution=main&environment=prod}
 */

// eslint-disable-next-line import-x/no-nodejs-modules -- Node.js script for CI/sync
import { execFileSync } from 'child_process';
// eslint-disable-next-line import-x/no-nodejs-modules -- Node.js script for CI/sync
import fs from 'fs';
// eslint-disable-next-line import-x/no-nodejs-modules -- Node.js script for CI/sync
import path from 'path';

import { isEqual } from 'lodash';

// Simple ANSI color helpers (avoids chalk dependency)
const c = {
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  magenta: (s: string) => `\x1b[35m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
};
import {
  FEATURE_FLAG_REGISTRY,
  getProductionRemoteFlagDefaults,
} from './feature-flag-registry';

const PRODUCTION_FLAGS_URL =
  'https://client-config.api.cx.metamask.io/v1/flags?client=mobile&distribution=main&environment=prod';

/**
 * Flags excluded from drift comparison (e.g. frequently changing version values).
 */
export const EXCLUDED_FLAGS: ReadonlySet<string> = new Set([
  // Its production value carries the Chainlink API key. The sync must never
  // print it or write it into the registry, which is committed to a public repo.
  'predictCryptoPriceFeed',
]);

// ============================================================================
// Types
// ============================================================================

export interface SyncResult {
  newInProduction: { name: string; value: unknown }[];
  removedFromProduction: { name: string; registryValue: unknown }[];
  valueMismatches: {
    name: string;
    productionValue: unknown;
    registryValue: unknown;
  }[];
  inProdMismatches: {
    name: string;
    productionValue: unknown;
  }[];
  hasDrift: boolean;
}

const PINNABLE_SCOPE_TYPES = new Set(['threshold', 'percentage_rollout']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function getVariantName(variant: Record<string, unknown>): string | undefined {
  if (typeof variant.name === 'string') {
    return variant.name;
  }
  if (typeof variant.thresholdName === 'string') {
    return variant.thresholdName;
  }
  return undefined;
}

function getScopeValue(scope: Record<string, unknown>): number | undefined {
  return typeof scope.value === 'number' ? scope.value : undefined;
}

function isScopedVariantArray(
  value: unknown,
): value is Record<string, unknown>[] {
  return (
    Array.isArray(value) &&
    value.every((item) => isPlainObject(item) && isPlainObject(item.scope))
  );
}

function pickDefaultVariantIndex(variants: Record<string, unknown>[]): number {
  const controlIndex = variants.findIndex(
    (variant) => getVariantName(variant) === 'control',
  );
  if (controlIndex !== -1) {
    return controlIndex;
  }
  if (variants.length === 1) {
    return 0;
  }

  const sorted = variants
    .map((variant, index) => ({
      index,
      value: getScopeValue(variant.scope as Record<string, unknown>) ?? 0,
    }))
    .sort((a, b) => a.value - b.value);

  let previous = 0;
  let bestWidth = -1;
  let bestIndex = sorted[0]?.index ?? 0;
  for (const entry of sorted) {
    const width = entry.value - previous;
    if (width > bestWidth) {
      bestWidth = width;
      bestIndex = entry.index;
    }
    previous = entry.value;
  }
  return bestIndex;
}

/**
 * Pins scoped variant arrays so CI/E2E always resolve one winner.
 * Prefer `control`; otherwise the widest bucket (most users); then a single entry.
 * Empty arrays and non-variant values are unchanged.
 *
 * @param value - Production flag value
 * @returns Value with pinnable scopes rewritten to default=1, others=0
 */
export function pinScopedVariantsToDefault(value: unknown): unknown {
  if (isScopedVariantArray(value)) {
    if (value.length === 0) {
      return value;
    }

    const defaultIndex = pickDefaultVariantIndex(value);
    return value.map((variant, index) => {
      const scope = variant.scope as Record<string, unknown>;
      if (
        typeof scope.type !== 'string' ||
        !PINNABLE_SCOPE_TYPES.has(scope.type)
      ) {
        return variant;
      }
      return {
        ...variant,
        scope: {
          ...scope,
          value: index === defaultIndex ? 1 : 0,
        },
      };
    });
  }

  if (Array.isArray(value)) {
    return value.map(pinScopedVariantsToDefault);
  }

  if (isPlainObject(value)) {
    const pinned: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      pinned[key] = pinScopedVariantsToDefault(nested);
    }
    return pinned;
  }

  return value;
}

/**
 * Parses the production API response (array of single-key objects) into a flat map.
 * Skips and warns for unexpected formats (multi-key or empty objects).
 * Pins A/B and rollout scopes so the registry stays deterministic for CI.
 *
 * @param response - Raw API response array
 * @returns Flat map of flag name to value
 */
function parseProductionResponse(
  response: Record<string, unknown>[],
): Record<string, unknown> {
  const map: Record<string, unknown> = {};
  for (const item of response) {
    if (item && typeof item === 'object') {
      const keys = Object.keys(item);
      if (keys.length === 1) {
        map[keys[0]] = pinScopedVariantsToDefault(item[keys[0]]);
      } else if (keys.length > 1) {
        console.warn(
          `[sync] Skipping unexpected multi-key object (expected single-key): ${JSON.stringify(item)}`,
        );
      }
    }
  }
  return map;
}

/**
 * Minimal registry entry shape for inProd check.
 * Used by fullRegistryOverride in tests.
 */
interface FullRegistryEntry {
  inProd?: boolean;
}

/**
 * Compares production flags to the registry and returns drift information.
 *
 * @param productionApiResponse - Raw API response (array of { flagName: value })
 * @param registryMap - Optional. Override for testing; defaults to getProductionRemoteFlagDefaults()
 * @param fullRegistryOverride - Optional. Override for FEATURE_FLAG_REGISTRY when checking inProd; for tests only
 * @returns SyncResult with new, removed, and mismatched flags
 */
export function compareProductionFlagsToRegistry(
  productionApiResponse: Record<string, unknown>[],
  registryMap?: Record<string, unknown>,
  fullRegistryOverride?: Record<string, unknown>,
): SyncResult {
  const prodMap = parseProductionResponse(productionApiResponse);
  const registry = (registryMap ?? getProductionRemoteFlagDefaults()) as Record<
    string,
    unknown
  >;

  const prodKeys = new Set(Object.keys(prodMap));
  const registryKeys = new Set(Object.keys(registry));

  const newInProduction: SyncResult['newInProduction'] = [];
  const removedFromProduction: SyncResult['removedFromProduction'] = [];
  const valueMismatches: SyncResult['valueMismatches'] = [];
  const inProdMismatches: SyncResult['inProdMismatches'] = [];

  for (const name of prodKeys) {
    if (EXCLUDED_FLAGS.has(name)) {
      continue;
    }
    if (!registryKeys.has(name)) {
      // Flag is in production but not in the filtered registry (inProd: true only).
      // Check if it exists in the full registry with inProd: false (stale metadata).
      const fullRegistry = fullRegistryOverride ?? FEATURE_FLAG_REGISTRY;
      const fullEntry = fullRegistry[name] as FullRegistryEntry | undefined;
      if (fullEntry && fullEntry.inProd === false) {
        inProdMismatches.push({
          name,
          productionValue: prodMap[name],
        });
      } else {
        newInProduction.push({ name, value: prodMap[name] });
      }
    } else if (!isEqual(prodMap[name], registry[name])) {
      valueMismatches.push({
        name,
        productionValue: prodMap[name],
        registryValue: registry[name],
      });
    }
  }

  for (const name of registryKeys) {
    if (EXCLUDED_FLAGS.has(name)) {
      continue;
    }
    if (!prodKeys.has(name)) {
      removedFromProduction.push({
        name,
        registryValue: registry[name],
      });
    }
  }

  const hasDrift =
    newInProduction.length > 0 ||
    removedFromProduction.length > 0 ||
    valueMismatches.length > 0 ||
    inProdMismatches.length > 0;

  return {
    newInProduction,
    removedFromProduction,
    valueMismatches,
    inProdMismatches,
    hasDrift,
  };
}

const MAX_RETRIES = 3;
const INITIAL_DELAY_MS = 1000;

/**
 * Fetches feature flags from the production API with retry on transient failure.
 */
export async function fetchProductionFlags(): Promise<
  Record<string, unknown>[]
> {
  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(PRODUCTION_FLAGS_URL);

      if (!response.ok) {
        throw new Error(
          `Failed to fetch production flags: ${response.status} ${response.statusText}`,
        );
      }

      const data = await response.json();

      if (!Array.isArray(data)) {
        throw new Error(
          `Unexpected API response format: expected array, got ${typeof data}`,
        );
      }

      return data as Record<string, unknown>[];
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < MAX_RETRIES) {
        const delay = INITIAL_DELAY_MS * 2 ** (attempt - 1);
        console.warn(
          `[sync] Fetch attempt ${attempt}/${MAX_RETRIES} failed: ${lastError.message}. Retrying in ${delay}ms...`,
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError ?? new Error('Failed to fetch production flags');
}

/**
 * Formats the sync result for console output.
 * @param result
 */
function formatSyncReport(result: SyncResult): string {
  const lines: string[] = [];
  const header = (s: string) => c.bold(c.green(s));
  const sectionTitle = (s: string) => c.bold(c.green(s));

  lines.push('');
  lines.push(header('=== Feature Flag Registry Sync Report ==='));
  lines.push('');

  if (!result.hasDrift) {
    lines.push(c.green('✓ Registry is in sync with production.'));
    return lines.join('\n');
  }

  if (result.newInProduction.length > 0) {
    lines.push(
      sectionTitle(
        `New flags in production (not in registry) [${result.newInProduction.length}]:`,
      ),
    );
    for (const { name, value } of result.newInProduction) {
      lines.push(` - ${c.red(name)}: ${JSON.stringify(value)}`);
    }
    lines.push('');
  }

  if (result.removedFromProduction.length > 0) {
    lines.push(
      sectionTitle(
        `Flags in registry no longer in production [${result.removedFromProduction.length}]:`,
      ),
    );
    for (const { name } of result.removedFromProduction) {
      lines.push(c.red(` - ${name}`));
    }
    lines.push('');
  }

  if (result.valueMismatches.length > 0) {
    const { valueMismatches } = result;
    lines.push(
      sectionTitle(
        `Value mismatches (registry vs production) [${valueMismatches.length}]:`,
      ),
    );
    for (const { name, productionValue, registryValue } of valueMismatches) {
      lines.push(c.red(` - ${name}:`));
      lines.push(` registry: ${JSON.stringify(registryValue)}`);
      lines.push(` production: ${JSON.stringify(productionValue)}`);
    }
    lines.push('');
  }

  if (result.inProdMismatches.length > 0) {
    lines.push(
      sectionTitle(
        `inProd mismatch: flags in registry with inProd: false but present in production [${result.inProdMismatches.length}]:`,
      ),
    );
    for (const { name, productionValue } of result.inProdMismatches) {
      lines.push(
        c.magenta(
          ` - ${name}: production value ${JSON.stringify(productionValue)} — update inProd to true in registry`,
        ),
      );
    }
    lines.push('');
  }

  lines.push('');

  // Summary at end
  if (result.hasDrift) {
    lines.push(sectionTitle('--- Summary ---'));
    lines.push(
      ` ${c.green('New flags in production')}: ${result.newInProduction.length}`,
    );
    lines.push(
      ` ${c.green('Flags removed from production')}: ${result.removedFromProduction.length}`,
    );
    lines.push(
      ` ${c.green('Value mismatches')}: ${result.valueMismatches.length}`,
    );
    lines.push(
      ` ${c.green('inProd mismatches')}: ${result.inProdMismatches.length}`,
    );
    lines.push(
      ` ${c.green('Total drift')}: ${result.newInProduction.length + result.removedFromProduction.length + result.valueMismatches.length + result.inProdMismatches.length}`,
    );
    lines.push('');
  }

  lines.push(
    c.bold(
      c.red(
        'To fix: Update tests/feature-flags/feature-flag-registry.ts and run yarn feature-flags:sync to verify.',
      ),
    ),
  );
  lines.push('');

  return lines.join('\n');
}

// ============================================================================
// --update mode: write production values back to registry file
// ============================================================================

const REGISTRY_FILE_PATH = path.resolve(__dirname, 'feature-flag-registry.ts');

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * Matches `  "name": {` (script-generated) or `  name: {` (hand-written).
 */
function registryEntryLineRegex(name: string): RegExp {
  return new RegExp(
    `^ {2}(?:"${escapeRegex(name)}"|'${escapeRegex(name)}'|${escapeRegex(name)}):\\s*\\{`,
    'mu',
  );
}

function entryOpenBraceIndex(entryMatch: RegExpExecArray): number {
  return entryMatch.index + entryMatch[0].length - 1;
}

function sortKeysDeep(val: unknown): unknown {
  if (Array.isArray(val)) {
    return val.map(sortKeysDeep);
  }
  if (val !== null && typeof val === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(val as Record<string, unknown>).sort()) {
      sorted[key] = sortKeysDeep((val as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return val;
}

function serializeValue(value: unknown, indent = 0): string {
  const json = JSON.stringify(sortKeysDeep(value), null, 2);
  if (indent <= 0) {
    return json;
  }
  const pad = ' '.repeat(indent);
  return json
    .split('\n')
    .map((line, i) => (i === 0 ? line : `${pad}${line}`))
    .join('\n');
}

/**
 * Scans forward from an opening `{` or `[`, tracking brace/bracket depth
 * and skipping string literals, and returns the index just past the
 * balanced closing delimiter. Returns -1 if unbalanced.
 *
 * @param content - The source text
 * @param openIndex - Index of the opening `{` or `[`
 */
function findBalancedEnd(content: string, openIndex: number): number {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let i = openIndex;
  while (i < content.length) {
    const ch = content[i];
    if (inSingle) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
    } else if (inDouble) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
    } else if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === '/' && i + 1 < content.length) {
      const next = content[i + 1];
      if (next === '/') {
        const eol = content.indexOf('\n', i);
        i = eol === -1 ? content.length : eol;
      } else if (next === '*') {
        const close = content.indexOf('*/', i + 2);
        i = close === -1 ? content.length : close + 1;
      }
    } else if (ch === '{' || ch === '[') {
      depth += 1;
    } else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (depth === 0) {
        return i + 1;
      }
    }
    i += 1;
  }
  return -1;
}

export function findDuplicateRegistryKeys(content: string): string[] {
  const entryPattern = /^ {2}([a-zA-Z][a-zA-Z0-9_]*):\s*\{/gmu;
  const quotedPattern = /^ {2}"([^"]+)":\s*\{/gmu;
  const seen = new Map<string, number>();
  const duplicates: string[] = [];

  for (const pattern of [entryPattern, quotedPattern]) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      const key = match[1];
      const line = content.slice(0, match.index).split('\n').length;
      if (seen.has(key)) {
        duplicates.push(
          `Duplicate key "${key}" at lines ${seen.get(key)} and ${line}`,
        );
      } else {
        seen.set(key, line);
      }
    }
  }
  return duplicates;
}

export function validateRegistryFile(content: string): string[] {
  const errors: string[] = [];

  const duplicates = findDuplicateRegistryKeys(content);
  errors.push(...duplicates);

  return errors;
}

/**
 * Reads the registry file as it is on the latest `origin/main`.
 *
 * The registry on disk can be older than main when the sync runs, and main may
 * have added a flag key that the sync now sees as new. Writing on top of main's
 * copy lets the sync update that entry instead of adding it a second time.
 * Returns undefined when main cannot be fetched or read, so the caller can fall
 * back to the file on disk.
 */
export function readLatestMainRegistry(): string | undefined {
  const registryDir = path.dirname(REGISTRY_FILE_PATH);
  const registryFile = path.basename(REGISTRY_FILE_PATH);
  try {
    execFileSync('git', ['fetch', '--depth=1', 'origin', 'main'], {
      cwd: registryDir,
      stdio: 'pipe',
    });
    return execFileSync('git', ['show', `FETCH_HEAD:./${registryFile}`], {
      cwd: registryDir,
      encoding: 'utf-8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `[sync] Could not read the registry from origin/main, using the local file: ${message}`,
    );
    return undefined;
  }
}

export interface UpdateRegistryOptions {
  /**
   * Registry source to write on top of. Defaults to the file on disk.
   */
  baseContent?: string;
}

/**
 * Updates the feature-flag-registry.ts file with production values.
 * Handles value mismatches, new flags, and removed flags.
 * A flag reported as new that already has an entry in the base registry (for
 * example, main added it after the drift was computed) is updated in place, so
 * the key is never written twice.
 * Uses brace-depth counting (not regex) to correctly handle nested objects.
 * Formats the file with Prettier before writing.
 * Throws without writing when the generated file has duplicate keys.
 * @param result
 * @param options
 */
export async function updateRegistryFile(
  result: SyncResult,
  options: UpdateRegistryOptions = {},
): Promise<void> {
  let content =
    options.baseContent ?? fs.readFileSync(REGISTRY_FILE_PATH, 'utf-8');

  // Flags the drift report calls new, but the base registry already has.
  const existingNewFlags = result.newInProduction.filter(({ name }) =>
    registryEntryLineRegex(name).test(content),
  );
  const newInProduction = result.newInProduction.filter(
    ({ name }) => !existingNewFlags.some((existing) => existing.name === name),
  );
  const inProdMismatches = [
    ...result.inProdMismatches,
    ...existingNewFlags.map(({ name, value }) => {
      console.warn(
        `[sync] "${name}" already exists in registry, updating it instead of adding a duplicate`,
      );
      return { name, productionValue: value };
    }),
  ];

  const today = new Date().toISOString().split('T')[0];

  content = content.replace(
    /Production defaults last synced: \d{4}-\d{2}-\d{2}/u,
    `Production defaults last synced: ${today}`,
  );

  // Replace mismatched productionDefault values using brace-depth counting
  for (const { name, productionValue } of result.valueMismatches) {
    const serialized = serializeValue(productionValue, 4);
    const entryPattern = registryEntryLineRegex(name);
    const entryMatch = entryPattern.exec(content);
    if (!entryMatch) {
      continue;
    }

    const entryOpenBrace = entryOpenBraceIndex(entryMatch);
    const entryEnd = findBalancedEnd(content, entryOpenBrace);
    if (entryEnd === -1) {
      continue;
    }

    const pdNeedle = 'productionDefault:';
    const pdIndex = content.indexOf(pdNeedle, entryOpenBrace + 1);
    if (pdIndex === -1 || pdIndex >= entryEnd) {
      continue;
    }

    let valueStart = pdIndex + pdNeedle.length;
    while (valueStart < entryEnd && /\s/u.test(content[valueStart])) {
      valueStart += 1;
    }

    let valueEnd: number;
    const firstChar = content[valueStart];
    if (firstChar === '{' || firstChar === '[') {
      valueEnd = findBalancedEnd(content, valueStart);
      if (valueEnd === -1) {
        continue;
      }
    } else {
      valueEnd = valueStart;
      while (valueEnd < entryEnd) {
        const ch = content[valueEnd];
        if (ch === ',' || ch === '}' || ch === '\n') {
          break;
        }
        if (ch === "'" || ch === '"') {
          valueEnd += 1;
          while (valueEnd < entryEnd && content[valueEnd] !== ch) {
            if (content[valueEnd] === '\\') {
              valueEnd += 1;
            }
            valueEnd += 1;
          }
          if (valueEnd < entryEnd) {
            valueEnd += 1;
          }
        } else {
          valueEnd += 1;
        }
      }
    }

    content = `${content.slice(0, valueStart)}${serialized}${content.slice(valueEnd)}`;
  }

  // Flip inProd: false → true and update productionDefault for inProdMismatches
  for (const { name, productionValue } of inProdMismatches) {
    const entryPattern = registryEntryLineRegex(name);
    const entryMatch = entryPattern.exec(content);
    if (!entryMatch) {
      continue;
    }

    const entryOpenBrace = entryOpenBraceIndex(entryMatch);
    const entryEnd = findBalancedEnd(content, entryOpenBrace);
    if (entryEnd === -1) {
      continue;
    }

    // 1. Replace inProd: false with inProd: true within this entry
    const inProdNeedle = 'inProd:';
    const inProdIdx = content.indexOf(inProdNeedle, entryOpenBrace + 1);
    if (inProdIdx !== -1 && inProdIdx < entryEnd) {
      let tokenStart = inProdIdx + inProdNeedle.length;
      while (tokenStart < entryEnd && /\s/u.test(content[tokenStart])) {
        tokenStart += 1;
      }
      if (content.slice(tokenStart, tokenStart + 5) === 'false') {
        content = `${content.slice(0, tokenStart)}true${content.slice(tokenStart + 5)}`;
      }
    }

    // 2. Update productionDefault (re-find entryEnd after possible content change)
    const entryOpenBrace2 = entryOpenBraceIndex(entryMatch);
    const entryEnd2 = findBalancedEnd(content, entryOpenBrace2);
    if (entryEnd2 === -1) {
      continue;
    }
    const pdNeedle = 'productionDefault:';
    const pdIndex = content.indexOf(pdNeedle, entryOpenBrace2 + 1);
    if (pdIndex === -1 || pdIndex >= entryEnd2) {
      continue;
    }
    const serialized = serializeValue(productionValue, 4);
    let valueStart = pdIndex + pdNeedle.length;
    while (valueStart < entryEnd2 && /\s/u.test(content[valueStart])) {
      valueStart += 1;
    }
    let valueEnd: number;
    const firstChar = content[valueStart];
    if (firstChar === '{' || firstChar === '[') {
      valueEnd = findBalancedEnd(content, valueStart);
      if (valueEnd === -1) {
        continue;
      }
    } else {
      valueEnd = valueStart;
      while (valueEnd < entryEnd2) {
        const ch = content[valueEnd];
        if (ch === ',' || ch === '}' || ch === '\n') {
          break;
        }
        if (ch === "'" || ch === '"') {
          valueEnd += 1;
          while (valueEnd < entryEnd2 && content[valueEnd] !== ch) {
            if (content[valueEnd] === '\\') {
              valueEnd += 1;
            }
            valueEnd += 1;
          }
          if (valueEnd < entryEnd2) {
            valueEnd += 1;
          }
        } else {
          valueEnd += 1;
        }
      }
    }
    content =
      content.slice(0, valueStart) + serialized + content.slice(valueEnd);
  }

  // Remove entries no longer in production using brace-depth counting
  for (const { name } of result.removedFromProduction) {
    const entryPattern = registryEntryLineRegex(name);
    const entryMatch = entryPattern.exec(content);
    if (!entryMatch) {
      continue;
    }

    const openBrace = entryOpenBraceIndex(entryMatch);
    const balancedEnd = findBalancedEnd(content, openBrace);
    if (balancedEnd === -1) {
      continue;
    }

    let removeEnd = balancedEnd;
    if (removeEnd < content.length && content[removeEnd] === ',') {
      removeEnd += 1;
    }
    if (removeEnd < content.length && content[removeEnd] === '\n') {
      removeEnd += 1;
    }

    let removeStart = entryMatch.index;
    // Include preceding eslint-disable comment if present
    const beforeEntry = content.lastIndexOf('\n', removeStart - 1);
    if (beforeEntry >= 0) {
      const prevLineStart = content.lastIndexOf('\n', beforeEntry - 1) + 1;
      const prevLine = content.slice(prevLineStart, beforeEntry).trim();
      if (prevLine.startsWith('// eslint-disable')) {
        removeStart = prevLineStart;
      }
    }
    // Include leading blank line to avoid double blank lines
    if (removeStart > 0 && content[removeStart - 1] === '\n') {
      removeStart -= 1;
    }

    content = content.slice(0, removeStart) + content.slice(removeEnd);
  }

  if (newInProduction.length > 0) {
    const newEntries = newInProduction
      .map(({ name, value }) => {
        const serialized = serializeValue(value, 4);
        return [
          `  ${JSON.stringify(name)}: {`,
          `    name: '${name.replace(/'/gu, "\\'")}',`,
          '    type: FeatureFlagType.Remote,',
          '    inProd: true,',
          `    productionDefault: ${serialized},`,
          '    status: FeatureFlagStatus.Active,',
          '  },',
        ].join('\n');
      })
      .join('\n\n');

    content = content.replace(
      /(\n)(\};\s*\/\/ =+\s*\n\/\/ Helper Functions)/u,
      (_, g1, g2) => `\n${newEntries}\n${g1}${g2}`,
    );
  }

  // Use require to avoid ts-node type resolution issues with prettier
  /* eslint-disable @typescript-eslint/no-var-requires, @typescript-eslint/no-require-imports -- dynamic require for ts-node compat */
  const prettier = require('prettier') as {
    default: {
      format: (content: string, options?: object) => Promise<string>;
      resolveConfig: (filePath: string) => Promise<object | null>;
    };
  };
  /* eslint-enable @typescript-eslint/no-var-requires, @typescript-eslint/no-require-imports */
  const prettierApi = prettier.default ?? prettier;
  const prettierOptions = await prettierApi.resolveConfig(REGISTRY_FILE_PATH);
  const formatted = await prettierApi.format(content, {
    ...prettierOptions,
    filepath: REGISTRY_FILE_PATH,
  });
  const finalContent = formatted ?? content;

  // Never write a registry that fails `lint:tsc` because of a repeated key.
  const validationErrors = validateRegistryFile(finalContent);
  if (validationErrors.length > 0) {
    throw new Error(
      `Registry not written, the generated file is invalid:\n${validationErrors
        .map((err) => `  - ${err}`)
        .join('\n')}`,
    );
  }

  fs.writeFileSync(REGISTRY_FILE_PATH, finalContent, 'utf-8');

  console.log(c.green(`\n✓ Registry file updated: ${REGISTRY_FILE_PATH}`));
  console.log(c.yellow('Run `yarn feature-flags:sync` to verify.'));
}

// ============================================================================
// CLI
// ============================================================================

async function main(): Promise<void> {
  const checkMode = process.argv.includes('--check');
  const updateMode = process.argv.includes('--update');

  try {
    const productionResponse = await fetchProductionFlags();
    const result = compareProductionFlagsToRegistry(productionResponse);

    fs.writeFileSync(
      'sync-report.json',
      JSON.stringify(result, null, 2),
      'utf-8',
    );

    console.log(formatSyncReport(result));

    if (updateMode && result.hasDrift) {
      await updateRegistryFile(result, {
        baseContent: readLatestMainRegistry(),
      });
      process.exit(0);
    }

    if (checkMode && result.hasDrift) {
      process.exit(1);
    }

    process.exit(0);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message}`);
    process.exit(2); // 2 = script/API error; 1 is reserved for drift
  }
}

// Only run when executed directly (not when imported for tests)
// JEST_WORKER_ID is set when running under Jest
if (!process.env.JEST_WORKER_ID) {
  main();
}
