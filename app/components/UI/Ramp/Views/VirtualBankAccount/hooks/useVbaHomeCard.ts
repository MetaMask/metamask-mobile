import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector, useStore } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import type {
  AutorampAccount,
  MoneyAccountWalletRegistration,
} from '@metamask/ramps-controller';
import type {
  KycProviderFlowStatus,
  KycSessionStatus,
} from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { setVbaSplashSeen } from '../../../../../../actions/user';
import type { RootState } from '../../../../../../reducers';
import { selectIsUnlocked } from '../../../../../../selectors/keyringController';
import { selectIsSignedIn } from '../../../../../../selectors/identity';
import { selectBasicFunctionalityEnabled } from '../../../../../../selectors/settings';
import {
  selectKycProviderFlowStatus,
  selectKycSessionStatus,
} from '../../../../../../selectors/kycController';
import {
  selectRampsControllerState,
  selectSelectedVbaWalletAddress,
  selectUsableVbaAutoramp,
} from '../../../../../../selectors/rampsController';
import { VBA_KYC_VENDOR } from '../constants';
import { shouldShowVbaSplashForState } from './useVbaOnboardingRouting';
import { useVbaEligibility } from './useVbaEligibility';
import { hasVbaWalletEvidence } from '../vbaWalletEvidence';
import { hasAcceptedVbaVendorTerms } from '../vbaVendorTermsStorage';
import {
  hasViewedVbaAccountDetails,
  subscribeVbaAccountDetailsViewed,
} from '../vbaAccountDetailsViewedStorage';
import { getVbaKycStatusOverride } from '../vbaDevOverrides';

/**
 * Identity of the single VBA status card Money home renders, if any. The hook
 * names no destination and renders nothing; hosts map each variant onto
 * Figma. At most one card is returned for a user who has started identity
 * verification.
 */
export type VbaHomeCard =
  /** No card: not eligible, no wallet, or nothing fits. */
  | { type: 'none' }
  /** GET_STARTED — Figma node 2267-17522. */
  | { type: 'get_started' }
  /**
   * ACCOUNT_IS_READY — Figma node 2158-5306. KYC approved. Once the account
   * exists, shown only until its details have been viewed on this device.
   */
  | { type: 'account_is_ready' }
  /**
   * IDENTITY_VERIFIED — KYC approved, but the Money account has no usable
   * autoramp yet (none, or only Rejected/Cancelled ones), so account setup
   * has not started. Its CTA skips the Identity verified screen and opens the
   * step after it (TRAM-4429).
   */
  | { type: 'identity_verified' }
  /**
   * KYC_PENDING — Figma node 2254-13372. Vendor still processing, or flow
   * submitted.
   */
  | { type: 'kyc_pending' }
  /** FINISH_VERIFICATION — Figma node 2267-18364. */
  | { type: 'finish_verification' }
  /**
   * KYC_DECISION — terminal rejection (`finalStatus === 'rejected'`).
   * Dismissible. Its CTA opens the MetaMask support article.
   */
  | { type: 'kyc_decision' }
  /**
   * KYC_RETRY — non-terminal retry (`finalStatus === 'retry'`). The user can
   * still resubmit documents. Its CTA opens VBA onboarding, which lands on
   * the retry screen. Visible copy reuses finish_verification.
   */
  | { type: 'kyc_retry' };

