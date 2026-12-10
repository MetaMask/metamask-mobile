import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import type { CaipChainId } from '@metamask/utils';

import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import {
  createNavigationDetails,
  useParams,
} from '../../../../../util/navigation/navUtils';
import { useStyles } from '../../../../hooks/useStyles';
import Logger from '../../../../../util/Logger';

// Imported from concrete files instead of `../../headless` to avoid a
// circular import: `../../headless/index.ts` re-exports `useHeadlessBuy`,
// which in turn imports this Host (for `createHeadlessHostNavDetails`).
// Going through the barrel would leave the registry exports `undefined`
// at evaluation time inside this module.
import {
  closeSession,
  failSession,
  getSession,
  setStatus,
} from '../../headless/sessionRegistry';
import type { HeadlessBuyErrorCode } from '../../headless/types';
import {
  dismissHeadlessFlow,
  setHeadlessEntryCardTouchThrough,
} from '../../headless/headlessEntryNavigation';
import { useHeadlessSessionFocusDismissal } from '../../headless/useHeadlessSessionFocusDismissal';
import { useHeadlessSessionDismissal } from '../../headless/useHeadlessSessionDismissal';
import { getChainIdFromAssetId } from '../../headless/useHeadlessBuy';
import useAnalytics from '../../hooks/useAnalytics';
import { buildHeadlessOrderFailedProps } from '../../utils/headlessOrderFailedProps';
import useContinueWithQuote, {
  type ContinueWithQuoteContext,
} from '../../hooks/useContinueWithQuote';
import useRampAccountAddress from '../../hooks/useRampAccountAddress';
import { useRampsUserRegion } from '../../hooks/useRampsUserRegion';
import { useRampsPaymentMethods } from '../../hooks/useRampsPaymentMethods';
import { getQuoteProviderName } from '../../types';
import { useRampScreenPerformance } from '../../hooks/useRampScreenPerformance';
import {
  RAMP_SCREEN_CONTENT_STATE,
  RAMP_V2_SCREEN_ID,
} from '../../constants/rampScreenPerformance';

import styleSheet from './HeadlessHost.styles';

export const HEADLESS_HOST_CONTAINER_TEST_ID = 'headless-host-container';

/**
 * How long the Host waits for a wallet address before failing the session.
 * The address comes from a synchronous selector, so a longer wait means no
 * account matches the asset's chain.
 */
export const WALLET_ADDRESS_TIMEOUT_MS = 10_000;

export interface HeadlessHostParams {
  /** Session id created by `useHeadlessBuy().startHeadlessBuy(...)`. */
  headlessSessionId: string;
  /**
   * When the OTP/auth loop fails, OtpCode resets back to this Host with
   * `nativeFlowError` set. The Host turns it into an `onError` callback
   * (defaulting to `'AUTH_FAILED'`) for the headless consumer and closes the
   * session.
   */
  nativeFlowError?: string;
  /**
   * Optional typed error code forwarded from post-OTP routing when the
   * underlying failure carries a specific headless code (e.g.
   * `'LIMIT_EXCEEDED'`). Defaults to `'AUTH_FAILED'` when omitted.
   */
  nativeFlowErrorCode?: HeadlessBuyErrorCode;
  /**
   * Optional serializable details attached to `nativeFlowErrorCode` (e.g.
   * limit period, remaining amount, and currency).
   */
  nativeFlowErrorDetails?: Record<string, unknown>;
}

/**
 * Navigation helper for jumping to the Headless Host screen. The Host is
 * the stack base for the headless buy flow: `useTransakRouting` resets
 * land back here so post-auth navigation has somewhere to root.
 */
export const createHeadlessHostNavDetails =
  createNavigationDetails<HeadlessHostParams>(Routes.RAMP.HEADLESS_HOST);

