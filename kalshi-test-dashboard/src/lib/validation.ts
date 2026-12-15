import type { LogEntry, LogLevel, NetworkEntry, RunStatus, StepCheckpoint, StepStatus } from "./types";

const VALID_RUN_STATUSES = new Set<RunStatus>(["passed", "failed", "blocked"]);
const VALID_STEP_STATUSES = new Set<StepStatus>(["passed", "failed", "blocked", "skipped"]);
const VALID_LOG_LEVELS = new Set<LogLevel>(["error", "warn", "info", "debug"]);
const VALID_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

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

  const scenario = asTrimmedString(body.scenario, 8000);
  if (!scenario) return { ok: false, error: "scenario is required" };

  const expected = asTrimmedString(body.expected, 4000);
  if (!expected) return { ok: false, error: "expected is required" };

  const rawPrompt = asOptionalString(body.promptTemplate ?? body.prompt_template, 4000);
  const promptTemplate =
    rawPrompt ??
    `Run visual test journey ${id} (${feature}: ${title}) on iOS light mode and report the run JSON (status, summary, step checkpoints, network requests, and error logs) to the Kalshi Visual Test Dashboard.`;

  return {
    ok: true,
    value: { id, title, feature, category, groupName, scenario, expected, promptTemplate },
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

  const rawStatus = typeof body.status === "string" ? body.status.trim().toLowerCase() : "";
  if (!VALID_RUN_STATUSES.has(rawStatus as RunStatus)) {
    return { ok: false, error: "status must be one of: passed, failed, blocked" };
  }
  const status = rawStatus as RunStatus;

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

  const rawSteps = body.steps ?? body.steps_json ?? [];
  if (!Array.isArray(rawSteps)) {
    return { ok: false, error: "steps must be an array" };
  }
  if (rawSteps.length > 100) {
    return { ok: false, error: "steps cannot exceed 100 entries" };
  }
  const steps: StepCheckpoint[] = [];
  for (let i = 0; i < rawSteps.length; i++) {
    const item = rawSteps[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: `steps[${i}] must be an object` };
    }
    const rec = item as Record<string, unknown>;
    const name = asTrimmedString(rec.name, 300);
    if (!name) return { ok: false, error: `steps[${i}].name is required` };
    const st = typeof rec.status === "string" ? rec.status.trim().toLowerCase() : "passed";
    if (!VALID_STEP_STATUSES.has(st as StepStatus)) {
      return {
        ok: false,
        error: `steps[${i}].status must be one of: passed, failed, blocked, skipped`,
      };
    }
    const rawScreenshot = rec.screenshotUrl ?? rec.screenshot_url;
    let screenshotUrl: string | undefined;
    if (rawScreenshot !== undefined && rawScreenshot !== null && rawScreenshot !== "") {
      if (!isSafeHttpUrl(rawScreenshot)) {
        return {
          ok: false,
          error: `steps[${i}].screenshotUrl must be a valid http:// or https:// URL`,
        };
      }
      screenshotUrl = rawScreenshot.trim();
    }
    const indexVal = asOptionalNonNegInt(rec.index, 1000) ?? i + 1;
    const stepDuration = asOptionalNonNegInt(rec.durationMs ?? rec.duration_ms);
    const note = asOptionalString(rec.note, 2000) ?? undefined;
    steps.push({
      index: indexVal,
      name,
      status: st as StepStatus,
      ...(note ? { note } : {}),
      ...(stepDuration !== null ? { durationMs: stepDuration } : {}),
      ...(screenshotUrl ? { screenshotUrl } : {}),
    });
  }

  const rawNetwork = body.network ?? body.network_json ?? [];
  if (!Array.isArray(rawNetwork)) {
    return { ok: false, error: "network must be an array" };
  }
  if (rawNetwork.length > 500) {
    return { ok: false, error: "network cannot exceed 500 entries" };
  }
  const network: NetworkEntry[] = [];
  for (let i = 0; i < rawNetwork.length; i++) {
    const item = rawNetwork[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: `network[${i}] must be an object` };
    }
    const rec = item as Record<string, unknown>;
    const method = (asOptionalString(rec.method, 16) ?? "GET").toUpperCase();
    const url = asTrimmedString(rec.url ?? rec.path, 2048);
    if (!url) return { ok: false, error: `network[${i}].url is required` };
    const statusNum = asOptionalNonNegInt(rec.status, 999) ?? 0;
    const dur = asOptionalNonNegInt(rec.durationMs ?? rec.duration_ms);
    const requestBody = asOptionalString(rec.requestBody ?? rec.request_body, 16000) ?? undefined;
    const responseBody = asOptionalString(rec.responseBody ?? rec.response_body, 16000) ?? undefined;
    const timestamp = asOptionalString(rec.timestamp, 64) ?? undefined;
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

  const rawLogs = body.logs ?? body.logs_json ?? [];
  if (!Array.isArray(rawLogs)) {
    return { ok: false, error: "logs must be an array" };
  }
  if (rawLogs.length > 1000) {
    return { ok: false, error: "logs cannot exceed 1000 entries" };
  }
  const logs: LogEntry[] = [];
  for (let i = 0; i < rawLogs.length; i++) {
    const item = rawLogs[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: `logs[${i}] must be an object` };
    }
    const rec = item as Record<string, unknown>;
    const lvl = typeof rec.level === "string" ? rec.level.trim().toLowerCase() : "info";
    const level: LogLevel = VALID_LOG_LEVELS.has(lvl as LogLevel) ? (lvl as LogLevel) : "info";
    const message = asTrimmedString(rec.message, 4000);
    if (!message) return { ok: false, error: `logs[${i}].message is required` };
    const timestamp = asOptionalString(rec.timestamp, 64) ?? undefined;
    const source = asOptionalString(rec.source, 120) ?? undefined;
    const stack = asOptionalString(rec.stack, 8000) ?? undefined;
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
