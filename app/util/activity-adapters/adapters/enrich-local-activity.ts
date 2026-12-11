import { getNativeTokenAddress } from '@metamask/assets-controllers';
import type { BridgeHistoryItem } from '@metamask/bridge-status-controller';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { KnownCaipNamespace, toCaipChainId, type Hex } from '@metamask/utils';
import { getClaimPayoutFromReceipt } from '../../../components/UI/Earn/utils/musd';
import {
  isMusdOnMoneyAccountChain,
  MUSD_DECIMALS,
  MUSD_TOKEN,
  MUSD_TOKEN_ADDRESS,
  MUSD_TOKEN_ADDRESS_BY_CHAIN,
  MUSD_TOKEN_ASSET_ID_BY_CHAIN,
} from '../../../components/UI/Earn/constants/musd';
import {
  isNftAssetType,
  type ActivityListItem,
  type TokenAmount,
} from '../types';
import type { TransactionGroup } from './transaction-group';
import {
  getKnownTokenMetadata,
  getLocalActivityFees,
  getLocalTransactionStatus,
  getTokenApprovalAmountFromData,
  isSpendingCapUnlimited,
} from './helpers';
import {
  mobileActivityAdapterEnvironment,
  type ActivityAdapterEnvironment,
} from './environment';
import { decodeErc20Transfer } from '../../transactions/erc20-transfer';
import { decodePaymentTokenAssetId } from '../../transactions/payment-token';
import {
  PERPS_ALL_DEPOSIT_TYPES,
  PERPS_LIGHTER_DEPOSIT_TYPES,
  PERPS_LIGHTER_WITHDRAW_TYPES,
  PERPS_WITHDRAW_TYPES,
} from '../../transactions/perps';

const tokenTransferTypes = new Set<TransactionType>([
  TransactionType.tokenMethodTransfer,
  TransactionType.tokenMethodTransferFrom,
  TransactionType.tokenMethodSafeTransferFrom,
]);

function getNftTokenId(
  args: Record<string, unknown> | undefined,
  assetType: string | undefined,
): string | undefined {
  if (!args || !isNftAssetType(assetType)) {
    return undefined;
  }

  const tokenId =
    assetType === 'erc721'
      ? (args._tokenId ??
        args.tokenId ??
        args.id ??
        args._id ??
        args._value ??
        args.value ??
        args[2])
      : (args._id ?? args.id ?? args.tokenId ?? args._tokenId ?? args[2]);

  return tokenId === undefined || tokenId === null
    ? undefined
    : tokenId.toString();
}

const evmNativeDecimals = 18;
const predictCollateralDecimals = 6;
const predictCollateralSymbol = 'USDC';
const perpsDepositTypes: TransactionType[] = PERPS_ALL_DEPOSIT_TYPES;
const perpsWithdrawTypes: TransactionType[] = PERPS_WITHDRAW_TYPES;
const moneyDepositTypes: TransactionType[] = [
  TransactionType.moneyAccountDeposit,
];
const moneyWithdrawTypes: TransactionType[] = [
  TransactionType.moneyAccountWithdraw,
];

function getNativeTokenAmount(
  transactionGroup: TransactionGroup,
  direction: TokenAmount['direction'],
  amount?: string,
  environment: ActivityAdapterEnvironment = mobileActivityAdapterEnvironment,
): TokenAmount | undefined {
  const { initialTransaction, nativeAssetSymbol } = transactionGroup;
  const nativeAsset = environment.getNativeAssetForChainId(
    initialTransaction.chainId,
  );
  const symbol = nativeAssetSymbol ?? nativeAsset?.symbol;
  if (symbol === undefined) {
    return undefined;
  }

  const chainId = toCaipChainId(
    KnownCaipNamespace.Eip155,
    Number.parseInt(initialTransaction.chainId, 16).toString(),
  );

  const assetId =
    nativeAsset?.assetId ??
    environment.toAssetId(environment.nativeTokenAddress, chainId);

  return {
    direction,
    symbol,
    ...(amount ? { amount } : {}),
    ...(assetId ? { assetId } : {}),
    decimals: nativeAsset?.decimals ?? evmNativeDecimals,
  };
}

function resolveTransactionType(
  transactionGroup: TransactionGroup,
): TransactionType | undefined {
  const { type, originalType } = transactionGroup.initialTransaction;
  return type === TransactionType.retry ? (originalType ?? type) : type;
}

