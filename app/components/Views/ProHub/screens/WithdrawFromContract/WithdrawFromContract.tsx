import React, { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { IconName } from '@metamask/design-system-react-native';
import { PRODUCT_TYPES } from '@metamask/subscription-controller';
import HeaderBaseGlass from '../../../../../component-library/components-temp/HeaderBaseGlass';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectMoneyAccountPlusSubscription } from '../../../../../selectors/subscriptionController';
import { formatSubscriptionFiat } from '../../../../../util/subscription/formatSubscriptionFiat';
import { strings } from '../../../../../../locales/i18n';
import { useProHubDeviceProfile } from '../../hooks/useProHubDeviceProfile';
import { formatSubscriptionPeriodEnd } from '../../ProHub.utils';
import { MEMBERSHIP_UNAVAILABLE_VALUE } from '../Membership/Membership.constants';
import WithdrawConfirmSheet from './components/WithdrawConfirmSheet';
import WithdrawConfirmationStep from './components/WithdrawConfirmationStep';
import WithdrawReasonStep from './components/WithdrawReasonStep';
import WithdrawStatementStep from './components/WithdrawStatementStep';
import { WithdrawFromContractTestIds } from './WithdrawFromContract.testIds';

const WITHDRAW_STEPS = {
  STATEMENT: 'statement',
  REASON: 'reason',
  CONFIRMATION: 'confirmation',
} as const;

type WithdrawStep = (typeof WITHDRAW_STEPS)[keyof typeof WITHDRAW_STEPS];

const DEFAULT_REFUND_AMOUNT = '$49.99';

const formatShortDate = (date: Date): string =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);

const formatDateTime = (date: Date): string =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);

const WithdrawFromContract = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const { top, bottom } = useSafeAreaInsets();
  const { isGlassHeader } = useProHubDeviceProfile();
  const subscription = useSelector(selectMoneyAccountPlusSubscription);

  const [step, setStep] = useState<WithdrawStep>(WITHDRAW_STEPS.STATEMENT);
  const [consumerName, setConsumerName] = useState('');
  const [consumerAddress, setConsumerAddress] = useState('');
  const [selectedReasonId, setSelectedReasonId] = useState<string | null>(null);
  const [isConfirmSheetVisible, setIsConfirmSheetVisible] = useState(false);
  const [confirmedAt, setConfirmedAt] = useState<Date>(() => new Date());

  const subscribedOn = useMemo(() => {
    if (!subscription?.currentPeriodStart) {
      return MEMBERSHIP_UNAVAILABLE_VALUE;
    }
    return (
      formatSubscriptionPeriodEnd(subscription.currentPeriodStart, {
        locale: 'en-US',
      }) ?? MEMBERSHIP_UNAVAILABLE_VALUE
    );
  }, [subscription?.currentPeriodStart]);

  const todayDate = useMemo(() => formatShortDate(new Date()), []);

  const refundAmount = useMemo(() => {
    const plusProduct = subscription?.products.find(
      (product) => product.name === PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
    );
    if (!plusProduct) {
      return DEFAULT_REFUND_AMOUNT;
    }
    return formatSubscriptionFiat(
      plusProduct.unitAmount / 10 ** plusProduct.unitDecimals,
      plusProduct.currency,
    );
  }, [subscription]);

  const confirmedAtFormatted = useMemo(
    () => formatDateTime(confirmedAt),
    [confirmedAt],
  );

  const handleBack = useCallback(() => {
    if (step === WITHDRAW_STEPS.REASON) {
      setStep(WITHDRAW_STEPS.STATEMENT);
      return;
    }
    navigation.goBack();
  }, [navigation, step]);

  const handleContinueFromStatement = useCallback(() => {
    setStep(WITHDRAW_STEPS.REASON);
  }, []);

  const handleOpenConfirmSheet = useCallback(() => {
    setIsConfirmSheetVisible(true);
  }, []);

  const handleCloseConfirmSheet = useCallback(() => {
    setIsConfirmSheetVisible(false);
  }, []);

  const handleConfirmWithdrawal = useCallback(() => {
    // UI-only happy path; backend withdrawal integration will be added in a follow-up PR.
    setIsConfirmSheetVisible(false);
    setConfirmedAt(new Date());
    setStep(WITHDRAW_STEPS.CONFIRMATION);
  }, []);

  const handleDownloadConfirmation = useCallback(() => {
    // Download confirmation is not wired yet.
  }, []);

  const handleCloseConfirmation = useCallback(() => {
    navigation.navigate(Routes.PRO_HUB.ROOT);
  }, [navigation]);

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

      {step === WITHDRAW_STEPS.STATEMENT ? (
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

      {step === WITHDRAW_STEPS.REASON ? (
        <WithdrawReasonStep
          selectedReasonId={selectedReasonId}
          onSelectReason={setSelectedReasonId}
          onContinue={handleOpenConfirmSheet}
          onSkip={handleOpenConfirmSheet}
        />
      ) : null}

      {step === WITHDRAW_STEPS.CONFIRMATION ? (
        <WithdrawConfirmationStep
          confirmedAtFormatted={confirmedAtFormatted}
          refundAmount={refundAmount}
          onDownloadConfirmation={handleDownloadConfirmation}
          onClose={handleCloseConfirmation}
        />
      ) : null}

      {isConfirmSheetVisible ? (
        <WithdrawConfirmSheet
          refundAmount={refundAmount}
          onConfirm={handleConfirmWithdrawal}
          onKeepOrange={handleCloseConfirmSheet}
        />
      ) : null}
    </View>
  );
};

export default WithdrawFromContract;