/** Inputs for {@link getVbaHomeCard}. */
export interface VbaHomeCardInputs {
  /** VBA eligibility resolved ({@link VbaEligibility.isEligible}). */
  isEligible: boolean;
  /** VBA eligibility is still resolving ({@link VbaEligibility.isLoading}). */
  isEligibilityLoading: boolean;
  /** Selected Money account wallet address, or `null` when there is none. */
  walletAddress: string | null;
  /** Persisted KYC session status from KycController state, or `null`. */
  sessionStatus: KycSessionStatus | null;
  /** Durable identity-provider flow outcome from KycController state. */
  providerFlowStatus: KycProviderFlowStatus;
  /**
   * Whether the wallet accepted the local vendor terms (async storage, not
   * Redux). Treated as `false` while the read is in flight.
   */
  hasAcceptedVendorTerms: boolean;
  /**
   * Whether this wallet's account details screen has shown its deposit
   * details on this device (async storage, not Redux). `null` while the read
   * is in flight, so a viewed account never flashes the ready card.
   */
  hasViewedAccountDetails: boolean | null;
  /** RampsController autoramp cursor. */
  autoramps: readonly AutorampAccount[];
  /** RampsController Money Account wallet registrations. */
  walletRegistrations: readonly MoneyAccountWalletRegistration[];
  /** The Money account already has a usable autoramp (`selectUsableVbaAutoramp`). */
  hasUsableAutoramp: boolean;
}

/**
 * `KycSessionStatus.finalStatus` values that end KYC session-status polling.
 * Mirrors `TERMINAL_SESSION_STATUSES` from `@metamask/kyc-controller` 0.7.0,
 * which is not re-exported from the package index. The doc comment on
 * `KycSessionStatus.finalStatus` listing completed/failed/blocked is stale —
 * these three are the authoritative terminal values.
 */
const TERMINAL_SESSION_STATUSES = new Set(['approved', 'rejected', 'retry']);

/** Stable empty fallback for the RampsController autoramp cursor. */
const EMPTY_AUTORAMPS: readonly AutorampAccount[] = [];

/** Stable empty fallback for the wallet registration list. */
const EMPTY_WALLET_REGISTRATIONS: readonly MoneyAccountWalletRegistration[] =
  [];

/**
 * Pure decision resolving the single VBA status card for Money home. An
 * approved session gets `account_is_ready` when a usable autoramp exists and
 * `identity_verified` when it does not. The latter's CTA opens the step after
 * Identity verified (account details, which creates the autoramp, or Choose
 * Currency).
 *
 * Only provider-final approval (`finalStatus === 'approved'`) completes KYC.
 * Relay approval alone stays pending while the provider makes its decision.
 *
 * A usable autoramp renders `account_is_ready` right after rule 1, ahead of
 * every session rule, whatever the eligibility gate says, but only until the
 * account details have been viewed once (unknown while loading counts as
 * viewed). After that the Money home Details button is the way back, and the
 * card is `none`. The flag only applies once a usable autoramp exists; an
 * approved session without one falls through to the session rules unchanged.
 *
 * Rules 1–2 (none and get_started) short-circuit before the session rules, so
 * an approved session always reaches rule 3 and a fresh user without any
 * evidence always reaches rule 2. Rule 4 splits the KYC outcome: `rejected`
 * is the terminal `kyc_decision` card, and `retry` is the non-terminal
 * `kyc_retry` card (the user can still resubmit). Anything left after rule 6
 * (for example a wallet whose only autoramp is dead, with no session, terms,
 * or registration) renders no card — reinstall discovery is a follow-up.
 *
 * @returns The card identity.
 */
