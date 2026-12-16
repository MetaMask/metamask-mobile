import Matchers from '../../framework/Matchers';
import AppiumMatchers from '../../framework/AppiumMatchers';
import { PlatformDetector } from '../../framework/PlatformLocator';
import { withImplicitWait } from '../../framework/AppiumUtilities';
import {
  parseScreenTtcAccessibilityLabel,
  screenTtcTestId,
} from '../../../app/hooks/performance/screenTtcRegistry';
import type { OnboardingScreenId } from '../../../app/hooks/performance/onboardingPerformanceIds';
import TimerHelper, {
  type PlatformThreshold,
} from '../../framework/TimerHelper';
import type { PerformanceTracker } from '../../reporters/PerformanceTracker';
import type { AppiumElement } from '../../framework/AppiumElement';

/**
 * Keep optional reads short so missing probes never stall seedless OAuth flows.
 * Must be paired with `withImplicitWait(0, …)` in `waitForAppScreenTtc` — otherwise
 * each probe lookup still burns DEFAULT_IMPLICIT_WAIT_MS (~3.5s) before the
 * deadline can fire.
 */
const DEFAULT_OPTIONAL_TIMEOUT_MS = 2_000;
const DEFAULT_REQUIRED_TIMEOUT_MS = 20_000;
const POLL_MS = 250;

/** Generous until TestMu TTC baselines exist. */
export const ONBOARDING_APP_TTC_THRESHOLD: PlatformThreshold = {
  ios: 15_000,
  android: 15_000,
};

const SCREEN_TTC_LABELS: Record<OnboardingScreenId, string> = {
  onboarding_landing: 'Onboarding landing',
  onboarding_sheet: 'Onboarding sheet',
  choose_pw: 'Choose password',
  import_srp: 'Import SRP',
  account_backup: 'Account backup',
  manual_backup_step1: 'Manual backup step 1',
  manual_backup_step2: 'Manual backup step 2',
  optin_metrics: 'MetaMetrics opt-in',
  account_already_exists: 'Account already exists',
  account_not_found: 'Account not found',
  social_rehydrate: 'Social rehydrate',
};

async function readAttribute(el: AppiumElement, name: string): Promise<string> {
  try {
    return (await el.getAttribute(name)) ?? '';
  } catch {
    return '';
  }
}

async function labelFromElement(el: AppiumElement): Promise<string> {
  if (PlatformDetector.isAndroid()) {
    return (
      (await readAttribute(el, 'contentDescription')) ||
      (await readAttribute(el, 'content-desc')) ||
      (await readAttribute(el, 'text')) ||
      ''
    );
  }
  return (
    (await readAttribute(el, 'label')) ||
    (await readAttribute(el, 'name')) ||
    (await readAttribute(el, 'value')) ||
    ''
  );
}

/**
 * Resolve the probe using several strategies — Android resource-ids are often
 * package-qualified (`io.metamask…:id/perf-ttc-…`), and content-desc may be
 * easier to match than resource-id for accessibility Views.
 */
async function findProbeElement(
  screenId: OnboardingScreenId,
): Promise<AppiumElement> {
  const testId = screenTtcTestId(screenId);
  const errors: string[] = [];

  const attempts: (() => Promise<AppiumElement>)[] = [
    () => Matchers.getElementByID(new RegExp(`${testId}$`)),
    () => Matchers.getElementByID(testId),
  ];

  if (PlatformDetector.isAndroid()) {
    attempts.push(() =>
      AppiumMatchers.getElementByAndroidUIAutomator(
        `.descriptionStartsWith("ttc:${screenId}:")`,
      ),
    );
    attempts.push(() =>
      AppiumMatchers.getElementById(testId, { exact: false }),
    );
  } else {
    attempts.push(() =>
      AppiumMatchers.getElementByIOSPredicate(
        `label BEGINSWITH "ttc:${screenId}:" OR name == "${testId}"`,
      ),
    );
  }

  for (const attempt of attempts) {
    try {
      const el = await attempt();
      if (await el.unwrap().isExisting()) {
        return el;
      }
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  throw new Error(
    `TTC probe not found for [${screenId}] (tried ${attempts.length} strategies): ${errors.join(' | ')}`,
  );
}

async function readProbeLabel(screenId: OnboardingScreenId): Promise<string> {
  const el = await findProbeElement(screenId);
  return labelFromElement(el);
}

/**
 * Waits for the in-app TTC probe written by `useScreenPerformance` (same
 * mount→contentReady duration as Sentry Onboarding Screen Time To Content).
 *
 * Probe lookups run with implicit wait 0 so a short `timeoutMs` (e.g. optional
 * 2s) is actually respected — otherwise each missing-element strategy would
 * block for DEFAULT_IMPLICIT_WAIT_MS (~3.5s) before the deadline is checked.
 */
export async function waitForAppScreenTtc(
  screenId: OnboardingScreenId,
  options?: { timeoutMs?: number; minGeneration?: number },
): Promise<number> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_REQUIRED_TIMEOUT_MS;
  const minGeneration = options?.minGeneration ?? 1;
  const deadline = Date.now() + timeoutMs;
  let lastLabel = '';
  let lastError = '';

  return withImplicitWait(0, async () => {
    while (Date.now() < deadline) {
      try {
        lastLabel = await readProbeLabel(screenId);
        const parsed = parseScreenTtcAccessibilityLabel(lastLabel);
        if (
          parsed &&
          parsed.screenId === screenId &&
          parsed.generation >= minGeneration
        ) {
          return parsed.durationMs;
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }

    throw new Error(
      `Timed out waiting for in-app TTC probe for [${screenId}] within ${timeoutMs}ms (last label: "${lastLabel}"; last error: ${lastError})`,
    );
  });
}

/**
 * Reads in-app TTC and registers it on the performance tracker.
 *
 * Defaults to **optional** (soft-fail): missing probes are logged and skipped so
 * seedless OAuth/nav timers still succeed. Pass `required: true` for cold-start
 * landing where TTC is the primary signal.
 */
export async function addAppScreenTtcTimer(options: {
  performanceTracker: PerformanceTracker;
  screenId: OnboardingScreenId;
  platform: 'ios' | 'android';
  threshold?: PlatformThreshold;
  minGeneration?: number;
  timeoutMs?: number;
  required?: boolean;
}): Promise<number | null> {
  const required = options.required === true;
  const timeoutMs =
    options.timeoutMs ??
    (required ? DEFAULT_REQUIRED_TIMEOUT_MS : DEFAULT_OPTIONAL_TIMEOUT_MS);

  try {
    const durationMs = await waitForAppScreenTtc(options.screenId, {
      minGeneration: options.minGeneration,
      timeoutMs,
    });

    const timer = new TimerHelper(
      `${SCREEN_TTC_LABELS[options.screenId]} TTC`,
      options.threshold ?? ONBOARDING_APP_TTC_THRESHOLD,
      options.platform,
    );
    timer.recordDuration(durationMs);
    // Keep TTC as a report step, but do not double-count it in scenario total
    // (nav/flow timers already include wall time overlapping this screen).
    timer.includeInTotal = false;
    options.performanceTracker.addTimer(timer);
    return durationMs;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (required) {
      throw error;
    }
    console.warn(
      `[TTC] Skipping optional probe for [${options.screenId}]: ${message}`,
    );
    return null;
  }
}
