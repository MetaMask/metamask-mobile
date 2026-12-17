import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useSelector } from 'react-redux';
import { View, StyleSheet } from 'react-native';
import { WebView } from '@metamask/react-native-webview';
import type {
  WebViewMessageEvent,
  WebViewErrorEvent,
} from '@metamask/react-native-webview/src/WebViewTypes';
// Inlined as a string by babel-plugin-inline-import (scoped override in
// babel.config.js). The page embeds the Lighter Go/WASM signer as base64 —
// fully local, NO network access.
// @ts-expect-error HTML import handled by babel-plugin-inline-import.
import lighterSdkHtml from './wasm-wrapper.standalone.html';
import {
  clearLighterSignerRequest,
  connectLighterExecutor,
  isLighterSignerRequested,
  reviveLighterBridge,
  resetLighterBridge,
  setLighterBridgeUnavailable,
  subscribeLighterSignerRequest,
  LIGHTER_SIGNER_LOCKED_ERROR,
  type LighterExecutorCall,
  type LighterExecutor,
} from './lighterSignerBridge';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import { isTestEnvironment } from '../../../../util/test/utils';
import Logger from '../../../../util/Logger';
import { PERPS_CONSTANTS } from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import { selectIsUnlocked } from '../../../../selectors/keyringController';

/**
 * Log dev-only signer readiness without mutating the page's live WASM client.
 */
function logReadyLatency(mountedAt: number): void {
  if (!__DEV__ || isTestEnvironment) {
    return;
  }
  const readyAt = Date.now();
  DevLogger.log(
    `[LighterSignerBridge] perf mount→ready ${readyAt - mountedAt}ms`,
  );
}

const styles = StyleSheet.create({
  hidden: {
    height: 0,
    width: 0,
    flex: 0,
    maxWidth: 0,
    maxHeight: 0,
    overflow: 'hidden',
  },
});

export const MAX_LIGHTER_SIGNER_RELOAD_ATTEMPTS = 3;
export const LIGHTER_SIGNER_RELOAD_BASE_DELAY_MS = 1_000;
export const LIGHTER_SIGNER_WEBVIEW_TEST_ID = 'lighter-signer-webview';
const UNAVAILABLE_ERROR =
  'Lighter signer is unavailable after repeated WebView load failures';
const LIGHTER_SIGNER_DOCUMENT_URL = 'https://localhost/';

const executePromises: Record<
  string,
  | {
      resolve: (value: unknown) => void;
      reject: (reason?: unknown) => void;
      timer: ReturnType<typeof setTimeout>;
      functionName: LighterExecutorCall['function'];
    }
  | undefined
> = {};

// Correlates a `execute` message with its `executeResult`/`executeError`
// reply. A module-scoped counter is collision-free by construction, so it
// needs no randomness — and keeps this off the security-review surface for
// a file that drives a signer.
let nextExecuteSequence = 0;

/**
 * Reject and drop every in-flight call. Must run whenever the WebView
 * reloads (crash recovery, content-process loss): the page-side WASM state
 * is gone, so pending calls can never resolve and callers must retry
 * against the re-initialized signer instead of hanging forever.
 *
 * @param reason - Error message forwarded to each pending caller.
 */
function rejectAllPending(reason: string): void {
  for (const executeId of Object.keys(executePromises)) {
    const pending = executePromises[executeId];
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
    }
    delete executePromises[executeId];
  }
}

type LighterPageMessage =
  | { type: 'ready' }
  | { type: 'initError'; message: string }
  | { type: 'executeResult'; executeId: string; result: unknown }
  | { type: 'executeError'; executeId: string; message: string }
  | { type: 'log' | 'warn' | 'error'; message: string | string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLogMessage(value: unknown): value is string | string[] {
  return (
    typeof value === 'string' ||
    (Array.isArray(value) && value.every((item) => typeof item === 'string'))
  );
}

function hasOptionalString(
  value: Record<string, unknown>,
  key: string,
): boolean {
  return value[key] === undefined || typeof value[key] === 'string';
}

export function parseLighterPageMessage(
  data: string,
): LighterPageMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(parsed) || typeof parsed.type !== 'string') {
    return null;
  }

  switch (parsed.type) {
    case 'ready':
      return { type: 'ready' };
    case 'initError':
      return typeof parsed.message === 'string'
        ? { type: 'initError', message: parsed.message }
        : null;
    case 'executeResult':
      return typeof parsed.executeId === 'string' && 'result' in parsed
        ? {
            type: 'executeResult',
            executeId: parsed.executeId,
            result: parsed.result,
          }
        : null;
    case 'executeError':
      return typeof parsed.executeId === 'string' &&
        typeof parsed.message === 'string'
        ? {
            type: 'executeError',
            executeId: parsed.executeId,
            message: parsed.message,
          }
        : null;
    case 'log':
    case 'warn':
    case 'error':
      return isLogMessage(parsed.message)
        ? { type: parsed.type, message: parsed.message }
        : null;
    default:
      return null;
  }
}

