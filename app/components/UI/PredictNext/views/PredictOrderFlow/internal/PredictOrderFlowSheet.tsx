import BigNumber from 'bignumber.js';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable } from 'react-native';
import { useSelector } from 'react-redux';
import { Image as ExpoImage } from 'expo-image';
import { v4 as uuidv4 } from 'uuid';
import {
  BannerAlert,
  BannerAlertSeverity,
  BottomSheet,
  Box,
  Button,
  ButtonIcon,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { Skeleton } from '../../../../../../component-library/components-temp/Skeleton';
import {
  PredictAmountDisplay,
  PredictKeypad,
} from '../../../components/PredictAmountEntry';
import { PredictFlowSheetHost } from '../../../components/PredictFlowSheetHost';
import { strings } from '../../../../../../../locales/i18n';
import { selectIsSignedIn } from '../../../../../../selectors/identity';
import Logger from '../../../../../../util/Logger';
import { useBalance } from '../../../hooks/useBalance';
import { useVenueStatus } from '../../../hooks/useVenueStatus';
import {
  getOppositePositionNote,
  resolveOppositePositionSideLabels,
} from './oppositePositionNote';
import { useOppositePosition } from './useOppositePosition';
import { KALSHI_VENUE_ID } from '../../../adapters/remote/KalshiRemoteAdapter';
import { usePredictImplementation } from '../../../implementation';
import { getVenueCapabilitySource } from '../../../capabilities/venueCapabilities';
import { PredictError, PredictErrorCode } from '../../../errors';
import { useRefreshOnClosedMarket } from './useRefreshOnClosedMarket';
import type {
  PredictAmount,
  PredictDecimal,
  PredictEntityId,
  PredictOrderPreview,
  PredictOrderPreviewParams,
  PredictOrderReceipt,
  PredictOrderReview,
  PredictOutcomeSide,
  PredictVenueId,
} from '../../../types';
import { formatCents } from '../../../utils/formatCents';
import { formatUsd } from '../../../utils/formatUsd';
import { openPredictLink } from '../../../utils/openPredictLink';
import { formatContractCount } from '../../../utils/formatShares';
import { sanitizeContractsInput } from '../../../utils/sanitizeContractsInput';
import { sanitizeUsdInput } from '../../../utils/sanitizeUsdInput';
import { formatLastChecked } from '../../../utils/formatLastChecked';
import {
  isPreviewExpired,
  type PredictOrderResolution,
  type PredictOrderService,
} from '../../../services/PredictOrderService';

import {
  useOrderSheetAnalytics,
  type OrderSheetAnalytics,
} from '../analytics/useOrderSheetAnalytics';
import type {
  PredictOrderAmountEntryMethod,
  PredictOrderRefreshTrigger,
} from '../analytics/orderAnalytics';
import { OrderBreakdownSheet } from './OrderBreakdownSheet';
import { formatOdds } from './OrderDetailsRows';
import { OrderQuickAmounts } from './OrderQuickAmounts';
import { OrderQuickContracts } from './OrderQuickContracts';
import {
  OrderNotPlacedOutcome,
  OrderReceiptOutcome,
  OrderReconcilingOutcome,
  getReceiptTitle,
  type OrderCheckStatus,
} from './OrderReceiptOutcome';
import { OrderSummaryRows } from './OrderSummaryRows';
import { PredictOrderFlowTestIds } from './PredictOrderFlow.testIds';
import { useReportBlockedAction } from '../../../analytics/useVenueEvents';

const QUOTE_DEBOUNCE_MS = 500;
const MINIMUM_AMOUNT = 1;
/** The smallest Cash Out count until the signing rules say otherwise: a
 * whole contract, so no count below one is quoted before the rules allow it. */
const DEFAULT_MINIMUM_SELL_CONTRACTS = '1';

/** The user's Order intent, discriminated by the Order Action (ADR-0001):
 * a buy spends USD on an Outcome; a sell — a Cash Out — offers contracts of
 * one held Position, in hundredths, bounded by `maxContracts`. */
export type PredictOrderFlowIntent =
  | {
      action: 'buy';
      /** Canonical identity of the Event the Order sheet was opened from:
       * every buy entry point renders within one Event. */
      eventId: PredictEntityId;
      venueId: PredictVenueId;
      marketId: PredictEntityId;
      side: PredictOutcomeSide;
      outcomeLabel: string;
      eventTitle: string;
      eventImageUrl?: string;
      /** The Event's Category, which location rules may block. */
      category?: string;
      askPrice?: PredictDecimal;
      /** The bought Outcome's own label ("Up", "Yes", "Lakers"), without
       * the threshold line the sheet title adds. Falls back to the localized
       * side when a caller does not supply it. */
      outcomeSideLabel?: string;
      /** The opposite Outcome's own label in the same Market. */
      oppositeOutcomeSideLabel?: string;
    }
  | {
      action: 'sell';
      /** Canonical identity of the Position's Event, when the Position's
       * catalog context is available. */
      eventId?: PredictEntityId;
      venueId: PredictVenueId;
      marketId: PredictEntityId;
      side: PredictOutcomeSide;
      outcomeLabel: string;
      eventTitle: string;
      eventImageUrl?: string;
      /** Display context: the highest current Bid for the Outcome. */
      bidPrice?: PredictDecimal;
      /** The exact size of the held Position, in hundredths of a contract:
       * an over-sell never leaves this sheet. */
      maxContracts: number;
    };

interface PredictOrderFlowSheetProps {
  intent: PredictOrderFlowIntent;
  /** The Predict Order funnel this opening reports into. */
  analytics: OrderSheetAnalytics;
  service: PredictOrderService;
  onClose: () => void;
  /** Leaves for the deposit. Present only when deposits are ready for the Venue. */
  onAddFunds?: () => void;
  /** Asked on the Buy or Cash out tap, before anything is committed. False
   * stops the Commit; the caller shows why. */
  guardCommit?: () => boolean;
  onSetupRequired?: () => void;
}

/** The explicit Order Flow phases: enter the amount, commit, and read the
 * receipt-driven outcome. There is no separate approval step: the Buy or
 * Cash out tap on the amount entry is the approval. A Commit whose answer
 * was lost is `unconfirmed` until a read or the service's observation
 * resolves it, which may prove it `not_placed`. */
type SubmitPhase =
  | 'input'
  | 'submitting'
  | 'unconfirmed'
  | 'receipt'
  | 'not_placed';

type ManualCheck =
  | { kind: 'idle' }
  | { kind: 'unchanged'; at: number }
  | { kind: 'failed' };

const IDLE_CHECK: ManualCheck = { kind: 'idle' };

const MINUTE_MS = 60_000;

/** Receipt statuses whose true outcome the backend is still resolving. */
const isUnresolvedReceipt = (receipt: PredictOrderReceipt): boolean =>
  receipt.status === 'pending' ||
  receipt.status === 'submitted' ||
  receipt.status === 'reconciliation_required';

/** The venue refused the Preview itself, not the order: the sheet offers
 * the same re-quote as for a locally expired quote, never a failure. */
const isPreviewRefusal = (code: PredictErrorCode): boolean =>
  code === PredictErrorCode.PREVIEW_EXPIRED ||
  code === PredictErrorCode.ORDER_PREVIEW_MISMATCH;

/** A Cash Out chip as `amount_entry_method`. */
const SELL_PRESET_METHOD: Record<
  'quarter' | 'half' | 'max',
  PredictOrderAmountEntryMethod
> = { quarter: 'preset_25', half: 'preset_50', max: 'max' };

/** An amount as keypad input: whole cents, no trailing '.00'. */
const toAmountInput = (value: BigNumber): string =>
  value.toFixed(2).replace(/\.00$/u, '');

/** Why the user pressed Refresh, as `Predict Order`'s refresh trigger. */
const readRefreshReason = (
  isExpired: boolean,
  isSigningRefusal: boolean,
): PredictOrderRefreshTrigger => {
  if (isExpired) {
    return 'expired';
  }
  if (isSigningRefusal) {
    return 'signing_refused';
  }
  return 'quote_error';
};

export const PredictOrderFlowSheet = ({
  intent,
  analytics,
  service,
  onClose,
  onAddFunds,
  guardCommit,
  onSetupRequired,
}: PredictOrderFlowSheetProps) => {
  const tw = useTailwind();
  const orderAnalytics = useOrderSheetAnalytics(analytics);
  const sheetRef = useRef<React.ComponentRef<typeof BottomSheet>>(null);
  const breakdownSheetRef =
    useRef<React.ComponentRef<typeof BottomSheet>>(null);

  const [amount, setAmount] = useState('');
  const [contracts, setContracts] = useState('');
  const [quoteNonce, setQuoteNonce] = useState(0);
  const [isKeypadOpen, setIsKeypadOpen] = useState(false);
  const [preview, setPreview] = useState<PredictOrderPreview | null>(null);
  const [quoteError, setQuoteError] = useState<PredictError | null>(null);
  useEffect(() => {
    if (quoteError?.code === PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED) {
      onSetupRequired?.();
    }
  }, [quoteError, onSetupRequired]);
  const [isQuoting, setIsQuoting] = useState(false);
  const [isBreakdownVisible, setIsBreakdownVisible] = useState(false);
  const [phase, setPhase] = useState<SubmitPhase>('input');
  const [receipt, setReceipt] = useState<PredictOrderReceipt | null>(null);
  const [isRechecking, setIsRechecking] = useState(false);
  const [manualCheck, setManualCheck] = useState<ManualCheck>(IDLE_CHECK);
  const [checkClock, setCheckClock] = useState(() => Date.now());
  const [commitError, setCommitError] = useState<PredictError | null>(null);
  const { reportBlocked, resetAttempts: resetBlockedAttempts } =
    useReportBlockedAction(intent.venueId, 'order_sheet');
  // Read from the quote effect without re-running it: a new callback
  // identity must never re-quote.
  const reportQuoteBlockedRef = useRef<(error: PredictError) => void>(
    () => undefined,
  );
  reportQuoteBlockedRef.current = (error: PredictError) =>
    // One open sheet is one attempt: re-quoting as the amount changes is
    // not another.
    reportBlocked(error, intent.action, {
      attemptKey: 'quote',
      resolutionOffered:
        onAddFunds && error.code === PredictErrorCode.INSUFFICIENT_BALANCE
          ? 'deposit'
          : 'retry',
    });
  // This sheet's Commit lost its answer, so a `not_placed` resolution is the
  // answer to "did I buy", not a refused quote.
  const isOutcomeUnknownRef = useRef(false);
  // Counts resolutions, so a check that failed while the service resolved
  // the operation does not report the failure over its outcome.
  const resolutionCountRef = useRef(0);
  // A Commit rejected as `preview_expired` marks the quote expired even when
  // the client clock disagrees: the venue is authoritative.
  const [venueExpired, setVenueExpired] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const requestIdRef = useRef(0);
  // Unregisters this sheet as the surface showing a committed operation.
  // While registered, the operation's resolution lands here instead of in
  // the completion notification.
  const releasePresentationRef = useRef<(() => void) | null>(null);
  const [hasCommitted, setHasCommitted] = useState(false);

  // VoiceOver ignores RN live regions on iOS, so announce commit errors
  // explicitly whenever they become visible (including retries, since
  // handleCommit clears commitError before each attempt).
  const visibleCommitErrorMessage =
    commitError !== null && phase === 'input' ? commitError.message : null;
  const isReconciling =
    phase === 'unconfirmed' ||
    (phase === 'receipt' && receipt !== null && isUnresolvedReceipt(receipt));
  const checkFailureMessage =
    manualCheck.kind === 'failed'
      ? strings('predict_next.order_receipt.check_failed')
      : undefined;
  const lastCheckedAt =
    isReconciling && manualCheck.kind === 'unchanged'
      ? manualCheck.at
      : undefined;
  let checkStatus: OrderCheckStatus | undefined;
  if (checkFailureMessage) {
    checkStatus = {
      message: checkFailureMessage,
      testID: PredictOrderFlowTestIds.CHECK_FAILED,
    };
  } else if (lastCheckedAt !== undefined) {
    checkStatus = {
      message: formatLastChecked(lastCheckedAt, checkClock),
      testID: PredictOrderFlowTestIds.CHECK_UNCHANGED,
    };
  }
  const announcement =
    phase === 'not_placed'
      ? strings('predict_next.order_notification.not_placed_title')
      : visibleCommitErrorMessage;

  useEffect(() => {
    if (announcement) {
      AccessibilityInfo.announceForAccessibility(announcement);
    }
  }, [announcement]);

  // The reconciling title is spoken once on entry, and the outcome once when
  // it arrives: the open sheet suppresses the completion toast, so this is
  // the only place a screen reader user hears it. Each manual check
  // announces its own result in handleKeepChecking.
  const wasReconcilingRef = useRef(false);
  useEffect(() => {
    const wasReconciling = wasReconcilingRef.current;
    wasReconcilingRef.current = isReconciling;
    if (isReconciling && !wasReconciling) {
      AccessibilityInfo.announceForAccessibility(
        strings('predict_next.order_receipt.reconciling_title'),
      );
    } else if (
      !isReconciling &&
      wasReconciling &&
      phase === 'receipt' &&
      receipt
    ) {
      AccessibilityInfo.announceForAccessibility(getReceiptTitle(receipt));
    }
  }, [isReconciling, phase, receipt]);

  useEffect((): (() => void) | undefined => {
    if (lastCheckedAt === undefined) {
      return undefined;
    }
    const elapsed = Math.max(Date.now() - lastCheckedAt, 0);
    const timeout = setTimeout(
      () => setCheckClock(Date.now()),
      MINUTE_MS - (elapsed % MINUTE_MS),
    );
    return () => clearTimeout(timeout);
  }, [lastCheckedAt, checkClock]);

  // The sheet's Venue must still be the Active Venue. When it is not, the
  // service has already cancelled every uncommitted Preview, so the sheet
  // drops its quote and disables every action except closing.
  const implementation = usePredictImplementation();
  const isStale = !(
    implementation.status === 'ready' &&
    implementation.implementation === 'next' &&
    implementation.venueId === intent.venueId
  );

  useEffect(() => {
    if (isStale) {
      orderAnalytics.venueChanged();
    }
  }, [isStale, orderAnalytics]);

  const releasePresentation = useCallback(() => {
    releasePresentationRef.current?.();
    releasePresentationRef.current = null;
    setHasCommitted(false);
  }, []);

  useEffect(
    () => () => {
      // Closing the sheet hands a committed operation to the completion
      // notification; the service keeps observing it.
      releasePresentationRef.current?.();
      releasePresentationRef.current = null;
    },
    [],
  );

  /** The service resolved the operation this sheet shows, possibly from its
   * background observation after this sheet's own Commit call returned. */
  const handleResolution = useCallback(
    ({ outcome, previewId }: PredictOrderResolution) => {
      resolutionCountRef.current += 1;
      setManualCheck(IDLE_CHECK);
      if (outcome.status === 'settled') {
        setCommitError(null);
        setReceipt(outcome.receipt);
        setPhase('receipt');
        return;
      }
      if (isOutcomeUnknownRef.current) {
        setCommitError(null);
        setPhase('not_placed');
        return;
      }
      setPhase('input');
      if (isPreviewRefusal(outcome.code)) {
        setCommitError(null);
        setVenueExpired(true);
      } else {
        const error = PredictError.from(outcome.code);
        setCommitError(error);
        reportBlocked(error, intent.action, {
          attemptKey: previewId,
          resolutionOffered: 'retry',
        });
      }
    },
    [intent.action, reportBlocked],
  );

  const isSignedIn = useSelector(selectIsSignedIn);
  const showOrderControls = intent.action === 'sell' || isSignedIn;
  const oppositePosition = useOppositePosition({
    venueId: intent.venueId,
    marketId: intent.marketId,
    side: intent.side,
    // Opposite-side netting is Kalshi-specific; a stale sheet must not
    // keep paginating the previous Venue's Positions.
    enabled:
      intent.action === 'buy' &&
      showOrderControls &&
      !isStale &&
      intent.venueId === KALSHI_VENUE_ID,
  });
  const balanceQuery = useBalance(intent.venueId);
  const availableBalance = balanceQuery.data?.available;
  const venueStatusQuery = useVenueStatus(intent.venueId);
  const termsUrl = venueStatusQuery.data?.termsUrl;
  // The client-owned Venue display name names the venue in the buy terms
  // line; an unknown Venue keeps the generic copy.
  const venueDisplayName = getVenueCapabilitySource(
    intent.venueId,
  )?.displayName;

  useEffect(() => {
    sheetRef.current?.onOpenBottomSheet();
  }, []);

  useEffect(() => {
    setAmount('');
    setContracts('');
    setQuoteNonce(0);
    setIsKeypadOpen(false);
    setPreview(null);
    setQuoteError(null);
    setIsQuoting(false);
    setIsBreakdownVisible(false);
    setPhase('input');
    setReceipt(null);
    setIsRechecking(false);
    setManualCheck(IDLE_CHECK);
    setCommitError(null);
    isOutcomeUnknownRef.current = false;
    setVenueExpired(false);
    requestIdRef.current += 1;
    releasePresentation();
    resetBlockedAttempts();
  }, [intent, releasePresentation, resetBlockedAttempts]);

  // Pre-submit work dies with the Venue change: a quote that was never
  // committed goes back to an empty amount entry.
  useEffect(() => {
    if (!isStale || hasCommitted) {
      return;
    }
    requestIdRef.current += 1;
    setPreview(null);
    setQuoteError(null);
    setIsQuoting(false);
    setIsKeypadOpen(false);
    setIsBreakdownVisible(false);
    setPhase('input');
  }, [hasCommitted, isStale]);

  // The smallest count the Venue's signing rules let a Cash Out sign. Until
  // they are read, or when none are available, it is one whole contract.
  const [minimumSellContracts, setMinimumSellContracts] =
    useState<PredictAmount>();
  useEffect(() => {
    if (intent.action !== 'sell') {
      return undefined;
    }
    let current = true;
    service
      .getMinimumSellContracts(intent.venueId)
      .then((minimum) => {
        if (current) {
          setMinimumSellContracts(minimum);
        }
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [intent.action, intent.venueId, service]);
  const minimumContracts =
    minimumSellContracts ?? DEFAULT_MINIMUM_SELL_CONTRACTS;

  const maxContracts = intent.action === 'sell' ? intent.maxContracts : 0;
  const contractCount = useMemo(
    () => new BigNumber(contracts || '0'),
    [contracts],
  );
  const isOverSell =
    intent.action === 'sell' && contractCount.isGreaterThan(maxContracts);
  const isEnteredContracts = intent.action === 'sell' && contracts.length > 0;

  const isQuotable =
    intent.action === 'buy'
      ? showOrderControls &&
        /^\d{1,9}(\.\d{1,2})?$/u.test(amount) &&
        Number(amount) >= MINIMUM_AMOUNT
      : /^\d{1,9}(\.\d{1,2})?$/u.test(contracts) &&
        contractCount.isGreaterThanOrEqualTo(minimumContracts) &&
        !isOverSell;
  const isBelowMinimum = intent.action === 'buy' && /^0\./u.test(amount);

  useEffect(() => {
    requestIdRef.current += 1;
    // While the sheet presents a Commit it never re-quotes: a buy that did
    // not settle keeps the Preview it committed until the user edits the
    // amount or refreshes.
    if (phase !== 'input' || isStale || hasCommitted) {
      setIsQuoting(false);
      return;
    }
    // The venue's expiry applied to the Preview being replaced.
    setVenueExpired(false);
    if (!isQuotable) {
      setIsBreakdownVisible(false);
      setIsQuoting(false);
      setPreview(null);
      setQuoteError(null);
      return;
    }
    const requestId = requestIdRef.current;
    const quoteAbort = new AbortController();
    setIsQuoting(true);
    setQuoteError(null);
    setCommitError(null);
    const timeout = setTimeout(() => {
      const idempotencyKey = uuidv4();
      // The quote's `client_order_id`.
      orderAnalytics.previewRequested(idempotencyKey);
      // A buy amount is the maximum spend, fees included: the backend sizes
      // the quote so its total debit never exceeds it.
      const params: PredictOrderPreviewParams =
        intent.action === 'buy'
          ? {
              marketId: intent.marketId,
              side: intent.side,
              action: 'buy',
              amount: amount as PredictAmount,
              idempotencyKey,
            }
          : {
              marketId: intent.marketId,
              side: intent.side,
              action: 'sell',
              contracts: contracts as PredictAmount,
              idempotencyKey,
            };
      service
        .requestQuote(intent.venueId, params, { signal: quoteAbort.signal })
        .then((quote) => {
          if (requestIdRef.current !== requestId || quoteAbort.signal.aborted) {
            return;
          }
          setPreview(quote);
          setNow(Date.now());
          orderAnalytics.previewViewed(quote);
        })
        .catch((error: PredictError) => {
          // Aborted by the cleanup: the sheet closed or the input moved on.
          // Neither is a quote failure, so nothing is shown or reported.
          if (requestIdRef.current !== requestId || quoteAbort.signal.aborted) {
            return;
          }
          // Every rejection, `insufficient_balance` included, is a product
          // state with a Refresh. Nothing re-requests on its own, so a
          // rejected amount (Max included) never loops.
          setPreview(null);
          setQuoteError(error);
          reportQuoteBlockedRef.current(error);
          orderAnalytics.previewFailed(
            error instanceof PredictError
              ? error.code
              : PredictErrorCode.UNKNOWN,
          );
        })
        .finally(() => {
          if (requestIdRef.current === requestId) {
            setIsQuoting(false);
          }
        });
    }, QUOTE_DEBOUNCE_MS);

    return () => {
      clearTimeout(timeout);
      // A superseded quote is never needed again.
      quoteAbort.abort();
    };
  }, [
    amount,
    contracts,
    hasCommitted,
    intent,
    isQuotable,
    isStale,
    orderAnalytics,
    phase,
    quoteNonce,
    service,
  ]);

  useEffect(() => {
    if (!preview) {
      return;
    }
    const remaining = Date.parse(preview.expiresAt) - now;
    if (remaining <= 0) {
      return;
    }
    const timeout = setTimeout(() => setNow(Date.now()), remaining);
    return () => clearTimeout(timeout);
  }, [preview, now]);

  /** The worst case the phone would sign, from the profile's invariant: the
   * figures Price details shows. Undefined while it is computed or when the
   * profile refuses the order, which keeps Buy and Cash out disabled. */
  const [signedDisplay, setSignedDisplay] = useState<PredictOrderReview>();
  useEffect(() => {
    setSignedDisplay(undefined);
    if (!showOrderControls || !preview) {
      return undefined;
    }
    let current = true;
    service
      .reviewPreview(intent.venueId, preview.previewId)
      .then((display) => {
        if (current) {
          setSignedDisplay(display);
        }
      })
      .catch((error: unknown) => {
        Logger.log('PredictNext: the signing profile refused the quote', error);
        if (current) {
          // Say why the commit stays disabled: this quote cannot be signed,
          // and a fresh quote is the way forward.
          setCommitError(PredictError.from(PredictErrorCode.QUOTE_UNAVAILABLE));
          orderAnalytics.previewFailed(PredictErrorCode.VENUE_SIGNING_REFUSED);
        }
      });
    return () => {
      current = false;
    };
  }, [intent.venueId, orderAnalytics, preview, service, showOrderControls]);

  // The signed figures for the Preview on screen, never a previous quote's.
  const currentReview =
    preview !== null && signedDisplay?.previewId === preview.previewId
      ? signedDisplay
      : undefined;

  const isExpired =
    venueExpired || (preview !== null && isPreviewExpired(preview, now));
  const expiredPreviewId =
    isExpired && !venueExpired && phase === 'input'
      ? preview?.previewId
      : undefined;
  useEffect(() => {
    if (expiredPreviewId) {
      orderAnalytics.previewExpired(
        expiredPreviewId,
        PredictErrorCode.PREVIEW_EXPIRED,
        'preview',
      );
    }
  }, [expiredPreviewId, orderAnalytics]);
  const isSigningRefusal =
    commitError?.code === PredictErrorCode.QUOTE_UNAVAILABLE &&
    currentReview === undefined;
  const balance = useMemo(() => {
    if (availableBalance === undefined) {
      return undefined;
    }
    const parsed = new BigNumber(availableBalance);
    return parsed.isFinite() ? parsed : undefined;
  }, [availableBalance]);
  const refreshBalance = (): void => {
    balanceQuery.refetch().catch(() => undefined);
  };
  const exceedsBalance =
    intent.action === 'buy' && Boolean(balance?.isLessThan(amount || '0'));
  const needsFunds =
    intent.action === 'buy' &&
    (Boolean(balance?.isZero()) ||
      exceedsBalance ||
      quoteError?.code === PredictErrorCode.INSUFFICIENT_BALANCE);
  const canReview =
    !exceedsBalance &&
    phase === 'input' &&
    preview !== null &&
    !isQuoting &&
    !isExpired &&
    !isStale;
  const canRefresh =
    !isStale &&
    !exceedsBalance &&
    (isExpired || Boolean(quoteError) || isSigningRefusal);

  // A Market that stopped trading (an Up/Down window that just closed) is
  // refused with the message below. Reading its Feeds again, once per Event,
  // moves the surface behind the sheet on to the next window.
  useRefreshOnClosedMarket(
    intent.venueId,
    intent.eventId,
    (commitError ?? quoteError)?.code,
  );

  /** Leaves the Commit the amount entry shows after an order that did not
   * settle: the sheet stops presenting it, so the amount quotes again. */
  const leaveCommit = useCallback(() => {
    releasePresentation();
    setCommitError(null);
  }, [releasePresentation]);

  const handleRefresh = useCallback(() => {
    if (isStale) {
      return;
    }
    leaveCommit();
    // Refresh is the user trying again: a new attempt.
    resetBlockedAttempts();
    orderAnalytics.refreshRequested(
      readRefreshReason(isExpired, isSigningRefusal),
    );
    setQuoteNonce((nonce) => nonce + 1);
  }, [
    isExpired,
    isSigningRefusal,
    isStale,
    leaveCommit,
    orderAnalytics,
    resetBlockedAttempts,
  ]);

  /** A re-quote from a receipt outcome: fresh quote for the entered amount,
   * discarding the receipt. */
  const handleRequote = useCallback(() => {
    if (isStale) {
      return;
    }
    releasePresentation();
    isOutcomeUnknownRef.current = false;
    setManualCheck(IDLE_CHECK);
    setReceipt(null);
    setPhase('input');
    orderAnalytics.refreshRequested('requote_after_receipt');
    setQuoteNonce((nonce) => nonce + 1);
  }, [isStale, orderAnalytics, releasePresentation]);

  /** A buy or a Cash Out commits straight from the amount entry, and only
   * once the phone has checked what it would sign for the Preview on
   * screen. A dispatched order is only observed. */
  const canCommit = canReview && currentReview !== undefined;

  /** A Commit whose answer was lost may have landed. One read before saying
   * anything: the backend usually holds the receipt already. Without an
   * approval the service only reads, so this can never place a second
   * Order. */
  const readUnconfirmedOrder = useCallback(
    async (previewId: string) => {
      isOutcomeUnknownRef.current = true;
      try {
        const observed = await service.commitPreview(intent.venueId, previewId);
        setReceipt(observed);
        setPhase('receipt');
      } catch {
        // A resolution that landed meanwhile already chose the phase.
        setPhase((current) => {
          if (current !== 'submitting') {
            return current;
          }
          orderAnalytics.submitResultUnknown(previewId);
          return 'unconfirmed';
        });
      }
    },
    [intent.venueId, orderAnalytics, service],
  );

  /** A Commit the service refused or failed, after the whole-Commit
   * outcomes are handled: report the block, then show the refusal or the
   * not-placed state. */
  const handleCommitFailure = useCallback(
    (error: unknown, previewId: string) => {
      // The service proved this attempt unsent: the preview may be approved
      // again, or re-quoted.
      setPhase('input');
      reportBlocked(error, intent.action, {
        attemptKey: previewId,
        resolutionOffered: 'retry',
      });
      if (error instanceof PredictError && isPreviewRefusal(error.code)) {
        orderAnalytics.previewExpired(previewId, error.code, 'submit');
        setCommitError(null);
        setVenueExpired(true);
        return;
      }
      orderAnalytics.notPlaced(
        previewId,
        error instanceof PredictError ? error.code : PredictErrorCode.UNKNOWN,
      );
      setCommitError(
        error instanceof PredictError
          ? error
          : PredictError.from(PredictErrorCode.UNKNOWN),
      );
    },
    [intent.action, orderAnalytics, reportBlocked],
  );

  /** Commits the approved Preview from the Buy or Cash out tap. The Commit
   * sends nothing but the Preview reference; the service coalesces repeated
   * commits and observes in-progress operations, so this never places a
   * second Order. A stale sheet never commits: the service keeps observing
   * an ambiguous Commit in the background. */
  const handleCommit = useCallback(async () => {
    if (!canCommit || !preview) {
      return;
    }
    if (!signedDisplay) {
      // Nothing the phone checked can be signed: Confirm stays disabled,
      // and this is the same refusal if it is reached anyway.
      setCommitError(PredictError.from(PredictErrorCode.UNKNOWN));
      return;
    }
    if (guardCommit && !guardCommit()) {
      return;
    }
    setIsKeypadOpen(false);
    setCommitError(null);
    isOutcomeUnknownRef.current = false;
    setPhase('submitting');
    if (!releasePresentationRef.current) {
      // Registered before the Commit is dispatched, so its resolution can
      // never reach the completion notification while this sheet shows it.
      releasePresentationRef.current = service.presentOperation(
        preview.previewId,
        handleResolution,
      );
      setHasCommitted(true);
    }
    orderAnalytics.submitted(preview.previewId);
    try {
      const committed = await service.commitPreview(
        intent.venueId,
        preview.previewId,
        { kind: 'user-approved' },
      );
      setReceipt(committed);
      setPhase('receipt');
    } catch (error) {
      if (
        error instanceof PredictError &&
        error.code === PredictErrorCode.ORDER_OUTCOME_UNKNOWN
      ) {
        await readUnconfirmedOrder(preview.previewId);
        return;
      }
      handleCommitFailure(error, preview.previewId);
    }
  }, [
    canCommit,
    guardCommit,
    handleCommitFailure,
    handleResolution,
    intent.venueId,
    orderAnalytics,
    preview,
    readUnconfirmedOrder,
    service,
    signedDisplay,
  ]);

  /** Observes a committed operation whose outcome is still open: an
   * unresolved receipt, or a Commit whose response was lost. Observing
   * never submits and never signs a Commit. */
  const handleKeepChecking = useCallback(async () => {
    const previewId =
      receipt?.previewId ??
      (phase === 'unconfirmed' ? preview?.previewId : undefined);
    if (!previewId || isStale) {
      return;
    }
    setIsRechecking(true);
    setManualCheck(IDLE_CHECK);
    const resolutions = resolutionCountRef.current;
    // The operation is already committed: this reads its receipt. It starts
    // first, so the recovery round below skips the operation rather than
    // reading it twice.
    const read = service.commitPreview(intent.venueId, previewId);
    // Restarts the background observation even after its budget paused; a
    // resolution it finds reaches the sheet through handleResolution. Not
    // awaited: the round can take long, and this check is only the read,
    // which reports its own failure.
    (async () => {
      await service.refreshRecovery(intent.venueId);
    })().catch(() => undefined);
    try {
      const observed = await read;
      if (
        resolutionCountRef.current !== resolutions ||
        !releasePresentationRef.current
      ) {
        return;
      }
      setReceipt(observed);
      setPhase('receipt');
      if (isUnresolvedReceipt(observed)) {
        // Announce every manual check, even when the status text is unchanged.
        const checkedAt = Date.now();
        setCheckClock(checkedAt);
        setManualCheck({ kind: 'unchanged', at: checkedAt });
        AccessibilityInfo.announceForAccessibility(
          strings('predict_next.order_receipt.check_unchanged_just_now'),
        );
      }
    } catch {
      if (
        resolutionCountRef.current === resolutions &&
        releasePresentationRef.current
      ) {
        setManualCheck({ kind: 'failed' });
        AccessibilityInfo.announceForAccessibility(
          strings('predict_next.order_receipt.check_failed'),
        );
      }
    } finally {
      setIsRechecking(false);
    }
  }, [intent.venueId, isStale, phase, preview, receipt, service]);

  useEffect(() => {
    if (receipt) {
      orderAnalytics.receiptShown(receipt);
    }
  }, [orderAnalytics, receipt]);

  const isAmountEditable = phase === 'input' && !isStale;

  const handleKeypadOpen = useCallback(() => {
    if (!isAmountEditable) {
      return;
    }
    setIsKeypadOpen(true);
  }, [isAmountEditable]);
  const canShowDetails = preview !== null && !isQuoting;
  const handleBreakdownPress = useCallback(() => {
    if (!canShowDetails) {
      return;
    }
    orderAnalytics.interacted('price_details_opened');
    setIsBreakdownVisible(true);
  }, [canShowDetails, orderAnalytics]);
  const handleBreakdownClose = useCallback(
    () => setIsBreakdownVisible(false),
    [],
  );
  const handleKeyPress = useCallback(
    (key: string) => {
      if (!isAmountEditable) {
        return;
      }
      leaveCommit();
      orderAnalytics.amountEntered('keypad');
      if (intent.action === 'sell') {
        setContracts((current) => sanitizeContractsInput(`${current}${key}`));
        return;
      }
      setAmount((current) => {
        const next = sanitizeUsdInput(`${current}${key}`);
        const digitCount = next.match(/\d/gu)?.length ?? 0;
        return digitCount > 9 ? current : next;
      });
    },
    [intent.action, isAmountEditable, leaveCommit, orderAnalytics],
  );
  const handleDelete = useCallback(() => {
    if (!isAmountEditable) {
      return;
    }
    leaveCommit();
    orderAnalytics.amountEntered('keypad');
    if (intent.action === 'sell') {
      setContracts((current) => current.slice(0, -1));
      return;
    }
    setAmount((current) => sanitizeUsdInput(current.slice(0, -1)));
  }, [intent.action, isAmountEditable, leaveCommit, orderAnalytics]);
  /** Sets the entered amount to a dollar quick-amount chip's value. */
  const handleSetAmount = useCallback(
    (next: BigNumber, preset: '10' | '25' | '50') => {
      if (!isAmountEditable) {
        return;
      }
      leaveCommit();
      orderAnalytics.amountEntered(`preset_usd_${preset}`);
      setAmount(sanitizeUsdInput(toAmountInput(next)));
    },
    [isAmountEditable, leaveCommit, orderAnalytics],
  );
  /** Sets the whole available balance, floored to cents. The amount is the
   * maximum spend fees included, so the backend quotes a debit within it.
   * The chip is disabled below the minimum, so this never sets less. */
  const handleMaxAmount = useCallback(() => {
    if (!isAmountEditable || !balance) {
      return;
    }
    const maxAmount = balance.decimalPlaces(2, BigNumber.ROUND_DOWN);
    leaveCommit();
    orderAnalytics.amountEntered('max');
    setAmount(sanitizeUsdInput(toAmountInput(maxAmount)));
  }, [balance, isAmountEditable, leaveCommit, orderAnalytics]);
  /** Sets a quick-contract chip's count, in hundredths. */
  const handleSetContracts = useCallback(
    (next: BigNumber, preset: 'quarter' | 'half' | 'max') => {
      if (!isAmountEditable) {
        return;
      }
      leaveCommit();
      orderAnalytics.amountEntered(SELL_PRESET_METHOD[preset]);
      setContracts(sanitizeContractsInput(next.toFixed()));
    },
    [isAmountEditable, leaveCommit, orderAnalytics],
  );

  useEffect(() => {
    if (isBreakdownVisible) {
      breakdownSheetRef.current?.onOpenBottomSheet();
    }
  }, [isBreakdownVisible]);

  const handleTermsPress = useCallback(() => {
    if (!termsUrl) {
      return;
    }
    orderAnalytics.interacted('venue_terms_opened');
    // Opening the terms page must never break the Order flow; the helper
    // logs a failure, so nothing is left to handle here.
    openPredictLink(termsUrl).catch(() => undefined);
  }, [orderAnalytics, termsUrl]);

  /** Closes the sheet, reporting how. A close that unmounts the sheet
   * first is reported once, by the first path that ran. */
  const closeWith = useCallback(
    (method: 'back_button' | 'swipe' | 'hardware_back' | 'done') => () => {
      orderAnalytics.dismissed(method);
      onClose();
    },
    [onClose, orderAnalytics],
  );
  const closeFromButton = useMemo(() => closeWith('back_button'), [closeWith]);
  const closeFromSwipe = useMemo(() => closeWith('swipe'), [closeWith]);
  const closeFromHardwareBack = useMemo(
    () => closeWith('hardware_back'),
    [closeWith],
  );
  const closeFromDone = useMemo(() => closeWith('done'), [closeWith]);
  const handleAddFunds = useMemo(
    () =>
      onAddFunds
        ? () => {
            orderAnalytics.interacted('add_funds_clicked');
            orderAnalytics.dismissed('add_funds');
            onAddFunds();
          }
        : undefined,
    [onAddFunds, orderAnalytics],
  );

  const contextPrice =
    intent.action === 'buy' ? intent.askPrice : intent.bidPrice;
  const displayedPrice = isQuoting
    ? contextPrice
    : (preview?.averagePrice ?? contextPrice);
  const buyOdds =
    intent.action === 'buy' ? formatOdds(displayedPrice) : undefined;
  const oppositePositionNote = useMemo(() => {
    const buyPreview = preview?.action === 'buy' ? preview : undefined;
    if (
      intent.action !== 'buy' ||
      !oppositePosition ||
      !buyPreview ||
      isQuoting ||
      !new BigNumber(buyPreview.requestedAmount).isEqualTo(amount)
    ) {
      return undefined;
    }
    const { heldSideLabel, boughtSideLabel } =
      resolveOppositePositionSideLabels({
        boughtSide: intent.side,
        boughtLabels: [intent.outcomeSideLabel],
        heldLabels: [
          intent.oppositeOutcomeSideLabel,
          oppositePosition.context?.outcomeLabel,
        ],
      });
    return getOppositePositionNote({
      heldShares: oppositePosition.shares,
      orderShares: buyPreview.estimatedContracts,
      heldSideLabel,
      boughtSideLabel,
    });
  }, [amount, intent, isQuoting, oppositePosition, preview]);
  const toWinLabel = formatUsd(
    preview?.action === 'buy' ? preview.potentialPayout : '0.00',
  );
  const netProceedsLabel = formatUsd(
    preview?.action === 'sell' && !isQuoting
      ? preview.estimatedNetProceeds
      : '0.00',
  );
  const balanceLabel = balance?.toFormat(2, BigNumber.ROUND_DOWN);

  const statusMessage = useMemo(() => {
    if (isStale) {
      return (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          className="text-center"
          testID={PredictOrderFlowTestIds.VENUE_CHANGED}
        >
          {strings('predict_next.order_preview.venue_changed')}
        </Text>
      );
    }
    // Sell-mode input validation runs first: an over-sell or a zero count
    // never reaches the quote, so its message outranks quote states.
    if (intent.action === 'sell') {
      if (isOverSell) {
        return (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.ErrorDefault}
            className="text-center"
            testID={PredictOrderFlowTestIds.CONTRACTS_INPUT_ERROR}
          >
            {strings('predict_next.order_preview.over_sell', {
              contracts: formatContractCount(maxContracts),
            })}
          </Text>
        );
      }
      if (isEnteredContracts && contractCount.isLessThan(minimumContracts)) {
        return (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.ErrorDefault}
            className="text-center"
            testID={PredictOrderFlowTestIds.CONTRACTS_INPUT_ERROR}
          >
            {strings('predict_next.order_preview.minimum_sell_contracts', {
              contracts: formatContractCount(minimumContracts),
            })}
          </Text>
        );
      }
    } else if (!isQuotable) {
      return isBelowMinimum ? (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.ErrorDefault}
          className="text-center"
        >
          {strings('predict_next.order_preview.minimum_amount', {
            amount: MINIMUM_AMOUNT,
          })}
        </Text>
      ) : null;
    }
    if (isQuoting) {
      return null;
    }
    if (quoteError) {
      return (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.ErrorDefault}
          className="text-center"
          testID={PredictOrderFlowTestIds.ERROR}
        >
          {quoteError.message}
        </Text>
      );
    }
    // A Commit in flight outlives its quote: the expiry no longer applies.
    if (preview && isExpired && phase === 'input') {
      return (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          className="text-center"
          testID={PredictOrderFlowTestIds.EXPIRED}
        >
          {strings('predict_next.order_preview.expired')}
        </Text>
      );
    }
    return null;
  }, [
    contractCount,
    intent.action,
    isBelowMinimum,
    isEnteredContracts,
    isExpired,
    isOverSell,
    isQuotable,
    isQuoting,
    isStale,
    maxContracts,
    minimumContracts,
    phase,
    preview,
    quoteError,
  ]);

  const renderCta = () => {
    if (phase === 'submitting') {
      return (
        <Box
          className="h-12 flex-row items-center justify-center gap-2"
          testID={PredictOrderFlowTestIds.SUBMITTING}
        >
          <ActivityIndicator size="small" />
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings('predict_next.order_preview.submitting')}
          </Text>
        </Box>
      );
    }
    if (!showOrderControls) {
      return null;
    }
    if (canRefresh) {
      return (
        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={handleRefresh}
          testID={PredictOrderFlowTestIds.REFRESH}
        >
          {strings('predict_next.order_preview.refresh')}
        </Button>
      );
    }
    const actionLabel =
      intent.action === 'buy'
        ? strings('predict_next.order_preview.buy')
        : strings('predict_next.order_preview.cash_out');
    return (
      <Button
        variant={ButtonVariant.Primary}
        size={ButtonSize.Lg}
        isFullWidth
        onPress={() => {
          handleCommit().catch(() => undefined);
        }}
        isDisabled={!canCommit}
        testID={PredictOrderFlowTestIds.REVIEW}
      >
        {exceedsBalance
          ? strings('predict_next.order_preview.insufficient_balance')
          : actionLabel}
      </Button>
    );
  };

  const keepChecking = (): void => {
    orderAnalytics.interacted('keep_checking_clicked');
    handleKeepChecking().catch(() => undefined);
  };
  let outcome: React.ReactNode = null;
  if (phase === 'receipt' && receipt) {
    outcome = (
      <OrderReceiptOutcome
        receipt={receipt}
        outcomeLabel={intent.outcomeLabel}
        quotedPrice={preview ? formatCents(preview.averagePrice) : ''}
        isRechecking={isRechecking}
        areActionsDisabled={isStale}
        checkStatus={checkStatus}
        onKeepChecking={keepChecking}
        onRequote={handleRequote}
        onDone={closeFromDone}
      />
    );
  } else if (phase === 'unconfirmed') {
    outcome = (
      <OrderReconcilingOutcome
        isRechecking={isRechecking}
        areActionsDisabled={isStale}
        checkStatus={checkStatus}
        onKeepChecking={keepChecking}
        onDone={closeFromDone}
      />
    );
  } else if (phase === 'not_placed') {
    outcome = (
      <OrderNotPlacedOutcome
        action={intent.action}
        areActionsDisabled={isStale}
        onRequote={handleRequote}
      />
    );
  }

  return (
    <PredictFlowSheetHost onClose={closeFromHardwareBack}>
      <BottomSheet
        ref={sheetRef}
        onClose={closeFromSwipe}
        isInteractable={phase !== 'submitting' && !isReconciling}
        testID={PredictOrderFlowTestIds.SHEET}
      >
        <Box className="flex-row items-center gap-3 px-4 pb-3 pt-1">
          {/* The event mark is unboxed, as the Kalshi x Predict design
           * does with team logos. Inner padding keeps edge-to-edge
           * artwork off the frame. */}
          {intent.eventImageUrl ? (
            <Box
              className="size-10 p-1"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <ExpoImage
                source={intent.eventImageUrl}
                recyclingKey={intent.eventImageUrl}
                contentFit="cover"
                style={tw.style('h-full w-full rounded-lg')}
                accessible={false}
              />
            </Box>
          ) : (
            <Box className="size-10 rounded-lg bg-muted" />
          )}
          <Box className="min-w-0 flex-1">
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {intent.eventTitle}
            </Text>
            {intent.action === 'buy' ? (
              <Text
                variant={TextVariant.BodySm}
                fontWeight={FontWeight.Bold}
                color={TextColor.SuccessDefault}
                numberOfLines={1}
                ellipsizeMode="tail"
                testID={PredictOrderFlowTestIds.OUTCOME_LABEL}
              >
                {buyOdds
                  ? strings('predict_next.order_preview.outcome_at_odds', {
                      outcome: intent.outcomeLabel,
                      odds: buyOdds,
                    })
                  : intent.outcomeLabel}
              </Text>
            ) : (
              <Box
                className="min-w-0 flex-row items-center gap-1"
                testID={PredictOrderFlowTestIds.OUTCOME_LABEL}
              >
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.SuccessDefault}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  className="shrink"
                >
                  {intent.outcomeLabel}
                </Text>
                {displayedPrice ? (
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    color={TextColor.SuccessDefault}
                    numberOfLines={1}
                  >
                    {`· ${formatCents(displayedPrice)}`}
                  </Text>
                ) : null}
              </Box>
            )}
          </Box>
          <ButtonIcon
            iconName={IconName.Close}
            onPress={closeFromButton}
            accessibilityLabel={strings('predict_next.order_preview.close')}
          />
        </Box>
        <Box className="px-4">
          {outcome ? (
            <>
              {isStale ? statusMessage : null}
              {outcome}
            </>
          ) : (
            <>
              <Box className="items-center justify-center gap-2 py-6">
                <PredictAmountDisplay
                  amount={intent.action === 'sell' ? contracts : amount}
                  isActive={isKeypadOpen}
                  isDisabled={!isAmountEditable}
                  onAmountPress={handleKeypadOpen}
                  prefix={intent.action === 'sell' ? '' : '$'}
                  accessibilityLabel={
                    intent.action === 'sell'
                      ? strings('predict_next.order_preview.contracts')
                      : strings('predict_next.order_preview.amount')
                  }
                />
                {isQuoting ? (
                  <Skeleton width={140} height={24} />
                ) : !showOrderControls ? (
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                  >
                    {strings('predict_next.order_preview.sign_in_for_quote')}
                  </Text>
                ) : (
                  // The only entry point to the details sheet: live
                  // once a quote exists, inert while quoting or without
                  // one.
                  <Pressable
                    onPress={canShowDetails ? handleBreakdownPress : undefined}
                    disabled={!canShowDetails}
                    hitSlop={8}
                    accessibilityRole={canShowDetails ? 'button' : 'text'}
                    accessibilityState={{ disabled: !canShowDetails }}
                    testID={
                      intent.action === 'sell'
                        ? PredictOrderFlowTestIds.NET_PROCEEDS_LINE
                        : PredictOrderFlowTestIds.TO_WIN
                    }
                  >
                    <Box className="flex-row items-center gap-1">
                      <Text
                        variant={TextVariant.BodyMd}
                        fontWeight={FontWeight.Bold}
                        color={TextColor.TextDefault}
                      >
                        {intent.action === 'sell'
                          ? strings(
                              'predict_next.order_preview.net_proceeds_line',
                              { amount: netProceedsLabel },
                            )
                          : strings('predict_next.order_preview.to_win', {
                              amount: toWinLabel,
                            })}
                      </Text>
                      <Icon
                        name={IconName.Info}
                        size={IconSize.Md}
                        color={IconColor.IconDefault}
                        testID={
                          intent.action === 'sell'
                            ? PredictOrderFlowTestIds.NET_PROCEEDS_INFO_ICON
                            : PredictOrderFlowTestIds.TO_WIN_INFO_ICON
                        }
                      />
                    </Box>
                  </Pressable>
                )}
                {intent.action === 'sell' ? (
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                    className="text-center"
                    testID={PredictOrderFlowTestIds.HELD_CONTRACTS}
                  >
                    {strings('predict_next.order_preview.held_contracts', {
                      contracts: formatContractCount(maxContracts),
                    })}
                  </Text>
                ) : null}
              </Box>
              {intent.action === 'sell' ? (
                <OrderQuickContracts
                  maxContracts={maxContracts}
                  minimumContracts={minimumContracts}
                  onSetContracts={handleSetContracts}
                  isDisabled={!isAmountEditable}
                />
              ) : (
                <OrderQuickAmounts
                  balance={balance ? availableBalance : undefined}
                  minimumAmount={MINIMUM_AMOUNT}
                  onSetAmount={handleSetAmount}
                  onMax={handleMaxAmount}
                  isDisabled={!isAmountEditable}
                />
              )}
              {showOrderControls && (
                <Box className="py-3">
                  {oppositePositionNote ? (
                    <BannerAlert
                      severity={BannerAlertSeverity.Info}
                      description={oppositePositionNote}
                      testID={PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE}
                      className="mb-2"
                    />
                  ) : null}
                  {intent.action === 'sell' ? (
                    // The Cash out tap approves proceeds that assume a full
                    // fill, so the caveat stays beside it, never behind a tap.
                    <Text
                      variant={TextVariant.BodyXs}
                      color={TextColor.TextAlternative}
                      className="text-center"
                      testID={PredictOrderFlowTestIds.PARTIAL_FILL_DISCLAIMER}
                    >
                      {strings(
                        'predict_next.order_preview.partial_fill_proceeds_description',
                      )}
                    </Text>
                  ) : (
                    <OrderSummaryRows
                      balance={balanceLabel}
                      onRetry={
                        !balance &&
                        !balanceQuery.isPending &&
                        !balanceQuery.isFetching
                          ? refreshBalance
                          : undefined
                      }
                    />
                  )}
                </Box>
              )}
              <Box className="gap-2">
                {commitError && (showOrderControls || hasCommitted) ? (
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.ErrorDefault}
                    className="text-center"
                    accessibilityRole="alert"
                    testID={PredictOrderFlowTestIds.ERROR}
                  >
                    {commitError.message}
                  </Text>
                ) : null}
                {statusMessage}
                {showOrderControls && isAmountEditable && needsFunds && (
                  <Box className="flex-row flex-wrap justify-center">
                    {handleAddFunds && (
                      <Button
                        variant={ButtonVariant.Tertiary}
                        size={ButtonSize.Sm}
                        onPress={handleAddFunds}
                        testID={PredictOrderFlowTestIds.ADD_FUNDS}
                      >
                        {strings('predict_next.portfolio.add_funds')}
                      </Button>
                    )}
                    {balance && (
                      <Button
                        variant={ButtonVariant.Tertiary}
                        size={ButtonSize.Sm}
                        isDisabled={balanceQuery.isFetching}
                        onPress={refreshBalance}
                      >
                        {strings('predict_next.order_preview.refresh_balance')}
                      </Button>
                    )}
                  </Box>
                )}
                {renderCta()}
                {showOrderControls && (
                  <Box className="flex-row flex-wrap justify-center gap-1">
                    <Text
                      variant={TextVariant.BodyXs}
                      color={TextColor.TextAlternative}
                    >
                      {venueDisplayName
                        ? strings('predict_next.order_preview.venue_terms', {
                            venue: venueDisplayName,
                          })
                        : strings('predict_next.order_preview.terms')}
                    </Text>
                    {termsUrl ? (
                      <Text
                        variant={TextVariant.BodyXs}
                        color={TextColor.InfoDefault}
                        onPress={handleTermsPress}
                        suppressHighlighting
                      >
                        {strings('predict_next.order_preview.learn_more')}
                      </Text>
                    ) : null}
                  </Box>
                )}
              </Box>
            </>
          )}
        </Box>
        {isKeypadOpen && phase === 'input' && (
          <PredictKeypad
            onKeyPress={handleKeyPress}
            onDelete={handleDelete}
            hasFilledActionKeys
          />
        )}
      </BottomSheet>
      {isBreakdownVisible && preview && (
        <OrderBreakdownSheet
          ref={breakdownSheetRef}
          preview={preview}
          maxCost={currentReview?.maxCost}
          proceedsIfFullyFilled={currentReview?.proceedsIfFullyFilled}
          onClose={handleBreakdownClose}
        />
      )}
    </PredictFlowSheetHost>
  );
};
