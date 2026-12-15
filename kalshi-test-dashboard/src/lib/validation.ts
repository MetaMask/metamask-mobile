import type { LogEntry, LogLevel, NetworkEntry, RunStatus, StepCheckpoint, StepStatus } from "./types";

const VALID_RUN_STATUSES = new Set<RunStatus>(["passed", "failed", "blocked"]);
const VALID_STEP_STATUSES = new Set<StepStatus>(["passed", "failed", "blocked", "skipped"]);
const VALID_LOG_LEVELS = new Set<LogLevel>(["error", "warn", "info", "debug"]);
const VALID_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const UNSAFE_SCHEME_PATTERN = /^\s*(javascript|data|vbscript|file):/i;

export const MAX_RUN_BODY_BYTES = 512 * 1024;
export const MAX_JOURNEY_BODY_BYTES = 64 * 1024;

export function isSafeHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function asTrimmedString(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, maxLen);
}

function asOptionalString(value: unknown, maxLen: number): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : null;
}

function asOptionalNonNegInt(value: unknown, max = 86_400_000): number | null {
  if (value === undefined || value === null || value === "") return null;
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num < 0 || num > max) return null;
  return Math.round(num);
}

function normalizeRunStatus(value: unknown): RunStatus | null {
  if (typeof value !== "string") return null;
  const s = value.trim().toLowerCase();
  if (s === "pass" || s === "ok" || s === "success") return "passed";
  if (s === "fail" || s === "error") return "failed";
  if (s === "block") return "blocked";
  return VALID_RUN_STATUSES.has(s as RunStatus) ? (s as RunStatus) : null;
}

function normalizeStepStatus(value: unknown): StepStatus | null {
  if (value === undefined || value === null || value === "") return "passed";
  if (typeof value !== "string") return null;
  const s = value.trim().toLowerCase();
  if (s === "pass" || s === "ok" || s === "success") return "passed";
  if (s === "fail" || s === "error") return "failed";
  if (s === "block") return "blocked";
  if (s === "skip") return "skipped";
  return VALID_STEP_STATUSES.has(s as StepStatus) ? (s as StepStatus) : null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function extractArray(value: unknown, keys: string[]): unknown[] | null {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value;
  if (isPlainObject(value)) {
    const combined: unknown[] = [];
    let foundArray = false;
    for (const key of keys) {
      const candidate = value[key];
      if (Array.isArray(candidate)) {
        combined.push(...candidate);
        foundArray = true;
      }
    }
    return foundArray ? combined : [];
  }
  return null;
}

export async function readJsonBodyWithLimit(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    return { ok: false, status: 413, error: `Request body exceeds ${maxBytes} bytes limit` };
  }
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, status: 400, error: "Unable to read request body" };
  }
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    return { ok: false, status: 413, error: `Request body exceeds ${maxBytes} bytes limit` };
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: "JSON body must be an object" };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON payload" };
  }
}

export interface ValidatedJourneyInput {
  id: string;
  title: string;
  feature: string;
  category: string;
  groupName: string;
  skill: string | null;
  scenario: string;
  expected: string;
  promptTemplate: string;
}

