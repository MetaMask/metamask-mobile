import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSelector, useStore } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { TransactionType } from '@metamask/transaction-controller';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import type { RootState } from '../../../../../reducers';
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
import { selectMetaMaskPayFlags } from '../../../../../selectors/featureFlagController/confirmations';
import { selectHasUnapprovedTransactions } from '../../../../../selectors/transactionController';
import { rejectPendingTransactions } from '../../utils/rejectPendingTransactions';
import { useMoneyAccountWithdrawal } from '../../hooks/useMoneyAccount';
import useMoneyAccountBalance from '../../hooks/useMoneyAccountBalance';
import { useMoneyPerpsDeposit } from '../../../../Views/confirmations/hooks/pay/useMoneyPerpsDeposit';
import { useMoneyPredictDeposit } from '../../../../Views/confirmations/hooks/pay/useMoneyPredictDeposit';
import { selectPerpsEnabledFlag } from '../../../Perps/selectors/featureFlags';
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
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

type TransferAction = 'withdraw' | 'perps' | 'predict' | 'rescueSend';

const MoneyTransferSheetContent = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const sheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppNavigationProp>();
  const { styles } = useStyles(styleSheet, {});
  const { initiateWithdrawal } = useMoneyAccountWithdrawal();
  const { isEnabled: isPerpsEnabled, initiatePerpsDeposit } =
    useMoneyPerpsDeposit();
  const { isEnabled: isPredictEnabled, initiatePredictDeposit } =
    useMoneyPredictDeposit();
  const store = useStore<RootState>();
  const isPerpsTradingEnabled = useSelector(selectPerpsEnabledFlag);
  const isPerpsEligible = useSelector(selectPerpsEligibility);
  const isPerpsDepositAvailable = isPerpsTradingEnabled && isPerpsEligible;
  // Read when a transfer starts, as any of these can change while a rejection or
  // the closing sheet is pending.
  const isPerpsDepositAvailableNow = useCallback(() => {
    const state = store.getState();
    return (
      selectPerpsEnabledFlag(state) &&
      selectPerpsEligibility(state) &&
      Boolean(
        selectMetaMaskPayFlags(state).enableMoneyAccountTransactions[
          TransactionType.perpsDeposit
        ],
      )
    );
  }, [store]);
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
        if (action === 'perps' && !isPerpsDepositAvailableNow()) {
          return;
        }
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
      isPerpsDepositAvailableNow,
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
    if (deferredAction === 'perps' && !isPerpsDepositAvailableNow()) {
      setDeferredAction(null);
      return;
    }
    closeAndStart(deferredAction);
    setDeferredAction(null);
  }, [
    deferredAction,
    hasPendingTransaction,
    closeAndStart,
    isPerpsDepositAvailableNow,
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

  const options: MoneySheetOption[] = [
    {
      label: strings('money.transfer_sheet.withdraw_to_accounts'),
      icon: IconName.Arrow2UpRight,
      onPress: handleBetweenAccounts,
      testID: MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION,
    },
    ...(isPerpsDepositAvailable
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
      disabled: true,
      comingSoon: true,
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
        onClose={() => sheetRef.current?.onCloseBottomSheet()}
      >
        <Text variant={TextVariant.HeadingSm}>
          {strings('money.transfer_sheet.move_title')}
        </Text>
      </BottomSheetHeaderGlass>
      <View style={styles.list}>
        <MoneySheetOptionsList options={orderedOptions} />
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
