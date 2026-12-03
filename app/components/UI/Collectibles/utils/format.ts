import type { BaseUnits } from '../services/clients/CollectiblesApi.types';
import BigNumber from 'bignumber.js';
import formatFiat from '../../../../util/formatFiat';

/** Formats a USD value without cents when it is a whole number. */
export const formatUsd = (value: number): string =>
  formatFiat(new BigNumber(value), 'USD');

/**
 * Convert an API money value to a USD amount for display.
 *
 * @param value - Unsigned integer string at six decimals.
 * @returns The amount in USD, or undefined when the value is absent.
 */
export function usdFromBaseUnits(value: BaseUnits): number;
export function usdFromBaseUnits(
  value: BaseUnits | null | undefined,
): number | undefined;
export function usdFromBaseUnits(
  value: BaseUnits | null | undefined,
): number | undefined {
  return value == null
    ? undefined
    : new BigNumber(value).shiftedBy(-6).toNumber();
}