function hasTransactionType(
  candidate:
    | { type?: TransactionType; originalType?: TransactionType }
    | undefined,
  types: TransactionType[],
): boolean {
  return Boolean(
    candidate &&
      ((candidate.type && types.includes(candidate.type)) ||
        (candidate.originalType && types.includes(candidate.originalType))),
  );
}

function getPredictFundsToken(
  fundsTx: { to?: string; data?: string },
  direction: TokenAmount['direction'],
  chainId: ActivityListItem['chainId'],
  environment: ActivityAdapterEnvironment,
): TokenAmount {
  const contractAddress = fundsTx.to;
  const tokenMetadata = contractAddress
    ? getKnownTokenMetadata(chainId, contractAddress, environment)
    : undefined;
  const assetId = contractAddress
    ? environment.toAssetId(contractAddress, chainId)
    : undefined;
  const amount = decodeErc20Transfer(
    fundsTx.data,
    TransactionType.tokenMethodTransfer,
  )?.amount;

  return {
    direction,
    symbol: tokenMetadata?.symbol ?? predictCollateralSymbol,
    decimals: tokenMetadata?.decimals ?? predictCollateralDecimals,
    ...(assetId ? { assetId } : {}),
    ...(amount ? { amount } : {}),
  };
}

function resolveMoneyMovementType(
  transactionGroup: TransactionGroup,
): 'deposit' | 'withdraw' | undefined {
  const { initialTransaction, primaryTransaction } = transactionGroup;
  const nested = initialTransaction.nestedTransactions ?? [];
  if (
    hasTransactionType(initialTransaction, moneyDepositTypes) ||
    hasTransactionType(primaryTransaction, moneyDepositTypes) ||
    nested.some((transaction) =>
      hasTransactionType(transaction, moneyDepositTypes),
    )
  ) {
    return 'deposit';
  }
  if (
    hasTransactionType(initialTransaction, moneyWithdrawTypes) ||
    hasTransactionType(primaryTransaction, moneyWithdrawTypes) ||
    nested.some((transaction) =>
      hasTransactionType(transaction, moneyWithdrawTypes),
    )
  ) {
    return 'withdraw';
  }
  return undefined;
}

function getEoaFacingMoneyToken(
  transactionGroup: TransactionGroup,
  direction: TokenAmount['direction'],
  environment: ActivityAdapterEnvironment,
): TokenAmount | undefined {
  const transaction = transactionGroup.initialTransaction;
  const paymentToken = transactionGroup.transactionPayData?.paymentToken;
  const paymentTokenAsset = decodePaymentTokenAssetId(paymentToken);
  const tokenAddress =
    paymentTokenAsset?.address ?? transaction.metamaskPay?.tokenAddress;
  const tokenChainId =
    paymentTokenAsset?.chainId ?? transaction.metamaskPay?.chainId;
  if (
    !tokenAddress ||
    !tokenChainId ||
    isMusdOnMoneyAccountChain(tokenAddress, tokenChainId)
  ) {
    return undefined;
  }

  const isPostQuote =
    transactionGroup.transactionPayData?.isPostQuote ??
    transaction.metamaskPay?.isPostQuote;
  if (isPostQuote) {
    // The Pay source amount is not the amount of the token received by the EOA.
    // Keep the transfer direction, but omit all token metadata so Activity does
    // not interpret a metadata-only token as zero or backfill it from Pay legs.
    return { direction };
  }

  const caipChainId = toCaipChainId(
    KnownCaipNamespace.Eip155,
    Number.parseInt(tokenChainId, 16).toString(),
  );
  // Some chains use a chain-specific native token address, such as
  // `0x…1010` for POL on Polygon.
  const isNative = [
    environment.nativeTokenAddress,
    getNativeTokenAddress(tokenChainId),
  ].some(
    (nativeAddress) =>
      nativeAddress.toLowerCase() === tokenAddress.toLowerCase(),
  );
  let amount =
    transactionGroup.transactionPayData?.sourceAmounts?.[0]?.sourceAmountRaw;
  let symbol = paymentToken?.symbol;
  let decimals = paymentToken?.decimals;

  for (const relatedTransaction of transactionGroup.relatedTransactions ?? []) {
    if (
      relatedTransaction.chainId.toLowerCase() !== tokenChainId.toLowerCase()
    ) {
      continue;
    }

    const transferInformation = relatedTransaction.transferInformation;
    if (
      transferInformation?.contractAddress.toLowerCase() ===
      tokenAddress.toLowerCase()
    ) {
      amount ??= transferInformation.amount;
      symbol ??= transferInformation.symbol;
      decimals ??= transferInformation.decimals;
    }

    const transferCalls = [
      {
        data: relatedTransaction.txParams.data,
        to: relatedTransaction.txParams.to,
        type: relatedTransaction.type,
      },
      ...(relatedTransaction.nestedTransactions ?? []),
    ];
    const tokenTransfer = transferCalls.find(
      (call) => call.to?.toLowerCase() === tokenAddress.toLowerCase(),
    );
    const decodedTransfer = decodeErc20Transfer(
      tokenTransfer?.data,
      tokenTransfer?.type,
    );
    if (decodedTransfer) {
      amount ??= decodedTransfer.amount;
      break;
    }

    if (isNative && relatedTransaction.txParams.value) {
      amount ??= relatedTransaction.txParams.value;
      break;
    }
  }

  const knownMetadata = isNative
    ? environment.getNativeAssetForChainId(tokenChainId)
    : getKnownTokenMetadata(caipChainId, tokenAddress, environment);
  const assetId =
    knownMetadata?.assetId ?? environment.toAssetId(tokenAddress, caipChainId);
  const resolvedSymbol = symbol ?? knownMetadata?.symbol;
  const resolvedDecimals = decimals ?? knownMetadata?.decimals;

  return {
    direction,
    ...(resolvedSymbol ? { symbol: resolvedSymbol } : {}),
    ...(resolvedDecimals === undefined ? {} : { decimals: resolvedDecimals }),
    ...(amount ? { amount } : {}),
    ...(assetId ? { assetId } : {}),
  };
}

