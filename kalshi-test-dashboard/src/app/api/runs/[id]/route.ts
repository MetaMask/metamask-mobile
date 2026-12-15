import {
  authenticateRequest,
  type DbRunRow,
  mapRunDetail,
  PRIVATE_NO_STORE,
} from "@/lib/api-helpers";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const trimmedId = id.trim();
  if (!trimmedId || trimmedId.length > 128) {
    return Response.json(
      { error: "Invalid run id" },
      { status: 400, headers: PRIVATE_NO_STORE },
    );
  }

  const rows = await sql<DbRunRow>(
    `select id, journey_id, skill, skill_run_id, status, summary, platform, theme, environment,
            build_ref, duration_ms, ran_at, steps_json, network_json, logs_json,
            agent_session_url, reported_by
     from test_runs
     where id = $1`,
    [trimmedId],
  );

  if (rows.length === 0) {
    return Response.json(
      { error: "Test run not found" },
      { status: 404, headers: PRIVATE_NO_STORE },
    );
  }

  return Response.json(
    { run: mapRunDetail(rows[0]) },
    { headers: PRIVATE_NO_STORE },
  );
}
