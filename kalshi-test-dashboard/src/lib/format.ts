export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "—";
  const diffSec = Math.round((Date.now() - time) / 1000);
  if (diffSec < 45) return "just now";
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMo = Math.round(diffDay / 30);
  return `${diffMo}mo ago`;
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const mins = Math.floor(sec / 60);
  const remSec = Math.round(sec % 60);
  return `${mins}m ${remSec}s`;
}

export function isSafeDisplayUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function buildSkillAgentPrompt(skill: string, storyIds: string[]): string {
  const list = storyIds.join(", ");
  return `First read .agents/skills/${skill}/SKILL.md. Run the ${skill} skill on iOS light mode and execute EVERY story and phase listed under it (${list}), including app restart and multi-wallet phases such as Run B — do not skip optional phases. Only mark a story "blocked" if blocked by a real hardware or environment limitation (never skip a story just because it requires a fresh wallet or app restart). Write every summary and step note in plain English for non-technical readers: state what appeared on screen, what was expected, and why it stopped if failed/blocked. Never include internal code symbols, component/controller names, testIDs, globalThis.* globals, or raw API paths in "summary" or "steps" — put all technical diagnostics only in "network[]" and "logs[]". Emit a single JSON results file using the POST /api/runs skill-run contract: {"skill":"${skill}","runId":"<unique-id>","createdAt":"<ISO-8601>","stories":[{"journeyId":"<ID>","status":"passed|failed|blocked|not-run","summary":"...","steps":[],"network":[],"logs":[],"screenshots":[]}]}. Validate the generated run.json with \`python3 -m json.tool <path/to/run.json>\` before posting or handing off, then POST that single file to /api/runs (or paste it into Record / Import Run).`;
}

export function buildSampleSkillRunPayload(
  skill = "kalshi-kyc-linking-visual-testing",
  storyIds: string[] = ["UKYC-LNK-7", "UKYC-LNK-5"],
): string {
  const now = new Date().toISOString();
  const [firstId = "UKYC-LNK-7", secondId = "UKYC-LNK-5"] = storyIds;
  return JSON.stringify(
    {
      skill,
      runId: `${skill}-${now.slice(0, 10)}-01`,
      createdAt: now,
      platform: "ios",
      theme: "light",
      environment: "uat",
      stories: [
        {
          journeyId: firstId,
          status: "passed",
          summary: "Completed story checkpoints with zero unexpected errors.",
          steps: [
            {
              index: 1,
              name: "Reach phone OTP screen and navigate back",
              status: "passed",
              durationMs: 4200,
              note: "Verified unlinked state after leaving without entering code.",
            },
          ],
          network: [
            {
              method: "POST",
              url: "https://uat.kalshi.metamask.io/v1/kyc/start",
              status: 200,
              durationMs: 280,
            },
          ],
          logs: [
            {
              level: "info",
              timestamp: now,
              source: "KalshiKYC",
              message: "Unlinked state verified",
            },
          ],
          screenshots: [],
        },
        ...(secondId && secondId !== firstId
          ? [
              {
                journeyId: secondId,
                status: "blocked",
                summary: "Did not reach step because previous check stopped early.",
                steps: [],
                network: [],
                logs: [],
                screenshots: [],
              },
            ]
          : []),
      ],
    },
    null,
    2,
  );
}

export function buildSampleRunPayload(journeyId = "UKYC-NEW-1"): string {
  return JSON.stringify(
    {
      journeyId,
      status: "passed",
      summary:
        "Completed 3-step Kalshi consent, email/SMS OTP, and Sumsub approved flow; Predictions card transitioned to Identity verified.",
      platform: "ios",
      theme: "light",
      environment: "uat",
      buildRef: "ios-uat-7.44.0 (4218)",
      durationMs: 48200,
      steps: [
        {
          index: 1,
          name: "Open Predictions and tap Get started",
          status: "passed",
          durationMs: 3200,
          note: "Card rendered cleanly in light mode.",
        },
      ],
      network: [
        {
          method: "POST",
          url: "https://uat.kalshi.metamask.io/v1/kyc/start",
          status: 200,
          durationMs: 312,
        },
      ],
      logs: [
        {
          level: "info",
          timestamp: new Date().toISOString(),
          source: "KalshiKYC",
          message: "Sumsub SDK returned reviewAnswer=GREEN",
        },
      ],
    },
    null,
    2,
  );
}