// TODO: Core owns the Lighter signer operation map and its result types but
// ships no runtime result validator for clients (@metamask/perps-controller
// 29.1.1). If it exports one, e.g. a `validateLighterSignerResult` next to
// `LighterSignerOperationMap`, replace this client-side shape check with it.
export function isValidLighterSignerResult(
  functionName: LighterExecutorCall['function'],
  result: unknown,
): boolean {
  // The page removes the venue private key from every signer result; a result
  // that still carries one is refused rather than passed to the controller.
  if (
    !isRecord(result) ||
    'prv' in result ||
    !hasOptionalString(result, 'error')
  ) {
    return false;
  }
  if (functionName === '_createClient') {
    return (
      typeof result.success === 'boolean' &&
      typeof result.pk === 'string' &&
      typeof result.pubKeySuccess === 'boolean' &&
      typeof result.body === 'string'
    );
  }
  if (functionName === '_createAuthToken') {
    return (
      typeof result.token === 'string' &&
      typeof result.deadline === 'number' &&
      Number.isFinite(result.deadline)
    );
  }
  if (
    functionName === '_getTransferTransaction' ||
    functionName === '_getApproveIntegratorTransaction'
  ) {
    // The plaintext to sign with the L1 account, not a signed tx.
    return typeof result.body === 'string';
  }
  return (
    typeof result.txInfo === 'string' && hasOptionalString(result, 'txHash')
  );
}

/**
 * Hidden off-screen WebView hosting the Lighter Go/WASM signer.
 *
 * Follows the SnapsExecutionWebView precedent (0x0 view in Root), mounted on
 * the first signer request, and the reference Lighter RN SDK postMessage protocol:
 * page → RN: ready | initError | log | warn | error | executeResult | executeError;
 * RN → page: { type: 'execute', function, params, executeId }.
 *
 * On `ready` it connects the module-level lighterSignerBridge executor, which
 * releases any calls PerpsController queued before mount.
 */