export function getVbaHomeCard({
  isEligible,
  isEligibilityLoading,
  walletAddress,
  sessionStatus,
  providerFlowStatus,
  hasAcceptedVendorTerms,
  hasViewedAccountDetails,
  autoramps,
  walletRegistrations,
  hasUsableAutoramp,
}: VbaHomeCardInputs): VbaHomeCard {
  // Not eligible, or the geo lookup has not resolved yet: hold, unless an
  // account already exists.
  if (!hasUsableAutoramp && (!isEligible || isEligibilityLoading)) {
    return { type: 'none' };
  }

  // 1. Nothing to hang a card on without a Money account wallet.
  if (!walletAddress) {
    return { type: 'none' };
  }

  // A stale session must not hide an existing account. Once its details
  // have been viewed (or while that is still unknown), the card has done its
  // job: the Details button on Money home leads back to them.
  if (hasUsableAutoramp) {
    return hasViewedAccountDetails === false
      ? { type: 'account_is_ready' }
      : { type: 'none' };
  }

  // 2. Brand-new user: nothing started and no evidence of prior setup.
  if (
    !hasAcceptedVendorTerms &&
    !sessionStatus &&
    !hasVbaWalletEvidence(walletAddress, autoramps, walletRegistrations)
  ) {
    return { type: 'get_started' };
  }

  const isApproved = sessionStatus?.finalStatus === 'approved';

  // 3. KYC approved, but no usable autoramp (a usable one already returned
  // account_is_ready above). Account setup has not started, so the account
  // is not ready yet. The CTA skips Identity verified and opens account setup.
  if (isApproved) {
    return { type: 'identity_verified' };
  }

  // 4. Terminal KYC rejection. Dismissible; its CTA opens support.
  if (sessionStatus?.finalStatus === 'rejected') {
    return { type: 'kyc_decision' };
  }

  // 4b. KYC asked for another submission (`finalStatus === 'retry'`, for
  // example a proof-of-address resubmit). The user can still resubmit. The
  // CTA opens VBA onboarding, which lands on the retry screen.
  if (sessionStatus?.finalStatus === 'retry') {
    return { type: 'kyc_retry' };
  }

  // 5. Genuinely in review: the relay decision is pending or approved while
  // the provider has not finalized, or the provider flow was submitted.
  // `finalStatus === 'pending'` alone does NOT mean review — an abandoned flow
  // keeps `finalStatus: 'pending'` with `kycStatus: 'new'` (observed on
  // device), and must fall through to rule 6 so the user finishes verification
  // instead of seeing a spinner.
  if (
    sessionStatus?.kycStatus === 'pending' ||
    sessionStatus?.kycStatus === 'approved' ||
    providerFlowStatus === 'submitted'
  ) {
    return { type: 'kyc_pending' };
  }

  // 6. Started but incomplete: terms accepted, or a live (non-terminal)
  // session. Submitted provider flows already returned in rule 5.
  if (
    hasAcceptedVendorTerms ||
    (sessionStatus && !TERMINAL_SESSION_STATUSES.has(sessionStatus.finalStatus))
  ) {
    return { type: 'finish_verification' };
  }

  // Every rule was exhausted without a match (for example a wallet whose only
  // autoramp is Rejected/Cancelled, with no session, terms, or registration).
  // No card fits; render nothing.
  return { type: 'none' };
}

/**
 * Reads local vendor-terms acceptance for `walletAddress` and reports the
 * result unless the caller has already cancelled.
 *
 * @param walletAddress - Wallet the acceptance was stored under.
 * @param onAccepted - Receives whether that wallet has accepted terms.
 * @returns Cleanup that ignores a late resolution.
 */
const readVendorTermsAcceptance = (
  walletAddress: string,
  onAccepted: (accepted: boolean) => void,
): (() => void) => {
  let isCancelled = false;
  hasAcceptedVbaVendorTerms(walletAddress)
    .then((accepted) => {
      if (!isCancelled) {
        onAccepted(accepted);
      }
    })
    .catch((error) => {
      Logger.error(error as Error, {
        tags: { feature: 'money-home' },
        context: {
          name: 'useVbaHomeCard',
          data: { step: 'hasAcceptedVbaVendorTerms' },
        },
      });
    });
  return () => {
    isCancelled = true;
  };
};

/**
 * Reads whether `walletAddress` has viewed its account details and reports
 * the result unless the caller has already cancelled. A failed read reports
 * not viewed, so the card falls back to showing.
 *
 * @param walletAddress - Wallet the flag was stored under.
 * @param onViewed - Receives whether that wallet has viewed its details.
 * @returns Cleanup that ignores a late resolution.
 */
