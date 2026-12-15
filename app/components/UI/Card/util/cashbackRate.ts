import { CardProviderIds } from '../../../../core/Engine/controllers/card-controller/provider-types';
import { CardType } from '../types';

/**
 * The card cashback rate in basis points: 300 (3%) for an Immersve card or a
 * Metal card, 100 (1%) otherwise.
 *
 * Neither the Card API nor the reward wallet returns the user's rate today.
 * Swap this for the backend rate when one exists.
 */
export const getCardCashbackRateBps = (
  cardType: CardType | null | undefined,
  providerId?: string | null,
): number =>
  providerId === CardProviderIds.Immersve || cardType === CardType.METAL
    ? 300
    : 100;

/**
 * Formats a cashback rate in basis points as a percent string: 100 bps gives
 * "1", 300 bps gives "3", 150 bps gives "1.5". Returns undefined when the
 * rate is unknown, so the panel title falls back to plain "Cashback".
 */
export const formatCashbackRate = (
  rateBps: number | null | undefined,
): string | undefined => {
  if (
    typeof rateBps !== 'number' ||
    !Number.isFinite(rateBps) ||
    rateBps <= 0
  ) {
    return undefined;
  }
  return String(Math.round(rateBps) / 100);
};
