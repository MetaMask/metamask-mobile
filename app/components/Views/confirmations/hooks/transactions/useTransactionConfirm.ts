import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { StackActions, useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Routes from '../../../../../constants/navigation/Routes';
import useApprovalRequest from '../useApprovalRequest';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useFullScreenConfirmation } from '../ui/useFullScreenConfirmation';
import {
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { useNetworkEnablement } from '../../../../hooks/useNetworkEnablement/useNetworkEnablement';
import {
  isHardwareAccount,
  isMpcMoneyAccount,
} from '../../../../../util/address';
import { useParams } from '../../../../../util/navigation/navUtils';
import { useNavigateToPerpsHome } from '../../../../UI/Perps/utils/perpsModeSwitch';
import {
  ConfirmationLaunchSource,
  ConfirmationParams,
  PayWithOption,
} from '../../components/confirm/confirm-component';
import { createProjectLogger } from '@metamask/utils';
import { useSelectedGasFeeToken } from '../gas/useGasFeeToken';
import {
  isTransactionMarkedAsGasFeeSponsored,
  shouldApplyGasFeeSponsorship,
} from '../../utils/transaction';
import { selectIsMoneyKeyringAddress } from '../../../../../selectors/keyringController';
import type { RootState } from '../../../../../reducers';
import { useIsGaslessSupported } from '../gas/useIsGaslessSupported';
import { useGaslessSupportedSmartTransactions } from '../gas/useGaslessSupportedSmartTransactions';
import { cloneDeep } from 'lodash';
import { useTransactionPayQuotes } from '../pay/useTransactionPayData';
import { navigateToActivityAfterConfirmation } from '../../../../../util/navigation/navigateToActivityAfterConfirmation';
import { useFiatConfirm } from '../pay/useFiatConfirm';
import { useIsMoneyAccountPaymentOverride } from '../pay/useIsMoneyAccountPaymentOverride';
import { selectPrimaryMoneyAccount } from '../../../../../selectors/moneyAccountController';
import { waitForMfaFlowSuccess } from '../../../../../util/identity/mfa/engine/activeFlow';
import { MONEY_MPC_SIGN_OPERATION } from '../../../../../core/MpcMoneyKeyring/constants';
import { useHandleHwSend } from '../../../../UI/HardwareWallet/Swaps/useHandleHwSend';
import { useTransactionPayingAccount } from './useTransactionPayingAccount';

const log = createProjectLogger('transaction-confirm');

export const GO_BACK_TYPES = [
  TransactionType.moneyAccountWithdraw,
  TransactionType.perpsWithdraw,
  TransactionType.perpsLighterWithdraw,
  TransactionType.predictClaim,
  TransactionType.predictDeposit,
  TransactionType.predictWithdraw,
];

export function useTransactionConfirm() {
  const { onConfirm: onRequestConfirm } = useApprovalRequest();
  const navigation = useNavigation<AppNavigationProp>();
  const { shouldDefer: shouldDeferHwSend, defer: deferHwSend } =
    useHandleHwSend();
  const transactionMetadata = useTransactionMetadataRequest();
  const payingAccount = useTransactionPayingAccount();
  const selectedGasFeeToken = useSelectedGasFeeToken();
  const { chainId, isGasFeeTokenIgnoredIfBalance, type } =
    transactionMetadata ?? {};
  const { isFullScreenConfirmation } = useFullScreenConfirmation();
  const quotes = useTransactionPayQuotes();
  const { onFiatConfirm, isFiatPaymentSelected, orderId } = useFiatConfirm();
  const navigateToPerpsHome = useNavigateToPerpsHome();

  const { tryEnableEvmNetwork } = useNetworkEnablement();
  const { launchedFrom, payWithOption } = useParams<ConfirmationParams>({});

  const { isSupported: isGaslessSupportedSTX, isSmartTransaction } =
    useGaslessSupportedSmartTransactions();

  const { isSupported: isGaslessSupported } = useIsGaslessSupported();

  // Signer of the confirmed transaction; gates signing-related paths.
  const isSignerHardwareWallet = isHardwareAccount(
    transactionMetadata?.txParams?.from ?? '',
  );

  // Money keyrings implement message signing only, so a Money Account
  // transaction can never be signed locally. Keyed on the signer (`from`), not
  // the transaction type, so deposits, withdrawals and any other
  // Money-account-sourced flow are covered.
  const isSignerMoneyAccount = useSelector((state: RootState) =>
    selectIsMoneyKeyringAddress(state, transactionMetadata?.txParams?.from),
  );

  // Payer may differ from the signer (MM Pay funding account); a hardware
  // payer signs funding transactions on-device after approval, so keep the
  // confirmation waiting to drive the awaiting UI and surface errors.
  const isPayerHardwareWallet = isHardwareAccount(payingAccount ?? '');

  // MPC signs only after 2-step verification, so the confirmation waits for it.
  const primaryMoneyAccount = useSelector(selectPrimaryMoneyAccount);
  const isMoneyAccountPayment = useIsMoneyAccountPaymentOverride();
  const isMpcMoneyAccountTransaction =
    isMpcMoneyAccount(transactionMetadata?.txParams?.from ?? '') ||
    (isMoneyAccountPayment &&
      isMpcMoneyAccount(primaryMoneyAccount?.address ?? ''));

  const waitForResult =
    isPayerHardwareWallet ||
    isMpcMoneyAccountTransaction ||
    (!isSmartTransaction && !quotes?.length && !selectedGasFeeToken);

  const handleSmartTransaction = useCallback(
    (updatedMetadata: TransactionMeta) => {
      if (!selectedGasFeeToken || isGasFeeTokenIgnoredIfBalance) {
        return;
      }

      updatedMetadata.batchTransactions = [
        ...(updatedMetadata.batchTransactions ?? []),
        selectedGasFeeToken.getTransferTransaction(),
      ];

      updatedMetadata.txParams.gas = selectedGasFeeToken.gas;
      updatedMetadata.txParams.maxFeePerGas = selectedGasFeeToken.maxFeePerGas;
      updatedMetadata.txParams.maxPriorityFeePerGas =
        selectedGasFeeToken.maxPriorityFeePerGas;
    },
    [selectedGasFeeToken, isGasFeeTokenIgnoredIfBalance],
  );

  const handleGasless7702 = useCallback(
    (updatedMetadata: TransactionMeta) => {
      if (!selectedGasFeeToken || isGasFeeTokenIgnoredIfBalance) {
        return;
      }

      updatedMetadata.isExternalSign = true;
    },
    [isGasFeeTokenIgnoredIfBalance, selectedGasFeeToken],
  );

  const navigateOnConfirm = useCallback(() => {
    if (!transactionMetadata) {
      return;
    }

    // Perps deposit-and-order: caller handles navigation (e.g. order flow)
    if (
      type === TransactionType.perpsDepositAndOrder ||
      type === TransactionType.perpsLighterDepositAndOrder
    ) {
      return;
    } else if (
      type === TransactionType.perpsDeposit ||
      type === TransactionType.perpsLighterDeposit
    ) {
      if (payWithOption === PayWithOption.MoneyAccount) {
        navigation.navigate(
          Routes.HOME_TABS,
          {
            screen: Routes.MONEY.ROOT,
            params: { screen: Routes.MONEY.HOME },
          },
          { pop: true },
        );
      } else if (launchedFrom === ConfirmationLaunchSource.PerpsAdjustMargin) {
        // The adjust-margin sheet is still underneath this confirmation.
        navigation.goBack();
      } else {
        navigateToPerpsHome();
      }
    } else if (type === TransactionType.predictDeposit) {
      if (payWithOption === PayWithOption.MoneyAccount) {
        navigation.navigate(
          Routes.HOME_TABS,
          {
            screen: Routes.MONEY.ROOT,
            params: { screen: Routes.MONEY.HOME },
          },
          { pop: true },
        );
      } else {
        navigation.goBack();
      }
    } else if (
      hasTransactionType(transactionMetadata, [
        TransactionType.moneyAccountDeposit,
      ])
    ) {
      if (launchedFrom === ConfirmationLaunchSource.RewardsMoneyHome) {
        // The deposit started from a Money home that is already on the stack
        // beneath this confirmation, so popping back to it returns the user
        // there with the Rewards campaign still underneath. Replacing would
        // leave a second Money home stacked on the first.
        navigation.goBack();
      } else if (launchedFrom === ConfirmationLaunchSource.Rewards) {
        // Replacing this confirmation — rather than switching to the Money tab
        // — keeps the Rewards stack that opened the deposit underneath, so
        // Money home's back button returns to the campaign.
        navigation.dispatch(
          StackActions.replace(Routes.MONEY.ROOT, {
            screen: Routes.MONEY.HOME,
            params: {
              showBackButton: true,
              // Marks this Money home as Rewards-originated so a further
              // deposit started from it lands back here, not on the Money tab.
              launchedFrom: ConfirmationLaunchSource.Rewards,
            },
          }),
        );
      } else {
        navigation.navigate(
          Routes.HOME_TABS,
          {
            screen: Routes.MONEY.ROOT,
            params: { screen: Routes.MONEY.HOME },
          },
          { pop: true },
        );
      }
    } else if (
      isFullScreenConfirmation &&
      !hasTransactionType(transactionMetadata, GO_BACK_TYPES)
    ) {
      navigateToActivityAfterConfirmation(navigation);
    } else {
      navigation.goBack();
    }

    tryEnableEvmNetwork(chainId);
  }, [
    chainId,
    isFullScreenConfirmation,
    launchedFrom,
    navigateToPerpsHome,
    navigation,
    payWithOption,
    transactionMetadata,
    tryEnableEvmNetwork,
    type,
  ]);

  const onConfirm = useCallback(
    async (options?: {
      deferNavigation?: boolean;
      onError?: (error: unknown) => void;
      waitForResult?: boolean;
      existingOrderId?: string;
    }) => {
      if (isFiatPaymentSelected && !orderId && !options?.existingOrderId) {
        onFiatConfirm();
        return;
      }

      if (!transactionMetadata) {
        return;
      }

      const updatedMetadata = cloneDeep(transactionMetadata);

      // Sponsorship eligibility is account-specific (HW wallets are excluded),
      // unlike the controller's account-agnostic simulation result.
      const isGaslessEligible = shouldApplyGasFeeSponsorship({
        transactionMeta: transactionMetadata,
        isGaslessSupported,
      });
      // Money Account transactions are sponsored by design: the money account
      // holds no native gas token and its keyring has no `signTransaction`.
      // `useIsGaslessSupported` can disagree with the 7702 publish hook — it
      // resolves asynchronously and reads the *paying* account's atomic-batch
      // support, which for a deposit is the funding EOA rather than the money
      // account. Clearing these flags on that disagreement falls back to local
      // signing, which throws "keyring does not support signTransaction".
      const isSponsoredMoneyAccountTransaction =
        isSignerMoneyAccount &&
        isTransactionMarkedAsGasFeeSponsored(transactionMetadata);

      updatedMetadata.isGasFeeSponsored =
        isGaslessEligible || isSponsoredMoneyAccountTransaction;

      // The controller sets `isExternalSign` from `isGasFeeSponsored` for any
      // account. When gasless isn't eligible, revert it or signing is skipped
      // and an empty `'0x'` reaches `eth_sendRawTransaction`. Money Accounts
      // are exempt: they cannot sign locally, so the flag must stay set for the
      // 7702 relay to publish them.
      const isExternalSignStale =
        Boolean(transactionMetadata.isExternalSign) &&
        !isGaslessEligible &&
        !isSignerMoneyAccount;
      if (isExternalSignStale) {
        updatedMetadata.isExternalSign = false;
      }

      if (isGaslessSupportedSTX) {
        handleSmartTransaction(updatedMetadata);
      } else if (selectedGasFeeToken && !isSignerHardwareWallet) {
        handleGasless7702(updatedMetadata);
      }

      if (shouldDeferHwSend(updatedMetadata)) {
        deferHwSend(updatedMetadata);
        return;
      }

      const effectiveWaitForResult = options?.waitForResult ?? waitForResult;

      const confirmed = (async () => {
        try {
          await onRequestConfirm(
            {
              deleteAfterResult: true,
              // Intentionally not hiding errors so we can log
              handleErrors: false,
              waitForResult: effectiveWaitForResult,
            },
            { txMeta: updatedMetadata },
          );
        } catch (error) {
          log('Error confirming transaction', error);
          options?.onError?.(error);
        }
      })();

      if (isMpcMoneyAccountTransaction) {
        // Leave once verification passes; the Money toasts report the rest.
        const verified = waitForMfaFlowSuccess(MONEY_MPC_SIGN_OPERATION);
        await Promise.race([confirmed, verified.promise]);
        verified.stop();
      } else {
        await confirmed;
      }

      if (!options?.deferNavigation) {
        navigateOnConfirm();
      }
    },
    [
      handleGasless7702,
      shouldDeferHwSend,
      deferHwSend,
      handleSmartTransaction,
      isFiatPaymentSelected,
      isGaslessSupported,
      isGaslessSupportedSTX,
      navigateOnConfirm,
      onFiatConfirm,
      onRequestConfirm,
      orderId,
      selectedGasFeeToken,
      transactionMetadata,
      waitForResult,
      isSignerHardwareWallet,
      isMpcMoneyAccountTransaction,
      isSignerMoneyAccount,
    ],
  );

  return { navigateOnConfirm, onConfirm };
}
