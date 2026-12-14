import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  type RouteProp,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectPredictBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/predictBrandRefresh';
import { selectEvmAddress } from '../../../../../selectors/accountsController';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { usePredictAnalytics } from '../../analytics';
import {
  buildDepositStepProperties,
  depositOutcomeSteps,
  type PredictDepositStep,
} from '../../analytics/fundingEvents';
import { readKalshiStepUpRequired } from '../../../KYC/Kalshi/kalshiBannerState';
import { PredictError, PredictErrorCode } from '../../errors';
import type { DepositOutcome, DepositRefusal } from '../../funding';
import { openKalshiStepUp } from '../../navigation/openKalshiStepUp';
import type { PredictNextStackParamList } from '../../navigation/types';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictHex,
} from '../../types';
import {
  PredictAmountDisplay,
  PredictKeypad,
} from '../../components/PredictAmountEntry';
import { depositRefusalNotice } from './internal/depositRefusalNotice';
import { DepositInProgressSheet } from './internal/DepositInProgressSheet';
import { DepositPayWithRow } from './internal/DepositPayWithRow';
import { DepositProcessing } from './internal/DepositProcessing';
import { useDepositEnvironment } from './internal/DepositEnvironment';
import {
  depositInputBaseUnits,
  formatUsdcBalance,
  isCompleteDepositAmount,
  meetsDepositMinimum,
  toDepositAmount,
} from './internal/depositAmount';
import { sanitizeUsdInput } from '../../utils/sanitizeUsdInput';
import { formatUsd } from '../../utils/formatUsd';
import { DEFAULT_DEPOSIT_AMOUNT_POLICY } from '../../funding/deposit/checkDepositPlan';
import { useDepositFlow } from './internal/useDepositFlow';
import {
  findNetworkClientId,
  useUsdcBalance,
  type UsdcBalance,
} from './internal/useUsdcBalance';
import { PredictDepositScreenTestIds } from './PredictDepositScreen.testIds';
import { useReportBlockedAction } from '../../analytics/useVenueEvents';

/** How often a new deposit is read again while the venue prepares its
 * address. */
const ADDRESS_POLL_INTERVAL_MS = 2_000;

/**
 * The legacy deposit's stages: amount entry with the keypad open, then the
 * review with Add funds, then the processing hand-off, which follows the
 * submitted deposit to its status.
 */
type DepositStage =
  | { kind: 'amount' }
  | { kind: 'review' }
  | { kind: 'processing'; deposit: PredictDepositOperation };

type DepositNotice = DepositRefusal | 'rejected' | 'failed' | 'mismatch';

interface InProgressSheetState {
  deposit: PredictDepositOperation | null;
  isCancelling: boolean;
  cancelFailed: boolean;
  refusal?: DepositRefusal;
}

const NOTICE_COPY: Record<DepositNotice, string> = {
  plan_mismatch: 'predict_next.deposit.plan_mismatch',
  signature_unverified: 'predict_next.deposit.signature_unverified',
  address_expired: 'predict_next.deposit.address_expired',
  verification_unavailable: 'predict_next.deposit.verification_unavailable',
  rejected: 'predict_next.deposit.rejected',
  failed: 'predict_next.deposit.failed',
  mismatch: 'predict_next.deposit.transfer_mismatch',
};

const noticeFor = (outcome: DepositOutcome): DepositNotice | undefined => {
  switch (outcome.kind) {
    case 'rejected':
      return 'rejected';
    case 'failed':
      return outcome.error.code === PredictErrorCode.DEPOSIT_TRANSFER_MISMATCH
        ? 'mismatch'
        : 'failed';
    default:
      return undefined;
  }
};

/** Whether the amount is known to be more than the wallet holds. An unknown
 * balance never blocks: the wallet's confirmation still checks it. */
const exceedsBalance = (
  input: string,
  balance: UsdcBalance,
  amountDecimals: number,
): boolean => {
  const baseUnits = depositInputBaseUnits(input, amountDecimals);
  return (
    balance.status === 'ready' &&
    baseUnits !== undefined &&
    baseUnits > balance.baseUnits
  );
};

const BalanceCaption = ({
  balance,
}: {
  balance: UsdcBalance;
}): React.JSX.Element => {
  if (balance.status === 'loading') {
    return (
      <Skeleton
        height={20}
        width={160}
        testID={PredictDepositScreenTestIds.BALANCE_LOADING}
      />
    );
  }
  return (
    <Text
      variant={TextVariant.BodyMd}
      color={TextColor.TextAlternative}
      testID={PredictDepositScreenTestIds.BALANCE}
    >
      {balance.status === 'ready'
        ? strings('predict_next.deposit.available', {
            amount: formatUsdcBalance(balance.baseUnits),
          })
        : strings('predict_next.deposit.balance_unavailable')}
    </Text>
  );
};

