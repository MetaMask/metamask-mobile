import { Linking } from 'react-native';
import { CommonActions } from '@react-navigation/native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import Routes from '../../constants/navigation/Routes';
import NavigationService from '../../core/NavigationService';
import Logger from '../../util/Logger';
import type { OpenLinkOptions, OpenLinkResult, OpenLinkSurface } from './types';
import { validateLink } from './validateLink';

type Rejection = Extract<OpenLinkResult, { status: 'rejected' }>;

const FEATURE = 'open-link';

let isSheetInFlight = false;

const createError = (step: string): Error => new Error(`${FEATURE}: ${step}`);

const logRejection = (
  reason: Rejection['reason'],
  logContext: string | undefined,
): Rejection => {
  Logger.log(`${FEATURE}: rejected`, { reason, logContext });
  return { status: 'rejected', reason };
};

/**
 * Shared implementation. Only the hook supplies `onSheetDismissed`.
 * @internal
 */
export async function runOpenLink(
  url: string,
  options: OpenLinkOptions,
  onSheetDismissed?: () => void,
): Promise<OpenLinkResult> {
  const { mode, logContext } = options;
  let { onOpen } = options;
  let urlDomain: string | undefined;
  let error: Error | undefined;
  let ownsSheetGuard = false;
  let failureStep = 'unexpected failure';

  const reportAttempt = (surface: OpenLinkSurface, hostname: string): void => {
    const callback = onOpen;
    onOpen = undefined;
    try {
      callback?.({ mode: surface, urlDomain: hostname });
    } catch {
      error ??= createError('onOpen callback threw');
    }
  };

  const trySheet = async (hostname: string): Promise<boolean> => {
    let step = 'sheet availability check failed';
    try {
      if (!(await InAppBrowser.isAvailable())) {
        return false;
      }
      reportAttempt('sheet', hostname);
      step = 'sheet open failed';
      await InAppBrowser.open(url);
      return true; // Cancel and dismiss both resolve normally.
    } catch {
      error ??= createError(step);
      return false;
    }
  };

  try {
    const validation = validateLink(url, mode);
    if (!validation.valid) {
      return logRejection(validation.reason, logContext);
    }
    urlDomain = validation.urlDomain;

    if (mode === 'sheet') {
      if (isSheetInFlight) {
        return logRejection('in-flight', logContext);
      }
      isSheetInFlight = true;
      ownsSheetGuard = true;

      if (await trySheet(urlDomain)) {
        try {
          onSheetDismissed?.();
        } catch {
          error ??= createError('closeSheet callback threw');
        }
        return { status: 'opened', mode: 'sheet' };
      }

      const fallback = options.fallback ?? 'webview';
      if (fallback === 'none') {
        error = createError('sheet unavailable');
        return { status: 'failed', error };
      }
      if (fallback === 'webview') {
        if (!NavigationService.getCurrentRoute()) {
          error = createError('navigation not ready');
          return { status: 'failed', error };
        }
        reportAttempt('webview', urlDomain);
        failureStep = 'webview dispatch failed';
        // Unlike navigate, dispatch runs in the same frame as the readiness check.
        NavigationService.navigation.dispatch(
          CommonActions.navigate(Routes.WEBVIEW.MAIN, {
            screen: Routes.WEBVIEW.SIMPLE,
            params: { url, title: options.title },
          }),
        );
        return { status: 'opened', mode: 'webview' };
      }
    }

    reportAttempt('system', urlDomain);
    failureStep = 'system open failed';
    await Linking.openURL(url);
    return { status: 'opened', mode: 'system' };
  } catch {
    error = createError(failureStep);
    return { status: 'failed', error };
  } finally {
    if (error) {
      try {
        Logger.error(error, {
          tags: { feature: FEATURE, mode },
          context: { name: 'open_link', data: { logContext, urlDomain } },
        });
      } catch {
        // Logging must not change the result or trigger a second log.
      }
    }
    if (ownsSheetGuard) {
      isSheetInFlight = false;
    }
  }
}

/**
 * Rejects a repeat call from the same hook or an overlapping sheet open.
 * @internal
 */
export const rejectInFlight = (logContext?: string): Rejection =>
  logRejection('in-flight', logContext);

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