function getMoneyMovementToken(
  transactionGroup: TransactionGroup,
  direction: TokenAmount['direction'],
  chainId: ActivityListItem['chainId'],
  environment: ActivityAdapterEnvironment,
): TokenAmount {
  const transaction = transactionGroup.initialTransaction;
  const eoaFacingToken = getEoaFacingMoneyToken(
    transactionGroup,
    direction,
    environment,
  );
  if (eoaFacingToken) {
    return eoaFacingToken;
  }

  const transferInformation = isMusdOnMoneyAccountChain(
    transaction.transferInformation?.contractAddress,
    transaction.chainId,
  )
    ? transaction.transferInformation
    : undefined;
  const nestedTransfer = transaction.nestedTransactions?.find(
    (nested) =>
      (nested.type === TransactionType.tokenMethodTransfer ||
        nested.type === TransactionType.tokenMethodTransferFrom) &&
      isMusdOnMoneyAccountChain(nested.to, transaction.chainId),
  );
  const requiredAsset = transaction.requiredAssets?.find((asset) =>
    isMusdOnMoneyAccountChain(asset.address, transaction.chainId),
  );
  const tokenAddress =
    transferInformation?.contractAddress ??
    nestedTransfer?.to ??
    requiredAsset?.address ??
    MUSD_TOKEN_ADDRESS_BY_CHAIN[transaction.chainId as Hex] ??
    MUSD_TOKEN_ADDRESS;
  const amount =
    transferInformation?.amount ??
    decodeErc20Transfer(nestedTransfer?.data, nestedTransfer?.type)?.amount ??
    requiredAsset?.amount;
  const assetId =
    MUSD_TOKEN_ASSET_ID_BY_CHAIN[transaction.chainId as Hex] ??
    environment.toAssetId(tokenAddress, chainId);

  return {
    direction,
    symbol: MUSD_TOKEN.symbol,
    decimals: MUSD_DECIMALS,
    ...(amount ? { amount } : {}),
    ...(assetId ? { assetId } : {}),
  };
}

