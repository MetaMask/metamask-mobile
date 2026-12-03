import StorageWrapper from '../../store/storage-wrapper';
import { OAUTH_IN_PROGRESS } from '../../constants/storage';

export const OAUTH_RESUME_OUTCOME = {
  SUCCESS: 'success',
  DISMISSED: 'dismissed',
  FAILED: 'failed',
  PROCESS_RESTARTED: 'process_restarted',
  ABANDONED: 'abandoned',
} as const;

export type OAuthResumeOutcome =
  (typeof OAUTH_RESUME_OUTCOME)[keyof typeof OAUTH_RESUME_OUTCOME];

export interface OAuthBackgroundAnalyticsProperties {
  had_background_during_oauth: boolean;
  background_count: number;
  time_in_background_ms: number;
  resume_outcome?: OAuthResumeOutcome;
}

interface PersistedOAuthInProgress {
  authConnection: string;
  startedAt: number;
}

interface OAuthLifecycleState {
  inProgress: boolean;
  authConnection?: string;
  startedAt?: number;
  backgroundCount: number;
  totalBackgroundMs: number;
  lastBackgroundedAt?: number;
  resumeOutcome?: OAuthResumeOutcome;
  usedBrowserFallback: boolean;
}

const createDefaultState = (): OAuthLifecycleState => ({
  inProgress: false,
  backgroundCount: 0,
  totalBackgroundMs: 0,
  usedBrowserFallback: false,
});

let lifecycleState: OAuthLifecycleState = createDefaultState();

export function getOAuthBackgroundAnalyticsProperties(
  resumeOutcome?: OAuthResumeOutcome,
): OAuthBackgroundAnalyticsProperties {
  const outcome = resumeOutcome ?? lifecycleState.resumeOutcome;
  return {
    had_background_during_oauth: lifecycleState.backgroundCount > 0,
    background_count: lifecycleState.backgroundCount,
    time_in_background_ms: lifecycleState.totalBackgroundMs,
    ...(outcome && {
      resume_outcome: outcome,
    }),
  };
}

/**
 * Whether this attempt retried in the system browser after the native sign-in
 * failed (Android Google One Tap). Kept apart from
 * {@link getOAuthBackgroundAnalyticsProperties}, which feeds events where a
 * fallback is not meaningful; spread it onto the terminal events of an attempt.
 */
export function getOAuthBrowserFallbackAnalyticsProperties(): {
  used_browser_fallback: boolean;
} {
  return { used_browser_fallback: lifecycleState.usedBrowserFallback };
}

/**
 * Records that the current attempt retried in the system browser. Ignored when
 * no attempt is tracked, so a stale value cannot leak into the next one.
 */
export function recordOAuthBrowserFallback(): void {
  if (!lifecycleState.inProgress) {
    return;
  }
  lifecycleState.usedBrowserFallback = true;
}

export function isOAuthLifecycleInProgress(): boolean {
  return lifecycleState.inProgress;
}

export function getOAuthLifecycleAuthConnection(): string | undefined {
  return lifecycleState.authConnection;
}

export async function startOAuthLifecycleTracking(
  authConnection: string,
): Promise<void> {
  const startedAt = Date.now();
  lifecycleState = {
    inProgress: true,
    authConnection,
    startedAt,
    backgroundCount: 0,
    totalBackgroundMs: 0,
    usedBrowserFallback: false,
  };

  const persisted: PersistedOAuthInProgress = {
    authConnection,
    startedAt,
  };
  await StorageWrapper.setItem(OAUTH_IN_PROGRESS, JSON.stringify(persisted));
}

export function recordOAuthBackgrounded(): boolean {
  if (
    !lifecycleState.inProgress ||
    lifecycleState.lastBackgroundedAt !== undefined
  ) {
    return false;
  }
  lifecycleState.lastBackgroundedAt = Date.now();
  return true;
}

export function recordOAuthResumed(): void {
  if (
    !lifecycleState.inProgress ||
    lifecycleState.lastBackgroundedAt === undefined
  ) {
    return;
  }

  lifecycleState.backgroundCount += 1;
  lifecycleState.totalBackgroundMs +=
    Date.now() - lifecycleState.lastBackgroundedAt;
  lifecycleState.lastBackgroundedAt = undefined;
}

export async function finalizeOAuthLifecycle(
  outcome: OAuthResumeOutcome,
): Promise<OAuthBackgroundAnalyticsProperties> {
  if (lifecycleState.lastBackgroundedAt !== undefined) {
    recordOAuthResumed();
  }

  lifecycleState.resumeOutcome = outcome;
  const properties = getOAuthBackgroundAnalyticsProperties();
  const usedBrowserFallback =
    outcome === OAUTH_RESUME_OUTCOME.ABANDONED
      ? lifecycleState.usedBrowserFallback
      : false;
  lifecycleState = createDefaultState();
  lifecycleState.usedBrowserFallback = usedBrowserFallback;
  await StorageWrapper.removeItem(OAUTH_IN_PROGRESS);
  return properties;
}

export async function detectOAuthProcessRestart(): Promise<{
  detected: boolean;
  authConnection?: string;
  analyticsProperties?: OAuthBackgroundAnalyticsProperties;
}> {
  const raw = await StorageWrapper.getItem(OAUTH_IN_PROGRESS);
  if (!raw) {
    return { detected: false };
  }

  if (lifecycleState.inProgress) {
    return { detected: false };
  }

  let parsed: PersistedOAuthInProgress;
  try {
    parsed = JSON.parse(raw) as PersistedOAuthInProgress;
  } catch {
    await StorageWrapper.removeItem(OAUTH_IN_PROGRESS);
    return { detected: false };
  }

  await StorageWrapper.removeItem(OAUTH_IN_PROGRESS);

  // Persisted OAUTH_IN_PROGRESS after JS memory wipe means the process died
  // after leaving the foreground (Android kill). Treat that as a background.
  const analyticsProperties: OAuthBackgroundAnalyticsProperties = {
    had_background_during_oauth: true,
    background_count: 1,
    time_in_background_ms: 0,
    resume_outcome: OAUTH_RESUME_OUTCOME.PROCESS_RESTARTED,
  };

  return {
    detected: true,
    authConnection: parsed.authConnection,
    analyticsProperties,
  };
}

export function resetOAuthLifecycleTrackingForTests(): void {
  lifecycleState = createDefaultState();
}
