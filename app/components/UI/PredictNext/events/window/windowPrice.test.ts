import { formatWindowPrice, getWindowPriceDelta } from './windowPrice';

describe('formatWindowPrice', () => {
  it('formats a price as USD with the window decimals', () => {
    expect(formatWindowPrice('60512.8', 2)).toBe('$60,512.80');
    expect(formatWindowPrice('0.6', 4)).toBe('$0.6000');
  });

  it.each([undefined, null])('gives no label for %p', (value) => {
    expect(formatWindowPrice(value, 2)).toBeUndefined();
  });
});

describe('getWindowPriceDelta', () => {
  it('is up with an unsigned label when the price is above the price to beat', () => {
    expect(getWindowPriceDelta('60512.84', '60461.27', 2)).toEqual({
      direction: 'up',
      label: '$51.57',
    });
  });

  it('is down with an unsigned label when the price is below the price to beat', () => {
    expect(getWindowPriceDelta('60400.00', '60461.27', 2)).toEqual({
      direction: 'down',
      label: '$61.27',
    });
  });

  it('is flat when the price equals the price to beat', () => {
    expect(getWindowPriceDelta('60461.27', '60461.27', 2)).toEqual({
      direction: 'flat',
      label: '$0.00',
    });
  });

  it.each([
    ['no price to beat yet', '60512.84', null],
    ['an absent price to beat', '60512.84', undefined],
    ['no live price yet', undefined, '60461.27'],
  ])('has no delta with %s', (_name, live, priceToBeat) => {
    expect(getWindowPriceDelta(live, priceToBeat, 2)).toBeUndefined();
  });
});

describe('formatWindowPrice formatter cache', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('builds one number formatter per decimals value', () => {
    const create = jest.spyOn(Intl, 'NumberFormat');

    formatWindowPrice('1.00', 7);
    formatWindowPrice('2.00', 7);
    formatWindowPrice('3.00', 7);

    expect(create).toHaveBeenCalledTimes(1);
  });
});