function enrichLocalActivityKind(
  activity: ActivityListItem,
  transactionGroup: TransactionGroup,
  environment: ActivityAdapterEnvironment,
): ActivityListItem {
  const { initialTransaction } = transactionGroup;
  const transactionType = resolveTransactionType(transactionGroup);
  const fees = 'fees' in activity.data ? activity.data.fees : undefined;
  const from = initialTransaction.txParams.from ?? '';
  const to = initialTransaction.txParams.to ?? '';

  switch (transactionType) {
    case TransactionType.stakingClaim:
      return {
        ...activity,
        type: 'claim',
        data: {
          from,
          ...(fees ? { fees } : {}),
        },
      };
    case TransactionType.stakingUnstake:
      return {
        ...activity,
        type: 'unstake',
        data: {
          from,
          to,
          ...(fees ? { fees } : {}),
        },
      };
    case TransactionType.deployContract:
      return {
        ...activity,
        type: 'contractDeployment',
        data: {
          from,
          to,
          ...(fees ? { fees } : {}),
        },
      };
    case TransactionType.lendingWithdraw:
      return {
        ...activity,
        type: 'lendingWithdrawal',
        data: {
          from,
          ...(fees ? { fees } : {}),
        },
      };
    default:
      break;
  }

  const nested = initialTransaction.nestedTransactions ?? [];
  const moneyMovementType = resolveMoneyMovementType(transactionGroup);
  if (moneyMovementType) {
    const isDeposit = moneyMovementType === 'deposit';
    const moneyAccountAddress = initialTransaction.txParams.from ?? '';
    const activityAccountAddress =
      transactionGroup.activityAccountAddress ?? '';
    return {
      ...activity,
      type: isDeposit ? 'send' : 'receive',
      data: {
        from: isDeposit ? activityAccountAddress : moneyAccountAddress,
        to: isDeposit ? moneyAccountAddress : activityAccountAddress,
        token: getMoneyMovementToken(
          transactionGroup,
          isDeposit ? 'out' : 'in',
          activity.chainId,
          environment,
        ),
        ...(fees ? { fees } : {}),
      },
    };
  }

  if (initialTransaction.txParams.authorizationList?.length) {
    return {
      ...activity,
      type: 'smartAccountUpgrade',
      data: {
        from,
        to,
        ...(fees ? { fees } : {}),
      },
    };
  }

  const isTopLevelKalshiDeposit = hasTransactionType(initialTransaction, [
    TransactionType.predictKalshiDeposit,
  ]);
  const isPredictDepositCall = (call: { type?: TransactionType }): boolean =>
    call.type === TransactionType.predictDeposit ||
    call.type === TransactionType.predictDepositAndOrder ||
    call.type === TransactionType.predictKalshiDeposit;
  const hasPredictDeposit =
    isTopLevelKalshiDeposit || nested.some(isPredictDepositCall);
  const hasPredictWithdraw = nested.some(
    (call) => call.type === TransactionType.predictWithdraw,
  );
  if (hasPredictDeposit || hasPredictWithdraw) {
    const fundsCall = nested.find((call) =>
      hasPredictDeposit
        ? isPredictDepositCall(call)
        : call.type === TransactionType.predictWithdraw,
    );
    const isErc20Transfer = (call: { data?: string }): boolean =>
      Boolean(
        decodeErc20Transfer(call.data, TransactionType.tokenMethodTransfer),
      );
    // A batched or delegated Kalshi deposit carries the USDC transfer as a
    // nested call, so the parent calldata is only the last resort. Its `to`
    // is the funds token only when that calldata is a transfer itself.
    const parentTransfer =
      isTopLevelKalshiDeposit && isErc20Transfer(initialTransaction.txParams)
        ? initialTransaction.txParams
        : undefined;
    const fundsTx = isTopLevelKalshiDeposit
      ? (fundsCall ?? nested.find(isErc20Transfer) ?? parentTransfer)
      : fundsCall;

    return {
      ...activity,
      type: hasPredictDeposit
        ? 'predictionsAddFunds'
        : 'predictionsWithdrawFunds',
      data: {
        from,
        to,
        token: fundsTx
          ? getPredictFundsToken(
              fundsTx,
              hasPredictDeposit ? 'in' : 'out',
              activity.chainId,
              environment,
            )
          : undefined,
        ...(fees ? { fees } : {}),
      },
    };
  }

  if (activity.type === 'contractInteraction') {
    const isTopLevelLighterDeposit =
      hasTransactionType(initialTransaction, PERPS_LIGHTER_DEPOSIT_TYPES) ||
      hasTransactionType(
        transactionGroup.primaryTransaction,
        PERPS_LIGHTER_DEPOSIT_TYPES,
      );
    const isTopLevelLighterWithdraw =
      hasTransactionType(initialTransaction, PERPS_LIGHTER_WITHDRAW_TYPES) ||
      hasTransactionType(
        transactionGroup.primaryTransaction,
        PERPS_LIGHTER_WITHDRAW_TYPES,
      );
    if (isTopLevelLighterDeposit || isTopLevelLighterWithdraw) {
      return {
        ...activity,
        type: isTopLevelLighterDeposit ? 'perpsAddFunds' : 'perpsWithdraw',
        data: {
          from,
          ...(fees ? { fees } : {}),
        },
      };
    }
  }

  const isTopLevelPerps =
    hasTransactionType(initialTransaction, perpsDepositTypes) ||
    hasTransactionType(initialTransaction, perpsWithdrawTypes) ||
    hasTransactionType(
      transactionGroup.primaryTransaction,
      perpsDepositTypes,
    ) ||
    hasTransactionType(transactionGroup.primaryTransaction, perpsWithdrawTypes);
  if (!isTopLevelPerps) {
    const hasPerpsDeposit = nested.some((call) =>
      hasTransactionType(call, perpsDepositTypes),
    );
    const hasPerpsWithdraw =
      !hasPerpsDeposit &&
      nested.some((call) => hasTransactionType(call, perpsWithdrawTypes));
    if (hasPerpsDeposit || hasPerpsWithdraw) {
      return {
        ...activity,
        type: hasPerpsDeposit ? 'perpsAddFunds' : 'perpsWithdraw',
        data: {
          from,
          ...(fees ? { fees } : {}),
        },
      };
    }
  }

  return activity;
}

