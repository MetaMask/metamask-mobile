import { ethers } from 'ethers';
import BigNumber from 'bignumber.js';
import {
  CHAIN_IDS,
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { CaipAssetType } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { UpdateTransactionPayAmountCall } from '../../../Views/confirmations/types/transactions';
import { isMatchingPayToken } from '../../../Views/confirmations/utils/transaction-pay';
import {
  MUSD_DECIMALS,
  MUSD_TOKEN_ADDRESS_BY_CHAIN,
  MUSD_TOKEN_ASSET_ID_BY_CHAIN,
} from '../../Earn/constants/musd';
import AppConstants from '../../../../core/AppConstants';
import ReduxService from '../../../../core/redux/ReduxService';
import { RootState } from '../../../../reducers';
import {
  type MoneyAccountVaultConfig,
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../selectors/multichainAccounts/accountTreeController';
import {
  selectAccountOverrideAddressByTransactionId,
  selectTransactionPaymentTokenByTransactionId,
} from '../../../../selectors/transactionPayController';
import Logger from '../../../../util/Logger';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import { updateAtomicBatchData } from '../../../../util/transaction-controller';
import { calcTokenValue } from '../../../../util/transactions';
import { decodeErc20Transfer } from '../../../../util/transactions/erc20-transfer';
import { decodePaymentTokenAssetId } from '../../../../util/transactions/payment-token';
import { getBankWithdrawDepositAddress } from './bankWithdrawal';

const LENS_ABI = [
  'function previewDeposit(address depositAsset, uint256 depositAmount, address boringVault, address accountant) view returns (uint256 shares)',
];

export const TELLER_ABI = [
  'function deposit(address depositAsset, uint256 depositAmount, uint256 minimumMint, address referralAddress) payable returns (uint256 shares)',
  'function withdraw(address withdrawAsset, uint256 shareAmount, uint256 minimumAssets, address to) returns (uint256 assetsOut)',
];

const PREMIUM_TELLER_ABI = [
  'function deposit((address depositAsset, uint256 depositAmount, uint256 minimumMint) params, address to, address referralAddress, (uint256 deadline, bytes signature) compliance) payable returns (uint256 shares)',
];

const ACCOUNTANT_ABI = ['function getRate() view returns (uint256 rate)'];

const ERC20_ABI = [
  'function approve(address spender, uint256 amount)',
  'function balanceOf(address account) view returns (uint256)',
  'function transfer(address to, uint256 amount)',
];

// -- Shared constants ------------------------------------------------------

const SLIPPAGE_NUMERATOR = BigInt(998);
const SLIPPAGE_DENOMINATOR = BigInt(1000);

/**
 * Applies a 0.2% slippage tolerance to a bigint value.
 * If this sanity-check causes a revert, no funds are lost — retry with a fresh quote.
 */
export function applySlippage(value: bigint): bigint {
  return (value * SLIPPAGE_NUMERATOR) / SLIPPAGE_DENOMINATOR;
}

// -- Shared types ----------------------------------------------------------

export interface MoneyAccountPremiumDepositAuthorization {
  recipient: Hex;
  signature: Hex;
  deadline: number;
}

export interface MoneyAccountTxParams {
  params: {
    to: Hex;
    data?: Hex;
    value: Hex;
  };
  type: TransactionType;
}

/**
 * Result shape for Money Account transaction batch builders. The string keys
 * (e.g. `approveTx`, `withdrawTx`) name each call so callers don't depend on
 * positional ordering in `addTransactionBatch.transactions[]`.
 */
type MoneyAccountBatchResult<TxKey extends string> = Record<
  TxKey,
  MoneyAccountTxParams
>;

// -- Deposit helpers -------------------------------------------------------

async function getExpectedDepositShares({
  lensAddress,
  boringVault,
  accountantAddress,
  musdAddress,
  amount,
  provider,
}: {
  lensAddress: string;
  boringVault: string;
  accountantAddress: string;
  musdAddress: string;
  amount: bigint;
  provider: ethers.providers.Provider;
}): Promise<bigint> {
  const lensContract = new ethers.Contract(lensAddress, LENS_ABI, provider);
  const shares = await lensContract.previewDeposit(
    musdAddress,
    amount.toString(),
    boringVault,
    accountantAddress,
  );
  return BigInt(shares.toString());
}

function buildApproveData(boringVault: string, amount: bigint): Hex {
  const iface = new ethers.utils.Interface(ERC20_ABI);
  return iface.encodeFunctionData('approve', [
    boringVault,
    amount.toString(),
  ]) as Hex;
}

function buildErc20TransferData(to: string, amount: bigint): Hex {
  const iface = new ethers.utils.Interface(ERC20_ABI);
  return iface.encodeFunctionData('transfer', [to, amount.toString()]) as Hex;
}

function buildDepositData(
  musdAddress: string,
  amount: bigint,
  minimumMint: bigint,
  premiumAuthorization?: MoneyAccountPremiumDepositAuthorization,
): Hex {
  if (premiumAuthorization) {
    const { recipient, deadline, signature } = premiumAuthorization;
    const iface = new ethers.utils.Interface(PREMIUM_TELLER_ABI);
    return iface.encodeFunctionData('deposit', [
      [musdAddress, amount.toString(), minimumMint.toString()],
      recipient,
      AppConstants.ZERO_ADDRESS,
      [deadline, signature],
    ]) as Hex;
  }

  const iface = new ethers.utils.Interface(TELLER_ABI);
  return iface.encodeFunctionData('deposit', [
    musdAddress,
    amount.toString(),
    minimumMint.toString(),
    AppConstants.ZERO_ADDRESS,
  ]) as Hex;
}

/**
 * Single source of truth for the deposit asset so both calldata encoding
 * (`buildMoneyAccountDepositBatch`) and Pay's `requiredAssets` agree.
 * @param _chainId - The chain ID to get the deposit asset address for.
 * @returns The deposit asset address for the given chain ID.
 */
export function getMoneyAccountDepositAssetAddress(chainId: Hex): Hex {
  const musdAddress = MUSD_TOKEN_ADDRESS_BY_CHAIN[chainId];
  if (!musdAddress) {
    throw new Error(`mUSD not deployed on chain ${chainId}`);
  }
  return musdAddress;
}

/**
 * Resolves the CAIP-19 asset id of the Money Account deposit asset (mUSD) for a
 * given chain. Pure mapping over `MUSD_TOKEN_ASSET_ID_BY_CHAIN`.
 *
 * Money Account is Monad-only today, so an unknown or undefined `chainId` falls
 * back to the Monad mUSD asset id rather than throwing — the entry-point gate
 * that consumes this should still resolve against the asset the deposit flow
 * actually targets.
 * @param chainId - The chain ID to get the deposit asset id for.
 * @returns The CAIP-19 asset id of the deposit asset for the given chain ID.
 */
export function getMoneyAccountDepositAssetId(chainId?: Hex): CaipAssetType {
  return (MUSD_TOKEN_ASSET_ID_BY_CHAIN[chainId as Hex] ??
    MUSD_TOKEN_ASSET_ID_BY_CHAIN[CHAIN_IDS.MONAD]) as CaipAssetType;
}

export type MoneyAccountDepositBatchResult = MoneyAccountBatchResult<
  'approveTx' | 'depositTx'
>;

/**
 * Builds the approve + deposit transaction pair for a Money Account deposit.
 *
 * 1. Calls `previewDeposit` on the lens contract to get expected vault shares.
 * 2. Applies a 0.2% slippage tolerance to derive `minimumMint`.
 * 3. Encodes ERC-20 `approve(boringVault, amount)` on the mUSD token.
 * 4. Encodes the teller deposit, including the compliance signature for premium deposits.
 */
export async function buildMoneyAccountDepositBatch({
  amount,
  chainId,
  boringVault,
  tellerAddress,
  accountantAddress,
  lensAddress,
  provider,
  initialiseWithoutData = false,
  premiumAuthorization,
}: {
  amount: bigint;
  chainId: Hex;
  boringVault: string;
  tellerAddress: string;
  accountantAddress: string;
  lensAddress: string;
  provider: ethers.providers.Provider;
  initialiseWithoutData?: boolean;
  premiumAuthorization?: MoneyAccountPremiumDepositAuthorization;
}): Promise<MoneyAccountDepositBatchResult> {
  const musdAddress = getMoneyAccountDepositAssetAddress(chainId);

  // Skip the RPC call for zero-amount placeholder batches (e.g. initial deposit submission).
  const minimumMint =
    amount === 0n
      ? 0n
      : applySlippage(
          await getExpectedDepositShares({
            lensAddress,
            boringVault,
            accountantAddress,
            musdAddress,
            amount,
            provider,
          }),
        );

  const approveData = initialiseWithoutData
    ? undefined
    : buildApproveData(boringVault, amount);
  const depositData = initialiseWithoutData
    ? undefined
    : buildDepositData(musdAddress, amount, minimumMint, premiumAuthorization);

  return {
    approveTx: {
      params: {
        to: musdAddress,
        data: approveData,
        value: '0x0' as Hex,
      },
      type: TransactionType.tokenMethodApprove,
    },
    depositTx: {
      params: {
        to: tellerAddress as Hex,
        data: depositData,
        value: '0x0' as Hex,
      },
      type: TransactionType.moneyAccountDeposit,
    },
  };
}

/**
 * Returns the per-nested-call data updates required when the user changes
 * the deposit amount on a Money Account deposit confirmation.
 *
 * Reads vault config from the Redux store, calls `previewDeposit` on the
 * lens contract to derive an accurate `minimumMint`, and returns the
 * re-encoded approve + deposit calldata ready for `updateAtomicBatchData`.
 *
 * Returns `[]` (no-op) if vault config or provider is unavailable.
 * Lets `buildMoneyAccountDepositBatch` errors propagate so the dispatcher
 * can log them via its prep-error handler.
 */
export async function updateMoneyAccountDepositTokenAmount(
  transactionMeta: TransactionMeta,
  amountHuman: string,
): Promise<UpdateTransactionPayAmountCall[]> {
  const vaultConfig = selectMoneyAccountVaultConfig(
    ReduxService.store.getState() as RootState,
  );
  if (!vaultConfig) return [];

  const chainIdHex = transactionMeta.chainId as Hex;
  const provider = getProviderByChainId(chainIdHex);
  if (!provider) return [];

  // ROUND_DOWN so Max / near-Max from an 18-decimal pay token never encodes
  // more mUSD than the source balance can fund (ROUND_UP was pushing past it).
  const amount = BigInt(
    calcTokenValue(amountHuman, MUSD_DECIMALS)
      .decimalPlaces(0, BigNumber.ROUND_DOWN)
      .toFixed(0),
  );

  const { approveTx, depositTx } = await buildMoneyAccountDepositBatch({
    amount,
    chainId: chainIdHex,
    boringVault: vaultConfig.boringVault,
    tellerAddress: vaultConfig.tellerAddress,
    accountantAddress: vaultConfig.accountantAddress,
    lensAddress: vaultConfig.lensAddress,
    provider,
  });

  const approveData = approveTx.params.data;
  const depositData = depositTx.params.data;
  if (!approveData || !depositData) return [];

  return [
    { nestedTransactionIndex: 0, transactionData: approveData },
    { nestedTransactionIndex: 1, transactionData: depositData },
  ];
}

/**
 * Same-chain mUSD is not quoted, so the withdrawn mUSD goes to the recipient.
 * Other receive tokens are quoted from the money account, so it stays there.
 */
function getWithdrawTransferTarget(
  transactionMeta: TransactionMeta,
  recipient: Hex,
  paymentToken?: { address: string; chainId: string },
): Hex {
  const { chainId, txParams } = transactionMeta;
  const isDirect =
    !paymentToken ||
    isMatchingPayToken(paymentToken, {
      address: getMoneyAccountDepositAssetAddress(chainId),
      chainId,
    });

  return isDirect ? recipient : (txParams.from as Hex);
}

function findWithdrawTransferIndex(
  transactionMeta: TransactionMeta,
): { index: number; amount: string } | undefined {
  const nestedTransactions = transactionMeta.nestedTransactions;
  if (!nestedTransactions?.length) {
    return undefined;
  }

  for (let index = nestedTransactions.length - 1; index >= 0; index -= 1) {
    const transfer = decodeErc20Transfer(
      nestedTransactions[index]?.data,
      TransactionType.tokenMethodTransfer,
    );
    if (transfer) {
      return { index, amount: transfer.amount };
    }
  }

  return undefined;
}

/**
 * Re-points the mUSD transfer of a withdrawal when its receive token changes.
 * Skips the zero-amount placeholder, since the amount commit sets its target,
 * and a withdrawal to a bank account, which always goes to its deposit address.
 */
export function syncMoneyAccountWithdrawTransfer(
  transactionMeta: TransactionMeta | undefined,
  paymentToken: { address: string; chainId: string },
): void {
  if (
    !transactionMeta ||
    !hasTransactionType(transactionMeta, [TransactionType.moneyAccountWithdraw])
  ) {
    return;
  }

  const state = ReduxService.store.getState() as RootState;
  if (getBankWithdrawDepositAddress(state, transactionMeta)) {
    return;
  }

  const recipient = selectAccountOverrideAddressByTransactionId(
    state,
    transactionMeta.id,
  );
  const transfer = findWithdrawTransferIndex(transactionMeta);

  if (!recipient || !transfer || transfer.amount === '0') {
    return;
  }

  updateAtomicBatchData({
    transactionId: transactionMeta.id,
    transactionIndex: transfer.index,
    transactionData: buildErc20TransferData(
      getWithdrawTransferTarget(transactionMeta, recipient, paymentToken),
      BigInt(transfer.amount),
    ),
  }).catch((error) => {
    Logger.error(error, 'Failed to update Money Account withdraw transfer');
  });
}

/**
 * Returns the per-nested-call updates required when the user changes
 * the withdrawal amount on a Money Account withdraw confirmation.
 *
 * Reads base and premium vault configs, primary money account, and recipient
 * from Redux, selects the vault(s) holding sufficient shares, and re-encodes
 * the withdraw(s) + single ERC-20 transfer nested calls at the new amount.
 * A withdrawal to a bank account keeps its deposit address as the recipient.
 */
export async function updateMoneyAccountWithdrawTokenAmount(
  transactionMeta: TransactionMeta,
  amountHuman: string,
  recipientOverride?: Hex,
): Promise<UpdateTransactionPayAmountCall[]> {
  const state = ReduxService.store.getState() as RootState;
  const baseVaultConfig = selectMoneyAccountVaultConfig(state);
  const premiumVaultConfig = selectMoneyAccountPremiumVaultConfig(state);
  const primaryMoneyAccount = selectPrimaryMoneyAccount(state);
  const depositAddress = getBankWithdrawDepositAddress(state, transactionMeta);
  const recipient =
    depositAddress ??
    recipientOverride ??
    selectSelectedAccountGroupEvmInternalAccount(state)?.address;
  if (
    (!baseVaultConfig && !premiumVaultConfig) ||
    !primaryMoneyAccount?.address ||
    !recipient
  ) {
    return [];
  }

  const chainIdHex = transactionMeta.chainId as Hex;
  const provider = getProviderByChainId(chainIdHex);
  if (!provider) return [];

  const amount = BigInt(
    calcTokenValue(amountHuman, MUSD_DECIMALS)
      .decimalPlaces(0, BigNumber.ROUND_UP)
      .toFixed(0),
  );

  const { withdrawTxs, transferTx } =
    await buildMoneyAccountMultiVaultWithdrawBatch({
      amount,
      chainId: chainIdHex,
      baseVaultConfig,
      premiumVaultConfig,
      moneyAccountAddress: primaryMoneyAccount.address as Hex,
      recipient: recipient as Hex,
      provider,
    });

  // Read after the rate await, since the receive token can change meanwhile.
  const paymentToken = decodePaymentTokenAssetId(
    selectTransactionPaymentTokenByTransactionId(
      ReduxService.store.getState() as RootState,
      transactionMeta.id,
    ),
  );
  const transferData = buildErc20TransferData(
    depositAddress ??
      getWithdrawTransferTarget(
        transactionMeta,
        recipient as Hex,
        paymentToken,
      ),
    amount,
  );

  return [
    ...withdrawTxs.map((tx, index) => ({
      nestedTransactionIndex: index,
      type: tx.type,
      to: tx.params.to,
      transactionData: tx.params.data,
      value: tx.params.value,
    })),
    {
      nestedTransactionIndex: withdrawTxs.length,
      type: transferTx.type,
      to: transferTx.params.to,
      transactionData: transferData,
      value: transferTx.params.value,
    },
  ];
}

/**
 * Returns the approve + deposit transaction params for a Money Account deposit.
 *
 * @param chainId - Chain ID in hex
 * @param amountHuman - Human-readable deposit amount (e.g. "10.5")
 * @returns `[approveTx.params, depositTx.params]`, or `[]` if vault config or provider is unavailable
 */
export async function getMoneyAccountDepositTransactionsData(
  chainId: Hex,
  amountHuman: string,
): Promise<MoneyAccountTxParams['params'][]> {
  const vaultConfig = selectMoneyAccountVaultConfig(
    ReduxService.store.getState() as RootState,
  );
  if (!vaultConfig) return [];

  const provider = getProviderByChainId(chainId);
  if (!provider) return [];

  const amount = BigInt(
    calcTokenValue(amountHuman, MUSD_DECIMALS)
      .decimalPlaces(0, BigNumber.ROUND_UP)
      .toFixed(0),
  );

  const { approveTx, depositTx } = await buildMoneyAccountDepositBatch({
    amount,
    chainId,
    boringVault: vaultConfig.boringVault,
    tellerAddress: vaultConfig.tellerAddress,
    accountantAddress: vaultConfig.accountantAddress,
    lensAddress: vaultConfig.lensAddress,
    provider,
  });

  return [approveTx.params, depositTx.params];
}

/**
 * Returns encoded calldata for the vault withdraw(s) + transfer batch of a Money Account withdrawal.
 *
 * @param chainId - Chain ID in hex
 * @param amountHuman - Human-readable withdrawal amount (e.g. "10.5")
 * @param recipientOverride - Optional EVM address to receive the withdrawn USDC.
 * When omitted, defaults to the EVM account in the selected account group.
 * @returns One or more vault withdraw params followed by a single mUSD transfer param (the transfer is always last), or `[]` if vault config, the money account, the recipient or the provider is unavailable
 */
export async function getMoneyAccountWithdrawTransactionsData(
  chainId: Hex,
  amountHuman: string,
  recipientOverride?: Hex,
): Promise<MoneyAccountTxParams['params'][]> {
  const state = ReduxService.store.getState() as RootState;
  const baseVaultConfig = selectMoneyAccountVaultConfig(state);
  const premiumVaultConfig = selectMoneyAccountPremiumVaultConfig(state);
  const primaryMoneyAccount = selectPrimaryMoneyAccount(state);
  const recipient =
    recipientOverride ??
    selectSelectedAccountGroupEvmInternalAccount(state)?.address;
  if (
    (!baseVaultConfig && !premiumVaultConfig) ||
    !primaryMoneyAccount?.address ||
    !recipient
  ) {
    return [];
  }

  const provider = getProviderByChainId(chainId);
  if (!provider) return [];

  const amount = BigInt(
    calcTokenValue(amountHuman, MUSD_DECIMALS)
      .decimalPlaces(0, BigNumber.ROUND_UP)
      .toFixed(0),
  );

  const { withdrawTxs, transferTx } =
    await buildMoneyAccountMultiVaultWithdrawBatch({
      amount,
      chainId,
      baseVaultConfig,
      premiumVaultConfig,
      moneyAccountAddress: primaryMoneyAccount.address as Hex,
      recipient: recipient as Hex,
      provider,
    });

  return [...withdrawTxs.map((tx) => tx.params), transferTx.params];
}

// -- Withdrawal helpers ----------------------------------------------------

async function getVaultRate({
  accountantAddress,
  provider,
}: {
  accountantAddress: string;
  provider: ethers.providers.Provider;
}): Promise<bigint> {
  const accountant = new ethers.Contract(
    accountantAddress,
    ACCOUNTANT_ABI,
    provider,
  );
  const rate = await accountant.getRate();
  return BigInt(rate.toString());
}

const SHARE_DECIMALS_SCALAR = BigInt(1_000_000);

/**
 * Converts a USD asset amount (6 decimals) to vault shares given a pre-fetched rate.
 * Pure arithmetic — no I/O, safe to call directly inside workflows.
 *
 * Uses ceiling division so the contract's `mulDivDown(shares × rate / ONE_SHARE)`
 * always produces `assetsOut >= minimumAssets`. Floor division caused a double-
 * truncation bug where `assetsOut` could land 1 unit below `minimumAssets`,
 * reverting with `MinimumAssetsNotMet`.
 */
export function getSharesForWithdrawal(amount: bigint, rate: bigint): bigint {
  return (amount * SHARE_DECIMALS_SCALAR + rate - 1n) / rate;
}

function buildWithdrawData(
  musdAddress: string,
  shareAmount: bigint,
  minimumAssets: bigint,
  toAddress: string,
): Hex {
  const iface = new ethers.utils.Interface(TELLER_ABI);
  return iface.encodeFunctionData('withdraw', [
    musdAddress,
    shareAmount.toString(),
    minimumAssets.toString(),
    toAddress,
  ]) as Hex;
}

export type MoneyAccountWithdrawBatchResult = MoneyAccountBatchResult<
  'withdrawTx' | 'transferTx'
>;

/**
 * Builds the two-transaction withdrawal batch for a Money Account withdrawal.
 *
 * 1. Calls `getRate` on the accountant contract to get the current vault rate.
 * 2. Converts the asset amount to vault shares.
 * 3. Encodes `withdraw(mUSD, shareAmount, minimumAssets, moneyAccountAddress)` on the teller contract — USDC lands on the money account.
 * 4. Encodes `transfer(recipient, amount)` on the USDC contract — moves the exact requested USDC from the money account to `recipient`.
 *
 * When `amount === 0n` the rate fetch is skipped: the caller is encoding a
 * placeholder batch that MM Pay will re-encode via
 * `updateMoneyAccountWithdrawTokenAmount` once the user picks an amount.
 */
export async function buildMoneyAccountWithdrawBatch({
  amount,
  chainId,
  tellerAddress,
  accountantAddress,
  moneyAccountAddress,
  recipient,
  provider,
}: {
  amount: bigint;
  chainId: Hex;
  tellerAddress: Hex;
  accountantAddress: Hex;
  /** Address of the money account — vault sends USDC here first. */
  moneyAccountAddress: Hex;
  /** Receives the USDC transfer. */
  recipient: Hex;
  provider: ethers.providers.Provider;
}): Promise<MoneyAccountWithdrawBatchResult> {
  const musdAddress = getMoneyAccountDepositAssetAddress(chainId);

  const shareAmount =
    amount === BigInt(0)
      ? BigInt(0)
      : getSharesForWithdrawal(
          amount,
          await getVaultRate({ accountantAddress, provider }),
        );
  // Allow 1-unit slippage on minimumAssets as defense-in-depth against
  // rounding: the contract's mulDivDown can truncate assetsOut by up to
  // 1 unit relative to the requested amount. This tolerance is safe
  // because ceiling division in getSharesForWithdrawal already guarantees
  // assetsOut >= amount; the 1-unit slack here is a second line of
  // defense, not a standalone fix. The subsequent ERC-20 transfer uses
  // the original `amount`, so the tolerance does not affect how much the
  // user receives — it only prevents a spurious revert from the teller's
  // MinimumAssetsNotMet check.
  const minimumAssets = amount > 0n ? amount - 1n : 0n;
  const withdrawData = buildWithdrawData(
    musdAddress,
    shareAmount,
    minimumAssets,
    moneyAccountAddress,
  );
  const transferData = buildErc20TransferData(recipient, amount);

  return {
    withdrawTx: {
      params: {
        to: tellerAddress,
        data: withdrawData,
        value: '0x0' as Hex,
      },
      type: TransactionType.moneyAccountWithdraw,
    },
    transferTx: {
      params: {
        to: musdAddress,
        data: transferData,
        value: '0x0' as Hex,
      },
      type: TransactionType.tokenMethodTransfer,
    },
  };
}

interface EncodedMoneyAccountTx extends MoneyAccountTxParams {
  params: Required<MoneyAccountTxParams['params']>;
}

export interface MoneyAccountMultiVaultWithdrawBatchResult {
  withdrawTxs: EncodedMoneyAccountTx[];
  transferTx: EncodedMoneyAccountTx;
}

interface VaultRedemptionHoldings {
  config: MoneyAccountVaultConfig;
  shares: bigint;
  rate: bigint;
  capacity: bigint;
}

function isVaultConfigForChain(
  config: MoneyAccountVaultConfig | undefined,
  chainId: Hex,
): config is MoneyAccountVaultConfig {
  return Boolean(
    config && config.chainId.toLowerCase() === chainId.toLowerCase(),
  );
}

async function readVaultRedemptionHoldings({
  config,
  moneyAccountAddress,
  provider,
  blockTag,
}: {
  config: MoneyAccountVaultConfig;
  moneyAccountAddress: Hex;
  provider: ethers.providers.Provider;
  blockTag?: number;
}): Promise<VaultRedemptionHoldings> {
  const overrides = blockTag !== undefined ? { blockTag } : {};
  const shareToken = new ethers.Contract(
    config.boringVault,
    ERC20_ABI,
    provider,
  );
  const accountant = new ethers.Contract(
    config.accountantAddress,
    ACCOUNTANT_ABI,
    provider,
  );
  const [rawShares, rawRate] = await Promise.all([
    shareToken.balanceOf(moneyAccountAddress, overrides),
    accountant.getRate(overrides),
  ]);
  const shares = BigInt(rawShares.toString());
  const rate = BigInt(rawRate.toString());
  const capacity = rate > 0n ? (shares * rate) / SHARE_DECIMALS_SCALAR : 0n;

  return { config, shares, rate, capacity };
}

function selectWithdrawalLegs(
  amount: bigint,
  baseHoldings: VaultRedemptionHoldings | undefined,
  premiumHoldings: VaultRedemptionHoldings | undefined,
): { holdings: VaultRedemptionHoldings; amount: bigint }[] | undefined {
  if (baseHoldings && baseHoldings.capacity >= amount) {
    return [{ holdings: baseHoldings, amount }];
  }
  if (premiumHoldings && premiumHoldings.capacity >= amount) {
    return [{ holdings: premiumHoldings, amount }];
  }
  if (
    baseHoldings &&
    premiumHoldings &&
    baseHoldings.capacity + premiumHoldings.capacity >= amount
  ) {
    const baseAmount = baseHoldings.capacity;
    const premiumAmount = amount - baseAmount;
    return [
      ...(baseAmount > 0n
        ? [{ holdings: baseHoldings, amount: baseAmount }]
        : []),
      ...(premiumAmount > 0n
        ? [{ holdings: premiumHoldings, amount: premiumAmount }]
        : []),
    ];
  }
  return undefined;
}

/**
 * Builds a Money Account withdrawal batch across configured base and premium
 * vaults based on actual on-chain share holdings at a consistent block.
 *
 * Prefers base when it alone covers `amount`, else premium when it alone covers
 * `amount`, else splits across base (up to its capacity) and premium (remainder).
 * Always emits one ERC-20 transfer of the exact requested `amount` to `recipient`.
 */
export async function buildMoneyAccountMultiVaultWithdrawBatch({
  amount,
  chainId,
  baseVaultConfig,
  premiumVaultConfig,
  moneyAccountAddress,
  recipient,
  provider,
}: {
  amount: bigint;
  chainId: Hex;
  baseVaultConfig?: MoneyAccountVaultConfig;
  premiumVaultConfig?: MoneyAccountVaultConfig;
  moneyAccountAddress: Hex;
  recipient: Hex;
  provider: ethers.providers.Provider;
}): Promise<MoneyAccountMultiVaultWithdrawBatchResult> {
  const validBase = isVaultConfigForChain(baseVaultConfig, chainId)
    ? baseVaultConfig
    : undefined;
  const validPremium = isVaultConfigForChain(premiumVaultConfig, chainId)
    ? premiumVaultConfig
    : undefined;

  if (!validBase && !validPremium) {
    throw new Error('Missing Money Account vault config for chain');
  }

  const musdAddress = getMoneyAccountDepositAssetAddress(chainId);
  const transferTx: EncodedMoneyAccountTx = {
    params: {
      to: musdAddress,
      data: buildErc20TransferData(recipient, amount),
      value: '0x0' as Hex,
    },
    type: TransactionType.tokenMethodTransfer,
  };

  if (amount === BigInt(0)) {
    const placeholderVault = (validBase ??
      validPremium) as MoneyAccountVaultConfig;
    return {
      withdrawTxs: [
        {
          params: {
            to: placeholderVault.tellerAddress,
            data: buildWithdrawData(
              musdAddress,
              BigInt(0),
              BigInt(0),
              moneyAccountAddress,
            ),
            value: '0x0' as Hex,
          },
          type: TransactionType.moneyAccountWithdraw,
        },
      ],
      transferTx,
    };
  }

  const blockTag =
    typeof provider.getBlockNumber === 'function'
      ? await provider.getBlockNumber()
      : undefined;

  const readHoldings = async (
    config?: MoneyAccountVaultConfig,
  ): Promise<VaultRedemptionHoldings | undefined> =>
    config
      ? readVaultRedemptionHoldings({
          config,
          moneyAccountAddress,
          provider,
          blockTag,
        })
      : undefined;
  const reads = await Promise.allSettled([
    readHoldings(validBase),
    readHoldings(validPremium),
  ]);
  const [baseHoldings, premiumHoldings] = reads.map((read) =>
    read.status === 'fulfilled' ? read.value : undefined,
  );

  const legs = selectWithdrawalLegs(amount, baseHoldings, premiumHoldings);
  if (!legs) {
    const failedRead = reads.find((read) => read.status === 'rejected');
    if (failedRead) throw failedRead.reason;
    throw new Error('Insufficient Money Account vault balance for withdrawal');
  }

  const withdrawTxs: EncodedMoneyAccountTx[] = legs.map((leg) => {
    const shareAmount = getSharesForWithdrawal(leg.amount, leg.holdings.rate);
    const minimumAssets = leg.amount > 0n ? leg.amount - 1n : 0n;
    return {
      params: {
        to: leg.holdings.config.tellerAddress,
        data: buildWithdrawData(
          musdAddress,
          shareAmount,
          minimumAssets,
          moneyAccountAddress,
        ),
        value: '0x0' as Hex,
      },
      type: TransactionType.moneyAccountWithdraw,
    };
  });

  return { withdrawTxs, transferTx };
}
