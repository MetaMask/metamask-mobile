import { randomUUID } from "node:crypto";
import {
  authenticateRequest,
  type DbRunRow,
  mapRunDetail,
  PRIVATE_NO_STORE,
  viewerDisplayName,
} from "@/lib/api-helpers";
import { sql } from "@/lib/db";
import {
  MAX_RUN_BODY_BYTES,
  readJsonBodyWithLimit,
  type ValidatedRunInput,
  validateRunPayload,
} from "@/lib/validation";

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
          `select id, journey_id, skill, skill_run_id, status, summary, platform, theme, environment,
                  build_ref, duration_ms, ran_at, steps_json, network_json, logs_json,
                  agent_session_url, reported_by
           from test_runs
           where journey_id = $1
           order by ran_at desc
           limit $2`,
          [journeyId, limit],
        )
      : await sql<DbRunRow>(
          `select id, journey_id, skill, skill_run_id, status, summary, platform, theme, environment,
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

async function insertRunRow(
  input: ValidatedRunInput,
  defaultReportedBy: string,
  fallbackSkill: string | null,
  sharedSkillRunId: string | null,
  sharedRanAt: string | null,
) {
  const runId = input.id ?? `run-${randomUUID()}`;
  const ranAt = input.ranAt ?? sharedRanAt ?? new Date().toISOString();
  const reportedBy = input.reportedBy ?? defaultReportedBy;
  const skill = input.skill ?? fallbackSkill;
  const skillRunId = input.skillRunId ?? sharedSkillRunId;

  const inserted = await sql<DbRunRow>(
    `insert into test_runs (
      id, journey_id, skill, skill_run_id, status, summary, platform, theme, environment,
      build_ref, duration_ms, ran_at, steps_json, network_json, logs_json,
      agent_session_url, reported_by
    )
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb, $15::jsonb, $16, $17)
    returning id, journey_id, skill, skill_run_id, status, summary, platform, theme, environment,
              build_ref, duration_ms, ran_at, steps_json, network_json, logs_json,
              agent_session_url, reported_by`,
    [
      runId,
      input.journeyId,
      skill,
      skillRunId,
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
  return mapRunDetail(inserted[0]);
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

  const validated = validateRunPayload(bodyResult.data);
  if (!validated.ok) {
    return Response.json(
      { error: validated.error },
      { status: 400, headers: PRIVATE_NO_STORE },
    );
  }

  const defaultReporter = viewerDisplayName(auth.identity);

  if (validated.kind === "single") {
    const input = validated.value;
    const journeyRows = await sql<{ id: string; skill: string | null }>(
      "select id, skill from journeys where id = $1",
      [input.journeyId],
    );
    if (journeyRows.length === 0) {
      return Response.json(
        { error: `Journey '${input.journeyId}' not found` },
        { status: 404, headers: PRIVATE_NO_STORE },
      );
    }
    const run = await insertRunRow(
      input,
      defaultReporter,
      journeyRows[0].skill ?? null,
      input.skillRunId,
      null,
    );
    return Response.json({ run }, { status: 201, headers: PRIVATE_NO_STORE });
  }

  // Skill batch mode
  const sharedRunId = validated.runId ?? `skillrun-${randomUUID()}`;
  const sharedRanAt = validated.createdAt ?? new Date().toISOString();

  const journeyIds = Array.from(new Set(validated.stories.map((s) => s.journeyId)));
  const existingJourneys =
    journeyIds.length > 0
      ? await sql<{ id: string; skill: string | null }>(
          "select id, skill from journeys where id = any($1::text[])",
          [journeyIds],
        )
      : [];
  const skillByJourneyId = new Map(existingJourneys.map((j) => [j.id, j.skill ?? null]));

  const validStories = validated.stories.filter((s) => skillByJourneyId.has(s.journeyId));
  const ignored = Array.from(
    new Set(
      validated.stories
        .filter((s) => !skillByJourneyId.has(s.journeyId))
        .map((s) => s.journeyId),
    ),
  );

  if (validStories.length === 0 && ignored.length > 0) {
    return Response.json(
      {
        error: `No recognized stories found in this upload. Retired or unknown story IDs: ${ignored.join(", ")}`,
        ignored,
      },
      { status: 404, headers: PRIVATE_NO_STORE },
    );
  }

  const createdRuns = [];
  for (const story of validStories) {
    const run = await insertRunRow(
      story,
      defaultReporter,
      validated.skill ?? skillByJourneyId.get(story.journeyId) ?? null,
      sharedRunId,
      sharedRanAt,
    );
    createdRuns.push(run);
  }

  const notice =
    ignored.length > 0
      ? `Saved ${createdRuns.length} ${createdRuns.length === 1 ? "story" : "stories"}. Ignored ${ignored.length} retired or unknown ${ignored.length === 1 ? "ID" : "IDs"}: ${ignored.join(", ")}.`
      : null;

  return Response.json(
    {
      runId: sharedRunId,
      skill: validated.skill,
      runs: createdRuns,
      skipped: validated.skippedJourneyIds,
      ignored,
      ...(notice ? { notice } : {}),
      ...(createdRuns[0] ? { run: createdRuns[0] } : {}),
    },
    { status: 201, headers: PRIVATE_NO_STORE },
  );
}
