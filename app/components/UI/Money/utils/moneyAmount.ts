import BigNumber from 'bignumber.js';
import { getFormatters } from '../../../hooks/useFormatters';
import { MUSD_TOKEN } from '../../Earn/constants/musd';

/** Formats a signed, symbol-suffixed mUSD amount; the sign follows the row's direction. */
export function formatMusdAmount(
  amount: BigNumber,
  isIncoming: boolean,
  symbol: string = MUSD_TOKEN.symbol,
): string {
  const magnitude = amount.abs().toNumber();
  return getFormatters().formatToken(
    isIncoming ? magnitude : -magnitude,
    symbol,
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay: 'always',
    },
  );
}