function enrichStakingDeposit(
  activity: ActivityListItem,
  transactionGroup: TransactionGroup,
  environment: ActivityAdapterEnvironment,
): ActivityListItem {
  if (
    transactionGroup.initialTransaction.type !== TransactionType.stakingDeposit
  ) {
    return activity;
  }

  return {
    ...activity,
    type: 'stake',
    data: {
      from: transactionGroup.initialTransaction.txParams.from ?? '',
      to: transactionGroup.initialTransaction.txParams.to ?? '',
      token: getNativeTokenAmount(
        transactionGroup,
        'out',
        transactionGroup.initialTransaction.txParams.value,
        environment,
      ),
      ...('fees' in activity.data && activity.data.fees
        ? { fees: activity.data.fees }
        : {}),
    },
  };
}

function enrichMusdClaim(
  activity: ActivityListItem,
  transactionGroup: TransactionGroup,
  environment: ActivityAdapterEnvironment,
): ActivityListItem {
  if (
    activity.type !== 'claimMusdBonus' ||
    transactionGroup.initialTransaction.type !== TransactionType.musdClaim
  ) {
    return activity;
  }

  const { initialTransaction, primaryTransaction } = transactionGroup;
  const claimAmountRaw = getClaimPayoutFromReceipt(
    primaryTransaction.txReceipt?.logs,
    initialTransaction.txParams.from,
  );
  const chainId = activity.chainId;

  return {
    ...activity,
    data: {
      ...activity.data,
      ...(claimAmountRaw
        ? {
            token: {
              amount: claimAmountRaw,
              assetId:
                MUSD_TOKEN_ASSET_ID_BY_CHAIN[
                  initialTransaction.chainId as Hex
                ] ?? environment.toAssetId(MUSD_TOKEN_ADDRESS, chainId),
              decimals: MUSD_DECIMALS,
              direction: 'in',
              symbol: MUSD_TOKEN.symbol,
            },
          }
        : {}),
    },
  };
}

