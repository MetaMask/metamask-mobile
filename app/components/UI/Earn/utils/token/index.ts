import BigNumber from 'bignumber.js';
import { addCurrencySymbol } from '../../../../../util/number';
import { fromTokenMinimalUnit } from '../../../../../util/number/bigint';
import { isCryptoDisplayCurrency } from '../../../../../util/isCryptoDisplayCurrency';
import { getFormatters } from '../../../../hooks/useFormatters';
import { EarnTokenDetails } from '../../types/lending.types';
import { TOKENS_REQUIRING_ALLOWANCE_RESET } from '../../constants/token';

export { registerLendingOutputToken } from './registerOutputToken';

export const getEstimatedAnnualRewards = (
  apr: string,
  amountFiatNumber: number,
  amountTokenMinimalUnit: string,
  currentCurrency: string,
  assetDecimals: number,
  assetTicker: string,
): {
  estimatedAnnualRewardsFormatted: string;
  estimatedAnnualRewardsFiatNumber: number;
  estimatedAnnualRewardsTokenMinimalUnit: string;
  estimatedAnnualRewardsTokenFormatted: string;
} => {
  let estimatedAnnualRewardsFormatted = '';
  let estimatedAnnualRewardsTokenFormatted = '';

  const aprToUse = isNaN(Number(apr)) ? '0' : apr;
  const rewardRateDecimal = new BigNumber(aprToUse).dividedBy(100).toNumber();

  const estimatedAnnualRewardsDecimal = new BigNumber(amountFiatNumber)
    .multipliedBy(rewardRateDecimal)
    .toNumber();
  const estimatedAnnualRewardsTokenMinimalUnit = new BigNumber(
    amountTokenMinimalUnit,
  )
    .multipliedBy(rewardRateDecimal)
    .toFixed(0, BigNumber.ROUND_DOWN);
  if (
    !Number.isNaN(estimatedAnnualRewardsDecimal) &&
    estimatedAnnualRewardsTokenMinimalUnit !== '0'
  ) {
    // Below 1 keep the currency's own decimals ($0.50, ¥0); above, round up to a whole amount ($2.30 → $3).
    const isWholeAmount = estimatedAnnualRewardsDecimal > 1;
    const numDecimalPlacesToShow = isWholeAmount ? 0 : 2;

    const roundedRewards = new BigNumber(estimatedAnnualRewardsDecimal)
      .decimalPlaces(numDecimalPlacesToShow, BigNumber.ROUND_UP)
      .toNumber();
    estimatedAnnualRewardsFormatted = isCryptoDisplayCurrency(currentCurrency)
      ? addCurrencySymbol(
          roundedRewards.toFixed(numDecimalPlacesToShow),
          currentCurrency,
        )
      : getFormatters().formatCurrency(
          roundedRewards,
          currentCurrency.toUpperCase(),
          isWholeAmount
            ? { minimumFractionDigits: 0, maximumFractionDigits: 0 }
            : undefined,
        );
    estimatedAnnualRewardsTokenFormatted = getFormatters().formatTokenAmount(
      Number(
        fromTokenMinimalUnit(
          estimatedAnnualRewardsTokenMinimalUnit,
          assetDecimals,
        ),
      ),
      assetTicker,
    );
  }

  return {
    estimatedAnnualRewardsFormatted,
    estimatedAnnualRewardsFiatNumber: estimatedAnnualRewardsDecimal,
    estimatedAnnualRewardsTokenMinimalUnit,
    estimatedAnnualRewardsTokenFormatted,
  };
};

export const sortByHighestRewards = (tokensToSort: EarnTokenDetails[]) =>
  [...tokensToSort].sort(
    (a, b) =>
      b.experience.estimatedAnnualRewardsFiatNumber -
      a.experience.estimatedAnnualRewardsFiatNumber,
  );

export const sortByHighestApr = (tokensToSort: EarnTokenDetails[]) =>
  [...tokensToSort].sort(
    (a, b) => parseFloat(b.experience.apr) - parseFloat(a.experience.apr),
  );

export const sortByHighestBalance = (tokensToSort: EarnTokenDetails[]) =>
  [...tokensToSort].sort((a, b) =>
    b.balanceFiatNumber > a.balanceFiatNumber ? 1 : -1,
  );

export const doesTokenRequireAllowanceReset = (
  chainId: string,
  symbol: string,
) => {
  if (!chainId || !symbol) return false;
  return Boolean(TOKENS_REQUIRING_ALLOWANCE_RESET[chainId]?.includes(symbol));
};
