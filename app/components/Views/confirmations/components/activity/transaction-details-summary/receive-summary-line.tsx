import React from 'react';
import {
  CHAIN_IDS,
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/byte-utils';
import { strings } from '../../../../../../../locales/i18n';
import { useNetworkName } from '../../../hooks/useNetworkName';
import { POLYGON_PUSD } from '../../../constants/predict';
import { getTokenDisplaySymbol } from '../../../../../UI/Earn/constants/musd';
import { TransactionSummaryLine } from './transaction-summary-line';
import { useTokenWithBalance } from '../../../hooks/tokens/useTokenWithBalance';
import { PERPS_WITHDRAW_TYPES } from '../../../../../../util/transactions/perps';

const HYPERLIQUID_EXPLORER_URL = 'https://app.hyperliquid.xyz/explorer/tx';
const HYPERLIQUID_EXPLORER_NAME = 'Hyperliquid';
const LIGHTER_NETWORK_NAME = 'Lighter';

const PERPS_DEPOSIT_TARGETS: Partial<
  Record<
    TransactionType,
    {
      chainId?: Hex;
      explorerName?: string;
      explorerUrl?: string;
      networkName: string;
    }
  >
> = {
  [TransactionType.perpsDeposit]: {
    chainId: CHAIN_IDS.ARBITRUM,
    explorerName: HYPERLIQUID_EXPLORER_NAME,
    explorerUrl: HYPERLIQUID_EXPLORER_URL,
    networkName: HYPERLIQUID_EXPLORER_NAME,
  },
  [TransactionType.perpsLighterDeposit]: {
    networkName: LIGHTER_NETWORK_NAME,
  },
};

export function ReceiveSummaryLine({
  transactionMeta,
}: {
  transactionMeta: TransactionMeta;
}) {
  const { chainId: targetChainId, metamaskPay } = transactionMeta;
  const sourceChainId = metamaskPay?.chainId;
  const sourceTokenAddress = metamaskPay?.tokenAddress;

  const perpsDepositTarget = Object.entries(PERPS_DEPOSIT_TARGETS).find(
    ([type]) => hasTransactionType(transactionMeta, [type as TransactionType]),
  )?.[1];

  const isPredictDeposit = hasTransactionType(transactionMeta, [
    TransactionType.predictDeposit,
  ]);

  const isPredictWithdraw = hasTransactionType(transactionMeta, [
    TransactionType.predictWithdraw,
  ]);

  const isPerpsWithdraw = hasTransactionType(
    transactionMeta,
    PERPS_WITHDRAW_TYPES,
  );

  const targetNetworkName = useNetworkName(targetChainId);
  const sourceNetworkName = useNetworkName(sourceChainId ?? '0x0');

  const sourceToken = useTokenWithBalance(
    sourceTokenAddress ?? '0x0',
    sourceChainId ?? '0x0',
  );

  let targetSymbol = 'mUSD';
  let finalTargetNetworkName: string | undefined = targetNetworkName;
  let receiveChainId: Hex = targetChainId;

  if (perpsDepositTarget) {
    targetSymbol = 'USDC';
    finalTargetNetworkName = perpsDepositTarget.networkName;
    receiveChainId = perpsDepositTarget.chainId ?? targetChainId;
  } else if (isPerpsWithdraw) {
    targetSymbol = 'mUSD';
    finalTargetNetworkName = sourceNetworkName;
    receiveChainId = sourceChainId ?? '0x0';
  } else if (isPredictDeposit) {
    targetSymbol = POLYGON_PUSD.symbol;
  } else if (isPredictWithdraw) {
    targetSymbol =
      getTokenDisplaySymbol(sourceTokenAddress, sourceToken?.symbol) ??
      'Unknown';
    finalTargetNetworkName = sourceNetworkName;
    receiveChainId = sourceChainId ?? '0x0';
  }

  const title =
    targetSymbol && finalTargetNetworkName
      ? strings('transaction_details.summary_title.bridge_receive', {
          targetSymbol,
          targetChain: finalTargetNetworkName,
        })
      : strings('transaction_details.summary_title.bridge_receive_loading');

  const explorerUrl =
    perpsDepositTarget?.explorerUrl && transactionMeta.hash
      ? `${perpsDepositTarget.explorerUrl}/${transactionMeta.hash}`
      : undefined;

  const explorerName = explorerUrl
    ? perpsDepositTarget?.explorerName
    : undefined;

  return (
    <TransactionSummaryLine
      title={title}
      transactionMeta={transactionMeta}
      chainId={receiveChainId}
      explorerUrl={explorerUrl}
      explorerName={explorerName}
    />
  );
}