export function validateJourneyInput(
  body: Record<string, unknown>,
): { ok: true; value: ValidatedJourneyInput } | { ok: false; error: string } {
  const id = asTrimmedString(body.id, 64);
  if (!id || !VALID_ID_PATTERN.test(id)) {
    return {
      ok: false,
      error: "id is required and must be 1-64 characters using letters, numbers, '.', '_' or '-'",
    };
  }
  const title = asTrimmedString(body.title, 200);
  if (!title) return { ok: false, error: "title is required" };

  const feature = asTrimmedString(body.feature, 100);
  if (!feature) return { ok: false, error: "feature is required" };

  const category = asTrimmedString(body.category, 100);
  if (!category) return { ok: false, error: "category is required" };

  const groupName = asTrimmedString(body.groupName ?? body.group_name, 120);
  if (!groupName) return { ok: false, error: "groupName is required" };

  const skill = asOptionalString(body.skill ?? body.skillName ?? body.skill_name, 120);

  const scenario = asTrimmedString(body.scenario, 8000);
  if (!scenario) return { ok: false, error: "scenario is required" };

  const expected = asTrimmedString(body.expected, 4000);
  if (!expected) return { ok: false, error: "expected is required" };

  const rawPrompt = asOptionalString(body.promptTemplate ?? body.prompt_template, 4000);
  const promptTemplate =
    rawPrompt ??
    `Run ${skill ?? `visual test journey ${id}`} (${feature}: ${title}) on iOS light mode and report the ${id} run JSON to the Kalshi Visual Test Dashboard.`;

  return {
    ok: true,
    value: { id, title, feature, category, groupName, skill, scenario, expected, promptTemplate },
  };
}

export interface ValidatedRunInput {
  id: string | null;
  journeyId: string;
  status: RunStatus;
  summary: string;
  platform: string;
  theme: string;
  environment: string;
  buildRef: string | null;
  durationMs: number | null;
  ranAt: string | null;
  steps: StepCheckpoint[];
  network: NetworkEntry[];
  logs: LogEntry[];
  agentSessionUrl: string | null;
  reportedBy: string | null;
}

