import { getNativeTokenAddress } from '@metamask/assets-controllers';
import {
  CHAIN_IDS,
  NestedTransactionMetadata,
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import {
  PaymentOverride,
  TransactionFiatPayment,
  TransactionPaymentToken,
  TransactionPayRequiredToken,
  TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import { PREDICT_MINIMUM_DEPOSIT } from '../constants/predict';
import { Hex, KnownCaipNamespace, parseCaipAssetType } from '@metamask/utils';
import { PERPS_MINIMUM_DEPOSIT } from '../constants/perps';
import { AssetType, TokenStandard } from '../types/token';
import { BigNumber } from 'bignumber.js';
import { isTestNet } from '../../../../util/networks';
import {
  BlockedTokensListConfig,
  BlockedTokensConfig,
} from '../../../../selectors/featureFlagController/confirmations';
import { strings } from '../../../../../locales/i18n';
import Logger from '../../../../util/Logger';
import Engine from '../../../../core/Engine';
import { updateAtomicBatchData } from '../../../../util/transaction-controller';
import { MUSD_TOKEN_ADDRESS } from '../../../UI/Earn/constants/musd';
import {
  PERPS_DEPOSIT_TYPES,
  PERPS_WITHDRAW_TYPES,
} from '../constants/confirmations';
import {
  isTransactionPayWithdraw,
  parseStandardTokenTransactionData,
} from './transaction';
import { isSameAssetId } from '../../../../util/transactions/payment-token';

interface ResolvedPayTokenRequest {
  address: Hex;
  chainId: Hex;
}

const FOUR_BYTE_TOKEN_TRANSFER = '0xa9059cbb';

// CAIP namespaces of required assets identified by their EVM address, being
// EVM tokens and the Lighter and Hyperliquid Perps balances.
const EVM_ADDRESS_NAMESPACES = new Set<string>([
  KnownCaipNamespace.Eip155,
  'hyperliq',
  'lighter',
]);

function toAddressWord(address: string): string {
  return address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

/**
 * Replace every occurrence of `oldAddress` (encoded as a 32-byte ABI word)
 * inside the `data` of each nested transaction with `newAddress`, and persist
 * the change via `updateAtomicBatchData`. No-ops when there are no nested
 * transactions or no old address to replace.
 */
export function replaceAccountInNestedTransactions({
  transactionId,
  nestedTransactions,
  oldAddress,
  newAddress,
}: {
  transactionId: string;
  nestedTransactions: NestedTransactionMetadata[] | undefined;
  oldAddress: string | undefined;
  newAddress: string;
}): void {
  if (!oldAddress || !nestedTransactions?.length) {
    return;
  }

  const oldWord = toAddressWord(oldAddress);
  const newWord = toAddressWord(newAddress);

  if (oldWord === newWord) {
    return;
  }

  nestedTransactions.forEach((nested, index) => {
    const data = nested.data;
    if (!data) {
      return;
    }

    const lowerData = data.toLowerCase();
    if (!lowerData.includes(oldWord)) {
      return;
    }

    const newData = lowerData.split(oldWord).join(newWord) as Hex;

    updateAtomicBatchData({
      transactionId,
      transactionIndex: index,
      transactionData: newData,
    }).catch((error) => {
      Logger.error(error, 'Failed to update account in nested transaction');
    });
  });
}

export function getRequiredBalance(
  transactionMeta: TransactionMeta,
): number | undefined {
  if (
    hasTransactionType(transactionMeta, [
      ...PERPS_DEPOSIT_TYPES,
      TransactionType.perpsLighterDepositAndOrder,
    ])
  ) {
    return PERPS_MINIMUM_DEPOSIT;
  }

  if (hasTransactionType(transactionMeta, [TransactionType.predictDeposit])) {
    return PREDICT_MINIMUM_DEPOSIT;
  }

  return undefined;
}

export function getTokenTransferData(
  transactionMeta: TransactionMeta | undefined,
):
  | {
      data: Hex;
      to: Hex;
      index?: number;
    }
  | undefined {
  const { nestedTransactions, txParams } = transactionMeta ?? {};
  const { data: singleData } = txParams ?? {};
  const singleTo = txParams?.to as Hex | undefined;

  if (singleData?.startsWith(FOUR_BYTE_TOKEN_TRANSFER) && singleTo) {
    return { data: singleData as Hex, to: singleTo, index: undefined };
  }

  const nestedCallIndex = nestedTransactions?.findIndex((call) =>
    call.data?.startsWith(FOUR_BYTE_TOKEN_TRANSFER),
  );

  const nestedCall =
    nestedCallIndex !== undefined
      ? nestedTransactions?.[nestedCallIndex]
      : undefined;

  if (nestedCall?.data && nestedCall.to) {
    return {
      data: nestedCall.data,
      to: nestedCall.to,
      index: nestedCallIndex,
    };
  }

  return undefined;
}

/**
 * Check if a required token is identified by its EVM address. A required token
 * that declares a non-EVM `assetId`, such as a Solana token, only uses its
 * address as a stand-in. A Perps balance keeps the address of the EVM USDC it
 * is funded with.
 *
 * @param token - Required token.
 * @returns Whether the required token is an EVM token.
 */
export function isEvmRequiredToken(
  token: Pick<TransactionPayRequiredToken, 'assetId'>,
): boolean {
  if (!token.assetId) {
    return true;
  }

  const { namespace } = parseCaipAssetType(token.assetId).chain;

  return EVM_ADDRESS_NAMESPACES.has(namespace);
}

export function getTokenAddress(
  transactionMeta: TransactionMeta | undefined,
): Hex {
  const nestedCall = transactionMeta && getTokenTransferData(transactionMeta);

  if (nestedCall) {
    return nestedCall.to;
  }

  // The address of a Solana required asset only stands in for it.
  const requiredAsset = transactionMeta?.requiredAssets?.[0];

  if (requiredAsset?.address && isEvmRequiredToken(requiredAsset)) {
    return requiredAsset.address;
  }

  return transactionMeta?.txParams?.to as Hex;
}

export function getAvailableTokens({
  blockedTokens,
  fiatPayment,
  minimumUsableTokenBalance = 0,
  payToken,
  requiredTokens,
  tokens,
}: {
  blockedTokens?: BlockedTokensListConfig;
  fiatPayment?: TransactionFiatPayment;
  minimumUsableTokenBalance?: number;
  payToken?: TransactionPaymentToken;
  requiredTokens?: TransactionPayRequiredToken[];
  tokens: AssetType[];
}): AssetType[] {
  const hasFiatPayment = Boolean(fiatPayment?.selectedPaymentMethodId);

  return tokens
    .filter((token) => {
      if (
        !token.address ||
        token.standard !== TokenStandard.ERC20 ||
        !token.accountType?.includes('eip155') ||
        (token.chainId && isTestNet(token.chainId))
      ) {
        return false;
      }

      const isSelected = isSameAssetId(payToken?.assetId, token.caipAssetId);

      if (isSelected) {
        return true;
      }

      const isRequiredToken = (requiredTokens ?? []).some(
        (t) =>
          t.address.toLowerCase() === token.address.toLowerCase() &&
          t.chainId === token.chainId &&
          !t.skipIfBalance,
      );

      if (isRequiredToken) {
        return true;
      }

      return new BigNumber(token.balance).gt(0);
    })
    .map((token) => {
      const blocked = isTokenBlocked(token, blockedTokens);
      const tokenFiatBalance =
        token.balanceInSelectedCurrencyAmount ?? token.fiat?.balance;
      const isBelowMinimumBalance =
        minimumUsableTokenBalance > 0 &&
        tokenFiatBalance !== undefined &&
        Number.isFinite(tokenFiatBalance) &&
        tokenFiatBalance < minimumUsableTokenBalance;

      const disabled = blocked || isBelowMinimumBalance;

      let disabledMessage: string | undefined;
      if (blocked) {
        disabledMessage = strings('pay_with_modal.not_supported');
      } else if (isBelowMinimumBalance) {
        disabledMessage = strings('pay_with_modal.balance_too_low');
      }

      const isSelected = hasFiatPayment
        ? false
        : isSameAssetId(payToken?.assetId, token.caipAssetId);

      return {
        ...token,
        disabled,
        disabledMessage,
        isSelected,
      };
    })
    .sort((a, b) => Number(a.disabled) - Number(b.disabled));
}

export function getBlockedTokensForTransactionType(
  blockedTokens: BlockedTokensConfig,
  transactionType?: string,
): BlockedTokensListConfig {
  const config =
    transactionType && blockedTokens.overrides[transactionType]
      ? blockedTokens.overrides[transactionType]
      : blockedTokens.default;

  return {
    chainIds: config.chainIds ?? [],
    tokens: config.tokens ?? [],
  };
}

export function isTokenBlocked(
  token: { address: string; chainId?: string },
  blockedConfig?: BlockedTokensListConfig,
): boolean {
  if (blockedConfig === undefined || blockedConfig === null) {
    return false;
  }

  if (
    token.chainId &&
    blockedConfig.chainIds.some(
      (id) => id.toLowerCase() === token.chainId?.toLowerCase(),
    )
  ) {
    return true;
  }

  return blockedConfig.tokens.some(
    (blocked) =>
      blocked.address.toLowerCase() === token.address.toLowerCase() &&
      blocked.chainId.toLowerCase() === token.chainId?.toLowerCase(),
  );
}

export function isMatchingPayToken(
  token: { address?: string; chainId?: string } | undefined,
  target: { address: string; chainId: string } | undefined,
): boolean {
  if (!token || !target) {
    return false;
  }
  return (
    token.address?.toLowerCase() === target.address.toLowerCase() &&
    token.chainId?.toLowerCase() === target.chainId.toLowerCase()
  );
}

/**
 * Resolves the preferred pay token for a transaction.
 *
 * Returns the explicit override when provided. Otherwise, falls back to
 * mUSD on Monad for moneyAccountWithdraw transactions so the preferred-token
 * row in the pay-with bottom sheet reflects the withdraw-default asset.
 *
 */
export function resolvePreferredPayToken({
  override,
  transactionMeta,
}: {
  override?: ResolvedPayTokenRequest;
  transactionMeta: TransactionMeta | undefined;
}): ResolvedPayTokenRequest | undefined {
  if (override) {
    return override;
  }

  if (
    hasTransactionType(transactionMeta, [TransactionType.moneyAccountWithdraw])
  ) {
    return {
      address: MUSD_TOKEN_ADDRESS,
      chainId: CHAIN_IDS.MONAD,
    };
  }

  return undefined;
}

/**
 * Sets the Money Account payment override on a transaction and clears any
 * previously selected fiat payment method.
 *
 * `paymentOverride` is set unconditionally; the additional flow-specific
 * fields are set only for the flows that need them.
 *
 * Perps/Predict withdraw → MA sets `atomic: false` so the post-Relay transfer
 * to the Money Account runs in `submitPostNonAtomic`. The quote recipient is
 * derived by the pay controller via the `getPaymentOverrideData` callback.
 * Deposit-direction flows funded by the Money Account (Money Account, Perps,
 * and Predict deposits) set `refundTo: MA` so failed Relay bridges refund to
 * the MA rather than the funding EOA. Money Account deposits additionally
 * flip `atomic: false` later via `useTransactionCustomAmount`'s `setIsMax`
 * when the user toggles max amount.
 *
 * Money Account withdraw (`moneyAccountWithdraw`) keeps the default atomic
 * path with no recipient override: `processTransactions` overwrites the quote
 * recipient with the actual token-transfer target from the nested batch.
 */
export function applyMoneyAccountOverride(
  transactionId: string,
  moneyAccountAddress: string | undefined,
  transactionMeta: TransactionMeta | undefined,
): void {
  const isPerpsOrPredictWithdraw = hasTransactionType(transactionMeta, [
    ...PERPS_WITHDRAW_TYPES,
    TransactionType.predictWithdraw,
  ]);
  const isWithdraw = isTransactionPayWithdraw(transactionMeta);

  Engine.context.TransactionPayController.setTransactionConfig(
    transactionId,
    (config) => {
      config.paymentOverride = PaymentOverride.MoneyAccount;
      if (isPerpsOrPredictWithdraw) {
        config.atomic = false;
      }
      if (!isWithdraw && moneyAccountAddress) {
        config.refundTo = moneyAccountAddress as Hex;
      }
    },
  );

  Engine.context.TransactionPayController.updateFiatPayment({
    transactionId,
    callback: (fp) => {
      fp.selectedPaymentMethodId = undefined;
    },
  });
}

export function getTotalPayFeesUsd(
  fees: TransactionPayTotals['fees'],
): BigNumber {
  return new BigNumber(fees.provider?.usd ?? 0)
    .plus(fees.sourceNetwork?.estimate?.usd ?? 0)
    .plus(fees.targetNetwork?.usd ?? 0)
    .plus(fees.metaMask?.usd ?? 0);
}

/**
 * String form of a confirmation asset's display-currency balance.
 *
 * Pay-with rows format this amount with `$`. It is the number behind
 * `balanceInSelectedCurrency`, which pay flows already price in USD.
 * `fiat.balance` stays in the user's preferred currency. Returns `'0'` when
 * the amount is missing.
 */
export function payBalanceUsd(amount: number | undefined): string {
  if (amount === undefined || !Number.isFinite(amount)) {
    return '0';
  }

  return String(amount);
}

/**
 * Truncates a fiat amount to two decimals for rendering and for the keypad
 * buffer, since the stored amount carries full precision so that Max spends
 * the entire balance.
 *
 * Truncates rather than rounds because the result is re-typable: the user can
 * read the value off the screen and enter it back through the keypad, and
 * rounding up would produce an amount greater than the balance.
 *
 * Amounts already within two decimals are returned as-is, so keypad input
 * renders exactly as typed and a mid-edit `12.` is never rewritten to `12.00`.
 */
export function formatAmountForDisplay(amountFiat: string): string {
  const separatorIndex = amountFiat.search(/[.,]/u);

  if (separatorIndex === -1) {
    return amountFiat;
  }

  const decimalCount = amountFiat.length - separatorIndex - 1;

  if (decimalCount <= 2) {
    return amountFiat;
  }

  const value = new BigNumber(amountFiat.replace(',', '.'));

  return value.isFinite() ? value.toFixed(2, BigNumber.ROUND_DOWN) : amountFiat;
}

/**
 * Whether a transaction requires a non-zero token or native value transfer.
 */
export function hasNonZeroRequiredAsset(
  transactionMeta: TransactionMeta | undefined,
): boolean {
  if (!transactionMeta) {
    return false;
  }

  if (transactionMeta.requiredAssets?.length) {
    return transactionMeta.requiredAssets.some((asset) =>
      new BigNumber(asset.amount).gt(0),
    );
  }

  const transfer = getTokenTransferData(transactionMeta);
  if (transfer) {
    const transferAmount = parseStandardTokenTransactionData(transfer.data)
      ?.args?._value;
    return (
      transferAmount !== undefined &&
      new BigNumber(transferAmount.toString()).gt(0)
    );
  }

  return Boolean(
    transactionMeta.txParams?.value &&
      new BigNumber(transactionMeta.txParams.value).gt(0),
  );
}

/**
 * Whether a transaction has a non-zero required asset whose fiat value is
 * missing from `TransactionPayController`'s priced `requiredTokens`.
 */
export function hasUnpricedRequiredAsset({
  nativeUsdRate,
  requiredTokens,
  transactionMeta,
}: {
  nativeUsdRate?: number | null;
  requiredTokens: TransactionPayRequiredToken[] | undefined;
  transactionMeta: TransactionMeta | undefined;
}): boolean {
  if (!transactionMeta) {
    return false;
  }

  const chainIdLower = transactionMeta.chainId?.toLowerCase();
  const hasPricedToken = (address: string): boolean =>
    (requiredTokens ?? []).some(
      (token) =>
        token.address?.toLowerCase() === address.toLowerCase() &&
        (!chainIdLower || token.chainId?.toLowerCase() === chainIdLower) &&
        token.amountUsd != null,
    );

  if (transactionMeta.requiredAssets?.length) {
    return transactionMeta.requiredAssets.some(
      (asset) =>
        new BigNumber(asset.amount).gt(0) && !hasPricedToken(asset.address),
    );
  }

  const transfer = getTokenTransferData(transactionMeta);
  if (transfer) {
    const transferAmount = parseStandardTokenTransactionData(transfer.data)
      ?.args?._value;
    if (
      transferAmount === undefined ||
      !new BigNumber(transferAmount.toString()).gt(0)
    ) {
      return false;
    }

    return !hasPricedToken(transfer.to);
  }

  if (
    transactionMeta.txParams?.value &&
    new BigNumber(transactionMeta.txParams.value).gt(0)
  ) {
    const nativeAddress = transactionMeta.chainId
      ? getNativeTokenAddress(transactionMeta.chainId)
      : undefined;
    return (
      (!nativeAddress || !hasPricedToken(nativeAddress)) &&
      !(nativeUsdRate && nativeUsdRate > 0)
    );
  }

  return false;
}

/**
 * Combined source and target network fee in USD, or `undefined` if either is
 * missing.
 */
export function getNetworkFeeUsdBN(
  totals: TransactionPayTotals | undefined,
): BigNumber | undefined {
  const sourceNetworkUsd = totals?.fees?.sourceNetwork?.estimate?.usd;
  const targetNetworkUsd = totals?.fees?.targetNetwork?.usd;

  if (sourceNetworkUsd == null || targetNetworkUsd == null) {
    return undefined;
  }

  return new BigNumber(sourceNetworkUsd).plus(targetNetworkUsd);
}

/**
 * Whether the network fee is unavailable and the route cannot display a valid
 * fee or total.
 */
export function isNetworkFeeUnavailable({
  hasQuotes,
  hasSourceAmounts,
  isFiatPayment,
  paidByMetaMask,
  totals,
  transactionMeta,
}: {
  hasQuotes: boolean;
  hasSourceAmounts: boolean;
  isFiatPayment: boolean;
  paidByMetaMask: boolean;
  totals: TransactionPayTotals | undefined;
  transactionMeta: TransactionMeta | undefined;
}): boolean {
  if (
    transactionMeta?.isGasFeeSponsored &&
    !hasSourceAmounts &&
    !isFiatPayment
  ) {
    return false;
  }

  const networkFeeUsdBN = getNetworkFeeUsdBN(totals);
  if (!networkFeeUsdBN) {
    return true;
  }

  return (
    !hasQuotes && !isFiatPayment && !paidByMetaMask && networkFeeUsdBN.lte(0)
  );
}
