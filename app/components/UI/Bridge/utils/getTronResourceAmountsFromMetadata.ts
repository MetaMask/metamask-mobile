import type { CaipAssetType } from '@metamask/utils';
import { BigNumber } from 'bignumber.js';
import { KnownCaip19Id } from '../../../../core/Multichain/constants';

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const parseAvailableAmount = (section: unknown): string | undefined => {
  const record = asRecord(section);
  const available = record?.available;
  if (typeof available !== 'string' && typeof available !== 'number') {
    return undefined;
  }
  const amount = String(available);
  if (new BigNumber(amount).isNaN()) {
    return undefined;
  }
  return amount;
};

/**
 * Flattens TRX balance metadata
 * @param metadata - The TRX balance metadata from the AssetsBalance object
 * @returns a mapping of assetIds to normalized amounts
 */
export const getTronResourceAmountsFromMetadata = (
  metadata: unknown,
): Record<CaipAssetType, string> => {
  const record = asRecord(metadata);
  if (!record) {
    return {};
  }

  const energy = parseAvailableAmount(record.energy);
  const bandwidth = parseAvailableAmount(record.bandwidth);
  if (energy === undefined && bandwidth === undefined) {
    return {};
  }

  const amounts: Record<CaipAssetType, string> = {};
  if (energy !== undefined) {
    amounts[KnownCaip19Id.EnergyMainnet] = energy;
  }
  if (bandwidth !== undefined) {
    amounts[KnownCaip19Id.BandwidthMainnet] = bandwidth;
  }
  return amounts;
};
