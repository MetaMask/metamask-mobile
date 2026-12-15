import { selectVbaMarket, selectVbaOfframpMarket } from './vbaMarket';
import type { VbaMarket } from '../../../../../util/region/getVbaSourceCurrency';

const usdMarket: VbaMarket = { currency: 'USD', regions: ['US'] };
const brlMarket: VbaMarket = { currency: 'BRL', regions: ['BR'] };
const noOverride = { chooseCurrency: false, regionOverride: undefined };

describe('selectVbaMarket', () => {
  it('returns the deposit market serving the location', () => {
    expect(
      selectVbaMarket.resultFunc(noOverride, [brlMarket, usdMarket], 'US-CA'),
    ).toEqual(usdMarket);
  });
});

describe('selectVbaOfframpMarket', () => {
  it('returns the withdrawal market serving the location', () => {
    expect(
      selectVbaOfframpMarket.resultFunc(
        noOverride,
        [brlMarket, usdMarket],
        'BR',
      ),
    ).toEqual(brlMarket);
  });

  it('returns undefined when no open withdrawal market serves the location', () => {
    expect(
      selectVbaOfframpMarket.resultFunc(noOverride, [usdMarket], 'BR'),
    ).toBeUndefined();
  });

  it('uses the region override ahead of the location', () => {
    expect(
      selectVbaOfframpMarket.resultFunc(
        { chooseCurrency: false, regionOverride: 'US' },
        [brlMarket, usdMarket],
        'BR',
      ),
    ).toEqual(usdMarket);
  });
});