/**
 * The Kalshi deposit, in the legacy Predict deposit's layout and copy: the
 * amount with the Funding Wallet's USDC balance under it, Pay with fixed to
 * USDC on the deposit chain, the keypad, then Add funds. Add funds prepares
 * the deposit, checks its Funding Plan and sends the USDC transfer through
 * the wallet's standard confirmation (`funding/deposit`).
 */
export const PredictDepositScreen = (): React.JSX.Element => {
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
  const route =
    useRoute<RouteProp<PredictNextStackParamList, 'PredictNextDeposit'>>();
  const {
    venueId,
    sourceSurface = 'home_add_funds',
    payFallback,
  } = route.params;
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectPredictBrandRefreshEnabled) === true;
  const fundingWallet = useSelector(selectEvmAddress) as PredictHex | undefined;
  const environmentResolution = useDepositEnvironment(venueId);
  const isEnvironmentReady = environmentResolution.status === 'ready';
  const catalogPolicy = isEnvironmentReady
    ? environmentResolution.amountPolicy
    : undefined;
  // The signing request always uses integer cents, even if the catalog
  // advertises finer precision, so the keypad stops at two decimals.
  const amountDecimals = Math.min(
    (catalogPolicy ?? DEFAULT_DEPOSIT_AMOUNT_POLICY).amountDecimals,
    2,
  );
  const amountPolicy = useMemo(
    () => ({
      ...(catalogPolicy ?? DEFAULT_DEPOSIT_AMOUNT_POLICY),
      amountDecimals,
    }),
    [catalogPolicy, amountDecimals],
  );
  const environment = isEnvironmentReady
    ? environmentResolution.environment
    : undefined;
  const isSimulated = environment?.transferMode === 'simulated';
  const setupMessage = !fundingWallet
    ? 'predict_next.deposit.wallet_required'
    : environment?.transferMode === 'wallet' &&
        !findNetworkClientId(environment.network.chainId)
      ? 'predict_next.deposit.base_required'
      : payFallback && environment?.transferMode === 'wallet'
        ? 'predict_next.deposit.reopen_pay'
        : undefined;
  const networkTier = useNetworkTier();
  const [hardwareTier] = useState(getHardwareTier);
  const isOffline = networkTier === 'NONE';
  const balance = useUsdcBalance({
    network: environment?.network,
    address: fundingWallet,
    enabled:
      environmentResolution.status !== 'unavailable' &&
      !isSimulated &&
      !setupMessage &&
      !isOffline,
  });

  const [input, setInput] = useState('');
  const [stage, setStage] = useState<DepositStage>({ kind: 'amount' });
  const [notice, setNotice] = useState<DepositNotice>();
  const [sheet, setSheet] = useState<InProgressSheetState>();
  const refusedOperation = useRef<
    | {
        operationId: string;
        refusal: DepositRefusal;
      }
    | undefined
  >(undefined);
  /** Reading the step at a refusal is a network round trip after the runner
   * has finished, so the funding buttons stay disabled for its duration. */
  const [isCheckingStepUp, setIsCheckingStepUp] = useState(false);
  const { reportBlocked } = useReportBlockedAction(venueId);

  // `Predict Deposit` app steps. A step sent after the screen closed still
  // describes this visit, so each run reports through a captured tracker.
  const analytics = usePredictAnalytics();
  const environmentRef = useRef(environment);
  environmentRef.current = environment;
  const trackDepositSteps = useCallback(
    (
      steps: PredictDepositStep[],
      amount?: PredictAmount,
      tracker: Pick<typeof analytics, 'trackEvent'> = analytics,
    ) => {
      for (const step of steps) {
        tracker.trackEvent(
          MetaMetricsEvents.PREDICT_DEPOSIT,
          buildDepositStepProperties(step, {
            sourceSurface,
            environment: environmentRef.current,
            amount,
          }),
        );
      }
    },
    [analytics, sourceSurface],
  );
  const trackDepositStepsRef = useRef(trackDepositSteps);
  trackDepositStepsRef.current = trackDepositSteps;
  // The run in flight: its captured tracker and amount, for `transfer_sent`.
  const runRef = useRef<{
    tracker: {
      trackEvent: ReturnType<typeof usePredictAnalytics>['trackEvent'];
    };
    amount: PredictAmount;
  }>(undefined);
  const flow = useDepositFlow({
    venueId,
    environment,
    fundingWallet,
    addressPollIntervalMs:
      hardwareTier === 'LOW' && networkTier === 'SLOW_CELLULAR'
        ? ADDRESS_POLL_INTERVAL_MS * 2
        : ADDRESS_POLL_INTERVAL_MS,
    onTransferSent: () => {
      const run = runRef.current;
      if (run) {
        trackDepositStepsRef.current(
          [{ status: 'transfer_sent' }],
          run.amount,
          run.tracker,
        );
      }
    },
  });
  const hasSentInitiatedRef = useRef(false);
  useEffect(() => {
    if (!hasSentInitiatedRef.current) {
      hasSentInitiatedRef.current = true;
      trackDepositSteps([{ status: 'initiated' }]);
    }
  }, [trackDepositSteps]);
  // Once per arrival at the review, with the amount it shows.
  const reviewAmount =
    stage.kind === 'review' ? toDepositAmount(input) : undefined;
  const wasReviewRef = useRef(false);
  useEffect(() => {
    const isReview = reviewAmount !== undefined;
    if (isReview && !wasReviewRef.current) {
      trackDepositSteps([{ status: 'review_viewed' }], reviewAmount);
    }
    wasReviewRef.current = isReview;
  }, [reviewAmount, trackDepositSteps]);

  const isComplete = isCompleteDepositAmount(input, amountDecimals);
  const meetsMinimum = meetsDepositMinimum(input, amountPolicy);
  const isBelowMinimum = isComplete && !meetsMinimum;
  const isShort =
    isEnvironmentReady &&
    !isSimulated &&
    exceedsBalance(input, balance, amountDecimals);
  const canContinue =
    isEnvironmentReady && !setupMessage && meetsMinimum && !isShort;

  const editAmount = useCallback(
    (next: string) => {
      setInput(sanitizeUsdInput(next, amountDecimals));
      setNotice(undefined);
    },
    [amountDecimals],
  );

  const handleOutcome = useCallback(
    async (outcome: DepositOutcome | undefined) => {
      if (!outcome) {
        return;
      }
      const refused = depositRefusalNotice(outcome);
      if (refused) {
        if (refused.unpaidDeposit) {
          refusedOperation.current = {
            operationId: refused.unpaidDeposit.operationId,
            refusal: refused.refusal,
          };
          setSheet({
            deposit: refused.unpaidDeposit,
            isCancelling: false,
            cancelFailed: true,
            refusal: refused.refusal,
          });
        } else {
          setNotice(refused.refusal);
        }
        return;
      }
      if (outcome.kind === 'failed' && outcome.stage === 'prepare') {
        // A deposit refused by the venue arrives as `deposit_rejected` and
        // does not name its reason. The cached step may be older than the
        // refusal, so ask kyc-api now: only an answer that still says
        // step-up makes this an identity refusal. Other prepare failures
        // (offline, network, address lost) are never inferred.
        let isStepUp =
          outcome.error.code === PredictErrorCode.STEP_UP_VERIFICATION_REQUIRED;
        if (
          !isStepUp &&
          outcome.error.metadata?.bodyCode === 'deposit_rejected'
        ) {
          setIsCheckingStepUp(true);
          isStepUp = await readKalshiStepUpRequired();
          setIsCheckingStepUp(false);
        }
        if (isStepUp) {
          // The reset removes this screen, so its sheet and notice go with
          // it; clearing them first would blank a screen whose handoff the
          // helper might refuse because the person already left.
          openKalshiStepUp(navigation);
          return;
        }
      }
      if (outcome.kind === 'submitted') {
        setStage({ kind: 'processing', deposit: outcome.deposit });
        return;
      }
      if (outcome.kind === 'in_progress') {
        const previous = refusedOperation.current;
        const refusal =
          previous?.operationId === outcome.deposit?.operationId
            ? previous?.refusal
            : undefined;
        setSheet({
          deposit: outcome.deposit,
          isCancelling: false,
          cancelFailed: refusal !== undefined,
          refusal,
        });
        return;
      }
      if (outcome.kind === 'already_resolved') {
        if (outcome.deposit.status === 'failed') {
          setNotice('failed');
        }
        return;
      }
      setNotice(noticeFor(outcome));
    },
    [navigation],
  );

  const addFunds = useCallback(async () => {
    if (
      !canContinue ||
      (environment?.transferMode === 'wallet' &&
        !findNetworkClientId(environment.network.chainId))
    ) {
      return;
    }
    setNotice(undefined);
    const amount = toDepositAmount(input);
    const tracker = analytics.capture();
    trackDepositSteps([{ status: 'submitted' }], amount, tracker);
    runRef.current = { tracker, amount };
    const outcome = await flow.start(amount);
    // A new deposit refused because another is open, or a refusal the
    // deposit shows as a notice. Not a payment the user rejected.
    if (outcome?.kind === 'in_progress') {
      reportBlocked(
        PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS),
        'deposit',
      );
    } else if (outcome?.kind === 'failed') {
      reportBlocked(outcome.error, 'deposit', { resolutionOffered: 'retry' });
    }
    if (outcome) {
      trackDepositSteps(depositOutcomeSteps(outcome), amount, tracker);
    }
    await handleOutcome(outcome);
  }, [
    analytics,
    canContinue,
    environment,
    flow,
    handleOutcome,
    input,
    reportBlocked,
    trackDepositSteps,
  ]);

  const continueOpenDeposit = useCallback(
    async (deposit: PredictDepositOperation) => {
      // The wallet's confirmation opens next; the sheet must not cover it.
      setSheet(undefined);
      setNotice(undefined);
      const tracker = analytics.capture();
      trackDepositSteps(
        [{ status: 'open_deposit_continued' }],
        deposit.amount,
        tracker,
      );
      runRef.current = { tracker, amount: deposit.amount };
      const outcome = await flow.payOpenDeposit(deposit);
      if (outcome) {
        trackDepositSteps(
          depositOutcomeSteps(outcome),
          deposit.amount,
          tracker,
        );
      }
      await handleOutcome(outcome);
    },
    [analytics, flow, handleOutcome, trackDepositSteps],
  );

  const cancelOpenDeposit = useCallback(
    async (deposit: PredictDepositOperation) => {
      setSheet((current) =>
        current
          ? { ...current, isCancelling: true, cancelFailed: false }
          : current,
      );
      const tracker = analytics.capture();
      const cancelled = await flow.cancelOpenDeposit(deposit);
      trackDepositSteps(
        [
          {
            status: cancelled
              ? 'open_deposit_cancelled'
              : 'open_deposit_cancel_failed',
          },
        ],
        deposit.amount,
        tracker,
      );
      if (cancelled && sheet?.refusal) {
        refusedOperation.current = undefined;
        setNotice(sheet.refusal);
      }
      setSheet((current) => {
        if (!current || cancelled) {
          return undefined;
        }
        return { ...current, isCancelling: false, cancelFailed: true };
      });
    },
    [analytics, flow, sheet?.refusal, trackDepositSteps],
  );

  const closeSheet = useCallback(() => setSheet(undefined), []);
  const close = useCallback(() => navigation.goBack(), [navigation]);

  const isAmountStage = stage.kind === 'amount';
  let alertText: string | undefined;
  if (environmentResolution.status === 'unavailable') {
    alertText =
      environmentResolution.reason === 'error'
        ? strings('predict_next.deposit.unavailable_error')
        : strings('predict_next.deposit.unavailable');
  } else if (isEnvironmentReady && setupMessage) {
    alertText = strings(setupMessage);
  } else if (isShort && environment) {
    alertText = strings('predict_next.deposit.not_enough_usdc', {
      network: environment.network.networkName,
    });
  } else if (isBelowMinimum) {
    alertText = catalogPolicy
      ? strings('predict_next.deposit.pay_errors.minimum', {
          amount: formatUsd(
            catalogPolicy.minimumAmount,
            // The catalog's own precision: rounding could show a minimum
            // the keypad still refuses.
            Math.max(2, catalogPolicy.amountDecimals),
          ),
        })
      : strings('predict_next.deposit.minimum');
  }
  const noticeText = notice ? strings(NOTICE_COPY[notice]) : undefined;

  // VoiceOver ignores RN live regions on iOS, so announce errors explicitly
  // only when the rendered message appears or changes.
  useEffect(() => {
    if (alertText) {
      AccessibilityInfo.announceForAccessibility(alertText);
    }
  }, [alertText]);

  useEffect(() => {
    if (noticeText) {
      AccessibilityInfo.announceForAccessibility(noticeText);
    }
  }, [noticeText]);

  let caption: React.JSX.Element;
  if (alertText) {
    caption = (
      <Box className="items-center gap-1">
        <Text
          color={TextColor.ErrorDefault}
          className="text-center"
          accessibilityRole="alert"
          testID={PredictDepositScreenTestIds.ALERT}
        >
          {alertText}
        </Text>
        {environmentResolution.status === 'unavailable' &&
        environmentResolution.reason === 'error' ? (
          <Button
            variant={ButtonVariant.Tertiary}
            onPress={environmentResolution.retry}
            testID={PredictDepositScreenTestIds.RETRY}
          >
            {strings('predict_next.deposit.retry')}
          </Button>
        ) : null}
      </Box>
    );
  } else if (environmentResolution.status === 'loading') {
    caption = (
      <Skeleton
        height={20}
        width={160}
        testID={PredictDepositScreenTestIds.BALANCE_LOADING}
      />
    );
  } else if (isSimulated) {
    caption = (
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.TextAlternative}
        testID={PredictDepositScreenTestIds.SIMULATED_CAPTION}
      >
        {strings('predict_next.deposit.simulated_sandbox')}
      </Text>
    );
  } else {
    caption = <BalanceCaption balance={balance} />;
  }

  const sheetHasSubmittedTransfer = sheet
    ? flow.hasSubmittedTransfer(sheet.deposit)
    : false;
  const canContinueSheet =
    !isCheckingStepUp &&
    ((isEnvironmentReady && !setupMessage) ||
      (Boolean(fundingWallet) && sheetHasSubmittedTransfer));

  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={tw.style('flex-1 bg-default')}
      testID={PredictDepositScreenTestIds.CONTAINER}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        includesTopInset
        title={strings('predict_next.deposit.title')}
        onBack={close}
        backButtonProps={{ testID: PredictDepositScreenTestIds.BACK }}
      />
      {stage.kind === 'processing' ? (
        <DepositProcessing
          key={stage.deposit.operationId}
          venueId={venueId}
          deposit={stage.deposit}
          onDone={close}
        />
      ) : (
        <Box className="flex-1 justify-between">
          <Box className="flex-1 items-center justify-center gap-3.5">
            <PredictAmountDisplay
              amount={input}
              isActive={isAmountStage}
              isDisabled={flow.isWorking}
              onAmountPress={() => setStage({ kind: 'amount' })}
              accessibilityLabel={strings('predict_next.deposit.amount')}
              testID={PredictDepositScreenTestIds.AMOUNT}
            />
            <Box className="min-h-[24px] items-center px-4">{caption}</Box>
          </Box>
          <Box className="gap-4 px-4 pb-4">
            {environment ? (
              <DepositPayWithRow network={environment.network} />
            ) : null}
            {noticeText ? (
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.ErrorDefault}
                className="text-center"
                accessibilityRole="alert"
                testID={PredictDepositScreenTestIds.NOTICE}
              >
                {noticeText}
              </Text>
            ) : null}
            {isAmountStage ? (
              <>
                <Box className="-mx-4">
                  <PredictKeypad
                    onKeyPress={(key) => editAmount(`${input}${key}`)}
                    onDelete={() => editAmount(input.slice(0, -1))}
                    testID={PredictDepositScreenTestIds.KEYPAD}
                  />
                </Box>
                <Button
                  variant={ButtonVariant.Primary}
                  size={ButtonSize.Lg}
                  isFullWidth
                  isDisabled={!canContinue}
                  onPress={() => setStage({ kind: 'review' })}
                  testID={PredictDepositScreenTestIds.CONTINUE}
                >
                  {strings('predict_next.deposit.continue')}
                </Button>
              </>
            ) : (
              <Button
                variant={ButtonVariant.Primary}
                size={ButtonSize.Lg}
                isFullWidth
                isDisabled={
                  !canContinue ||
                  flow.isWorking ||
                  isCheckingStepUp ||
                  Boolean(sheet?.refusal)
                }
                isLoading={flow.isWorking || isCheckingStepUp}
                onPress={addFunds}
                testID={PredictDepositScreenTestIds.ADD_FUNDS}
              >
                {strings('predict_next.deposit.add_funds')}
              </Button>
            )}
          </Box>
        </Box>
      )}
      {sheet ? (
        <DepositInProgressSheet
          deposit={sheet.deposit}
          hasSubmittedTransfer={sheetHasSubmittedTransfer}
          environmentResolution={environmentResolution}
          canContinue={canContinueSheet && !sheet.refusal}
          canCancel={Boolean(fundingWallet)}
          isCancelling={sheet.isCancelling}
          cancelFailed={sheet.cancelFailed}
          refusal={sheet.refusal}
          onContinue={continueOpenDeposit}
          onCancel={cancelOpenDeposit}
          onClose={closeSheet}
        />
      ) : null}
    </SafeAreaView>
  );
};
