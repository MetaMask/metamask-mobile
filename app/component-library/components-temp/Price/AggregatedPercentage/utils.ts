import { getFormatters } from '../../../../components/hooks/useFormatters';
import { formatSignedPercent } from '../../../../components/UI/AssetOverview/Price/liveBalanceFormat';
import { TextColor } from '../../../components/Texts/Text';

export const getFormattedAmountChange = (
  input: number,
  currentCurrency: string,
) =>
  getFormatters().formatCurrency(input, currentCurrency.toUpperCase(), {
    signDisplay: 'always',
  });

export const getPercentageTextColor = (
  privacyMode: boolean,
  percentageChangeCrossChains: number,
) => {
  let percentageTextColor;
  if (!privacyMode) {
    if (percentageChangeCrossChains === 0) {
      percentageTextColor = TextColor.Alternative;
    } else if (percentageChangeCrossChains > 0) {
      percentageTextColor = TextColor.Success;
    } else {
      percentageTextColor = TextColor.Error;
    }
  } else {
    percentageTextColor = TextColor.Alternative;
  }
  return percentageTextColor;
};

export const getFormattedPercentageChange = (
  percentageChange: number,
  locale: string,
) => `(${formatSignedPercent(percentageChange, locale)})`;
