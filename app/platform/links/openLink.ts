import { Linking } from 'react-native';
import { CommonActions } from '@react-navigation/native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import Routes from '../../constants/navigation/Routes';
import NavigationService from '../../core/NavigationService';
import Logger from '../../util/Logger';
import type {
  OpenLinkOptions,
  OpenLinkResult,
  OpenLinkResultFailed,
  OpenLinkResultRejected,
  OpenLinkSheetOptions,
  OpenLinkSurface,
} from './types';
import { validateLink } from './validateLink';

interface OpenLinkOperation {
  url: string;
  urlDomain: string;
  options: OpenLinkOptions;
  onOpen: OpenLinkOptions['onOpen'];
  error?: Error;
}

const FEATURE = 'open-link';

let isSheetInFlight = false;

function createError(step: string): Error {
  return new Error(`${FEATURE}: ${step}`);
}

function logRejection(
  reason: OpenLinkResultRejected['reason'],
  logContext: string | undefined,
): OpenLinkResultRejected {
  Logger.log(`${FEATURE}: rejected`, { reason, logContext });
  return { status: 'rejected', reason };
}

function logFailure(
  error: Error,
  { mode, logContext }: OpenLinkOptions,
  urlDomain: string | undefined,
): void {
  try {
    Logger.error(error, {
      tags: { feature: FEATURE, mode },
      context: { name: 'open_link', data: { logContext, urlDomain } },
    });
  } catch {
    // Logging must not change the result or trigger a second log.
  }
}

function complete(
  operation: OpenLinkOperation,
  result: OpenLinkResult,
): OpenLinkResult {
  if (operation.error) {
    logFailure(operation.error, operation.options, operation.urlDomain);
  }
  return result;
}

function fail(
  operation: OpenLinkOperation,
  step: string,
): OpenLinkResultFailed {
  const error = createError(step);
  operation.error = error;
  return { status: 'failed', error };
}

function reportAttempt(
  operation: OpenLinkOperation,
  mode: OpenLinkSurface,
): void {
  const callback = operation.onOpen;
  operation.onOpen = undefined;
  try {
    callback?.({ mode, urlDomain: operation.urlDomain });
  } catch {
    operation.error ??= createError('onOpen callback threw');
  }
}

async function openSystem(
  operation: OpenLinkOperation,
): Promise<OpenLinkResult> {
  reportAttempt(operation, 'system');
  try {
    await Linking.openURL(operation.url);
    return { status: 'opened', mode: 'system' };
  } catch {
    return fail(operation, 'system open failed');
  }
}

function openWebview(
  operation: OpenLinkOperation,
  title?: string,
): OpenLinkResult {
  if (!NavigationService.getCurrentRoute()) {
    return fail(operation, 'navigation not ready');
  }

  reportAttempt(operation, 'webview');
  try {
    // Unlike navigate, dispatch runs in the same frame as the readiness check.
    NavigationService.navigation.dispatch(
      CommonActions.navigate(Routes.WEBVIEW.MAIN, {
        screen: Routes.WEBVIEW.SIMPLE,
        params: { url: operation.url, title },
      }),
    );
    return { status: 'opened', mode: 'webview' };
  } catch {
    return fail(operation, 'webview dispatch failed');
  }
}

async function openFallback(
  operation: OpenLinkOperation,
  options: OpenLinkSheetOptions,
): Promise<OpenLinkResult> {
  switch (options.fallback) {
    case 'none':
      return fail(operation, 'sheet unavailable');
    case 'system':
      return openSystem(operation);
    default:
      return openWebview(operation, options.title);
  }
}

async function tryNativeSheet(operation: OpenLinkOperation): Promise<boolean> {
  let step = 'sheet availability check failed';
  try {
    if (!(await InAppBrowser.isAvailable())) {
      return false;
    }
    reportAttempt(operation, 'sheet');
    step = 'sheet open failed';
    await InAppBrowser.open(operation.url);
    return true; // Cancel and dismiss both resolve normally.
  } catch {
    operation.error ??= createError(step);
    return false;
  }
}

function reportSheetDismissal(
  operation: OpenLinkOperation,
  onSheetDismissed: (() => void) | undefined,
): void {
  try {
    onSheetDismissed?.();
  } catch {
    operation.error ??= createError('closeSheet callback threw');
  }
}

async function openSheet(
  operation: OpenLinkOperation,
  options: OpenLinkSheetOptions,
  onSheetDismissed: (() => void) | undefined,
): Promise<OpenLinkResult> {
  if (isSheetInFlight) {
    return logRejection('in-flight', options.logContext);
  }

  isSheetInFlight = true;
  try {
    if (await tryNativeSheet(operation)) {
      reportSheetDismissal(operation, onSheetDismissed);
      return complete(operation, { status: 'opened', mode: 'sheet' });
    }

    const result = await openFallback(operation, options);
    return complete(operation, result);
  } finally {
    isSheetInFlight = false;
  }
}

/**
 * Rejects a repeat call from the same hook.
 * @internal
 */
export const rejectInFlight = (logContext?: string): OpenLinkResultRejected =>
  logRejection('in-flight', logContext);

/**
 * Shared implementation. Only the hook supplies `onSheetDismissed`.
 * @internal
 */
export async function runOpenLink(
  url: string,
  options: OpenLinkOptions,
  onSheetDismissed?: () => void,
): Promise<OpenLinkResult> {
  let urlDomain: string | undefined;
  try {
    const validation = validateLink(url, options.mode);
    if (!validation.valid) {
      return logRejection(validation.reason, options.logContext);
    }

    urlDomain = validation.urlDomain;
    const operation = { url, urlDomain, options, onOpen: options.onOpen };
    if (options.mode === 'sheet') {
      return await openSheet(operation, options, onSheetDismissed);
    }

    const result = await openSystem(operation);
    return complete(operation, result);
  } catch {
    const error = createError('unexpected failure');
    logFailure(error, options, urlDomain);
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
