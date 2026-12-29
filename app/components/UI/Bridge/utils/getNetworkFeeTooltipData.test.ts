import { strings } from '../../../../../locales/i18n';
import { getNetworkFeeTooltipData } from './getNetworkFeeTooltipData';

const quote = (adjustedReturn: string, extra = {}) => ({
  src: { valueInCurrency: '10' },
  dest: { usd: '10' },
  priceData: { adjustedReturn: { valueInCurrency: adjustedReturn } },
  feeData: { network: [{ usd: '4.56' }], txFee: [{ usd: '3.4' }] },
  ...extra,
});

describe('getNetworkFeeTooltipData', () => {
  it.each([
    ['regular', quote('9'), false, 'bridge.network_fee_info_content', {}],
    [
      'regular amber',
      quote('4'),
      true,
      'bridge.network_fee_info_content_high_fee',
      { percent: 46 },
    ],
    [
      'gasless',
      quote('9', { gasIncluded: true }),
      false,
      'bridge.network_fee_info_content_gasless',
      { feeToken: 'USDC', networkToken: 'ETH' },
    ],
    [
      'gasless amber',
      quote('4', { gasIncluded7702: true }),
      true,
      'bridge.network_fee_info_content_gasless_high_fee',
      { feeToken: 'USDC', networkToken: 'ETH', percent: 34 },
    ],
  ])('returns %s copy', (_, q, isHighFee, key, params) => {
    expect(getNetworkFeeTooltipData(q, 'USDC', 'ETH')).toEqual({
      isHighFee,
      tooltipContent: strings(key, params),
    });
  });
});
