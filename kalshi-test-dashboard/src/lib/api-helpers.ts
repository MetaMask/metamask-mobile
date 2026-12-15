import { getIdentity, type VerifiedIdentity } from "../../cursor/identity";
import type {
  LogEntry,
  NetworkEntry,
  RunStatus,
  StepCheckpoint,
  TestRunBrief,
  TestRunDetail,
} from "./types";

export const PRIVATE_NO_STORE = {
  "cache-control": "private, no-store",
} as const;

export async function authenticateRequest(
  request: Request,
): Promise<{ ok: true; identity: VerifiedIdentity } | { ok: false; response: Response }> {
  const identity = await getIdentity(request);
  if (!identity.verified) {
    return {
      ok: false,
      response: Response.json(
        { error: "Unauthorized" },
        { status: 401, headers: PRIVATE_NO_STORE },
      ),
    };
  }
  return { ok: true, identity };
}

export function viewerDisplayName(identity: VerifiedIdentity): string {
  if (identity.kind === "key") {
    return identity.name || "API Key";
  }
  return identity.name || identity.email || "Team Member";
}

export interface DbRunRow {
  id: string;
  journey_id: string;
  skill?: string | null;
  skill_run_id?: string | null;
  status: string;
  summary: string;
  platform: string;
  theme: string;
  environment: string;
  build_ref: string | null;
  duration_ms: number | null;
  ran_at: string | Date;
  steps_json?: unknown;
  network_json?: unknown;
  logs_json?: unknown;
  agent_session_url: string | null;
  reported_by: string | null;
}

function toIsoString(val: string | Date): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function normalizeStatus(raw: string): RunStatus {
  if (raw === "passed" || raw === "failed" || raw === "blocked") {
    return raw;
  }
  return "failed";
}

function parseJsonArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === "string") {
    try {
      const parsed: unknown = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function mapRunBrief(row: DbRunRow): TestRunBrief {
  return {
    id: row.id,
    journeyId: row.journey_id,
    skill: row.skill ?? null,
    skillRunId: row.skill_run_id ?? null,
    status: normalizeStatus(row.status),
    summary: row.summary,
    platform: row.platform,
    theme: row.theme,
    environment: row.environment,
    buildRef: row.build_ref,
    durationMs: row.duration_ms,
    ranAt: toIsoString(row.ran_at),
    agentSessionUrl: row.agent_session_url,
    reportedBy: row.reported_by,
  };
}

export function mapRunDetail(row: DbRunRow): TestRunDetail {
  return {
    ...mapRunBrief(row),
    steps: parseJsonArray<StepCheckpoint>(row.steps_json),
    network: parseJsonArray<NetworkEntry>(row.network_json),
    logs: parseJsonArray<LogEntry>(row.logs_json),
  };
}
