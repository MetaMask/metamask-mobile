import React from 'react';
import {
  isPerpsOrderKind,
  type ActivityListItem,
} from '../../../../util/activity-adapters';
import { ApprovalDetails } from './ApprovalDetails';
import { BridgeDetails } from './Bridge/BridgeDetails';
import { ContractInteractionDetails } from './ContractInteractionDetails';
import { DefaultDetails } from './DefaultDetails';
import { DepositDetails } from './Earn/DepositDetails';
import { NftDetails } from './NftDetails';
import { SmartAccountUpgradeDetails } from './SmartAccountUpgradeDetails';
import { PerpsDetails } from './Perps/PerpsDetails';
import { PerpsConnectionProvider } from '../../../UI/Perps/providers/PerpsConnectionProvider';
import { PerpsStreamProvider } from '../../../UI/Perps/providers/PerpsStreamManager';
import { PredictActivityDetails } from '../../../UI/PredictNext';
import { RampDetails } from './Ramps/RampDetails';
import { SendDetails } from './SendDetails';
import { SwapDetails } from './SwapDetails';

/**
 * Perps templates read the live connection + stream contexts. Mount those
 * providers here, around the perps branches only: `ActivityDetails` renders
 * this loader for every row, and a plain ETH send has no perps data to read.
 * Mounting them at the screen level starts `PerpsConnectionProvider`'s 100 ms
 * connection poll (and the stream manager wiring) for rows that never use it.
 */
function PerpsTemplate({ item }: { readonly item: ActivityListItem }) {
  return (
    <PerpsConnectionProvider suppressErrorView>
      <PerpsStreamProvider>
        <PerpsDetails item={item} />
      </PerpsStreamProvider>
    </PerpsConnectionProvider>
  );
}

/**
 * Dispatches an {@link ActivityListItem} to its per-type details template,
 * mirroring the extension's `template-loader`.
 */
export function TemplateLoader({
  item,
}: {
  item: ActivityListItem | undefined;
}) {
  if (!item) {
    return null;
  }

  if (isPerpsOrderKind(item.type)) {
    return <PerpsTemplate item={item} />;
  }

  switch (item.type) {
    case 'send':
    case 'receive':
      return <SendDetails item={item} />;
    case 'bridge':
      return <BridgeDetails item={item} />;
    case 'swap':
    case 'convert':
    case 'lendingDeposit':
    case 'lendingWithdrawal':
    case 'wrap':
    case 'unwrap':
      return <SwapDetails item={item} />;
    case 'approveSpendingCap':
    case 'revokeSpendingCap':
    case 'increaseSpendingCap':
      return <ApprovalDetails item={item} />;
    case 'nftBuy':
    case 'nftMint':
    case 'nftSell':
      return <NftDetails item={item} />;
    case 'contractInteraction':
      return <ContractInteractionDetails item={item} />;
    case 'claimMusdBonus':
    case 'claim':
    case 'stake':
    case 'unstake':
      return <DepositDetails item={item} />;
    case 'smartAccountUpgrade':
      return <SmartAccountUpgradeDetails item={item} />;
    case 'deposit':
      return <DepositDetails item={item} />;
    case 'buy':
    case 'sell':
    case 'rampBuy':
    case 'rampSell':
      return <RampDetails item={item} />;
    case 'predictionsAddFunds':
    case 'predictionsWithdrawFunds':
    case 'predictionClaimWinnings':
    case 'predictionSettled':
    case 'predictionCashedOut':
    case 'predictionPlaced':
      return <PredictActivityDetails item={item} />;
    case 'perpsAddFunds':
    case 'perpsWithdraw':
    case 'perpsOpenLong':
    case 'perpsCloseLong':
    case 'perpsCloseLongLiquidated':
    case 'perpsCloseLongStopLoss':
    case 'perpsOpenShort':
    case 'perpsCloseShort':
    case 'perpsCloseShortLiquidated':
    case 'perpsCloseShortStopLoss':
    case 'perpsPaidFundingFees':
    case 'perpsReceivedFundingFees':
    case 'perpsCloseShortTakeProfit':
    case 'perpsCloseLongTakeProfit':
      return <PerpsTemplate item={item} />;
    default:
      return <DefaultDetails item={item} />;
  }
}
