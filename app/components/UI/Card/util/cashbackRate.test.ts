import { CardProviderIds } from '../../../../core/Engine/controllers/card-controller/provider-types';
import { CardType } from '../types';
import { formatCashbackRate, getCardCashbackRateBps } from './cashbackRate';

describe('getCardCashbackRateBps', () => {
  it.each([
    [CardType.METAL, 300],
    [CardType.VIRTUAL, 100],
    [CardType.PHYSICAL, 100],
    [undefined, 100],
    [null, 100],
  ])('returns the rate for a %s card as %s bps', (cardType, expected) => {
    expect(getCardCashbackRateBps(cardType)).toBe(expected);
  });

  it.each([CardType.METAL, CardType.VIRTUAL, CardType.PHYSICAL, undefined])(
    'returns 3% for an Immersve %s card',
    (cardType) => {
      expect(getCardCashbackRateBps(cardType, CardProviderIds.Immersve)).toBe(
        300,
      );
    },
  );
});

describe('formatCashbackRate', () => {
  it.each([
    [100, '1'],
    [300, '3'],
    [150, '1.5'],
  ])('formats %s bps as %s percent', (rateBps, expected) => {
    expect(formatCashbackRate(rateBps)).toBe(expected);
  });

  it.each([undefined, null, 0, -100, Number.NaN])(
    'returns undefined for an unknown rate (%s)',
    (rateBps) => {
      expect(formatCashbackRate(rateBps)).toBeUndefined();
    },
  );
});
