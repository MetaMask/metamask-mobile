import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Hex } from 'viem';
import { createProjectLogger } from '@metamask/utils';
import Engine from '../../../../../core/Engine';
import { useTransactionPayToken } from './useTransactionPayToken';
import { isHardwareAccount } from '../../../../../util/address';
import {
  CHAIN_IDS,
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import {
  useTransactionPayFiatPayment,
  useTransactionPayRequiredTokens,
} from './useTransactionPayData';
import { useTransactionPayAvailableTokens } from './useTransactionPayAvailableTokens';
import { AssetType } from '../../types/token';
import {
  getPayTransactionType,
  getPostQuoteTransactionType,
  isTransactionPayWithdraw,
} from '../../utils/transaction';
import { isEvmRequiredToken } from '../../utils/transaction-pay';
import { useSelector } from 'react-redux';
import {
  selectMetaMaskPayTokensFlags,
  PreferredToken,
  getPreferredTokensForTransactionType,
  selectRelayFixedSpread,
} from '../../../../../selectors/featureFlagController/confirmations';
import {
  isSubsidizedSource,
  RelayFixedSpreadConfig,
} from '../../utils/relayFixedSpread';
import {
  isMoneyAccountFunding,
  isSolanaPayAsset,
} from '../../utils/transaction-pay';
import { useIsFiatPaymentAvailable } from './useIsFiatPaymentAvailable';
import { useMMPayFiatConfig } from './useMMPayFiatConfig';
import { RootState } from '../../../../../reducers';
import { selectLastWithdrawTokenByType } from '../../../../../selectors/transactionController';
import { selectPaymentOverrideByTransactionId } from '../../../../../selectors/transactionPayController';
import { MUSD_TOKEN_ADDRESS } from '../../../../UI/Earn/constants/musd';
import { useWithdrawTokenFilter } from './useWithdrawTokenFilter';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { useRampsPaymentMethods } from '../../../../UI/Ramp/hooks/useRampsPaymentMethods';
import { useAutomaticMoneyAccountPayToken } from './useAutomaticMoneyAccountPayToken';
import { useIsMoneyAccountFlagDefault } from './useIsMoneyAccountFlagDefault';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../constants/confirmations';
import { selectEvmAssetIdEncoder } from '../../../../../selectors/assets/assets-controller';

export interface SetPayTokenRequest {
  address: Hex;
  chainId: Hex;
}

const log = createProjectLogger('transaction-pay');

export function useAutomaticTransactionPayToken({
  autoSelectFiatPayment = false,
  disable = false,
  preferredToken,
}: {
  autoSelectFiatPayment?: boolean;
  disable?: boolean;
  preferredToken?: SetPayTokenRequest;
} = {}) {
  const isUpdated = useRef<string | undefined>(undefined);
  const { payToken, setPayToken } = useTransactionPayToken();
  const encodeAssetId = useSelector(selectEvmAssetIdEncoder);
  const fiatPayment = useTransactionPayFiatPayment();
  const hasFiatPaymentSelected = Boolean(fiatPayment?.selectedPaymentMethodId);
  const requiredTokens = useTransactionPayRequiredTokens();
  const { availableTokens } = useTransactionPayAvailableTokens();
  const payTokensFlags = useSelector(selectMetaMaskPayTokensFlags);
  const relayFixedSpread = useSelector(selectRelayFixedSpread);

  const transactionMetaRequest = useTransactionMetadataRequest();
  const transactionMeta = useMemo(
    () => transactionMetaRequest ?? ({ txParams: {} } as TransactionMeta),
    [transactionMetaRequest],
  );
  const transactionId = transactionMeta.id;
  const postQuoteTransactionType = getPostQuoteTransactionType(transactionMeta);

  const {
    txParams: { from },
  } = transactionMeta;

  const isHardwareWallet = useMemo(
    () => isHardwareAccount(from ?? '') ?? false,
    [from],
  );

  const targetToken = useMemo(
    () =>
      requiredTokens
        .filter(isEvmRequiredToken)
        .find((token) => !token.allowUnderMinimum),
    [requiredTokens],
  );

  const preferredTokensFromFlags = useMemo(
    () =>
      getPreferredTokensForTransactionType(
        payTokensFlags.preferredTokens,
        postQuoteTransactionType ??
          getPayTransactionType(transactionMeta) ??
          transactionMeta.type,
      ),
    [transactionMeta, postQuoteTransactionType, payTokensFlags.preferredTokens],
  );

  const isWithdraw = isTransactionPayWithdraw(transactionMeta);
  const isMoneyAccountWithdraw = hasTransactionType(transactionMeta, [
    TransactionType.moneyAccountWithdraw,
  ]);
  const isMoneyAccountDeposit = hasTransactionType(
    transactionMeta,
    MONEY_ACCOUNT_DEPOSIT_TYPES,
  );
  const paymentOverride = useSelector((state: RootState) =>
    selectPaymentOverrideByTransactionId(state, transactionId ?? ''),
  );
  // A Money Account deposit funded from Solana carries the Money Account
  // override for its second leg; it must not re-select the Money Account token.
  const isMoneyPaymentOverride = isMoneyAccountFunding({
    paymentOverride,
    payToken,
    transactionMeta,
  });
  const isMoneyAccountFlagDefault = useIsMoneyAccountFlagDefault();
  const accountOverride = useTransactionAccountOverride();
  const lastWithdrawToken = useSelector((state: RootState) =>
    selectLastWithdrawTokenByType(state, postQuoteTransactionType),
  );
  const withdrawTokenFilter = useWithdrawTokenFilter();

  const tokens = useMemo(
    () =>
      isWithdraw
        ? withdrawTokenFilter(availableTokens)
        : // Solana sources are only ever selected explicitly by the user.
          availableTokens.filter((t) => !t.disabled && !isSolanaPayAsset(t)),
    [availableTokens, isWithdraw, withdrawTokenFilter],
  );

  const {
    isPending: isMoneyAccountPayPending,
    shouldSelect: shouldSelectMoneyAccount,
  } = useAutomaticMoneyAccountPayToken({
    autoSelectFiatPayment,
    availableTokens: tokens,
    disable,
    hasFiatPaymentSelected,
    payTokenSelected: Boolean(payToken),
  });

  const selectBestToken = useCallback(
    () =>
      getBestToken({
        isHardwareWallet,
        isMoneyAccountDeposit,
        isMoneyAccountWithdraw,
        isMoneyPaymentOverride,
        isWithdraw,
        lastWithdrawToken,
        minimumRequiredTokenBalance: payTokensFlags.minimumRequiredTokenBalance,
        relayFixedSpread,
        preferredToken,
        preferredTokensFromFlags,
        targetToken,
        tokens,
      }),
    [
      isHardwareWallet,
      isMoneyAccountDeposit,
      isMoneyAccountWithdraw,
      isMoneyPaymentOverride,
      isWithdraw,
      lastWithdrawToken,
      relayFixedSpread,
      payTokensFlags.minimumRequiredTokenBalance,
      preferredToken,
      preferredTokensFromFlags,
      targetToken,
      tokens,
    ],
  );

  const automaticToken = useMemo(() => selectBestToken(), [selectBestToken]);

  const { paymentMethods } = useRampsPaymentMethods();
  const { maxDelayMinutesForPaymentMethods } = useMMPayFiatConfig();
  const isFiatEnabled = useIsFiatPaymentAvailable();

  useEffect(() => {
    if (
      disable ||
      payToken ||
      hasFiatPaymentSelected ||
      !transactionId ||
      isUpdated.current === transactionId
    ) {
      return;
    }

    // Let money-account fallback own the default when the EOA has no tokens.
    if (isMoneyAccountPayPending || shouldSelectMoneyAccount) {
      if (shouldSelectMoneyAccount) {
        isUpdated.current = transactionId;
      }
      return;
    }

    // The flag default applies the money-account override from
    // useDefaultPaySelectedSection. Picking a token first would show that
    // token briefly before the override lands and re-selects MUSD.
    if (isMoneyAccountFlagDefault && !isMoneyPaymentOverride) {
      return;
    }

    if (autoSelectFiatPayment || tokens.length === 0) {
      // Do NOT set isUpdated.current here. This return is intentionally
      // unlatch-able: if isFiatEnabled is false because an incompatible provider
      // is selected (e.g. Coinbase left over from UB2), useEnsureCompatibleProvider
      // will dispatch a switch and trigger a re-render. The effect must be free to
      // re-run on that render and complete fiat selection. Setting the latch here
      // would silently prevent that re-run and leave the "Pay with..." row as a
      // permanent skeleton.
      if (!isFiatEnabled || paymentMethods.length === 0) {
        return;
      }

      const eligibleMethod = paymentMethods.find(
        (pm) => !pm.delay || pm.delay[1] <= maxDelayMinutesForPaymentMethods,
      );

      if (eligibleMethod) {
        Engine.context.TransactionPayController.updateFiatPayment({
          transactionId,
          callback: (fp) => {
            fp.selectedPaymentMethodId = eligibleMethod.id;
          },
        });
      }

      isUpdated.current = transactionId;
      log('Auto-selected fiat payment method', eligibleMethod?.name);
      return;
    }

    if (!automaticToken) {
      log('No automatic pay token found');
      return;
    }

    setPayToken({ assetId: encodeAssetId(automaticToken) });

    isUpdated.current = transactionId;

    log('Automatically selected pay token', automaticToken);
  }, [
    autoSelectFiatPayment,
    automaticToken,
    disable,
    hasFiatPaymentSelected,
    isFiatEnabled,
    isMoneyAccountFlagDefault,
    isMoneyAccountPayPending,
    isMoneyPaymentOverride,
    maxDelayMinutesForPaymentMethods,
    paymentMethods,
    payToken,
    requiredTokens,
    encodeAssetId,
    setPayToken,
    shouldSelectMoneyAccount,
    tokens,
    transactionId,
  ]);

  // In fiat flows a pay token only exists once the user explicitly selects an
  // ERC-20; the latch survives the token reset that an account change causes.
  const payTokenEverSelectedRef = useRef(false);
  if (payToken) {
    payTokenEverSelectedRef.current = true;
  }

  // Re-select the pay token whenever the signer address (`from`) or the
  // account selected in the PayAccountSelector (`accountOverride`) changes.
  // `accountOverride` is what switches money-account deposit/withdraw flows to
  // a different user-selected account without touching `txParams.from`.
  // Skipped while a fiat flow never had an explicit pay token:
  // `updatePaymentToken` resets the fiat payment, so re-selecting here would
  // clear (or block) the auto-selected fiat payment method.
  //
  // The last seen account key is tracked separately from whether a re-select
  // is still owed: an override account that was never selected globally has
  // no assets until its on-demand load completes, so the re-select must stay
  // pending until a token is available, while any later switch (including
  // back to a previously handled account) must still count as a change.
  const prevAccountKeyRef = useRef(`${from ?? ''}:${accountOverride ?? ''}`);
  const isReselectPendingRef = useRef(false);
  useEffect(() => {
    const accountKey = `${from ?? ''}:${accountOverride ?? ''}`;
    if (prevAccountKeyRef.current !== accountKey) {
      prevAccountKeyRef.current = accountKey;
      isReselectPendingRef.current = true;
    }

    if (
      disable ||
      hasFiatPaymentSelected ||
      !from ||
      !isReselectPendingRef.current ||
      postQuoteTransactionType
    ) {
      return;
    }

    if (autoSelectFiatPayment && !payTokenEverSelectedRef.current) {
      isReselectPendingRef.current = false;
      return;
    }

    if (!automaticToken) {
      return;
    }

    isReselectPendingRef.current = false;

    setPayToken({ assetId: encodeAssetId(automaticToken) });
    log('Re-selected pay token after account change', automaticToken);
  }, [
    accountOverride,
    autoSelectFiatPayment,
    automaticToken,
    disable,
    from,
    hasFiatPaymentSelected,
    postQuoteTransactionType,
    encodeAssetId,
    setPayToken,
  ]);

  // Re-select the pay token when the user switches between global account and
  // money account. Money account deposits are locked to MUSD on MONAD.
  const previsMoneyPaymentOverrideRef = useRef(false);
  useEffect(() => {
    const prev = previsMoneyPaymentOverrideRef.current;
    previsMoneyPaymentOverrideRef.current = !!isMoneyPaymentOverride;

    if (
      disable ||
      hasFiatPaymentSelected ||
      !from ||
      isMoneyPaymentOverride !== true ||
      isMoneyPaymentOverride === prev
    ) {
      return;
    }

    if (automaticToken) {
      setPayToken({ assetId: encodeAssetId(automaticToken) });
      log('Re-selected pay token after money account change', automaticToken);
    }
  }, [
    automaticToken,
    disable,
    from,
    hasFiatPaymentSelected,
    encodeAssetId,
    setPayToken,
    isMoneyPaymentOverride,
  ]);

  return automaticToken;
}

function getBestToken({
  isHardwareWallet,
  isMoneyAccountDeposit,
  isMoneyAccountWithdraw,
  isMoneyPaymentOverride,
  isWithdraw,
  lastWithdrawToken,
  minimumRequiredTokenBalance,
  relayFixedSpread,
  preferredToken,
  preferredTokensFromFlags,
  targetToken,
  tokens,
}: {
  isHardwareWallet: boolean;
  isMoneyAccountDeposit: boolean;
  isMoneyAccountWithdraw: boolean;
  isMoneyPaymentOverride: boolean;
  isWithdraw: boolean;
  lastWithdrawToken?: SetPayTokenRequest;
  minimumRequiredTokenBalance: number;
  relayFixedSpread: RelayFixedSpreadConfig;
  preferredToken?: SetPayTokenRequest;
  preferredTokensFromFlags: PreferredToken[];
  targetToken?: { address: Hex; chainId: Hex };
  tokens: AssetType[];
}): { address: Hex; chainId: Hex } | undefined {
  const targetTokenFallback = targetToken
    ? {
        address: targetToken.address,
        chainId: targetToken.chainId,
      }
    : undefined;

  if (isHardwareWallet) {
    return targetTokenFallback;
  }

  if (isMoneyPaymentOverride) {
    return { address: MUSD_TOKEN_ADDRESS, chainId: CHAIN_IDS.MONAD };
  }

  // Exclude zero-balance EOA tokens from every money-account deposit
  // selection path. If none are funded, leave the pay token unresolved so the
  // deposit prefill lifecycle can settle in its skipped state.
  const selectableTokens = isMoneyAccountDeposit
    ? tokens.filter((token) => (token.fiat?.balance ?? 0) > 0)
    : tokens;
  const hasMinimumRequiredBalance = (token: AssetType) =>
    (token.fiat?.balance ?? 0) >= minimumRequiredTokenBalance;

  // Money account withdraws always default to mUSD (passed in via preferredToken),
  // ignoring the user's last-used withdraw token.
  if (isMoneyAccountWithdraw && preferredToken) {
    const preferredTokenAvailable = selectableTokens.some(
      (token) =>
        token.address.toLowerCase() === preferredToken.address.toLowerCase() &&
        token.chainId?.toLowerCase() === preferredToken.chainId.toLowerCase(),
    );

    if (preferredTokenAvailable) {
      return preferredToken;
    }
  }

  if (isWithdraw && lastWithdrawToken) {
    const lastWithdrawTokenAvailable = selectableTokens.some(
      (token) =>
        token.address.toLowerCase() ===
          lastWithdrawToken.address.toLowerCase() &&
        token.chainId?.toLowerCase() ===
          lastWithdrawToken.chainId.toLowerCase(),
    );

    if (lastWithdrawTokenAvailable) {
      return lastWithdrawToken;
    }
  }

  if (preferredToken) {
    const preferredTokenAvailable = selectableTokens.some(
      (token) =>
        token.address.toLowerCase() === preferredToken.address.toLowerCase() &&
        token.chainId?.toLowerCase() === preferredToken.chainId.toLowerCase(),
    );

    if (preferredTokenAvailable) {
      return preferredToken;
    }
  }

  if (preferredTokensFromFlags.length) {
    const candidates: AssetType[] = [];
    for (const preferred of preferredTokensFromFlags) {
      const matchingToken = selectableTokens.find(
        (token) =>
          token.address.toLowerCase() === preferred.address.toLowerCase() &&
          token.chainId?.toLowerCase() === preferred.chainId.toLowerCase(),
      );
      if (matchingToken) {
        candidates.push(matchingToken);
      }
    }

    if (isWithdraw && candidates.length) {
      return {
        address: candidates[0].address as Hex,
        chainId: candidates[0].chainId as Hex,
      };
    }

    const eligible = candidates
      .filter(hasMinimumRequiredBalance)
      .sort((a, b) => (b.fiat?.balance ?? 0) - (a.fiat?.balance ?? 0));

    if (eligible.length) {
      return {
        address: eligible[0].address as Hex,
        chainId: eligible[0].chainId as Hex,
      };
    }
  }

  if (selectableTokens.length && !isWithdraw) {
    const noFeeCandidates = selectableTokens
      .filter((token) => {
        if (!token.chainId) return false;
        if (!hasMinimumRequiredBalance(token)) return false;
        return isSubsidizedSource(relayFixedSpread, {
          chainId: token.chainId,
          address: token.address,
        });
      })
      .sort((a, b) => (b.fiat?.balance ?? 0) - (a.fiat?.balance ?? 0));

    if (noFeeCandidates.length) {
      return {
        address: noFeeCandidates[0].address as Hex,
        chainId: noFeeCandidates[0].chainId as Hex,
      };
    }
  }

  if (selectableTokens.length) {
    if (isWithdraw) {
      // Withdraws never guess a token from balances, but the required
      // destination token is a known, safe default — and the one the pay-with
      // row already displays.
      return targetTokenFallback;
    }

    return {
      address: selectableTokens[0].address as Hex,
      chainId: selectableTokens[0].chainId as Hex,
    };
  }

  return isMoneyAccountDeposit ? undefined : targetTokenFallback;
}
