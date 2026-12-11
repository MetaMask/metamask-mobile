import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, View } from 'react-native';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import BigNumber from 'bignumber.js';
import { CHAIN_IDS, TransactionType } from '@metamask/transaction-controller';
import { createProjectLogger } from '@metamask/utils';
import {
  BottomSheet,
  type BottomSheetRef,
  IconName,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useStyles } from '../../../../../component-library/hooks';
import { useQuickDepositStablecoins } from '../../hooks/useQuickDepositStablecoins';
import type { QuickDepositStablecoinOption } from '../../utils/quickDepositStablecoins';
import {
  useMoneyDepositNavigation,
  type NavigateToMoneyDepositOptions,
} from '../../hooks/useMoneyDepositNavigation';
import { useMMPayFiatConfig } from '../../../../Views/confirmations/hooks/pay/useMMPayFiatConfig';
import { useRegionHasFiatProvider } from '../../../Ramp/hooks/useRegionHasFiatProvider';
import { useMoneyAccountDepositAssetId } from '../../hooks/useMoneyAccountDepositAssetId';
import { selectHasUnapprovedTransactions } from '../../../../../selectors/transactionController';
import { selectMfaAddressPendingRestore } from '../../../../../selectors/moneyAccountLifecycleController';
import { selectAssetsBySelectedAccountGroup } from '../../../../../selectors/assets/assets-list';
import { handleSendPageNavigation } from '../../../../Views/confirmations/utils/send';
import { derivePredefinedRecipientParams } from '../../../../Views/confirmations/utils/address';
import { InitSendLocation } from '../../../../Views/confirmations/constants/send';
import type { AssetType } from '../../../../Views/confirmations/types/token';
import { selectHasMoneyDepositAssetsMeetingMinimumBalance } from '../../selectors/depositTokens';
import { selectUsableVbaAutoramp } from '../../../../../selectors/rampsController';
import { openVbaEntry } from '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaOnboardingRouting';
import { startVbaCufJourney } from '../../../Ramp/Views/VirtualBankAccount/vbaCufTrace';
import { VBA_CUF_ENTRY_SURFACE } from '../../../Ramp/Views/VirtualBankAccount/vbaCufTags';
import { useVbaEligibility } from '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaEligibility';
import { getBankAccountEntryVisibility } from '../../utils/getBankAccountEntryVisibility';
import { useParams } from '../../../../../util/navigation/navUtils';
import type { MoneyAddMoneySheetParams } from '../../types/navigation';
import MoneySheetOptionsList, {
  type MoneySheetOption,
} from '../MoneySheetOptionsList';
import styleSheet from './MoneyAddMoneySheet.styles';
import { MoneyAddMoneySheetTestIds } from './MoneyAddMoneySheet.testIds';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import useMountEffect from '../../hooks/useMountEffect';
import { rejectPendingTransactions } from '../../utils/rejectPendingTransactions';
import {
  BOTTOM_SHEET_NAMES,
  COMPONENT_NAMES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { moneyFormatUsd } from '../../utils/moneyFormatFiat';
import { useMoneyAccountAccessRedirect } from '../../hooks/useMoneyAccountAvailability';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { selectRelayFixedSpread } from '../../../../../selectors/featureFlagController/confirmations';
import { selectMoneyAccountVaultConfig } from '../../../../../selectors/featureFlagController/moneyAccount';
import { NoFeeTag } from '../../../../Views/confirmations/components/UI/no-fee-tag/no-fee-tag';
import { isMoneyDepositFeeSubsidized } from '../../utils/isMoneyDepositFeeSubsidized';
import { useMoneyAddMoneySheetPerformance } from '../../hooks/useMoneyAddMoneySheetPerformance';

const log = createProjectLogger('money-add-money-sheet');

const MoneyAddMoneySheetContent: React.FC = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const sheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppNavigationProp>();
  const { launchedFrom } = useParams<MoneyAddMoneySheetParams>();
  const { styles } = useStyles(styleSheet, {});

  const mfaAddressPendingRestore = useSelector(selectMfaAddressPendingRestore);
  // Before restore only plain mUSD can go to the MFA account.
  const quickDepositStablecoin = useQuickDepositStablecoins({
    musdOnly: Boolean(mfaAddressPendingRestore),
  });
  const { navigateToMoneyDeposit } = useMoneyDepositNavigation();
  const { enabledTransactionTypes } = useMMPayFiatConfig();
  const hasEligibleCryptoBalance = useSelector(
    selectHasMoneyDepositAssetsMeetingMinimumBalance,
  );
  const hasPendingTransaction = useSelector(selectHasUnapprovedTransactions);
  const ownedAssets = useSelector(selectAssetsBySelectedAccountGroup);
  // Flag, min version, supported IP geolocation, and the dev bypass.
  const vbaEligibility = useVbaEligibility();
  const usableVbaAutoramp = useSelector(selectUsableVbaAutoramp);
  const bankAccountVisibility = getBankAccountEntryVisibility({
    ...vbaEligibility,
    hasUsableAutoramp: Boolean(usableVbaAutoramp),
  });
  // Derive the deposit asset (CAIP-19) from the same vault config the deposit
  // flow uses, so the entry gate checks the exact asset the deposit targets.
  const depositAssetId = useMoneyAccountDepositAssetId();
  const vaultChainId = useSelector(selectMoneyAccountVaultConfig)?.chainId;
  const relayFixedSpread = useSelector(selectRelayFixedSpread);
  const regionHasFiatProvider = useRegionHasFiatProvider(depositAssetId);
  const isFiatDepositEnabled = useMemo(
    () => enabledTransactionTypes.includes(TransactionType.moneyAccountDeposit),
    [enabledTransactionTypes],
  );
  const canDepositFiat = isFiatDepositEnabled && regionHasFiatProvider;

  const {
    trackBottomSheetViewed,
    trackSurfaceClicked,
    trackTokenSurfaceClicked,
  } = useMoneyAnalytics({
    bottom_sheet_name: BOTTOM_SHEET_NAMES.MONEY_ADD_MONEY_SHEET,
  });

  useMountEffect(trackBottomSheetViewed);

  // When a deposit is requested while a stale transaction is still pending, we
  // reject it and stash the requested options here until it clears — see the
  // effect below.
  const [deferredDeposit, setDeferredDeposit] =
    useState<NavigateToMoneyDepositOptions | null>(null);

  // Close the sheet (which pops the modal) and kick off the deposit in one
  // atomic step, so the confirmation slides straight over the sheet rather than
  // flashing back to Money home in between.
  const closeAndStartDeposit = useCallback(
    (options: NavigateToMoneyDepositOptions) => {
      sheetRef.current?.onCloseBottomSheet(() => {
        navigateToMoneyDeposit(options).catch(() => undefined);
      });
    },
    [navigateToMoneyDeposit],
  );

  // A leftover unapproved transaction would be picked up by the confirmation
  // screen, so we reject it before opening a fresh one. Rejection clears from
  // state asynchronously and closing the sheet unmounts us, so when something is
  // pending we stay mounted and defer the close+navigate (see effect) instead of
  // letting it race the unmount.
  const startDeposit = useCallback(
    (options: NavigateToMoneyDepositOptions) => {
      // Applied here rather than per row so every funding method inherits the
      // caller's launch source.
      const depositOptions = launchedFrom
        ? { ...options, launchedFrom }
        : options;
      if (hasPendingTransaction) {
        log('Rejecting pending transaction before starting deposit');
        rejectPendingTransactions();
        setDeferredDeposit(depositOptions);
        return;
      }
      closeAndStartDeposit(depositOptions);
    },
    [hasPendingTransaction, closeAndStartDeposit, launchedFrom],
  );

  useEffect(() => {
    if (!deferredDeposit || hasPendingTransaction) {
      return;
    }
    log('Pending transaction cleared; starting deposit');
    // `closeAndStartDeposit` is re-created once the pending transaction clears,
    // so this runs the up-to-date deposit/navigation, not a stale snapshot.
    closeAndStartDeposit(deferredDeposit);
    setDeferredDeposit(null);
  }, [deferredDeposit, hasPendingTransaction, closeAndStartDeposit]);

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleConvertCrypto = useCallback(() => {
    startDeposit({
      intent: 'convert',
      track: ({ redirect_target }) => {
        trackSurfaceClicked({
          component_name: COMPONENT_NAMES.MONEY_ADD_MONEY_SHEET_CONVERT_CRYPTO,
          redirect_target,
        });
      },
    });
  }, [startDeposit, trackSurfaceClicked]);

  const handleBankAccount = useCallback(() => {
    startVbaCufJourney(VBA_CUF_ENTRY_SURFACE.ADD_MONEY_SHEET);
    trackSurfaceClicked({
      component_name: COMPONENT_NAMES.MONEY_ADD_MONEY_SHEET_BANK_ACCOUNT,
      redirect_target: SCREEN_NAMES.VBA_ONBOARDING,
    });

    // Not part of the crypto deposit flow, so it bypasses startDeposit.
    // An approved account opens its details directly. Otherwise the loading
    // screen hydrates and replaces itself with the first incomplete module.
    sheetRef.current?.onCloseBottomSheet(() => {
      openVbaEntry(navigation);
    });
  }, [navigation, trackSurfaceClicked]);

  const handleDepositFunds = useCallback(() => {
    startDeposit({
      autoSelectFiatPayment: true,
      intent: 'card',
      track: ({ redirect_target }) => {
        trackSurfaceClicked({
          component_name: COMPONENT_NAMES.MONEY_ADD_MONEY_SHEET_DEPOSIT_FUNDS,
          redirect_target,
        });
      },
    });
  }, [startDeposit, trackSurfaceClicked]);

  const depositHeldStablecoin = useCallback(
    (option: QuickDepositStablecoinOption) => {
      const stablecoinTrackingProperties = {
        component_name: COMPONENT_NAMES.MONEY_ADD_MONEY_SHEET_MOVE_STABLECOIN,
        token_symbol: option.symbol,
        token_position_in_list: 1,
        token_chain_id: option.preferredPaymentToken.chainId,
        tokens_in_list: 1,
        token_has_balance: true,
      };

      // The MFA account can't sign a vault deposit until it's restored, so send plain mUSD to it.
      if (mfaAddressPendingRestore) {
        trackTokenSurfaceClicked({
          ...stablecoinTrackingProperties,
          redirect_target: SCREEN_NAMES.MONEY_DEPOSIT,
        });
        const { address, chainId } = option.preferredPaymentToken;
        const asset = ownedAssets[chainId]?.find(
          ({ assetId }) => assetId.toLowerCase() === address.toLowerCase(),
        ) as AssetType | undefined;
        sheetRef.current?.onCloseBottomSheet(() => {
          handleSendPageNavigation(navigation.navigate, {
            location: InitSendLocation.MoneyAddSheet,
            asset,
            predefinedRecipient: derivePredefinedRecipientParams(
              mfaAddressPendingRestore,
            ),
          });
        });
        return;
      }

      startDeposit({
        intent: option.intent,
        preferredPaymentToken: option.preferredPaymentToken,
        track: ({ redirect_target }) => {
          trackTokenSurfaceClicked({
            ...stablecoinTrackingProperties,
            redirect_target,
          });
        },
      });
    },
    [
      startDeposit,
      trackTokenSurfaceClicked,
      mfaAddressPendingRestore,
      ownedAssets,
      navigation,
    ],
  );

  // Live (eligible) and coming-soon (flag off) rows both render last so the
  // sheet leads with converting value the user already holds. Hidden (flag on
  // but not eligible, or region still loading): omitted.
  const bankAccountBaseOption: Pick<
    MoneySheetOption,
    'label' | 'icon' | 'testID'
  > = {
    label: strings('money.add_money_sheet.bank_account'),
    icon: IconName.Bank,
    testID: MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW,
  };
  const enabledBankAccountOptions: MoneySheetOption[] =
    bankAccountVisibility === 'enabled'
      ? [
          {
            ...bankAccountBaseOption,
            onPress: handleBankAccount,
            labelBadge: <NoFeeTag />,
          },
        ]
      : [];
  const comingSoonBankAccountOptions: MoneySheetOption[] =
    bankAccountVisibility === 'coming-soon'
      ? [{ ...bankAccountBaseOption, disabled: true, comingSoon: true }]
      : [];

  const convertCryptoOption: MoneySheetOption = {
    label: strings('money.add_money_sheet.convert_crypto'),
    icon: IconName.Refresh,
    onPress: handleConvertCrypto,
    testID: MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION,
    disabled: !hasEligibleCryptoBalance,
  };
  const cardOptions: MoneySheetOption[] = canDepositFiat
    ? [
        {
          label: strings(
            Platform.OS === 'android'
              ? 'fiat_on_ramp.debit_card'
              : 'money.add_money_sheet.deposit_funds',
          ),
          icon: IconName.Card,
          onPress: handleDepositFunds,
          testID: MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION,
        },
      ]
    : [];

  const stablecoinDepositIsSubsidized =
    quickDepositStablecoin &&
    !mfaAddressPendingRestore &&
    vaultChainId === CHAIN_IDS.MONAD &&
    isMoneyDepositFeeSubsidized(
      relayFixedSpread,
      quickDepositStablecoin.preferredPaymentToken,
    );
  const stablecoinOptions: MoneySheetOption[] = quickDepositStablecoin
    ? [
        {
          label: {
            maskedText: moneyFormatUsd(
              new BigNumber(quickDepositStablecoin.aggregatedBalance),
            ),
            suffix: quickDepositStablecoin.symbol,
          },
          icon: IconName.Add,
          onPress: () => depositHeldStablecoin(quickDepositStablecoin),
          testID: MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION,
          labelBadge: stablecoinDepositIsSubsidized ? <NoFeeTag /> : undefined,
        },
      ]
    : [];

  const options = mfaAddressPendingRestore
    ? stablecoinOptions
    : [
        convertCryptoOption,
        ...stablecoinOptions,
        ...cardOptions,
        ...enabledBankAccountOptions,
        ...comingSoonBankAccountOptions,
      ];

  useMoneyAddMoneySheetPerformance({
    isLoadingVba: vbaEligibility.isLoading,
    optionCount: options.length,
    bankAccountVisibility,
    regionHasFiatProvider,
    fiatDepositEnabled: canDepositFiat,
  });

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={handleGoBack}
      testID={MoneyAddMoneySheetTestIds.CONTAINER}
      keyboardAvoidingViewEnabled={false}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={() => sheetRef.current?.onCloseBottomSheet()}
      >
        <Text variant={TextVariant.HeadingSm}>
          {strings('money.add_money_sheet.title')}
        </Text>
      </BottomSheetHeaderGlass>
      <View style={styles.list}>
        <MoneySheetOptionsList options={options} />
      </View>
    </BottomSheet>
  );
};

const MoneyAddMoneySheet: React.FC = () => {
  const isMoneyAccountAccessible = useMoneyAccountAccessRedirect();

  if (!isMoneyAccountAccessible) {
    return null;
  }

  return <MoneyAddMoneySheetContent />;
};

export default MoneyAddMoneySheet;
