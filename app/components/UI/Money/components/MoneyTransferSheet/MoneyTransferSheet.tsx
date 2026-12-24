import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { useSelector, useStore } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import type { RootState } from '../../../../../reducers';
import {
  BottomSheet,
  IconName,
  Spinner,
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
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import {
  getBankWithdrawRecipientDestination,
  navigateToBankWithdraw,
  resolveBankWithdrawDestination,
  selectBankWithdrawEntryVisibility,
  type BankWithdrawScreen,
} from '../../../Ramp/Views/BankWithdraw/bankWithdrawEntry';
import BankWithdrawRecipientOptions from '../../../Ramp/Views/BankWithdraw/BankWithdrawRecipientOptions';
import type { BankWithdrawRecipient } from '../../../Ramp/Views/BankWithdraw/routes';
import SheetSlidePanels from './SheetSlidePanels';

type TransferAction = 'withdraw' | 'perps' | 'predict' | 'rescueSend';

const MoneyTransferSheetContent = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const store = useStore<RootState>();
  const isBankWithdrawEnabled =
    useSelector(selectBankWithdrawEntryVisibility) === 'enabled';
  const sheetRef = useRef<BottomSheetRef>(null);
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
  const isOpeningBankWithdrawRef = useRef(false);
  const [isOpeningBankWithdraw, setIsOpeningBankWithdraw] = useState(false);
  const cancelBankWithdraw = useCallback(() => {
    isOpeningBankWithdrawRef.current = false;
    setIsOpeningBankWithdraw(false);
  }, []);
  useEffect(
    () => () => {
      isOpeningBankWithdrawRef.current = false;
    },
    [],
  );

  const startAction = useCallback(
    (action: TransferAction) => {
      cancelBankWithdraw();
      if (hasPendingTransaction) {
        rejectPendingTransactions();
        setDeferredAction(action);
        return;
      }
      closeAndStart(action);
    },
    [cancelBankWithdraw, hasPendingTransaction, closeAndStart],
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
    cancelBankWithdraw();
    navigation.goBack();
  }, [cancelBankWithdraw, navigation]);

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

  const [isChoosingBankRecipient, setIsChoosingBankRecipient] = useState(false);

  // Close first: pushed over the open sheet, iOS adds a second top inset.
  const closeAndOpenBankWithdraw = useCallback(
    (screen: BankWithdrawScreen) => {
      sheetRef.current?.onCloseBottomSheet(() => {
        navigateToBankWithdraw(navigation, screen);
      });
    },
    [navigation],
  );

  const handleWithdrawToBank = useCallback(async () => {
    if (isOpeningBankWithdrawRef.current) {
      return;
    }
    trackSurfaceClicked({
      component_name:
        COMPONENT_NAMES.MONEY_TRANSFER_MONEY_SHEET_WITHDRAW_TO_BANK,
      redirect_target: SCREEN_NAMES.BANK_WITHDRAW,
    });
    isOpeningBankWithdrawRef.current = true;
    setIsOpeningBankWithdraw(true);
    AccessibilityInfo.announceForAccessibility(
      strings('virtual_bank_account.loading_accessibility_label'),
    );
    const destination = await resolveBankWithdrawDestination(() =>
      store.getState(),
    );
    // Dropped when the sheet was closed or another row was picked meanwhile.
    if (!isOpeningBankWithdrawRef.current) {
      return;
    }
    cancelBankWithdraw();
    if (destination?.to === 'recipient') {
      setIsChoosingBankRecipient(true);
    } else if (destination) {
      closeAndOpenBankWithdraw(destination);
    }
  }, [
    cancelBankWithdraw,
    closeAndOpenBankWithdraw,
    store,
    trackSurfaceClicked,
  ]);

  const handleBankRecipient = useCallback(
    (recipient: BankWithdrawRecipient) => {
      const screen = getBankWithdrawRecipientDestination(
        store.getState(),
        recipient,
      );
      if (screen) {
        closeAndOpenBankWithdraw(screen);
      }
    },
    [closeAndOpenBankWithdraw, store],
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
      label: strings('money.transfer_sheet.bank_withdraw'),
      icon: IconName.Bank,
      testID: MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW,
      onPress: () => {
        handleWithdrawToBank().catch((error: Error) => {
          Logger.error(
            error,
            '[MoneyTransferSheet] Opening bank withdrawal failed',
          );
        });
      },
      labelBadge: isOpeningBankWithdraw ? (
        <Spinner
          testID={MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_LOADING}
          accessibilityLabel={strings(
            'virtual_bank_account.loading_accessibility_label',
          )}
        />
      ) : undefined,
      busy: isOpeningBankWithdraw,
      disabled: !isBankWithdrawEnabled,
      comingSoon: !isBankWithdrawEnabled,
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
        onBack={
          isChoosingBankRecipient
            ? () => setIsChoosingBankRecipient(false)
            : undefined
        }
        backButtonProps={{
          testID: MoneyTransferSheetTestIds.BACK_BUTTON,
          accessibilityLabel: strings('navigation.back'),
        }}
        onClose={() => {
          cancelBankWithdraw();
          sheetRef.current?.onCloseBottomSheet();
        }}
        closeButtonProps={{
          testID: MoneyTransferSheetTestIds.CLOSE_BUTTON,
          accessibilityLabel: strings('navigation.close'),
        }}
      >
        <Text variant={TextVariant.HeadingSm}>
          {isChoosingBankRecipient
            ? strings('bank_withdraw.title')
            : strings('money.transfer_sheet.move_title')}
        </Text>
      </BottomSheetHeaderGlass>
      <SheetSlidePanels
        root={
          <View style={styles.list}>
            <MoneySheetOptionsList options={orderedOptions} />
          </View>
        }
        detail={
          isChoosingBankRecipient ? (
            <BankWithdrawRecipientOptions onSelect={handleBankRecipient} />
          ) : undefined
        }
      />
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
