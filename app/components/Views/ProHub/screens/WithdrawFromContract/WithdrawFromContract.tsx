import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ActivityIndicator, BackHandler, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CommonActions, useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type { CancellationReasonCode } from '@metamask/subscription-controller';
import HeaderBaseGlass from '../../../../../component-library/components-temp/HeaderBaseGlass';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectDisplayedMoneyAccountPlusSubscription } from '../../../../../selectors/subscriptionController';
import { strings } from '../../../../../../locales/i18n';
import { useProHubDeviceProfile } from '../../hooks/useProHubDeviceProfile';
import { useRefundEligibility } from '../../hooks/useRefundEligibility';
import { useSubscriptionRefund } from '../../hooks/useSubscriptionRefund';
import {
  useWithdrawAnalytics,
  WITHDRAW_EVENT_TYPES,
} from '../../hooks/useWithdrawAnalytics';
import {
  useWithdrawMembership,
  WITHDRAW_RESULTS,
} from '../../hooks/useWithdrawMembership';
import { MEMBERSHIP_UNAVAILABLE_VALUE } from '../Membership/Membership.constants';
import {
  buildPostCancellationResetState,
  POST_WITHDRAWAL_PRO_HUB_SOURCE,
} from '../CancelMembership/CancelMembership.utils';
import WithdrawConfirmSheet from './components/WithdrawConfirmSheet';
import WithdrawConfirmationStep from './components/WithdrawConfirmationStep';
import WithdrawReasonStep from './components/WithdrawReasonStep';
import WithdrawStatementStep from './components/WithdrawStatementStep';
import { WithdrawFromContractTestIds } from './WithdrawFromContract.testIds';
import {
  formatEligibilityAmount,
  formatRefundAmount,
  formatWithdrawalDate,
  getSubscribedOnDate,
} from './WithdrawFromContract.utils';
import { WITHDRAW_REASONS } from './WithdrawFromContract.constants';

const WITHDRAW_STEPS = {
  STATEMENT: 'statement',
  REASON: 'reason',
  CONFIRMATION: 'confirmation',
} as const;

type WithdrawStep = (typeof WITHDRAW_STEPS)[keyof typeof WITHDRAW_STEPS];

type SheetError = 'amount_changed' | 'failed' | null;