function HeadlessHost() {
  const navigation = useNavigation<AppNavigationProp>();
  const isFocused = useIsFocused();
  const { styles } = useStyles(styleSheet, {});
  const trackEvent = useAnalytics();
  const { userRegion } = useRampsUserRegion();
  const {
    headlessSessionId,
    nativeFlowError,
    nativeFlowErrorCode,
    nativeFlowErrorDetails,
  } = useParams<HeadlessHostParams>();
  const session = getSession(headlessSessionId);

  // Guards the modal teardown per session so the transparent HEADLESS_ENTRY
  // screen is popped at most once for a given session id, even if two error
  // paths race (e.g. the continueWithQuote rejection and the nativeFlowError
  // effect) or the existing beforeRemove / focus-dismissal listeners also
  // fire. Keyed by session id so a subsequent session on the same mounted Host
  // can still fail and dismiss.
  const terminatedHeadlessSessionIdRef = useRef<string | undefined>(undefined);

  // Terminal-error teardown: forward the error to the consumer via
  // `failSession` (fires onError, removes the session), then pop the
  // transparent HEADLESS_ENTRY modal so the underlying confirmation screen
  // becomes interactive again. Without the dismissal the modal stays mounted
  // and intercepts all touches, freezing the app until relaunch.
  //
  // `failSession` returns `undefined` when the session was already terminated
  // elsewhere; in that case the other path owns teardown and we do not
  // double-dismiss.
  const failHeadlessSession = useCallback(
    (
      error: unknown,
      fallbackCode?: Parameters<typeof failSession>[2],
    ): boolean => {
      if (terminatedHeadlessSessionIdRef.current === headlessSessionId) {
        return false;
      }
      // Snapshot the session BEFORE failSession tears it down so the HEADLESS
      // RAMPS_ORDER_FAILED event (TRAM-3623 §7) can carry the seeded
      // ramp_surface and quote/amount context; failSession can't emit itself.
      const liveSession = getSession(headlessSessionId);
      const failedError = failSession(headlessSessionId, error, fallbackCode);
      if (!failedError) {
        return false;
      }
      // LimitExceededError is surfaced as recoverable data, not a terminal
      // order failure (intentionally no RAMPS_ORDER_FAILED).
      if (liveSession && failedError.code !== 'LIMIT_EXCEEDED') {
        const quoteRecord = liveSession.params?.quote?.quote;
        const failedChainId = liveSession.params?.assetId
          ? (getChainIdFromAssetId(liveSession.params.assetId) ?? '')
          : '';
        trackEvent(
          'RAMPS_ORDER_FAILED',
          buildHeadlessOrderFailedProps({
            rampSurface: liveSession.params?.rampSurface,
            amountSource: Number(
              quoteRecord?.amountIn ?? liveSession.params?.amount ?? 0,
            ),
            amountDestination: Number(quoteRecord?.amountOut ?? 0),
            paymentMethodId:
              liveSession.params?.paymentMethodId ??
              quoteRecord?.paymentMethod ??
              '',
            region: userRegion?.regionCode ?? '',
            chainId: failedChainId,
            currencyDestination: liveSession.params?.assetId ?? '',
            currencyDestinationSymbol:
              quoteRecord?.cryptoTranslation?.symbol ?? undefined,
            currencySource:
              liveSession.params?.currency ??
              userRegion?.country?.currency ??
              '',
            errorMessage:
              failedError.message ??
              strings('deposit.buildQuote.unexpectedError'),
          }),
        );
      }
      terminatedHeadlessSessionIdRef.current = headlessSessionId;
      dismissHeadlessFlow(navigation);
      return true;
    },
    [
      headlessSessionId,
      navigation,
      trackEvent,
      userRegion?.regionCode,
      userRegion?.country?.currency,
    ],
  );

  useEffect(() => {
    setHeadlessEntryCardTouchThrough(navigation, isFocused);

    return () => {
      setHeadlessEntryCardTouchThrough(navigation, false);
    };
  }, [navigation, isFocused]);

  useHeadlessSessionDismissal(headlessSessionId);
  useHeadlessSessionFocusDismissal(headlessSessionId, isFocused, {
    disabled: Boolean(nativeFlowError),
  });

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (e.data.action.type === 'RESET') {
        return;
      }
      closeSession(headlessSessionId, { reason: 'user_dismissed' });
    });
    return unsubscribe;
  }, [navigation, headlessSessionId]);

  const { paymentMethods } = useRampsPaymentMethods({ catalog: 'buy' });

  // For headless flows, post-auth resets must land back here (not on
  // BuildQuote). We pin the routing base to the Host and re-supply the
  // session id so the Host can resume tracking on re-focus.
  // Memoize so `baseRouteParams` identity is stable; otherwise
  // `useTransakRouting` → `continueWithQuote` churn every render and
  // trigger the session-processing effect unnecessarily.
  const transakRouting = useMemo(
    () => ({
      baseRoute: Routes.RAMP.HEADLESS_HOST,
      baseRouteParams: { headlessSessionId },
    }),
    [headlessSessionId],
  );
  const { continueWithQuote } = useContinueWithQuote({ transakRouting });

  const chainId = session
    ? (getChainIdFromAssetId(session.params.assetId) as CaipChainId | null)
    : null;
  const resolvedWalletAddress = useRampAccountAddress(
    chainId ?? ('' as CaipChainId),
  );
  const walletAddress = session?.params.walletAddress ?? resolvedWalletAddress;

  useRampScreenPerformance({
    screenId: RAMP_V2_SCREEN_ID.HEADLESS_HOST,
    contentReady:
      Boolean(nativeFlowError) ||
      Boolean(session && chainId && walletAddress !== null),
    contentState: nativeFlowError
      ? RAMP_SCREEN_CONTENT_STATE.ERROR
      : RAMP_SCREEN_CONTENT_STATE.POPULATED,
  });

  // Auth-loop error path: OtpCode resets back to the Host with
  // `nativeFlowError` set when post-OTP routing fails. Forward to the
  // consumer once and close the session.
  //
  // Re-reads from the registry rather than using the render-time `session`
  // reference so that if the processing effect's .catch already closed the
  // session (both paths firing simultaneously), this becomes a no-op and the
  // consumer's onError is not called a second time.
  useEffect(() => {
    if (!nativeFlowError) {
      return;
    }
    const code = nativeFlowErrorCode ?? 'AUTH_FAILED';
    failHeadlessSession(
      {
        code,
        message: nativeFlowError,
        ...(nativeFlowErrorDetails ? { details: nativeFlowErrorDetails } : {}),
      },
      code,
    );
  }, [
    nativeFlowError,
    nativeFlowErrorCode,
    nativeFlowErrorDetails,
    failHeadlessSession,
  ]);

  // Process the session. Uses `useEffect` (not `useFocusEffect`) so that
  // it fires whenever `headlessSessionId` changes even when the screen is
  // already focused — React Navigation reuses the mounted component and
  // merges params rather than remounting, so no focus event is emitted for
  // a second session started while this screen is active.
  //
  // Re-entry during the Transak auth loop is prevented by `session.status`:
  // `setStatus` marks it `'continued'` before the loop starts, and since
  // `headlessSessionId` is unchanged during the loop, the effect does not
  // re-fire.
  //
  // `walletAddress` comes from a synchronous selector and is null when no
  // matching account is available for `chainId` yet. The effect body validates
  // chainId before deferring on wallet: a null chainId also yields
  // walletAddress === null (falsy chain id), so the invalid-assetId branch
  // must run first or the host would defer forever. After chainId is valid,
  // defer (leave status as 'pending') until a non-null walletAddress is
  // available, since it is a required input for widget/order URLs.
  //
  // `session` is intentionally excluded from deps and re-read inside via
  // `getSession(headlessSessionId)`. This removes the fragile object-reference
  // dep and lets the .catch handler confirm the session is still live before
  // firing onError (preventing duplicate callbacks when nativeFlowError and
  // the promise rejection race).
  //
  // `continueWithQuote` is async with no cancellation API. A late rejection
  // must still fail a live session: once status is `continued`, a deps change
  // re-runs this effect as a no-op, so no other path would ever report the
  // error and the consumer would wait forever. Terminated sessions are already
  // gone from the registry, so the `liveSession` check below drops rejections
  // the consumer no longer cares about.
  useEffect(() => {
    const currentSession = getSession(headlessSessionId);
    if (!currentSession || nativeFlowError) {
      return;
    }
    if (currentSession.status !== 'pending') {
      return;
    }
    // Invalid assetId must run before the wallet deferral: when chainId is
    // null we still call useRampAccountAddress with a falsy chain id, which
    // yields walletAddress === null. If we deferred on wallet first, we'd
    // never surface the UNKNOWN invalid-assetId error.
    if (!chainId) {
      const message = `HeadlessHost: invalid assetId "${currentSession.params.assetId}"`;
      Logger.error(new Error(message));
      failHeadlessSession({ code: 'UNKNOWN', message });
      return;
    }
    // Defer until walletAddress resolves — avoids calling continueWithQuote
    // with an undefined address that downstream screens (widget URL, order
    // creation) cannot recover from. Effect re-fires when walletAddress changes.
    if (walletAddress === null) {
      return;
    }

    setStatus(headlessSessionId, 'continued');

    const { quote, amount, assetId, currency, paymentMethodId } =
      currentSession.params;
    // Caller override wins. Otherwise `find` is a membership check on the
    // loaded catalog: when it matches, `?.id` equals
    // `quote.quote.paymentMethod`. When the quote id is absent from
    // `paymentMethods` (stale quote, filters, load race), fall back to the
    // quote's own `paymentMethod` — it's the method the quote was priced
    // with, and the native Transak flow requires a payment method on the
    // quote fetch. Omitting it sends an empty `paymentMethod` to Transak,
    // which rejects the request with HTTP 400.
    const resolvedPaymentMethodId =
      paymentMethodId ??
      paymentMethods?.find((pm) => pm.id === quote.quote.paymentMethod)?.id ??
      quote.quote.paymentMethod;

    const ctx: ContinueWithQuoteContext = {
      amount,
      assetId,
      chainId,
      walletAddress: walletAddress ?? undefined,
      currency: currency ?? userRegion?.country?.currency,
      cryptoSymbol: quote.quote.cryptoTranslation?.symbol,
      paymentMethodId: resolvedPaymentMethodId,
      providerName: getQuoteProviderName(quote),
      headlessSessionId,
    };

    continueWithQuote(quote, ctx).catch((error: Error) => {
      // Re-read from the registry: the nativeFlowError effect or unmount may
      // have already closed this session. If so, bail before logging or
      // calling onError again.
      const liveSession = getSession(headlessSessionId);
      if (!liveSession) {
        return;
      }
      const message =
        error?.message ?? strings('deposit.buildQuote.unexpectedError');
      Logger.error(
        error,
        `HeadlessHost: continueWithQuote rejected: ${message}`,
      );
      // Fails the session AND pops the transparent HEADLESS_ENTRY modal so the
      // underlying confirmation is interactive again (was previously left
      // mounted, freezing the app).
      failHeadlessSession(error);
    });
  }, [
    nativeFlowError,
    chainId,
    headlessSessionId,
    paymentMethods,
    walletAddress,
    userRegion?.country?.currency,
    continueWithQuote,
    failHeadlessSession,
  ]);

  // The processing effect above defers while `walletAddress` is null. The
  // address is derived from the selected account, so when no account matches
  // the asset's chain it never resolves and the consumer would wait forever.
  // Give it a short grace period, then fail the session so the caller sees an
  // error instead of an endless spinner.
  useEffect(() => {
    if (nativeFlowError || !chainId || walletAddress !== null) {
      return;
    }
    if (getSession(headlessSessionId)?.status !== 'pending') {
      return;
    }
    const timeoutId = setTimeout(() => {
      if (getSession(headlessSessionId)?.status !== 'pending') {
        return;
      }
      const message = `HeadlessHost: no wallet address for chain "${chainId}"`;
      Logger.error(new Error(message));
      failHeadlessSession({ code: 'UNKNOWN', message });
    }, WALLET_ADDRESS_TIMEOUT_MS);
    return () => clearTimeout(timeoutId);
  }, [
    nativeFlowError,
    chainId,
    walletAddress,
    headlessSessionId,
    failHeadlessSession,
  ]);

  // Defensive dismissal: if the Host is mounted or regains focus with a
  // session id that has no live session in the registry (expired, cancelled
  // before mount, or unknown), pop HEADLESS_ENTRY once so the transparent
  // modal cannot stay mounted over the caller. Guarded by
  // `terminatedHeadlessSessionIdRef` so paths that already terminated and
  // dismissed the session never double-pop.
  useEffect(() => {
    if (!isFocused || !headlessSessionId) {
      return;
    }
    if (terminatedHeadlessSessionIdRef.current === headlessSessionId) {
      return;
    }
    if (getSession(headlessSessionId)) {
      return;
    }
    terminatedHeadlessSessionIdRef.current = headlessSessionId;
    dismissHeadlessFlow(navigation);
  }, [isFocused, headlessSessionId, navigation]);

  return (
    <View
      testID={HEADLESS_HOST_CONTAINER_TEST_ID}
      pointerEvents="none"
      style={styles.container}
    />
  );
}

export default HeadlessHost;
