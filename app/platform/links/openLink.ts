import { Linking } from 'react-native';
import { CommonActions } from '@react-navigation/native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import Routes from '../../constants/navigation/Routes';
import NavigationService from '../../core/NavigationService';
import Logger from '../../util/Logger';
import type {
  OpenLinkMode,
  OpenLinkOptions,
  OpenLinkResult,
  OpenLinkSurface,
} from './types';
import { validateLink } from './validateLink';

type Rejection = Extract<OpenLinkResult, { status: 'rejected' }>;

interface Operation {
  mode: OpenLinkMode;
  urlDomain: string;
  logContext?: string;
  onOpen?: OpenLinkOptions['onOpen'];
  attempted: boolean;
  recorded?: Error;
}

const FEATURE = 'open-link';

let isSheetInFlight = false;

const createError = (step: string): Error => new Error(`${FEATURE}: ${step}`);

const fail = (step: string): OpenLinkResult => ({
  status: 'failed',
  error: createError(step),
});

const opened = (mode: OpenLinkSurface): OpenLinkResult => ({
  status: 'opened',
  mode,
});

const record = (operation: Operation, step: string): void => {
  operation.recorded ??= createError(step);
};

const callSafely = (
  operation: Operation,
  step: string,
  callback: () => void,
): void => {
  try {
    callback();
  } catch {
    record(operation, step);
  }
};

const reportAttempt = (
  operation: Operation,
  surface: OpenLinkSurface,
): void => {
  if (operation.attempted) {
    return;
  }
  operation.attempted = true;
  const { onOpen, urlDomain } = operation;
  if (!onOpen) {
    return;
  }
  callSafely(operation, 'onOpen callback threw', () =>
    onOpen({ mode: surface, urlDomain }),
  );
};

const getFallback = (options: OpenLinkOptions): 'system' | 'none' | 'webview' =>
  options.fallback ?? 'webview';

const openSystem = async (
  url: string,
  operation: Operation,
): Promise<OpenLinkResult> => {
  reportAttempt(operation, 'system');
  try {
    await Linking.openURL(url);
    return opened('system');
  } catch {
    return fail('system open failed');
  }
};

const openWebview = (
  url: string,
  title: string | undefined,
  operation: Operation,
): OpenLinkResult => {
  // getCurrentRoute is the only NavigationService accessor that neither throws
  // nor logs before the container is mounted.
  if (!NavigationService.getCurrentRoute()) {
    return fail('navigation not ready');
  }
  reportAttempt(operation, 'webview');
  try {
    // dispatch is not deferred by NavigationService, unlike navigate, so it is
    // issued in the same frame as the readiness check above.
    NavigationService.navigation.dispatch(
      CommonActions.navigate(Routes.WEBVIEW.MAIN, {
        screen: Routes.WEBVIEW.SIMPLE,
        params: { url, title },
      }),
    );
    return opened('webview');
  } catch {
    return fail('webview dispatch failed');
  }
};

const applyFallback = (
  url: string,
  options: OpenLinkOptions,
  operation: Operation,
): Promise<OpenLinkResult> | OpenLinkResult => {
  const fallback = getFallback(options);
  if (fallback === 'system') {
    return openSystem(url, operation);
  }
  if (fallback === 'webview') {
    return openWebview(url, options.title, operation);
  }
  return fail('sheet unavailable');
};

const openSheet = async (
  url: string,
  options: OpenLinkOptions,
  operation: Operation,
  onDismissed?: () => void,
): Promise<OpenLinkResult> => {
  let isAvailable = false;
  try {
    isAvailable = await InAppBrowser.isAvailable();
  } catch {
    record(operation, 'sheet availability check failed');
  }
  if (!isAvailable) {
    return applyFallback(url, options, operation);
  }

  reportAttempt(operation, 'sheet');
  try {
    // cancel and dismiss both resolve normally.
    await InAppBrowser.open(url);
  } catch {
    record(operation, 'sheet open failed');
    return applyFallback(url, options, operation);
  }
  if (onDismissed) {
    callSafely(operation, 'closeSheet callback threw', onDismissed);
  }
  return opened('sheet');
};

const logRejection = (
  reason: Rejection['reason'],
  logContext: string | undefined,
): Rejection => {
  Logger.log(`${FEATURE}: rejected`, { reason, logContext });
  return { status: 'rejected', reason };
};

const finish = (
  operation: Operation,
  result: OpenLinkResult,
): OpenLinkResult => {
  const error = result.status === 'failed' ? result.error : operation.recorded;
  if (error) {
    Logger.error(error, {
      tags: { feature: FEATURE, mode: operation.mode },
      context: {
        name: 'open_link',
        data: {
          logContext: operation.logContext,
          urlDomain: operation.urlDomain,
        },
      },
    });
  }
  return result;
};

export const rejectInFlight = (logContext?: string): Rejection =>
  logRejection('in-flight', logContext);

/**
 * Shared implementation. `onSheetDismissed` is only supplied by the hook.
 * @internal
 */
export async function runOpenLink(
  url: string,
  options: OpenLinkOptions,
  onSheetDismissed?: () => void,
): Promise<OpenLinkResult> {
  const { mode, logContext, onOpen } = options;
  try {
    const validation = validateLink(url, mode);
    if (!validation.valid) {
      return logRejection(validation.reason, logContext);
    }
    const operation: Operation = {
      mode,
      urlDomain: validation.urlDomain,
      logContext,
      onOpen,
      attempted: false,
    };

    if (mode === 'system') {
      return finish(operation, await openSystem(url, operation));
    }

    if (isSheetInFlight) {
      return rejectInFlight(logContext);
    }
    isSheetInFlight = true;
    try {
      return finish(
        operation,
        await openSheet(url, options, operation, onSheetDismissed),
      );
    } finally {
      isSheetInFlight = false;
    }
  } catch {
    const error = createError('unexpected failure');
    Logger.error(error, {
      tags: { feature: FEATURE, mode },
      context: { name: 'open_link', data: { logContext } },
    });
    return { status: 'failed', error };
  }
}

/**
 * Opens a link in the OS (`system`) or a native browser sheet (`sheet`).
 * Always resolves; see the README for the contract.
 */
export async function openLink(
  url: string,
  options: OpenLinkOptions,
): Promise<OpenLinkResult> {
  return runOpenLink(url, options);
}
