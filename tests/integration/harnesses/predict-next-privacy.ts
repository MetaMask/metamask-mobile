import {
  addBreadcrumb,
  captureException,
  captureMessage,
  setContext,
  setMeasurement,
  setTag,
  setUser,
  startInactiveSpan,
  startSpan,
  startSpanManual,
  withScope,
} from '@sentry/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import FilesystemStorage from 'redux-persist-filesystem-storage';
import type { STORAGE_TYPE } from 'react-native-keychain';

import { MetaMetricsEvents } from '../../../app/core/Analytics';
// eslint-disable-next-line import-x/no-namespace -- spy on named `trackEvent` and `buildAndTrackEvent` exports
import * as engineAnalytics from '../../../app/core/Engine/utils/analytics';
import SecureKeychain from '../../../app/core/SecureKeychain';
import { DevLogger } from '../../../app/core/SDKConnect/utils/DevLogger';
import { AGREED, METRICS_OPT_IN } from '../../../app/constants/storage';
import StorageWrapper from '../../../app/store/storage-wrapper';
import Logger from '../../../app/util/Logger';
import { analytics } from '../../../app/util/analytics/analytics';
// eslint-disable-next-line import-x/no-namespace -- spy on named `trace` and `endTrace` exports
import * as traceModule from '../../../app/util/trace';
import {
  findCanaries,
  PRIVACY_CANARIES,
  runtimeCanary,
  type PrivacyCanary,
  type PrivacySink,
} from '../../helpers/predict/privacyCanaries';

/**
 * PredictNext privacy recorder. Watches every sink the ticket names while a
 * real PredictNext flow runs, then scans what each sink received for the fake
 * values in `privacyCanaries`.
 *
 * OBSERVED (spied, real implementation still runs):
 * - logs: `Logger.log`, `Logger.error`, `DevLogger.log`.
 * - traces: `trace`, `endTrace`, `setTraceMeasurement`, and the Sentry span
 * calls they make once consent is cached.
 * - crash reports: Sentry `captureException`, `captureMessage`,
 * `addBreadcrumb`, `setUser`, `setTag`, `setContext` and the scope
 * `Logger.error` fills. StorageWrapper reports metrics opt-in, so
 * `Logger.error` reaches `captureException` as it does for an opted-in user.
 * - local storage: AsyncStorage writes, and controller state passed to
 * `recordPersistedState` (what redux-persist would write).
 *
 * RECORDED ONLY (the call stops at the recorder):
 * - local storage: `StorageWrapper` (MMKV, where the order and deposit
 * journals live), backed by a fresh Map seeded with metrics opt-in.
 * - analytics: `analytics.trackEvent`, `trackView`, `identify` and the Engine
 * `trackEvent` / `buildAndTrackEvent` helpers, the paths every UI and
 * controller event takes.
 * - console output, which stays out of the test log.
 * - `FilesystemStorage.setItem`, which is native-backed.
 *
 * NOT A SINK: SecureKeychain. `installSecureKeychainStore` backs it with a Map
 * and registers device-key material written there as a runtime canary, since
 * the keychain is the only place that material may live.
 */

export interface PrivacySinkEntry {
  sink: PrivacySink;
  source: string;
  payload: unknown;
}

export interface PrivacyLeak {
  sink: PrivacySink;
  source: string;
  canary: string;
  form: string;
  path: string;
  excerpt: string;
}

/** A leak the ticket permits: search text in `search_query` on Predict Search events. */
interface PrivacyAllowance {
  canary: string;
  sink: PrivacySink;
  eventName: string;
  path: string;
}

const ALLOWANCES: readonly PrivacyAllowance[] = [
  {
    canary: 'search-text',
    sink: 'analytics',
    eventName: MetaMetricsEvents.PREDICT_SEARCH_INTERACTED.category,
    path: 'args[0].properties.search_query',
  },
];

interface Leaf {
  path: string;
  text: string;
}

const MAX_DEPTH = 12;

const bytesLeaves = (path: string, bytes: Uint8Array): Leaf[] => {
  const buffer = Buffer.from(bytes);
  return [
    { path: `${path}<utf8>`, text: buffer.toString('utf8') },
    { path: `${path}<hex>`, text: buffer.toString('hex') },
    { path: `${path}<base64>`, text: buffer.toString('base64') },
  ];
};