const readAccountDetailsViewed = (
  walletAddress: string,
  onViewed: (viewed: boolean) => void,
): (() => void) => {
  let isCancelled = false;
  hasViewedVbaAccountDetails(walletAddress)
    .then((viewed) => {
      if (!isCancelled) {
        onViewed(viewed);
      }
    })
    .catch((error) => {
      if (!isCancelled) {
        onViewed(false);
      }
      Logger.error(error as Error, {
        tags: { feature: 'money-home' },
        context: {
          name: 'useVbaHomeCard',
          data: { step: 'hasViewedVbaAccountDetails' },
        },
      });
    });
  return () => {
    isCancelled = true;
  };
};

/**
 * Source of truth for the single VBA identity-status card on Money home.
 * Reads Redux only — no navigation, no UI, and no network on load.
 *
 * The local vendor-terms acceptance lives in async storage, not Redux. It is
 * read on mount and on wallet change, and treated as not accepted while that
 * read is in flight. The account-details-viewed flag is read the same way,
 * treated as unknown (card hidden) while in flight, and flips to viewed as
 * soon as the details screen records it.
 *
 * @example
 * const card = useVbaHomeCard();
 * if (card.type === 'kyc_pending') {
 *   // render the KYC pending card
 * }
 */
export const useVbaHomeCard = (): VbaHomeCard => {
  const { isEligible, isLoading: isEligibilityLoading } = useVbaEligibility();
  const walletAddress = useSelector(selectSelectedVbaWalletAddress);
  const hasUsableAutoramp = Boolean(useSelector(selectUsableVbaAutoramp));
  const sessionStatus = useSelector(selectKycSessionStatus);
  const providerFlowStatus = useSelector(selectKycProviderFlowStatus);
  // Dev-only demo override: honor MM_MONEY_VBA_KYC_STATUS_OVERRIDE for the
  // home card the same way onboarding does (applyVbaDevOverrides). `rejected`
  // forces the terminal card and `retry` forces the needs-more-info card,
  // without vendor-side changes. No-op when the env var is unset, in
  // production builds, or without a stored session.
  const kycStatusOverride = getVbaKycStatusOverride();
  // Memoized so the card memo below sees a stable reference: without it, the
  // dev-override spread would build a new object every render.
  const effectiveSessionStatus = useMemo(
    () =>
      kycStatusOverride && sessionStatus
        ? {
            ...sessionStatus,
            finalStatus: kycStatusOverride,
            kycStatus: kycStatusOverride,
          }
        : sessionStatus,
    [kycStatusOverride, sessionStatus],
  );
  const autoramps = useSelector((state: RootState) => {
    const rampsControllerState = selectRampsControllerState(state);
    return rampsControllerState?.autoramps ?? EMPTY_AUTORAMPS;
  });
  const walletRegistrations = useSelector((state: RootState) => {
    const rampsControllerState = selectRampsControllerState(state);
    return (
      rampsControllerState?.moneyAccountWalletRegistrations ??
      EMPTY_WALLET_REGISTRATIONS
    );
  });

  const [hasAcceptedVendorTerms, setHasAcceptedVendorTerms] = useState(false);
  // Tracks the wallet the acceptance value was read for, so a wallet switch
  // resets to not accepted during the render itself (not one frame later in
  // an effect) and the first render for a new wallet never sees the
  // previous wallet's value.
  const [termsWalletAddress, setTermsWalletAddress] = useState(walletAddress);
  const [hasViewedAccountDetails, setHasViewedAccountDetails] = useState<
    boolean | null
  >(null);
  if (termsWalletAddress !== walletAddress) {
    setTermsWalletAddress(walletAddress);
    setHasAcceptedVendorTerms(false);
    setHasViewedAccountDetails(null);
  }

  useEffect(() => {
    // Treat as not accepted while the first read for this wallet is in flight.
    setHasAcceptedVendorTerms(false);
    if (!walletAddress) {
      return undefined;
    }
    return readVendorTermsAcceptance(walletAddress, setHasAcceptedVendorTerms);
  }, [walletAddress]);

  useEffect(() => {
    // Unknown while the first read for this wallet is in flight.
    setHasViewedAccountDetails(null);
    if (!walletAddress) {
      return undefined;
    }
    const normalizedWallet = walletAddress.toLowerCase();
    const unsubscribe = subscribeVbaAccountDetailsViewed((viewedWallet) => {
      if (viewedWallet === normalizedWallet) {
        setHasViewedAccountDetails(true);
      }
    });
    const cancelRead = readAccountDetailsViewed(walletAddress, (viewed) => {
      // A mark that landed while the read was in flight wins.
      setHasViewedAccountDetails((current) => current === true || viewed);
    });
    return () => {
      unsubscribe();
      cancelRead();
    };
  }, [walletAddress]);

  return useMemo(
    () =>
      getVbaHomeCard({
        isEligible,
        isEligibilityLoading,
        walletAddress,
        sessionStatus: effectiveSessionStatus,
        providerFlowStatus,
        hasAcceptedVendorTerms,
        hasViewedAccountDetails,
        autoramps,
        walletRegistrations,
        hasUsableAutoramp,
      }),
    [
      isEligible,
      isEligibilityLoading,
      walletAddress,
      effectiveSessionStatus,
      providerFlowStatus,
      hasAcceptedVendorTerms,
      hasViewedAccountDetails,
      autoramps,
      walletRegistrations,
      hasUsableAutoramp,
    ],
  );
};

