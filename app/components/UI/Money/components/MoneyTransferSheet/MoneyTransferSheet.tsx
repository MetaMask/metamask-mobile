import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useSharedValue,
  withTiming,
  type EntryExitAnimationFunction,
  type SharedValue,
} from 'react-native-reanimated';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  BottomSheet,
  IconName,
  Text,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { useStyles } from '../../../../../component-library/hooks';
import { selectHasUnapprovedTransactions } from '../../../../../selectors/transactionController';
import { rejectPendingTransactions } from '../../utils/rejectPendingTransactions';
import { useMoneyAccountWithdrawal } from '../../hooks/useMoneyAccount';
import useMoneyAccountBalance from '../../hooks/useMoneyAccountBalance';
import { useMoneyPerpsDeposit } from '../../../../Views/confirmations/hooks/pay/useMoneyPerpsDeposit';
import { useMoneyPredictDeposit } from '../../../../Views/confirmations/hooks/pay/useMoneyPredictDeposit';
import { selectPerpsEligibility } from '../../../Perps/selectors/perpsController';
import {
  usePredictLegacyDeposit,
  usePredictLegacyDepositEligibility,
} from '../../../PredictNext';
import Logger from '../../../../../util/Logger';
import MoneySheetOptionsList, {
  type MoneySheetOption,
} from '../MoneySheetOptionsList';
import styleSheet from './MoneyTransferSheet.styles';
import { MoneyTransferSheetTestIds } from './MoneyTransferSheet.testIds';
import {
  BOTTOM_SHEET_NAMES,
  COMPONENT_NAMES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import useMountEffect from '../../hooks/useMountEffect';
import { useMoneyAccountAccessRedirect } from '../../hooks/useMoneyAccountAvailability';
import { AccountRow } from '../../Views/MoneyBankWithdraw/BankWithdrawAccountsView';
import {
  BANK_WITHDRAW_SCREENS,
  type AccountOwner,
} from '../../Views/MoneyBankWithdraw/routes';
import {
  bankWithdrawActions,
  getSavedAccounts,
} from '../../Views/MoneyBankWithdraw/mockBankWithdraw';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

type TransferAction = 'withdraw' | 'perps' | 'predict' | 'rescueSend';

// DESIGN PROTOTYPE: full horizontal slide (push) for the drill-in. Forward:
// the new view slides in from the right while the old one slides out to the
// left, each by the full sheet width; back reverses it. No fade.
type ScreenDirection = 1 | -1;
const drillStyles = StyleSheet.create({ clip: { overflow: 'hidden' } });
const SLIDE_TIMING = { duration: 280, easing: Easing.out(Easing.cubic) };

const makeScreenTransitions = (
  direction: SharedValue<ScreenDirection>,
): {
  entering: EntryExitAnimationFunction;
  exiting: EntryExitAnimationFunction;
} => {
  const entering: EntryExitAnimationFunction = (values: unknown) => {
    'worklet';
    const width = (values as { targetWidth?: number }).targetWidth ?? 0;
    return {
      initialValues: {
        transform: [{ translateX: direction.value * width }],
      },
      animations: {
        transform: [{ translateX: withTiming(0, SLIDE_TIMING) }],
      },
    };
  };
  const exiting: EntryExitAnimationFunction = (values: unknown) => {
    'worklet';
    const width = (values as { currentWidth?: number }).currentWidth ?? 0;
    return {
      initialValues: { transform: [{ translateX: 0 }] },
      animations: {
        transform: [
          { translateX: withTiming(-direction.value * width, SLIDE_TIMING) },
        ],
      },
    };
  };
  return { entering, exiting };
};

const MoneyTransferSheetContent = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const sheetRef = useRef<BottomSheetRef>(null);
  // DESIGN PROTOTYPE: drill-in inside this sheet for own vs someone else
  // (same pattern as Ramp RegionSelectorModal: swap content, back arrow).
  const [isBankChoiceOpen, setIsBankChoiceOpen] = useState(false);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [rootHeight, setRootHeight] = useState<number | null>(null);
  const direction = useSharedValue<ScreenDirection>(1);
  const { entering, exiting } = useMemo(
    () => makeScreenTransitions(direction),
    [direction],
  );
  const navigation = useNavigation<AppNavigationProp>();
  const { styles } = useStyles(styleSheet, {});
  const { initiateWithdrawal } = useMoneyAccountWithdrawal();
  const { isEnabled: isPerpsEnabled, initiatePerpsDeposit } =
    useMoneyPerpsDeposit();
  const { isEnabled: isPredictEnabled, initiatePredictDeposit } =
    useMoneyPredictDeposit();
  const isPerpsEligible = useSelector(selectPerpsEligibility);
  const isPredictEligible = usePredictLegacyDepositEligibility();
  // The Predictions account transfer is the legacy Polymarket deposit. It is
  // offered only while it is the Active Venue's deposit, and re-checked when a
  // deferred transfer runs, since the Active Venue can change in between.
  const {
    isAvailable: isPredictDepositAvailable,
    isAvailableNow: isPredictDepositAvailableNow,
  } = usePredictLegacyDeposit();

  // External mUSD send is available only for a settled balance containing
  // liquid mUSD and no vmUSD-backed balance. Loading/error/missing values and
  // mixed or vmUSD-only balances keep the row disabled.
  const {
    liquidMusd,
    withdrawableMusd,
    isBalanceLoading,
    isBalanceFetchError,
  } = useMoneyAccountBalance();
  const isRescueSendAvailable =
    !isBalanceLoading &&
    !isBalanceFetchError &&
    Boolean(liquidMusd?.gt(0)) &&
    Boolean(withdrawableMusd?.isZero());

  const { trackBottomSheetViewed, trackSurfaceClicked } = useMoneyAnalytics({
    bottom_sheet_name: BOTTOM_SHEET_NAMES.MONEY_TRANSFER_MONEY_SHEET,
  });

  useMountEffect(trackBottomSheetViewed);

  const hasPendingTransaction = useSelector(selectHasUnapprovedTransactions);

  const [deferredAction, setDeferredAction] = useState<TransferAction | null>(
    null,
  );

  // Close the sheet (which pops the modal) and kick off the transfer in one
  // atomic step, so the confirmation slides straight over the sheet rather than
  // flashing back to Money home in between. We resolve the initiator here rather
  // than capturing it earlier so a deferred run uses the up-to-date navigation
  // closure (which no longer sees the just-rejected transaction), not a stale
  // snapshot.
  const closeAndStart = useCallback(
    (action: TransferAction) => {
      let initiate = initiateWithdrawal;
      if (action === 'perps') {
        initiate = initiatePerpsDeposit;
      } else if (action === 'predict') {
        initiate = initiatePredictDeposit;
      } else if (action === 'rescueSend') {
        // The rescue review is a full-screen route, not an initiator callback:
        // close this sheet and push the review in the same tick so the
        // transition matches the other rows' slide-over UX. Navigate to the
        // root-stack screen by name — this sheet pops `MoneyModals` on close,
        // so a nested screen name would have no navigator left to resolve it.
        sheetRef.current?.onCloseBottomSheet(() => {
          navigation.navigate(Routes.MONEY.MUSD_RESCUE_SEND);
        });
        return;
      }
      sheetRef.current?.onCloseBottomSheet(() => {
        initiate().catch((error: Error) => {
          Logger.error(
            error,
            '[MoneyTransferSheet] Transfer initiation failed',
          );
        });
      });
    },
    [
      initiateWithdrawal,
      initiatePerpsDeposit,
      initiatePredictDeposit,
      navigation,
    ],
  );

  // A leftover unapproved transaction would be picked up by the confirmation
  // screen, so we reject it before opening a fresh one. Rejection clears from
  // state asynchronously and closing the sheet unmounts us, so when something is
  // pending we stay mounted and defer the close+navigate (see effect) instead of
  // letting it race the unmount.
  const startAction = useCallback(
    (action: TransferAction) => {
      if (hasPendingTransaction) {
        rejectPendingTransactions();
        setDeferredAction(action);
        return;
      }
      closeAndStart(action);
    },
    [hasPendingTransaction, closeAndStart],
  );

  useEffect(() => {
    if (!deferredAction || hasPendingTransaction) {
      return;
    }
    // The Active Venue may have changed while the rejection cleared. A stale
    // Predictions transfer is dropped and the sheet stays open, no longer
    // offering it.
    if (deferredAction === 'predict' && !isPredictDepositAvailableNow()) {
      setDeferredAction(null);
      return;
    }
    closeAndStart(deferredAction);
    setDeferredAction(null);
  }, [
    deferredAction,
    hasPendingTransaction,
    closeAndStart,
    isPredictDepositAvailableNow,
  ]);

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleBetweenAccounts = useCallback(() => {
    trackSurfaceClicked({
      component_name:
        COMPONENT_NAMES.MONEY_TRANSFER_MONEY_SHEET_BETWEEN_ACCOUNTS,
      redirect_target: SCREEN_NAMES.MONEY_TRANSFER,
    });

    startAction('withdraw');
  }, [startAction, trackSurfaceClicked]);

  const handlePerpsAccount = useCallback(() => {
    trackSurfaceClicked({
      component_name: COMPONENT_NAMES.MONEY_TRANSFER_MONEY_SHEET_PERPS_ACCOUNT,
      redirect_target: SCREEN_NAMES.MONEY_TRANSFER,
    });

    startAction('perps');
  }, [startAction, trackSurfaceClicked]);

  const handlePredictionsAccount = useCallback(() => {
    trackSurfaceClicked({
      component_name:
        COMPONENT_NAMES.MONEY_TRANSFER_MONEY_SHEET_PREDICTIONS_ACCOUNT,
      redirect_target: SCREEN_NAMES.MONEY_TRANSFER,
    });

    startAction('predict');
  }, [startAction, trackSurfaceClicked]);

  const handleSendExternal = useCallback(() => {
    trackSurfaceClicked({
      component_name: COMPONENT_NAMES.MONEY_TRANSFER_MONEY_SHEET_SEND_EXTERNAL,
      redirect_target: SCREEN_NAMES.MONEY_TRANSFER,
    });

    startAction('rescueSend');
  }, [startAction, trackSurfaceClicked]);

  // DESIGN PROTOTYPE: "Withdraw to bank" drills into the own / someone else
  // choice in this same sheet; each row opens the mocked withdraw flow.
  const handleWithdrawToBank = useCallback(() => {
    direction.value = 1;
    setHasNavigated(true);
    setIsBankChoiceOpen(true);
  }, [direction]);

  const handleBankChoiceBack = useCallback(() => {
    direction.value = -1;
    setHasNavigated(true);
    setIsBankChoiceOpen(false);
  }, [direction]);

  // Hold the sheet at the Move funds height while drilled in (Perps pattern).
  const handleContentLayout = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => {
      if (!isBankChoiceOpen && nativeEvent.layout.height > 0) {
        setRootHeight(nativeEvent.layout.height);
      }
    },
    [isBankChoiceOpen],
  );
  const isHeightLocked = isBankChoiceOpen && rootHeight !== null;

  const handlePickBankOwner = useCallback(
    (owner: AccountOwner) => {
      sheetRef.current?.onCloseBottomSheet(() => {
        // 0 saved accounts: straight to bank details. Own account with 1
        // saved: straight to the amount with it preselected. Otherwise the
        // account list, so someone else's account is always picked
        // explicitly. The first screen opened is the stack's only one, so
        // back returns to Move funds.
        const saved = getSavedAccounts(owner === 'self');
        if (saved.length === 0) {
          navigation.navigate(Routes.MONEY.BANK_WITHDRAW, {
            screen: BANK_WITHDRAW_SCREENS.ADD_ACCOUNT,
            params: { owner },
          });
        } else if (owner === 'self' && saved.length === 1) {
          bankWithdrawActions.selectAccount(saved[0]);
          navigation.navigate(Routes.MONEY.BANK_WITHDRAW, {
            screen: BANK_WITHDRAW_SCREENS.AMOUNT,
          });
        } else {
          navigation.navigate(Routes.MONEY.BANK_WITHDRAW, {
            screen: BANK_WITHDRAW_SCREENS.ACCOUNTS,
            params: { owner },
          });
        }
      });
    },
    [navigation],
  );

  const options: MoneySheetOption[] = [
    {
      label: strings('money.transfer_sheet.withdraw_to_accounts'),
      icon: IconName.Arrow2UpRight,
      onPress: handleBetweenAccounts,
      testID: MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION,
    },
    ...(isPerpsEligible
      ? [
          {
            label: strings('money.transfer_sheet.perps_account'),
            icon: IconName.Candlestick,
            onPress: handlePerpsAccount,
            testID: MoneyTransferSheetTestIds.PERPS_ACCOUNT_OPTION,
            disabled: !isPerpsEnabled,
          },
        ]
      : []),
    ...(isPredictEligible && isPredictDepositAvailable
      ? [
          {
            label: strings('money.transfer_sheet.predictions_account'),
            icon: IconName.Speedometer,
            onPress: handlePredictionsAccount,
            testID: MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION,
            disabled: !isPredictEnabled,
          },
        ]
      : []),
    ...(isRescueSendAvailable
      ? [
          {
            label: strings('money.transfer_sheet.back_to_account'),
            icon: IconName.Arrow2UpRight,
            // The design system has no up-left arrow: the up-right "send" arrow is
            // mirrored horizontally to point up-left ("send back").
            iconProps: { style: { transform: [{ scaleX: -1 }] } },
            testID: MoneyTransferSheetTestIds.SEND_EXTERNAL_ROW,
            onPress: handleSendExternal,
          },
        ]
      : []),
    {
      label: strings('money.transfer_sheet.withdraw_to_bank'),
      icon: IconName.Bank,
      testID: MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW,
      onPress: handleWithdrawToBank,
    },
  ];

  // Always place disabled options last.
  const orderedOptions = [
    ...options.filter((option) => !option.disabled),
    ...options.filter((option) => option.disabled),
  ];

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={handleGoBack}
      testID={MoneyTransferSheetTestIds.CONTAINER}
      keyboardAvoidingViewEnabled={false}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onBack={isBankChoiceOpen ? handleBankChoiceBack : undefined}
        onClose={() => sheetRef.current?.onCloseBottomSheet()}
      >
        <Text variant={TextVariant.HeadingSm}>
          {isBankChoiceOpen
            ? 'Withdraw to bank'
            : strings('money.transfer_sheet.move_title')}
        </Text>
      </BottomSheetHeaderGlass>
      {/* Drill-in list: no extra bottom padding, sheet pads the safe area. */}
      <View
        onLayout={handleContentLayout}
        style={[
          drillStyles.clip,
          isHeightLocked ? { height: rootHeight } : undefined,
        ]}
      >
        <Animated.View
          key={isBankChoiceOpen ? 'bank-choice' : 'move-funds'}
          entering={hasNavigated ? entering : undefined}
          exiting={hasNavigated ? exiting : undefined}
          style={isBankChoiceOpen ? undefined : styles.list}
        >
          {isBankChoiceOpen ? (
            <>
              <AccountRow
                title="Your own bank account"
                subtitle="An account in your name"
                icon={IconName.UserCircle}
                onPress={() => handlePickBankOwner('self')}
                testID="bank-withdraw-recipient-self"
              />
              <AccountRow
                title="Someone else's bank account"
                subtitle="Family, friends or others"
                icon={IconName.People}
                onPress={() => handlePickBankOwner('other')}
                testID="bank-withdraw-recipient-other"
              />
            </>
          ) : (
            <MoneySheetOptionsList options={orderedOptions} />
          )}
        </Animated.View>
      </View>
    </BottomSheet>
  );
};

const MoneyTransferSheet = () => {
  const isMoneyAccountAccessible = useMoneyAccountAccessRedirect();

  if (!isMoneyAccountAccessible) {
    return null;
  }

  return <MoneyTransferSheetContent />;
};

export default MoneyTransferSheet;
