import {
  array,
  boolean,
  enums,
  literal,
  nullable,
  number,
  object,
  optional,
  record,
  refine,
  string,
  type as structType,
  union,
  type Infer,
  type Struct,
} from '@metamask/superstruct';

function dictionary<Value>(
  value: Struct<Value>,
): Struct<Record<string, Value>> {
  return refine(
    record(string(), value),
    'Dictionary',
    (entries) => !Array.isArray(entries),
  );
}

const runtimeNetworkEntrySchema = structType({
  timestamp: number(),
  method: string(),
  host: string(),
  path: string(),
  status: optional(number()),
  durationMs: optional(number()),
  error: optional(string()),
  rpcMethod: optional(string()),
  quoteStream: optional(
    structType({
      headersAt: optional(number()),
      firstQuoteAt: optional(number()),
      matchesScenarioRequest: boolean(),
    }),
  ),
});
export type RuntimeNetworkEntry = Infer<typeof runtimeNetworkEntrySchema>;

export const runtimeCaptureSchema = object({
  enabled: boolean(),
  startedAt: number(),
  renders: dictionary(
    structType({ count: number(), timestamps: array(number()) }),
  ),
  network: array(runtimeNetworkEntrySchema),
  console: array(
    structType({
      timestamp: number(),
      level: enums(['error', 'warn']),
      message: string(),
    }),
  ),
});
export type RuntimeCapture = Infer<typeof runtimeCaptureSchema>;

export const scenarioInputSchema = object({
  chainId: string(),
  isNative: boolean(),
  denomination: enums(['token_amount', 'fiat_value']),
  amount: nullable(string()),
});
export type ScenarioInputSnapshot = Infer<typeof scenarioInputSchema>;

export const quoteVariantsSchema = object({
  connectionWarmup: string(),
  immediateFirstQuoteFetch: string(),
  yieldAfterFirstQuote: string(),
  selectAssetInputCache: string(),
});
export type QuoteVariants = Infer<typeof quoteVariantsSchema>;

const scenarioPhaseSchema = structType({
  name: string(),
  startedAt: number(),
  endedAt: number(),
  durationMs: number(),
});
export type ScenarioPhase = Infer<typeof scenarioPhaseSchema>;

const scenarioPreconditionsSchema = dictionary(
  nullable(union([boolean(), number(), string()])),
);
export type ScenarioPreconditionState = Infer<
  typeof scenarioPreconditionsSchema
>;

const countsSchema = dictionary(number());
const scenarioSummarySchema = object({
  networkRequests: number(),
  failedNetworkRequests: number(),
  consoleErrors: number(),
  renders: countsSchema,
  networkRequestsByPhase: countsSchema,
  slowestNetworkRequests: array(runtimeNetworkEntrySchema),
});
export type ScenarioSummary = Infer<typeof scenarioSummarySchema>;

export const artifactSchema = object({
  schemaVersion: literal(1),
  run: object({
    id: string(),
    scenario: string(),
    scenarioId: string(),
    scenarioName: string(),
    scenarioDescription: string(),
    createdAt: string(),
    commit: string(),
    platform: literal('ios-simulator'),
    metroPort: number(),
    status: enums(['passed', 'failed']),
  }),
  preconditions: scenarioPreconditionsSchema,
  phases: array(scenarioPhaseSchema),
  capture: nullable(runtimeCaptureSchema),
  summary: nullable(scenarioSummarySchema),
  failure: nullable(string()),
});
export type SwapsPerformanceArtifact = Infer<typeof artifactSchema>;