/**
 * Whether focusing Money home should trigger the one-shot KYC session
 * refresh: a KYC session must exist and its `finalStatus` must be
 * non-terminal — the same terminal-status gate the KYC 15s poll uses to
 * decide whether to keep ticking. With no session, or a terminal one, there
 * is nothing to refresh.
 *
 * @param sessionFinalStatus - `KycSessionStatus.finalStatus` when a session
 * is persisted, else `null`.
 * @returns Whether the focus refresh should run.
 */
export const shouldRefreshKycSessionOnFocus = (
  sessionFinalStatus: string | null,
): boolean =>
  sessionFinalStatus !== null &&
  !TERMINAL_SESSION_STATUSES.has(sessionFinalStatus);

/**
 * One-shot KYC session refresh: wire on the Money home screen's
 * `useFocusEffect` to make exactly one `fetchSessionStatusOnce` GET per focus
 * (never the 15s poll, never `hydrateVbaOnboarding`) for an eligible user
 * with a selected Money wallet and a persisted, non-terminal KYC session. A
 * 404 clears the stale KYC state — the session is gone server-side or
 * belongs to another profile — instead of logging on every focus. The gate
 * reads the session from Engine state and the tier through a ref, so no
 * state write rebuilds the callback and re-fires the GET mid-focus.
 */
export const useVbaHomeCardRefresh = (): void => {
  const { isEligible } = useVbaEligibility();
  // Device-capability matrix: every hardware tier skips network work on a
  // known-offline network; `null` (unknown) takes the product default.
  const networkTier = useNetworkTier();
  const walletAddress = useSelector(selectSelectedVbaWalletAddress);
  const networkTierRef = useRef(networkTier);
  networkTierRef.current = networkTier;

  useFocusEffect(
    useCallback(() => {
      if (!isEligible || !walletAddress || networkTierRef.current === 'NONE') {
        return undefined;
      }
      const sessionStatus = Engine.context.KycController.state.sessionStatus;
      if (
        !sessionStatus ||
        !shouldRefreshKycSessionOnFocus(sessionStatus.finalStatus)
      ) {
        return undefined;
      }

      Engine.context.KycController.fetchSessionStatusOnce(
        sessionStatus.id,
      ).catch((error) => {
        if ((error as { httpStatus?: number })?.httpStatus === 404) {
          // Mirrors `hydrateVbaOnboarding`'s own 404 handling: a session
          // the server no longer has (cleared backend-side, or persisted
          // by another profile) must be dropped, not logged — it would
          // otherwise 404 on every focus while the card stays stuck.
          Engine.context.KycController.clearState();
          return;
        }
        Logger.error(error as Error, {
          tags: { feature: 'money-home' },
          context: {
            name: 'useVbaHomeCardRefresh',
            data: { walletAddress },
          },
        });
      });
      return undefined;
    }, [isEligible, walletAddress]),
  );
};