function enrichTokenTransferActivity(
  activity: ActivityListItem,
  transactionGroup: TransactionGroup,
  environment: ActivityAdapterEnvironment,
): ActivityListItem {
  if (activity.type !== 'send') {
    return activity;
  }

  const { type, txParams, transferInformation } =
    transactionGroup.initialTransaction;
  const data = txParams?.data;

  if (!type || !tokenTransferTypes.has(type) || !data) {
    return activity;
  }

  const transactionData = environment.parseStandardTokenTransactionData(data);
  const args = transactionData?.args;
  const recipient = args?._to ?? args?.to;
  const isSafeTransfer = transactionData?.name === 'safeTransferFrom';
  const isMetaMaskErc721Transfer =
    type === TransactionType.tokenMethodTransferFrom &&
    transactionGroup.initialTransaction.origin === ORIGIN_METAMASK;
  const parsedAmount = args?._value ?? args?.value ?? args?.amount;
  const assetType =
    isSafeTransfer && parsedAmount !== undefined && parsedAmount !== null
      ? 'erc1155'
      : isSafeTransfer || isMetaMaskErc721Transfer
        ? 'erc721'
        : activity.data.token?.assetType;
  const nftTokenId = getNftTokenId(args, assetType);
  const nftAssetId =
    isNftAssetType(assetType) &&
    typeof txParams.to === 'string' &&
    nftTokenId !== undefined
      ? `${activity.chainId}/${assetType}:${txParams.to}/${nftTokenId}`
      : undefined;
  const assetId = isNftAssetType(assetType)
    ? nftAssetId
    : activity.data.token?.assetId;
  let amount: string | undefined;
  if (assetType === 'erc721') {
    amount = '1';
  } else if (
    transferInformation?.amount !== undefined &&
    transferInformation.amount !== null
  ) {
    amount = String(transferInformation.amount);
  } else if (parsedAmount !== undefined && parsedAmount !== null) {
    amount = parsedAmount.toString();
  }

  const symbol =
    transferInformation?.symbol ??
    transactionGroup.contractTokenMetadata?.symbol ??
    activity.data.token?.symbol;
  const decimals =
    transferInformation?.decimals ??
    transactionGroup.contractTokenMetadata?.decimals ??
    activity.data.token?.decimals;

  const nextTo =
    typeof recipient === 'string' && recipient !== activity.data.to
      ? recipient
      : activity.data.to;

  if (
    nextTo === activity.data.to &&
    amount === activity.data.token?.amount &&
    symbol === activity.data.token?.symbol &&
    decimals === activity.data.token?.decimals &&
    assetType === activity.data.token?.assetType &&
    assetId === activity.data.token?.assetId
  ) {
    return activity;
  }

  return {
    ...activity,
    data: {
      ...activity.data,
      to: nextTo,
      token: {
        direction: activity.data.token?.direction ?? 'out',
        ...(assetId ? { assetId } : {}),
        ...(symbol ? { symbol } : {}),
        ...(decimals === undefined ? {} : { decimals }),
        ...(amount !== undefined ? { amount } : {}),
        ...(assetType ? { assetType } : {}),
      },
    },
  };
}

function enrichApprovalActivity(
  activity: ActivityListItem,
  transactionGroup: TransactionGroup,
): ActivityListItem {
  if (
    activity.type !== 'approveSpendingCap' &&
    activity.type !== 'increaseSpendingCap' &&
    activity.type !== 'revokeSpendingCap'
  ) {
    return activity;
  }

  const data = transactionGroup.initialTransaction.txParams?.data;
  const token = activity.data.token;
  const isUnlimited = isSpendingCapUnlimited(token?.amount, token?.decimals);
  let next: ActivityListItem = activity;

  if (activity.type === 'approveSpendingCap' && data) {
    const approveAmount = getTokenApprovalAmountFromData(data);
    if (approveAmount === '0') {
      next = {
        ...activity,
        type: 'revokeSpendingCap',
      };
    }
  }

  if (!isUnlimited) {
    return next;
  }

  return next;
}

function enrichPreparedFees(
  activity: ActivityListItem,
  transactionGroup: TransactionGroup,
): ActivityListItem {
  const fees = transactionGroup.fees;
  if (!fees?.length) {
    return activity;
  }

  if ('fees' in activity.data && activity.data.fees?.length) {
    return activity;
  }

  return {
    ...activity,
    data: {
      ...activity.data,
      fees,
    },
  } as ActivityListItem;
}

function enrichCancelledStatus(
  activity: ActivityListItem,
  transactionGroup: TransactionGroup,
  environment: ActivityAdapterEnvironment,
): ActivityListItem {
  const mobileStatus = getLocalTransactionStatus(transactionGroup, environment);
  if (mobileStatus !== 'cancelled' || activity.status === 'cancelled') {
    return activity;
  }

  return {
    ...activity,
    status: 'cancelled',
  };
}