/** Every string a sink payload carries, with the path it sits at. */
const flatten = (
  value: unknown,
  path: string,
  seen: Set<unknown>,
  depth = 0,
): Leaf[] => {
  if (value === null || value === undefined) {
    return [];
  }
  if (typeof value === 'string') {
    return [{ path, text: value }];
  }
  if (
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'boolean'
  ) {
    return [{ path, text: String(value) }];
  }
  if (typeof value !== 'object' || depth > MAX_DEPTH || seen.has(value)) {
    return [];
  }
  seen.add(value);
  if (value instanceof Uint8Array) {
    return bytesLeaves(path, value);
  }
  if (value instanceof ArrayBuffer) {
    return bytesLeaves(path, new Uint8Array(value));
  }
  if (value instanceof Date) {
    return [{ path, text: value.toISOString() }];
  }
  if (value instanceof Map) {
    return [...value.entries()].flatMap(([key, entry], index) => [
      ...flatten(key, `${path}<key ${index}>`, seen, depth + 1),
      ...flatten(entry, `${path}<value ${index}>`, seen, depth + 1),
    ]);
  }
  if (value instanceof Set) {
    return [...value].flatMap((entry, index) =>
      flatten(entry, `${path}[${index}]`, seen, depth + 1),
    );
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) =>
      flatten(entry, `${path}[${index}]`, seen, depth + 1),
    );
  }
  const leaves: Leaf[] = [];
  if (value instanceof Error) {
    leaves.push({ path: `${path}.message`, text: value.message });
    leaves.push(...flatten(value.cause, `${path}.cause`, seen, depth + 1));
  }
  Object.entries(value).forEach(([key, entry]) => {
    leaves.push({ path: `${path}{${key}}`, text: key });
    leaves.push(...flatten(entry, `${path}.${key}`, seen, depth + 1));
  });
  return leaves;
};

const eventNameOf = (payload: unknown): string | undefined => {
  const [event] = Array.isArray(payload) ? payload : [];
  return typeof event === 'object' && event !== null && 'name' in event
    ? String((event as { name: unknown }).name)
    : undefined;
};

export const formatPrivacyLeaks = (leaks: readonly PrivacyLeak[]): string =>
  [
    `${leaks.length} fake value(s) reached a sink:`,
    ...leaks.map(
      (leak) =>
        `- ${leak.sink} (${leak.source}) received ${leak.canary} [${leak.form}] at ${leak.path}: …${leak.excerpt}…`,
    ),
  ].join('\n');

export interface PredictPrivacyRecorder {
  entries: () => readonly PrivacySinkEntry[];
  entriesFor: (sink: PrivacySink) => readonly PrivacySinkEntry[];
  /** Records controller state as redux-persist would write it. */
  recordPersistedState: (source: string, state: unknown) => void;
  /** Watches for a value only known at run time. */
  addCanary: (canary: PrivacyCanary) => void;
  canaries: () => readonly PrivacyCanary[];
  /** Lets async logging (`Logger` awaits the opt-in read) reach Sentry. */
  settle: () => Promise<void>;
  leaks: () => PrivacyLeak[];
  /** Restores `spy` on `stop`. */
  track: (spy: jest.SpyInstance) => void;
  /**
   * Restores only what the recorder changed. Do not pair the recorder with
   * `jest.restoreAllMocks()`: on Jest 29 it also wipes the global MMKV mock
   * behind StorageWrapper, which silences the opt-in crash path.
   */
  stop: () => void;
}

type AnyFunction = (...args: never[]) => unknown;

const SENTRY_CRASH_CALLS = {
  captureException,
  captureMessage,
  addBreadcrumb,
  setUser,
  setTag,
  setContext,
};

const SENTRY_TRACE_CALLS = {
  startSpan,
  startSpanManual,
  startInactiveSpan,
  setMeasurement,
};

/**
 * Starts recording every sink. Call `stop` in `afterEach`; it restores every
 * spy and the Sentry scope behaviour it changed.
 */