/** Wallets that returned null (404) from account discovery this app session. */
const noSessionDiscoveryWallets = new Set<string>();

/** In-flight discovery requests keyed by normalized wallet address. */
const inFlightDiscoveryByWallet = new Map<
  string,
  Promise<KycSessionStatus | null>
>();

/** Clears module-level account discovery caches between unit tests. */
export const resetVbaAccountDiscoveryForTests = (): void => {
  noSessionDiscoveryWallets.clear();
  inFlightDiscoveryByWallet.clear();
};

/**
 * Checks whether an eligible user whose local splash gate is still open
 * already has a server-side Iron KYC session (for example after a reinstall).
 * A returned session marks `vbaSplashSeen` so the first-time splash is skipped.
 * A null (404) response is remembered per wallet for this app session so
 * repeat Money home focuses do not resend. Errors are ignored and retry on the
 * next focus.
 */
export const useVbaAccountDiscovery = (): void => {
  const { isEligible } = useVbaEligibility();
  const networkTier = useNetworkTier();
  const walletAddress = useSelector(selectSelectedVbaWalletAddress);
  const isUnlocked = useSelector(selectIsUnlocked);
  const isSignedIn = useSelector(selectIsSignedIn);
  const isBasicFunctionalityEnabled = useSelector(
    selectBasicFunctionalityEnabled,
  );
  const store = useStore<RootState>();
  const networkTierRef = useRef(networkTier);
  networkTierRef.current = networkTier;

  useFocusEffect(
    useCallback(() => {
      if (
        !isEligible ||
        !walletAddress ||
        !isUnlocked ||
        !isSignedIn ||
        !isBasicFunctionalityEnabled ||
        networkTierRef.current === 'NONE'
      ) {
        return undefined;
      }

      const normalizedWallet = walletAddress.toLowerCase();
      if (noSessionDiscoveryWallets.has(normalizedWallet)) {
        return undefined;
      }

      if (!shouldShowVbaSplashForState(store.getState())) {
        return undefined;
      }

      let cancelled = false;
      let request = inFlightDiscoveryByWallet.get(normalizedWallet);
      if (!request) {
        const pendingRequest =
          Engine.context.KycController.getSessionStatusForVendor(
            VBA_KYC_VENDOR,
          );
        const clearInFlight = (): void => {
          if (
            inFlightDiscoveryByWallet.get(normalizedWallet) === pendingRequest
          ) {
            inFlightDiscoveryByWallet.delete(normalizedWallet);
          }
        };
        pendingRequest.then(clearInFlight, clearInFlight);
        inFlightDiscoveryByWallet.set(normalizedWallet, pendingRequest);
        request = pendingRequest;
      }

      request
        .then((session) => {
          if (cancelled) {
            return;
          }
          if (session) {
            store.dispatch(setVbaSplashSeen(true));
            return;
          }
          noSessionDiscoveryWallets.add(normalizedWallet);
        })
        .catch(() => {
          // Opportunistic lookup: stay silent on transient errors and retry on
          // the next focus.
        });

      return (): void => {
        cancelled = true;
      };
    }, [
      isBasicFunctionalityEnabled,
      isEligible,
      isSignedIn,
      isUnlocked,
      store,
      walletAddress,
    ]),
  );
};