const WithdrawFromContract = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const { top, bottom } = useSafeAreaInsets();
  const { isGlassHeader } = useProHubDeviceProfile();
  const subscription = useSelector(selectDisplayedMoneyAccountPlusSubscription);
  const { data: refund } = useSubscriptionRefund();
  const eligibilityQuery = useRefundEligibility();
  const eligibility = eligibilityQuery.data;
  const { withdraw, isSubmitting } = useWithdrawMembership();
  const { trackWithdrawEvent } = useWithdrawAnalytics();

  const [step, setStep] = useState<WithdrawStep>(WITHDRAW_STEPS.STATEMENT);
  // The name and address stay in this component. They are never sent, stored
  // or logged. TODO(legal): submit the statement after PII storage is approved.
  const [consumerName, setConsumerName] = useState('');
  const [consumerAddress, setConsumerAddress] = useState('');
  const [selectedReasonId, setSelectedReasonId] =
    useState<CancellationReasonCode | null>(null);
  const [isConfirmSheetVisible, setIsConfirmSheetVisible] = useState(false);
  const [sheetError, setSheetError] = useState<SheetError>(null);
  const [isNoLongerEligible, setIsNoLongerEligible] = useState(false);
  // Keeps the receipt data if the refund is not loaded yet.
  const [confirmed, setConfirmed] = useState<{
    amount: string;
    at: Date;
  } | null>(null);
  const isLeavingRef = useRef(false);

  const subscribedOn = useMemo(
    () =>
      formatWithdrawalDate(getSubscribedOnDate(subscription)) ??
      MEMBERSHIP_UNAVAILABLE_VALUE,
    [subscription],
  );
  const todayDate = useMemo(() => formatWithdrawalDate(new Date()) ?? '', []);

  const eligibleAmount = eligibility?.eligible
    ? formatEligibilityAmount(eligibility)
    : undefined;
  const isUnavailable =
    step !== WITHDRAW_STEPS.CONFIRMATION &&
    (isNoLongerEligible ||
      (eligibilityQuery.isFetched && !eligibility?.eligible) ||
      eligibilityQuery.isError);

  const isLeaveBlocked = isSubmitting || step === WITHDRAW_STEPS.CONFIRMATION;

  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !isLeaveBlocked });
  }, [navigation, isLeaveBlocked]);

  useEffect(() => {
    if (!isLeaveBlocked) {
      return undefined;
    }
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (isLeavingRef.current) {
        return;
      }
      event.preventDefault();
    });
    const backSubscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => true,
    );
    return () => {
      unsubscribe();
      backSubscription.remove();
    };
  }, [isLeaveBlocked, navigation]);

  const handleBack = useCallback(() => {
    if (isSubmitting) {
      return;
    }
    if (step === WITHDRAW_STEPS.REASON) {
      setStep(WITHDRAW_STEPS.STATEMENT);
      return;
    }
    navigation.goBack();
  }, [isSubmitting, navigation, step]);

  useEffect(() => {
    trackWithdrawEvent(WITHDRAW_EVENT_TYPES.STARTED);
    // Once per screen open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleContinueFromStatement = useCallback(() => {
    setStep(WITHDRAW_STEPS.REASON);
  }, []);

  const handleOpenConfirmSheet = useCallback(() => {
    trackWithdrawEvent(WITHDRAW_EVENT_TYPES.REASON_SELECTED, {
      reason: selectedReasonId ?? 'skipped',
    });
    setSheetError(null);
    setIsConfirmSheetVisible(true);
  }, [selectedReasonId, trackWithdrawEvent]);

  const handleSkipReason = useCallback(() => {
    setSelectedReasonId(null);
    trackWithdrawEvent(WITHDRAW_EVENT_TYPES.REASON_SELECTED, {
      reason: 'skipped',
    });
    setSheetError(null);
    setIsConfirmSheetVisible(true);
  }, [trackWithdrawEvent]);

  // Keep Orange leaves the whole flow.
  const handleKeepOrange = useCallback(() => {
    if (isSubmitting) {
      return;
    }
    navigation.goBack();
  }, [isSubmitting, navigation]);

  const handleConfirmWithdrawal = useCallback(async () => {
    if (!subscription || !eligibility?.eligible || !eligibleAmount) {
      return;
    }
    if (eligibility.unitAmount === null) {
      return;
    }
    setSheetError(null);
    trackWithdrawEvent(WITHDRAW_EVENT_TYPES.CONFIRMED, {
      amount_unit: eligibility.unitAmount,
    });

    const { result, errorCode } = await withdraw({
      subscriptionId: subscription.id,
      expectedRefundAmount: eligibility.unitAmount,
      ...(selectedReasonId ? { cancellationReason: selectedReasonId } : {}),
    });

    switch (result) {
      case WITHDRAW_RESULTS.SUCCESS:
        trackWithdrawEvent(WITHDRAW_EVENT_TYPES.SUCCEEDED, {
          amount_unit: eligibility.unitAmount,
        });
        setConfirmed({ amount: eligibleAmount, at: new Date() });
        setIsConfirmSheetVisible(false);
        setStep(WITHDRAW_STEPS.CONFIRMATION);
        return;
      case WITHDRAW_RESULTS.AMOUNT_CHANGED:
        trackWithdrawEvent(WITHDRAW_EVENT_TYPES.FAILED, {
          result,
          error_code: errorCode,
        });
        setSheetError('amount_changed');
        return;
      case WITHDRAW_RESULTS.NOT_ELIGIBLE:
        trackWithdrawEvent(WITHDRAW_EVENT_TYPES.FAILED, {
          result,
          error_code: errorCode,
        });
        setIsConfirmSheetVisible(false);
        setIsNoLongerEligible(true);
        return;
      case WITHDRAW_RESULTS.FAILED:
        trackWithdrawEvent(WITHDRAW_EVENT_TYPES.FAILED, {
          result,
          error_code: errorCode,
        });
        setSheetError('failed');
        return;
      case WITHDRAW_RESULTS.BUSY:
        return;
      default: {
        const unexpectedResult: never = result;
        return unexpectedResult;
      }
    }
  }, [
    eligibility,
    eligibleAmount,
    selectedReasonId,
    subscription,
    trackWithdrawEvent,
    withdraw,
  ]);

  const handleCloseConfirmation = useCallback(() => {
    isLeavingRef.current = true;
    navigation.dispatch((state) =>
      CommonActions.reset(
        buildPostCancellationResetState(state, POST_WITHDRAWAL_PRO_HUB_SOURCE),
      ),
    );
  }, [navigation]);

  const sheetErrorMessage = useMemo(() => {
    if (sheetError === 'amount_changed') {
      return strings('pro_hub.withdraw_from_contract.amount_changed', {
        amount: eligibleAmount ?? '',
      });
    }
    if (sheetError === 'failed') {
      return strings('pro_hub.withdraw_from_contract.withdraw_failed');
    }
    return null;
  }, [eligibleAmount, sheetError]);

  const receipt = useMemo(() => {
    if (step !== WITHDRAW_STEPS.CONFIRMATION) {
      return null;
    }
    if (refund) {
      return {
        refundId: refund.id,
        receivedAt:
          formatWithdrawalDate(refund.requestedAt, true) ??
          MEMBERSHIP_UNAVAILABLE_VALUE,
        benefitsEndedAt:
          formatWithdrawalDate(
            subscription?.canceledAt ?? refund.requestedAt,
            true,
          ) ?? MEMBERSHIP_UNAVAILABLE_VALUE,
        refundAmount: formatRefundAmount(refund),
        refundDeadline: formatWithdrawalDate(refund.deadline),
      };
    }
    if (subscription && confirmed) {
      // The refund id is the subscription id. Used until the refund is loaded.
      const at = formatWithdrawalDate(confirmed.at, true);
      return {
        refundId: subscription.id,
        receivedAt: at ?? MEMBERSHIP_UNAVAILABLE_VALUE,
        benefitsEndedAt: at ?? MEMBERSHIP_UNAVAILABLE_VALUE,
        refundAmount: confirmed.amount,
        refundDeadline: undefined,
      };
    }
    return null;
  }, [confirmed, refund, step, subscription]);

  return (
    <View
      style={[
        tw.style('flex-1 bg-background-default'),
        { paddingTop: top, paddingBottom: bottom },
      ]}
      testID={WithdrawFromContractTestIds.CONTAINER}
    >
      {step !== WITHDRAW_STEPS.CONFIRMATION ? (
        <HeaderBaseGlass
          isGlass={isGlassHeader}
          isFloating={false}
          className="px-4"
          startButtonIconProps={{
            iconName: IconName.ArrowLeft,
            onPress: handleBack,
            accessibilityLabel: strings('navigation.back'),
            testID: WithdrawFromContractTestIds.BACK_BUTTON,
          }}
        />
      ) : null}

      {isUnavailable ? (
        <Box
          className="flex-1 justify-between px-4 pb-4 pt-8"
          testID={WithdrawFromContractTestIds.UNAVAILABLE}
        >
          <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
            {isNoLongerEligible
              ? strings('pro_hub.withdraw_from_contract.not_eligible')
              : strings('pro_hub.withdraw_from_contract.unavailable')}
          </Text>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={() => navigation.goBack()}
            testID={WithdrawFromContractTestIds.CLOSE_BUTTON}
          >
            {strings('pro_hub.withdraw_from_contract.close')}
          </Button>
        </Box>
      ) : null}

      {!isUnavailable && step === WITHDRAW_STEPS.STATEMENT ? (
        <WithdrawStatementStep
          consumerName={consumerName}
          consumerAddress={consumerAddress}
          subscribedOn={subscribedOn}
          todayDate={todayDate}
          onChangeName={setConsumerName}
          onChangeAddress={setConsumerAddress}
          onContinue={handleContinueFromStatement}
        />
      ) : null}

      {!isUnavailable && step === WITHDRAW_STEPS.REASON ? (
        <WithdrawReasonStep
          selectedReasonId={selectedReasonId}
          onSelectReason={(id) => {
            const reason = WITHDRAW_REASONS.find((option) => option.id === id);
            if (reason) {
              setSelectedReasonId(reason.id);
            }
          }}
          onContinue={handleOpenConfirmSheet}
          onSkip={handleSkipReason}
        />
      ) : null}

      {step === WITHDRAW_STEPS.CONFIRMATION && receipt ? (
        <WithdrawConfirmationStep
          receivedAt={receipt.receivedAt}
          refundAmount={receipt.refundAmount}
          refundDeadline={receipt.refundDeadline}
          benefitsEndedAt={receipt.benefitsEndedAt}
          refundId={receipt.refundId}
          onClose={handleCloseConfirmation}
        />
      ) : null}
      {step === WITHDRAW_STEPS.CONFIRMATION && !receipt ? (
        <ActivityIndicator style={tw.style('flex-1')} />
      ) : null}

      {isConfirmSheetVisible && eligibleAmount ? (
        <WithdrawConfirmSheet
          refundAmount={eligibleAmount}
          errorMessage={sheetErrorMessage}
          isSubmitting={isSubmitting}
          onConfirm={() => {
            void handleConfirmWithdrawal();
          }}
          onKeepOrange={handleKeepOrange}
        />
      ) : null}
    </View>
  );
};

export default WithdrawFromContract;
