import {
  authenticateRequest,
  type DbRunRow,
  mapRunBrief,
  PRIVATE_NO_STORE,
  viewerDisplayName,
} from "@/lib/api-helpers";
import { sql } from "@/lib/db";
import type { DashboardSummary, DisplayStatus, JourneyItem, JourneysResponse } from "@/lib/types";
import {
  MAX_JOURNEY_BODY_BYTES,
  readJsonBodyWithLimit,
  validateJourneyInput,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

interface DbJourneyRow {
  id: string;
  title: string;
  feature: string;
  category: string;
  group_name: string;
  skill: string | null;
  display_order: number;
  scenario: string;
  expected: string;
  prompt_template: string;
  created_at: string | Date;
}

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return auth.response;

  const [journeyRows, runRows] = await Promise.all([
    sql<DbJourneyRow>(
      `select id, title, feature, category, group_name, skill, display_order,
              scenario, expected, prompt_template, created_at
       from journeys
       order by
         case skill
           when 'kalshi-kyc-visual-testing' then 1
           when 'kalshi-kyc-linking-visual-testing' then 2
           when 'kalshi-kyc-step-up-visual-testing' then 3
           else 4
         end asc,
         coalesce(skill, 'zzz') asc,
         display_order asc,
         created_at asc,
         id asc`,
    ),
    sql<DbRunRow>(
      `select id, journey_id, skill, skill_run_id, status, summary, platform, theme, environment,
              build_ref, duration_ms, ran_at, agent_session_url, reported_by
       from test_runs
       order by ran_at desc`,
    ),
  ]);

  const runsByJourney = new Map<string, ReturnType<typeof mapRunBrief>[]>();
  let lastTestedAt: string | null = null;

  for (const row of runRows) {
    const run = mapRunBrief(row);
    if (!lastTestedAt) {
      lastTestedAt = run.ranAt;
    }
    const existing = runsByJourney.get(run.journeyId);
    if (existing) {
      existing.push(run);
    } else {
      runsByJourney.set(run.journeyId, [run]);
    }
  }

  let passed = 0;
  let failed = 0;
  let blocked = 0;
  let notRun = 0;

  const journeys: JourneyItem[] = journeyRows.map((row) => {
    const runs = runsByJourney.get(row.id) ?? [];
    const latestRun = runs[0] ?? null;
    const latestStatus: DisplayStatus = latestRun ? latestRun.status : "not_run";

    if (latestStatus === "passed") passed += 1;
    else if (latestStatus === "failed") failed += 1;
    else if (latestStatus === "blocked") blocked += 1;
    else notRun += 1;

    return {
      id: row.id,
      title: row.title,
      feature: row.feature,
      category: row.category,
      groupName: row.group_name,
      skill: row.skill ?? null,
      scenario: row.scenario,
      expected: row.expected,
      promptTemplate: row.prompt_template,
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : new Date(row.created_at).toISOString(),
      latestStatus,
      latestRun,
      recentRuns: runs.slice(0, 5),
      runCount: runs.length,
    };
  });

  const summary: DashboardSummary = {
    total: journeys.length,
    passed,
    failed,
    blocked,
    notRun,
    lastTestedAt,
  };

  const payload: JourneysResponse = {
    journeys,
    summary,
    viewer: {
      name: viewerDisplayName(auth.identity),
      kind: auth.identity.kind,
      simulated: auth.identity.simulated,
    },
  };

  return Response.json(payload, { headers: PRIVATE_NO_STORE });
}

export async function POST(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBodyWithLimit(request, MAX_JOURNEY_BODY_BYTES);
  if (!bodyResult.ok) {
    return Response.json(
      { error: bodyResult.error },
      { status: bodyResult.status, headers: PRIVATE_NO_STORE },
    );
  }

  const validated = validateJourneyInput(bodyResult.data);
  if (!validated.ok) {
    return Response.json(
      { error: validated.error },
      { status: 400, headers: PRIVATE_NO_STORE },
    );
  }

  const j = validated.value;
  const existing = await sql<{ id: string }>("select id from journeys where id = $1", [j.id]);
  if (existing.length > 0) {
    return Response.json(
      { error: `Journey with id '${j.id}' already exists` },
      { status: 409, headers: PRIVATE_NO_STORE },
    );
  }

  const inserted = await sql<DbJourneyRow>(
    `insert into journeys (id, title, feature, category, group_name, skill, scenario, expected, prompt_template)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     returning id, title, feature, category, group_name, skill, display_order, scenario, expected, prompt_template, created_at`,
    [
      j.id,
      j.title,
      j.feature,
      j.category,
      j.groupName,
      j.skill,
      j.scenario,
      j.expected,
      j.promptTemplate,
    ],
  );

  const row = inserted[0];
  const item: JourneyItem = {
    id: row.id,
    title: row.title,
    feature: row.feature,
    category: row.category,
    groupName: row.group_name,
    skill: row.skill ?? null,
    scenario: row.scenario,
    expected: row.expected,
    promptTemplate: row.prompt_template,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
    latestStatus: "not_run",
    latestRun: null,
    recentRuns: [],
    runCount: 0,
  };

  return Response.json({ journey: item }, { status: 201, headers: PRIVATE_NO_STORE });
}