export function enrichLocalActivity(
  activity: ActivityListItem,
  transactionGroup: TransactionGroup,
  environment: ActivityAdapterEnvironment = mobileActivityAdapterEnvironment,
): ActivityListItem {
  let next = activity;
  next = enrichLocalActivityKind(next, transactionGroup, environment);
  next = enrichTokenTransferActivity(next, transactionGroup, environment);
  next = enrichApprovalActivity(next, transactionGroup);
  next = enrichStakingDeposit(next, transactionGroup, environment);
  next = enrichMusdClaim(next, transactionGroup, environment);
  next = enrichCancelledStatus(next, transactionGroup, environment);
  next = enrichPreparedFees(next, transactionGroup);
  return next;
}

export function prepareLocalTransactionGroup(
  transactionGroup: TransactionGroup,
  environment: ActivityAdapterEnvironment = mobileActivityAdapterEnvironment,
): TransactionGroup {
  if (transactionGroup.fees) {
    return transactionGroup;
  }

  const nativeAsset = environment.getNativeAssetForChainId(
    transactionGroup.initialTransaction.chainId,
  );
  const fees = getLocalActivityFees(
    transactionGroup,
    nativeAsset,
    transactionGroup.nativeAssetSymbol ?? nativeAsset?.symbol,
    environment,
  );

  return fees ? { ...transactionGroup, fees } : transactionGroup;
}

const bridgeFailStatuses = [
  TransactionStatus.failed,
  TransactionStatus.dropped,
  TransactionStatus.rejected,
] as string[];

// A bridge is two txs: this one (source) and one on the dest chain.
// Success when the dest tx hash is set; failed if this source tx failed.
export function getBridgeActivityStatus(
  tx: TransactionMeta,
  bridgeHistoryItem: BridgeHistoryItem | undefined,
) {
  if (tx.type !== TransactionType.bridge || !bridgeHistoryItem) {
    return undefined;
  }

  if (bridgeHistoryItem.status?.destChain?.txHash) {
    return 'success';
  }

  if (bridgeFailStatuses.includes(tx.status)) {
    return 'failed';
  }

  return undefined;
}

function tokenFromQuoteAsset(
  direction: TokenAmount['direction'],
  asset: { symbol?: string; decimals?: number; assetId?: string } | undefined,
  amount: string | undefined,
) {
  if (!asset?.symbol) {
    return undefined;
  }
  return {
    direction,
    symbol: asset.symbol,
    ...(amount ? { amount } : {}),
    ...(asset.decimals === undefined ? {} : { decimals: asset.decimals }),
    ...(asset.assetId ? { assetId: asset.assetId } : {}),
  };
}

// Quote first (has amounts). If none, use symbols from pre-unified-swap txs.
export function getSwapTokenEnrichment(
  tx: TransactionMeta,
  nativeSymbol: string | undefined,
  bridgeHistoryItem: BridgeHistoryItem | undefined,
) {
  const quote = bridgeHistoryItem?.quote;
  const quoteSourceToken = tokenFromQuoteAsset(
    'out',
    quote?.srcAsset,
    quote?.srcTokenAmount,
  );
  const quoteDestinationToken = tokenFromQuoteAsset(
    'in',
    quote?.destAsset,
    quote?.destTokenAmount ?? quote?.minDestTokenAmount,
  );

  const {
    sourceTokenSymbol,
    destinationTokenSymbol,
    destinationTokenAddress,
    swapMetaData,
  } = tx as TransactionMeta & {
    sourceTokenSymbol?: string;
    destinationTokenSymbol?: string;
    destinationTokenAddress?: string;
    swapMetaData?: { token_from?: string; token_to?: string };
  };
  const srcSymbol = sourceTokenSymbol ?? swapMetaData?.token_from;
  const dstSymbol = destinationTokenSymbol ?? swapMetaData?.token_to;
  const effectiveSrcSymbol =
    srcSymbol ??
    (destinationTokenAddress && nativeSymbol ? nativeSymbol : undefined);

  return {
    sourceToken:
      quoteSourceToken ??
      (effectiveSrcSymbol
        ? { direction: 'out' as const, symbol: effectiveSrcSymbol }
        : undefined),
    destinationToken:
      quoteDestinationToken ??
      (dstSymbol ? { direction: 'in' as const, symbol: dstSymbol } : undefined),
  };
}
