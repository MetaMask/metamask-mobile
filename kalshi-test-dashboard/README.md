# Kalshi Visual Test Dashboard

Hosted Next.js + Postgres dashboard for tracking MetaMask Mobile visual test skills and their QA stories.

## `POST /api/runs` Contract

### Skill-Run Batch Payload (Preferred)

One skill run posts results for every story it covers in a single JSON payload. Each non-skipped story becomes its own row in `test_runs` for its `journeyId`, all sharing `runId` (`skill_run_id`) and `skill`.

```json
{
  "skill": "kalshi-kyc-linking-visual-testing",
  "runId": "<unique id for this skill run>",
  "createdAt": "<ISO timestamp>",
  "stories": [
    {
      "journeyId": "UKYC-LNK-7",
      "status": "passed|failed|blocked|not-run",
      "summary": "...",
      "steps": [],
      "network": [],
      "logs": [],
      "screenshots": []
    },
    {
      "journeyId": "UKYC-LNK-5",
      "status": "...",
      "summary": "..."
    }
  ]
}
```

Rules:
- Stories not included in `stories` are left unchanged.
- A story the skill did not reach should be recorded as `"blocked"` with a reason in `"summary"`, or omitted (or set to `"not-run"`, which leaves it unchanged).
- Optional top-level fields (`platform`, `theme`, `environment`, `buildRef`, `agentSessionUrl`, `reportedBy`) cascade to each story unless overridden on the story itself.
- `network`, `logs`, `errors`, `steps`, and `screenshots` accept both flat arrays and wrapped/summary objects (e.g., `{ totalRequests, failed: [] }`, `{ errorCount, errors: [] }`, `notes` plural, or local relative screenshot paths).

### Single-Journey Payload (Backwards Compatible)

Posting a single object with top-level `journeyId`, `status`, and `summary` (without `stories`) continues to work and inserts one run row for that `journeyId`.

## Local Development

```bash
env -u DATABASE_URL npm run dev
env -u DATABASE_URL npm run build
```
