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
        {
          index: 2,
          name: "Complete 3-step identity, partners, and Kalshi terms",
          status: "passed",
          durationMs: 9100,
          note: "All consent checkboxes enabled Agree and continue.",
        },
        {
          index: 3,
          name: "Enter 6-digit email verification code",
          status: "passed",
          durationMs: 7400,
        },
        {
          index: 4,
          name: "Verify phone number via SMS code",
          status: "passed",
          durationMs: 11200,
        },
        {
          index: 5,
          name: "Submit Sumsub approved test trigger and verify final state",
          status: "passed",
          durationMs: 17300,
          note: "Identity verified card and Add funds CTA verified.",
        },
      ],
      network: [
        {
          method: "POST",
          url: "https://uat.kalshi.metamask.io/v1/kyc/start",
          status: 200,
          durationMs: 312,
          responseBody: "{\"sessionId\":\"kyc_uat_8831\",\"status\":\"started\"}",
        },
        {
          method: "POST",
          url: "https://uat.kalshi.metamask.io/v1/kyc/email-otp/verify",
          status: 200,
          durationMs: 245,
        },
        {
          method: "GET",
          url: "https://uat.kalshi.metamask.io/v1/kyc/status",
          status: 200,
          durationMs: 184,
          responseBody: "{\"status\":\"approved\",\"canFund\":true}",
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