export function validateRunInput(
  body: Record<string, unknown>,
): { ok: true; value: ValidatedRunInput } | { ok: false; error: string } {
  const id = asOptionalString(body.id, 64);
  if (id && !VALID_ID_PATTERN.test(id)) {
    return { ok: false, error: "id must use only letters, numbers, '.', '_' or '-'" };
  }

  const journeyId = asTrimmedString(body.journeyId ?? body.journey_id, 64);
  if (!journeyId || !VALID_ID_PATTERN.test(journeyId)) {
    return { ok: false, error: "journeyId is required" };
  }

  const status = normalizeRunStatus(body.status);
  if (!status) {
    return { ok: false, error: "status must be one of: passed, failed, blocked" };
  }

  const summary = asTrimmedString(body.summary, 2000);
  if (!summary) return { ok: false, error: "summary is required" };

  const platform = (asOptionalString(body.platform, 32) ?? "ios").toLowerCase();
  const theme = (asOptionalString(body.theme, 32) ?? "light").toLowerCase();
  const environment = (asOptionalString(body.environment, 32) ?? "uat").toLowerCase();
  const buildRef = asOptionalString(body.buildRef ?? body.build_ref, 120);
  const durationMs = asOptionalNonNegInt(body.durationMs ?? body.duration_ms);
  const reportedBy = asOptionalString(body.reportedBy ?? body.reported_by, 120);

  let ranAt: string | null = null;
  const rawRanAt = body.ranAt ?? body.ran_at;
  if (rawRanAt !== undefined && rawRanAt !== null && rawRanAt !== "") {
    if (typeof rawRanAt !== "string" || Number.isNaN(Date.parse(rawRanAt))) {
      return { ok: false, error: "ranAt must be a valid ISO-8601 timestamp" };
    }
    ranAt = new Date(rawRanAt).toISOString();
  }

  let agentSessionUrl: string | null = null;
  const rawAgentUrl = body.agentSessionUrl ?? body.agent_session_url;
  if (rawAgentUrl !== undefined && rawAgentUrl !== null && rawAgentUrl !== "") {
    if (!isSafeHttpUrl(rawAgentUrl)) {
      return { ok: false, error: "agentSessionUrl must be a valid http:// or https:// URL" };
    }
    agentSessionUrl = rawAgentUrl.trim();
  }

  // Normalize steps (accepts array, wrapped object, or omitted/null)
  const rawSteps = extractArray(body.steps ?? body.steps_json, ["steps", "items", "checkpoints"]);
  if (rawSteps === null) {
    return { ok: false, error: "steps must be an array or object" };
  }
  if (rawSteps.length > 100) {
    return { ok: false, error: "steps cannot exceed 100 entries" };
  }
  const steps: StepCheckpoint[] = [];
  for (let i = 0; i < rawSteps.length; i++) {
    const item = rawSteps[i];
    if (!isPlainObject(item)) {
      return { ok: false, error: `steps[${i}] must be an object` };
    }
    const name =
      asTrimmedString(item.name ?? item.title ?? item.id, 300) ?? `Step ${i + 1}`;
    const st = normalizeStepStatus(item.status);
    if (!st) {
      return {
        ok: false,
        error: `steps[${i}].status must be one of: passed, failed, blocked, skipped`,
      };
    }

    const explicitScreenshotUrl = item.screenshotUrl ?? item.screenshot_url;
    let screenshotUrl: string | undefined;
    if (
      explicitScreenshotUrl !== undefined &&
      explicitScreenshotUrl !== null &&
      explicitScreenshotUrl !== ""
    ) {
      if (!isSafeHttpUrl(explicitScreenshotUrl)) {
        return {
          ok: false,
          error: `steps[${i}].screenshotUrl must be a valid http:// or https:// URL`,
        };
      }
      screenshotUrl = explicitScreenshotUrl.trim();
    }

    const localArtifacts: string[] = [];
    const fallbackCandidates: unknown[] = [];
    if (item.screenshot !== undefined) fallbackCandidates.push(item.screenshot);
    if (Array.isArray(item.screenshots)) fallbackCandidates.push(...item.screenshots);

    for (const candidate of fallbackCandidates) {
      if (typeof candidate !== "string") continue;
      const trimmed: string = candidate.trim();
      if (!trimmed || UNSAFE_SCHEME_PATTERN.test(trimmed)) continue;
      if (isSafeHttpUrl(trimmed)) {
        screenshotUrl ??= trimmed;
      } else {
        localArtifacts.push(candidate.trim().slice(0, 300));
      }
    }

    const indexVal = asOptionalNonNegInt(item.index, 1000) ?? i + 1;
    const stepDuration = asOptionalNonNegInt(item.durationMs ?? item.duration_ms);
    const baseNote = asOptionalString(item.note ?? item.notes ?? item.description, 2000);
    const artifactNote =
      localArtifacts.length > 0 ? `Artifacts: ${localArtifacts.join(", ")}` : null;
    const note = [baseNote, artifactNote].filter(Boolean).join("\n") || undefined;

    steps.push({
      index: indexVal,
      name,
      status: st,
      ...(note ? { note: note.slice(0, 2000) } : {}),
      ...(stepDuration !== null ? { durationMs: stepDuration } : {}),
      ...(screenshotUrl ? { screenshotUrl } : {}),
    });
  }

  // Normalize network (accepts array, wrapped/summary object, or omitted/null)
  const rawNetworkField = body.network ?? body.network_json;
  const rawNetwork = extractArray(rawNetworkField, [
    "requests",
    "calls",
    "entries",
    "items",
    "failed",
    "errors",
  ]);
  if (rawNetwork === null) {
    return { ok: false, error: "network must be an array or object" };
  }
  if (rawNetwork.length > 500) {
    return { ok: false, error: "network cannot exceed 500 entries" };
  }
  const network: NetworkEntry[] = [];
  for (let i = 0; i < rawNetwork.length; i++) {
    const item = rawNetwork[i];
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed) {
        network.push({ method: "GET", url: trimmed.slice(0, 2048), status: 0 });
      }
      continue;
    }
    if (!isPlainObject(item)) {
      return { ok: false, error: `network[${i}] must be an object` };
    }
    const method = (asOptionalString(item.method, 16) ?? "GET").toUpperCase();
    const url = asTrimmedString(item.url ?? item.path ?? item.endpoint, 2048);
    if (!url) return { ok: false, error: `network[${i}].url is required` };
    const statusNum = asOptionalNonNegInt(item.status ?? item.statusCode, 999) ?? 0;
    const dur = asOptionalNonNegInt(item.durationMs ?? item.duration_ms);
    const requestBody = asOptionalString(item.requestBody ?? item.request_body, 16000) ?? undefined;
    const responseBody = asOptionalString(item.responseBody ?? item.response_body, 16000) ?? undefined;
    const timestamp = asOptionalString(item.timestamp, 64) ?? undefined;
    network.push({
      method,
      url,
      status: statusNum,
      ...(dur !== null ? { durationMs: dur } : {}),
      ...(requestBody ? { requestBody } : {}),
      ...(responseBody ? { responseBody } : {}),
      ...(timestamp ? { timestamp } : {}),
    });
  }

  // Normalize logs (accepts array, wrapped/summary object, top-level errors, or omitted/null)
  const rawLogsField = body.logs ?? body.logs_json;
  const normalizedLogInputs: Array<{ item: unknown; defaultLevel: LogLevel }> = [];

  if (rawLogsField === undefined || rawLogsField === null) {
    // empty
  } else if (Array.isArray(rawLogsField)) {
    for (const item of rawLogsField) {
      normalizedLogInputs.push({ item, defaultLevel: "info" });
    }
  } else if (isPlainObject(rawLogsField)) {
    const bucketMap: Array<{ keys: string[]; level: LogLevel }> = [
      { keys: ["entries", "items", "logs"], level: "info" },
      { keys: ["errors"], level: "error" },
      { keys: ["warnings", "warns"], level: "warn" },
      { keys: ["info"], level: "info" },
      { keys: ["debug"], level: "debug" },
    ];
    for (const bucket of bucketMap) {
      for (const key of bucket.keys) {
        const arr = rawLogsField[key];
        if (Array.isArray(arr)) {
          for (const item of arr) {
            normalizedLogInputs.push({ item, defaultLevel: bucket.level });
          }
        }
      }
    }
  } else {
    return { ok: false, error: "logs must be an array or object" };
  }

  if (Array.isArray(body.errors)) {
    for (const item of body.errors) {
      normalizedLogInputs.push({ item, defaultLevel: "error" });
    }
  }

  if (normalizedLogInputs.length > 1000) {
    return { ok: false, error: "logs cannot exceed 1000 entries" };
  }

  const logs: LogEntry[] = [];
  for (let i = 0; i < normalizedLogInputs.length; i++) {
    const { item, defaultLevel } = normalizedLogInputs[i];
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed) {
        logs.push({ level: defaultLevel, message: trimmed.slice(0, 4000) });
      }
      continue;
    }
    if (!isPlainObject(item)) {
      return { ok: false, error: `logs[${i}] must be an object` };
    }
    const lvl = typeof item.level === "string" ? item.level.trim().toLowerCase() : defaultLevel;
    const level: LogLevel = VALID_LOG_LEVELS.has(lvl as LogLevel)
      ? (lvl as LogLevel)
      : defaultLevel;
    const message = asTrimmedString(item.message ?? item.msg ?? item.text ?? item.error, 4000);
    if (!message) return { ok: false, error: `logs[${i}].message is required` };
    const timestamp = asOptionalString(item.timestamp, 64) ?? undefined;
    const source = asOptionalString(item.source, 120) ?? undefined;
    const stack = asOptionalString(item.stack, 8000) ?? undefined;
    logs.push({
      level,
      message,
      ...(timestamp ? { timestamp } : {}),
      ...(source ? { source } : {}),
      ...(stack ? { stack } : {}),
    });
  }

  return {
    ok: true,
    value: {
      id,
      journeyId,
      status,
      summary,
      platform,
      theme,
      environment,
      buildRef,
      durationMs,
      ranAt,
      steps,
      network,
      logs,
      agentSessionUrl,
      reportedBy,
    },
  };
}
