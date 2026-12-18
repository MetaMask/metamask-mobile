import { SolScope } from '@metamask/keyring-api';
import {
  type CaipAssetType,
  isCaipAssetType,
  parseCaipAssetType,
} from '@metamask/utils';

export type PackPartnerChainId = SolScope.Mainnet | SolScope.Devnet;

/** The Solana Snap supports these two Pack Partner settlement networks. */
export function isPackPartnerChainId(
  value: unknown,
): value is PackPartnerChainId {
  return value === SolScope.Mainnet || value === SolScope.Devnet;
}

/** Read the reviewed settlement token from the catalogue's CAIP-19 asset ID. */
export function getPackPartnerSettlement(assetId: string | undefined):
  | {
      chainId: PackPartnerChainId;
      assetId: CaipAssetType;
      mint: string;
    }
  | undefined {
  if (!assetId || !isCaipAssetType(assetId)) return undefined;
  const { chainId, assetNamespace, assetReference } =
    parseCaipAssetType(assetId);
  if (!isPackPartnerChainId(chainId) || assetNamespace !== 'token')
    return undefined;
  return { assetId, chainId, mint: assetReference };
}

/** Resolve the chain and NFT the user selected from a public Pack Partner card ID. */
export function getPackPartnerCardIdentity(cardId: string | null | undefined):
  | {
      chainId: PackPartnerChainId;
      partnerCardId: string;
    }
  | undefined {
  const match = /^pack_partner:(solana:[^:]+):([^:/\s]+)$/u.exec(cardId ?? '');
  if (!match || !isPackPartnerChainId(match[1])) return undefined;
  return { chainId: match[1], partnerCardId: match[2] };
}