const UnlockedLighterSignerWebView = () => {
  const webviewRef = useRef<WebView>(null);
  const mountedAtRef = useRef<number>(Date.now());
  const [reloadKey, setReloadKey] = useState(0);
  const pageGenerationRef = useRef(0);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const reloadAttemptsRef = useRef(0);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const isUnavailableRef = useRef(false);
  const [isWalletLocked, setIsWalletLocked] = useState(false);
  const isWalletLockedRef = useRef(false);

  const handleFailure = useCallback(() => {
    if (
      reloadTimerRef.current ||
      !isMountedRef.current ||
      isWalletLockedRef.current ||
      isUnavailableRef.current
    ) {
      return;
    }
    rejectAllPending('Lighter signer WebView reloaded; retry the operation');
    pageGenerationRef.current += 1;
    if (reloadAttemptsRef.current >= MAX_LIGHTER_SIGNER_RELOAD_ATTEMPTS) {
      isUnavailableRef.current = true;
      setIsUnavailable(true);
      setLighterBridgeUnavailable(UNAVAILABLE_ERROR);
      Logger.error(new Error(UNAVAILABLE_ERROR), {
        tags: { feature: PERPS_CONSTANTS.FeatureName },
        context: {
          name: 'LighterSignerWebView',
          data: { reloadAttempts: reloadAttemptsRef.current },
        },
      });
      return;
    }
    resetLighterBridge();

    const delay =
      LIGHTER_SIGNER_RELOAD_BASE_DELAY_MS * 2 ** reloadAttemptsRef.current;
    reloadAttemptsRef.current += 1;
    reloadTimerRef.current = setTimeout(() => {
      reloadTimerRef.current = null;
      if (isMountedRef.current) {
        setReloadKey(pageGenerationRef.current);
      }
    }, delay);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    // A previous host instance may have exhausted its reloads and left the
    // bridge terminally unavailable. This mount is a real remount, so the
    // signer can serve calls again.
    const messenger = Engine.controllerMessenger;
    const onLock = () => {
      pageGenerationRef.current += 1;
      isWalletLockedRef.current = true;
      setIsWalletLocked(true);
      if (reloadTimerRef.current) {
        clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
      rejectAllPending(LIGHTER_SIGNER_LOCKED_ERROR);
      setLighterBridgeUnavailable(LIGHTER_SIGNER_LOCKED_ERROR);
    };
    const onUnlock = () => {
      if (!isWalletLockedRef.current) return;
      isWalletLockedRef.current = false;
      setIsWalletLocked(false);
      isUnavailableRef.current = false;
      setIsUnavailable(false);
      reloadAttemptsRef.current = 0;
      // A new native page cannot retain the prior unlocked session's key.
      pageGenerationRef.current += 1;
      setReloadKey(pageGenerationRef.current);
      reviveLighterBridge();
    };
    messenger.subscribe('KeyringController:lock', onLock);
    messenger.subscribe('KeyringController:unlock', onUnlock);
    if (Engine.context.KeyringController.isUnlocked()) {
      reviveLighterBridge();
    } else {
      onLock();
    }
    return () => {
      isMountedRef.current = false;
      messenger.tryUnsubscribe('KeyringController:lock', onLock);
      messenger.tryUnsubscribe('KeyringController:unlock', onUnlock);
      if (reloadTimerRef.current) {
        clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
      rejectAllPending('Lighter signer WebView unmounted');
      resetLighterBridge();
    };
  }, []);

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      if (
        !isMountedRef.current ||
        isWalletLockedRef.current ||
        reloadKey !== pageGenerationRef.current
      )
        return;
      const message = parseLighterPageMessage(event.nativeEvent.data);
      if (!message) {
        DevLogger.log(
          '[LighterSignerWebView] Invalid message',
          event.nativeEvent.data,
        );
        return;
      }

      switch (message.type) {
        case 'ready': {
          if (reloadTimerRef.current || isUnavailableRef.current) {
            return;
          }
          DevLogger.log('[LighterSignerWebView] WASM signer ready');
          // The threshold counts CONSECUTIVE failed reloads. Without this reset
          // the counter climbs for the whole WebView lifetime, so a handful of
          // transient content-process deaths spread across a long session — each
          // one fully recovered — would eventually trip terminal unavailability.
          reloadAttemptsRef.current = 0;
          const execute: LighterExecutor = (call, timeoutMs) => {
            const webview = webviewRef.current;
            if (!webview) {
              return Promise.reject(
                new Error('Lighter signer WebView is not mounted'),
              );
            }
            return new Promise((resolve, reject) => {
              nextExecuteSequence += 1;
              const executeId = `${call.function}_${nextExecuteSequence}`;
              const timer = setTimeout(() => {
                delete executePromises[executeId];
                reject(
                  new Error(
                    `Lighter signer call ${call.function} timed out after ${timeoutMs}ms`,
                  ),
                );
              }, timeoutMs);
              executePromises[executeId] = {
                resolve,
                reject,
                timer,
                functionName: call.function,
              };
              try {
                webview.postMessage(
                  JSON.stringify({ type: 'execute', ...call, executeId }),
                );
              } catch (error) {
                clearTimeout(timer);
                delete executePromises[executeId];
                reject(error);
              }
            });
          };
          connectLighterExecutor(execute);
          logReadyLatency(mountedAtRef.current);
          break;
        }
        case 'executeResult':
          {
            const pendingResult = executePromises[message.executeId];
            if (pendingResult) {
              clearTimeout(pendingResult.timer);
              if (
                isRecord(message.result) &&
                typeof message.result.error === 'string' &&
                message.result.error.trim().length > 0
              ) {
                // WASM failures return an error without the success payload.
                pendingResult.reject(new Error(message.result.error));
              } else if (
                isValidLighterSignerResult(
                  pendingResult.functionName,
                  message.result,
                )
              ) {
                pendingResult.resolve(message.result);
              } else {
                pendingResult.reject(
                  new Error(
                    `Invalid Lighter signer result for ${pendingResult.functionName}`,
                  ),
                );
              }
            }
            delete executePromises[message.executeId];
          }
          break;
        case 'executeError':
          {
            const pendingError = executePromises[message.executeId];
            if (pendingError) {
              clearTimeout(pendingError.timer);
              pendingError.reject(new Error(message.message));
            }
            delete executePromises[message.executeId];
          }
          break;
        case 'log':
        case 'warn':
        case 'error':
        case 'initError':
          DevLogger.log(
            `[LighterSignerWebView] page ${message.type}:`,
            message.message,
          );
          if (message.type === 'initError') {
            handleFailure();
          }
          break;
      }
    },
    [handleFailure, reloadKey],
  );

  if (isUnavailable || isWalletLocked) {
    return null;
  }

  return (
    <View style={styles.hidden}>
      <WebView
        key={`lighter-signer-${reloadKey}`}
        testID={LIGHTER_SIGNER_WEBVIEW_TEST_ID}
        ref={webviewRef}
        style={styles.hidden}
        source={{ html: lighterSdkHtml, baseUrl: 'https://localhost' }}
        // Keep every navigation inside the signer document. The wildcard
        // ensures requests reach this callback instead of the OS URL handler.
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={({ url }) =>
          url === LIGHTER_SIGNER_DOCUMENT_URL || url === 'about:blank'
        }
        // Android otherwise lets target=_blank and window.open bypass the
        // navigation callback through a separate WebView.
        setSupportMultipleWindows={false}
        javaScriptCanOpenWindowsAutomatically={false}
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        javaScriptEnabled
        webviewDebuggingEnabled={__DEV__}
        onMessage={onMessage}
        onContentProcessDidTerminate={handleFailure}
        // Android equivalent of iOS content-process termination.
        onRenderProcessGone={handleFailure}
        onError={(event: WebViewErrorEvent) => {
          DevLogger.log(
            '[LighterSignerWebView] load error',
            event.nativeEvent.description,
          );
          // A failed load leaves the page without a WASM runtime; reload and
          // fail pending callers rather than letting them hang.
          handleFailure();
        }}
      />
    </View>
  );
};

