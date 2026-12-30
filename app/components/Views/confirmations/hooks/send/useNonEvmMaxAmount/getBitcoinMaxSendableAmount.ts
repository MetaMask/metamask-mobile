import {
  isBtcMainnetAddress,
  isBtcRegtestAddress,
  isBtcTestnetAddress,
} from '../../../../../../core/Multichain/utils';
import { getMaxSendableAmountMultichain } from '../../../utils/multichain-snaps';
import { fromBNWithDecimals } from '../../../utils/send';
import type { GetMaxSendableAmount } from './types';

const isBitcoinAddress = (address: string) =>
  isBtcMainnetAddress(address) ||
  isBtcTestnetAddress(address) ||
  isBtcRegtestAddress(address);

export const getBitcoinMaxSendableAmount: GetMaxSendableAmount = async ({
  fromAccount,
  assetId,
  toAddress,
  balance,
}) => {
  try {
    const result = await getMaxSendableAmountMultichain(fromAccount, {
      accountId: fromAccount.id,
      assetId,
      // Passing a valid recipient gives the Snap a tighter fee estimate.
      ...(toAddress && isBitcoinAddress(toAddress) ? { toAddress } : {}),
    });

    if (result?.amount && Number(result.amount) > 0) {
      return { amount: result.amount };
    }
  } catch {
    // Snap unavailable or request failed: fall back to the full balance.
  }

  return {
    amount: balance.rawBalanceBN.isNeg()
      ? '0'
      : fromBNWithDecimals(balance.rawBalanceBN, balance.decimals),
  };
};
