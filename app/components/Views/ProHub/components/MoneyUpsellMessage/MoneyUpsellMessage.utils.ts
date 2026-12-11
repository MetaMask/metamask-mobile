import { formatUsd, formatWholeUsd } from '../../ProHub.utils';

export enum MoneyUpsellKind {
  /** Money is under the break-even balance and idle stablecoins cover the gap. */
  PayForItself = 'pay_for_itself',
  /** Money is at break-even or above. Idle assets can earn more. */
  EarnMore = 'earn_more',
  /** The user has no stablecoins to add. */
  AddFunds = 'add_funds',
}

export interface MoneyUpsellModel {
  kind: MoneyUpsellKind;
  /** Amount shown in green, such as `+$885` or `+$1,146.90/y`. Absent for `AddFunds`. */
  amount?: string;
}

export interface GetMoneyUpsellParams {
  /** Money account balance in USD. Undefined while it loads. */
  moneyBalance: number | undefined;
  /** Stablecoins the user holds outside the Money account, in USD. */
  stablecoinsElsewhere: number;
  /** Vault APY as a percentage, such as `7`. Undefined while it loads. */
  apyPercent: number | undefined;
  /** Annual price of the membership, in USD. Undefined skips the break-even branch. */
  membershipAnnualPrice: number | undefined;
}

/** Formats USD with a plus sign. Whole amounts have no cents. */
export const formatUpsellAmount = (amount: number): string =>
  `+${Number.isInteger(amount) ? formatWholeUsd(amount) : formatUsd(amount)}`;

/**
 * Balance where the vault earnings pay for the membership. This is the
 * annual price divided by the APY, rounded up to a whole dollar.
 */
export const getBreakEvenBalance = (
  membershipAnnualPrice: number,
  apyPercent: number,
): number =>
  Math.ceil(Number((membershipAnnualPrice / (apyPercent / 100)).toFixed(2)));

/**
 * Picks the message under the Money row.
 *
 * Under the break-even balance, with enough stablecoins elsewhere to reach it,
 * the message shows how much to add so the membership pays for itself.
 * Otherwise, with stablecoins elsewhere, it shows the yearly earnings if the
 * user adds them. With no stablecoins elsewhere and an empty Money account, it
 * asks the user to add funds.
 *
 * @returns The message, or undefined when nothing should show.
 */
export const getMoneyUpsell = ({
  moneyBalance,
  stablecoinsElsewhere,
  apyPercent,
  membershipAnnualPrice,
}: GetMoneyUpsellParams): MoneyUpsellModel | undefined => {
  if (moneyBalance === undefined) {
    return undefined;
  }

  if (stablecoinsElsewhere <= 0) {
    return moneyBalance <= 0 ? { kind: MoneyUpsellKind.AddFunds } : undefined;
  }

  if (apyPercent === undefined || apyPercent <= 0) {
    return undefined;
  }

  if (membershipAnnualPrice !== undefined && membershipAnnualPrice > 0) {
    const gap =
      getBreakEvenBalance(membershipAnnualPrice, apyPercent) - moneyBalance;
    const roundedGap = Number(gap.toFixed(2));

    if (roundedGap > 0 && stablecoinsElsewhere >= roundedGap) {
      return {
        kind: MoneyUpsellKind.PayForItself,
        amount: formatUpsellAmount(roundedGap),
      };
    }
  }

  const yearlyEarnings = Number(
    (stablecoinsElsewhere * (apyPercent / 100)).toFixed(2),
  );
  if (yearlyEarnings <= 0) {
    return moneyBalance <= 0 ? { kind: MoneyUpsellKind.AddFunds } : undefined;
  }

  return {
    kind: MoneyUpsellKind.EarnMore,
    amount: `${formatUpsellAmount(yearlyEarnings)}/y`,
  };
};