export const startPredictPrivacyRecorder =
  async (): Promise<PredictPrivacyRecorder> => {
    traceModule.updateCachedConsent(true);

    const entries: PrivacySinkEntry[] = [];
    const canaries: PrivacyCanary[] = [...PRIVACY_CANARIES];
    const spies: jest.SpyInstance[] = [];
    // Already mocked by the global Jest setup: read their calls from here on
    // rather than wrapping a mock in itself.
    const mockedSources: {
      mock: jest.Mock;
      sink: PrivacySink;
      source: string;
      from: number;
    }[] = [];
    const record =
      (sink: PrivacySink, source: string) =>
      (...args: unknown[]): void => {
        entries.push({ sink, source, payload: args });
      };

    const observe = <Target extends object>(
      target: Target,
      method: keyof Target & string,
      sink: PrivacySink,
      source: string,
    ) => {
      const original = target[method] as unknown as AnyFunction;
      if (jest.isMockFunction(original)) {
        mockedSources.push({
          mock: original,
          sink,
          source,
          from: original.mock.calls.length,
        });
        return;
      }
      const spy = jest.spyOn(target, method as never).mockImplementation(((
        ...args: never[]
      ) => {
        record(sink, source)(...args);
        return original.apply(target, args);
      }) as never);
      spies.push(spy);
    };

    const replace = <Target extends object>(
      target: Target,
      method: keyof Target & string,
      sink: PrivacySink,
      source: string,
      result?: unknown,
    ) => {
      const spy = jest.spyOn(target, method as never).mockImplementation(((
        ...args: unknown[]
      ) => {
        record(sink, source)(...args);
        return result;
      }) as never);
      spies.push(spy);
    };

    replace(analytics, 'trackEvent', 'analytics', 'analytics.trackEvent');
    replace(analytics, 'trackView', 'analytics', 'analytics.trackView');
    replace(analytics, 'identify', 'analytics', 'analytics.identify');
    replace(engineAnalytics, 'trackEvent', 'analytics', 'Engine trackEvent');
    replace(
      engineAnalytics,
      'buildAndTrackEvent',
      'analytics',
      'Engine buildAndTrackEvent',
    );

    observe(Logger, 'log', 'logs', 'Logger.log');
    observe(Logger, 'error', 'logs', 'Logger.error');
    observe(DevLogger, 'log', 'logs', 'DevLogger.log');
    (['log', 'info', 'warn', 'error', 'debug'] as const).forEach((method) =>
      replace(console, method, 'logs', `console.${method}`),
    );

    observe(traceModule, 'trace', 'traces', 'trace');
    observe(traceModule, 'endTrace', 'traces', 'endTrace');
    observe(
      traceModule,
      'setTraceMeasurement',
      'traces',
      'setTraceMeasurement',
    );

    // A fresh MMKV for each test: the global afterEach `restoreAllMocks`
    // strips the shared MMKV mock, which would hide the opt-in from Logger.
    const mmkv = new Map<string, string>([[METRICS_OPT_IN, AGREED]]);
    spies.push(
      jest
        .spyOn(StorageWrapper, 'getItem')
        .mockImplementation(async (key) => mmkv.get(key) ?? null),
      jest
        .spyOn(StorageWrapper, 'getItemSync')
        .mockImplementation((key) => mmkv.get(key) ?? null),
      jest
        .spyOn(StorageWrapper, 'setItem')
        .mockImplementation(async (key, value) => {
          record('local-storage', 'StorageWrapper.setItem')(key, value);
          mmkv.set(key, value);
        }),
      jest
        .spyOn(StorageWrapper, 'removeItem')
        .mockImplementation(async (key) => {
          mmkv.delete(key);
        }),
    );
    (['setItem', 'mergeItem', 'multiSet', 'multiMerge'] as const).forEach(
      (method) =>
        observe(
          AsyncStorage,
          method,
          'local-storage',
          `AsyncStorage.${method}`,
        ),
    );
    replace(
      FilesystemStorage,
      'setItem',
      'local-storage',
      'FilesystemStorage',
      Promise.resolve(true),
    );

    (
      Object.keys(SENTRY_CRASH_CALLS) as (keyof typeof SENTRY_CRASH_CALLS)[]
    ).forEach((name) =>
      observe(SENTRY_CRASH_CALLS, name, 'crash-reports', `Sentry.${name}`),
    );
    (
      Object.keys(SENTRY_TRACE_CALLS) as (keyof typeof SENTRY_TRACE_CALLS)[]
    ).forEach((name) =>
      observe(SENTRY_TRACE_CALLS, name, 'traces', `Sentry.${name}`),
    );
    const scopeRecorder = {
      setTag: record('crash-reports', 'Sentry scope.setTag'),
      setTags: record('crash-reports', 'Sentry scope.setTags'),
      setExtra: record('crash-reports', 'Sentry scope.setExtra'),
      setExtras: record('crash-reports', 'Sentry scope.setExtras'),
      setContext: record('crash-reports', 'Sentry scope.setContext'),
      setUser: record('crash-reports', 'Sentry scope.setUser'),
      setFingerprint: record('crash-reports', 'Sentry scope.setFingerprint'),
      setLevel: () => undefined,
    };
    jest
      .mocked(withScope)
      .mockImplementation(((
        callback: (scope: typeof scopeRecorder) => unknown,
      ) => callback(scopeRecorder)) as never);

    const mockedEntries = (): PrivacySinkEntry[] =>
      mockedSources.flatMap(({ mock, sink, source, from }) =>
        mock.mock.calls
          .slice(from)
          .map((args) => ({ sink, source, payload: args })),
      );

    const allEntries = () => [...entries, ...mockedEntries()];

    const isAllowed = (entry: PrivacySinkEntry, canary: string, path: string) =>
      ALLOWANCES.some(
        (allowance) =>
          allowance.canary === canary &&
          allowance.sink === entry.sink &&
          allowance.path === path &&
          eventNameOf(entry.payload) === allowance.eventName,
      );

    return {
      entries: allEntries,
      entriesFor: (sink) => allEntries().filter((entry) => entry.sink === sink),
      recordPersistedState: (source, state) =>
        record('local-storage', source)(state),
      addCanary: (canary) => {
        canaries.push(canary);
      },
      canaries: () => canaries,
      settle: async () => {
        for (let turn = 0; turn < 5; turn++) {
          await new Promise((resolve) => setImmediate(resolve));
        }
      },
      leaks: () => {
        const leaks: PrivacyLeak[] = [];
        // One report per call and form, and one per repeated identical call.
        const reported = new Set<string>();
        allEntries().forEach((entry) => {
          const scoped = canaries.filter((canary) =>
            canary.sinks.includes(entry.sink),
          );
          const seen = new Set<string>();
          flatten(entry.payload, 'args', new Set()).forEach((leaf) => {
            findCanaries(leaf.text, scoped).forEach((match) => {
              const key = `${match.canary}:${match.form}`;
              const repeat = `${entry.sink}:${entry.source}:${key}:${leaf.path}`;
              if (
                seen.has(key) ||
                reported.has(repeat) ||
                isAllowed(entry, match.canary, leaf.path)
              ) {
                return;
              }
              seen.add(key);
              reported.add(repeat);
              leaks.push({
                sink: entry.sink,
                source: entry.source,
                canary: match.canary,
                form: match.form,
                path: leaf.path,
                excerpt: match.excerpt,
              });
            });
          });
        });
        return leaks;
      },
      track: (spy) => {
        spies.push(spy);
      },
      stop: () => {
        spies.splice(0).forEach((spy) => spy.mockRestore());
        jest.mocked(withScope).mockImplementation(() => undefined);
        traceModule.updateCachedConsent(false);
      },
    };
  };