/**
 * Keep the key-holding native page outside locked wallet sessions, and don't
 * load it until a Lighter call needs it: the page is a 10 MB inline document
 * whose load blocks the Android main thread for hundreds of ms, which used to
 * land on every unlock. Calls wait behind the bridge's readiness promise, so
 * the first one simply waits for the page to load.
 *
 * This always-mounted host owns lock retirement, so a lock retires bridge work
 * even when no page is mounted (key discovery never mounts one). It listens to
 * the keyring events rather than Redux, which can batch a lock and unlock into
 * one commit.
 */
export const LighterSignerWebView = () => {
  const isUnlocked = useSelector(selectIsUnlocked);
  const isRequested = useSyncExternalStore(
    subscribeLighterSignerRequest,
    isLighterSignerRequested,
  );
  useEffect(() => {
    const messenger = Engine.controllerMessenger;
    let isLocked = !Engine.context.KeyringController.isUnlocked();
    const onLock = () => {
      isLocked = true;
      // The next unlock waits for a new request before loading the page.
      clearLighterSignerRequest();
      setLighterBridgeUnavailable(LIGHTER_SIGNER_LOCKED_ERROR);
    };
    const onUnlock = () => {
      // A repeated unlock must not revive a page that exhausted its reloads.
      if (!isLocked) return;
      isLocked = false;
      reviveLighterBridge();
    };
    messenger.subscribe('KeyringController:lock', onLock);
    messenger.subscribe('KeyringController:unlock', onUnlock);
    return () => {
      messenger.tryUnsubscribe('KeyringController:lock', onLock);
      messenger.tryUnsubscribe('KeyringController:unlock', onUnlock);
    };
  }, []);
  return isUnlocked && isRequested ? <UnlockedLighterSignerWebView /> : null;
};
