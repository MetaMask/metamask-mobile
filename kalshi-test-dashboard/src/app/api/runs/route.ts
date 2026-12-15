import { randomUUID } from "node:crypto";
import {
  authenticateRequest,
  type DbRunRow,
  mapRunDetail,
  PRIVATE_NO_STORE,
  viewerDisplayName,
} from "@/lib/api-helpers";
import { sql } from "@/lib/db";
import { MAX_RUN_BODY_BYTES, readJsonBodyWithLimit, validateRunInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const journeyId = (url.searchParams.get("journeyId") ?? url.searchParams.get("journey_id") ?? "").trim();
  const rawLimit = Number(url.searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 100) : 50;

  const rows =
    journeyId !== ""
      ? await sql<DbRunRow>(
          `select id, journey_id, status, summary, platform, theme, environment,
                  build_ref, duration_ms, ran_at, steps_json, network_json, logs_json,
                  agent_session_url, reported_by
           from test_runs
           where journey_id = $1
           order by ran_at desc
           limit $2`,
          [journeyId, limit],
        )
      : await sql<DbRunRow>(
          `select id, journey_id, status, summary, platform, theme, environment,
                  build_ref, duration_ms, ran_at, steps_json, network_json, logs_json,
                  agent_session_url, reported_by
           from test_runs
           order by ran_at desc
           limit $1`,
          [limit],
        );

  return Response.json(
    { runs: rows.map(mapRunDetail) },
    { headers: PRIVATE_NO_STORE },
  );
}

export async function POST(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBodyWithLimit(request, MAX_RUN_BODY_BYTES);
  if (!bodyResult.ok) {
    return Response.json(
      { error: bodyResult.error },
      { status: bodyResult.status, headers: PRIVATE_NO_STORE },
    );
  }

  const validated = validateRunInput(bodyResult.data);
  if (!validated.ok) {
    return Response.json(
      { error: validated.error },
      { status: 400, headers: PRIVATE_NO_STORE },
    );
  }

  const input = validated.value;
  const journeyExists = await sql<{ id: string }>("select id from journeys where id = $1", [
    input.journeyId,
  ]);
  if (journeyExists.length === 0) {
    return Response.json(
      { error: `Journey '${input.journeyId}' not found` },
      { status: 404, headers: PRIVATE_NO_STORE },
    );
  }

  const runId = input.id ?? `run-${randomUUID()}`;
  const ranAt = input.ranAt ?? new Date().toISOString();
  const reportedBy = input.reportedBy ?? viewerDisplayName(auth.identity);

  const inserted = await sql<DbRunRow>(
    `insert into test_runs (
      id, journey_id, status, summary, platform, theme, environment,
      build_ref, duration_ms, ran_at, steps_json, network_json, logs_json,
      agent_session_url, reported_by
    )
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13::jsonb, $14, $15)
    returning id, journey_id, status, summary, platform, theme, environment,
              build_ref, duration_ms, ran_at, steps_json, network_json, logs_json,
              agent_session_url, reported_by`,
    [
      runId,
      input.journeyId,
      input.status,
      input.summary,
      input.platform,
      input.theme,
      input.environment,
      input.buildRef,
      input.durationMs,
      ranAt,
      JSON.stringify(input.steps),
      JSON.stringify(input.network),
      JSON.stringify(input.logs),
      input.agentSessionUrl,
      reportedBy,
    ],
  );

  return Response.json(
    { run: mapRunDetail(inserted[0]) },
    { status: 201, headers: PRIVATE_NO_STORE },
  );
}