/**
 * The canaries a value carries. A flow asserts this on what it sent or
 * returned, to prove a fake value entered it before claiming no sink saw it.
 */
export const canariesIn = (
  value: unknown,
  canaries: readonly PrivacyCanary[] = PRIVACY_CANARIES,
): string[] => [
  ...new Set(
    flatten(value, 'value', new Set()).flatMap((leaf) =>
      findCanaries(leaf.text, canaries).map((match) => match.canary),
    ),
  ),
];

/** Fails with every leak, by sink, canary and form. */
export const expectNoPrivacyLeaks = async (
  recorder: PredictPrivacyRecorder,
): Promise<void> => {
  await recorder.settle();
  const leaks = recorder.leaks();
  if (leaks.length > 0) {
    throw new Error(formatPrivacyLeaks(leaks));
  }
};

/**
 * Backs SecureKeychain with a Map. Device-key material written to it becomes
 * a runtime canary, so the check fails if that material appears anywhere
 * except the keychain.
 */
export const installSecureKeychainStore = (
  recorder: PredictPrivacyRecorder,
): Map<string, string> => {
  const items = new Map<string, string>();
  recorder.track(
    jest
      .spyOn(SecureKeychain, 'getSecureItem')
      .mockImplementation(async (scope) => {
        const value = items.get(scope.service ?? '');
        return value ? { key: 'device-key', value } : null;
      }),
  );
  recorder.track(
    jest
      .spyOn(SecureKeychain, 'setSecureItem')
      .mockImplementation(async (_key, value, scope) => {
        items.set(scope.service ?? '', value);
        if (scope.service?.includes('.device-key.')) {
          const { secretKey } = JSON.parse(value) as { secretKey?: string };
          if (secretKey) {
            recorder.addCanary(
              runtimeCanary('device-key', 'secret', secretKey),
            );
          }
        }
        return {
          service: scope.service ?? '',
          storage: 'KeystoreAESGCM_NoAuth' as STORAGE_TYPE,
        };
      }),
  );
  recorder.track(
    jest
      .spyOn(SecureKeychain, 'clearSecureScope')
      .mockImplementation(async (scope) => {
        items.delete(scope.service ?? '');
        return true;
      }),
  );
  return items;
};
