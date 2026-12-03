import { SolScope } from '@metamask/keyring-api';
import { getPackPartnerSettlement } from '../providers/pack-partner/utils/network';

/** Enable the test-token faucet only for the API's devnet catalogue. */
export const isCollectiblesDevEnabled = (assetId?: string): boolean =>
  getPackPartnerSettlement(assetId)?.chainId === SolScope.Devnet;
