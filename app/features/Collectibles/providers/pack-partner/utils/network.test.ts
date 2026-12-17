import { SolScope } from '@metamask/keyring-api';
import {
  getPackPartnerCardIdentity,
  getPackPartnerSettlement,
  isPackPartnerChainId,
} from './network';

const mint = 'Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr';

describe('isPackPartnerChainId', () => {
  it.each([SolScope.Mainnet, SolScope.Devnet])('supports %s', (chainId) => {
    expect(isPackPartnerChainId(chainId)).toBe(true);
  });

  it.each([
    SolScope.Testnet,
    'eip155:1',
    'solana:unknown',
    '',
    null,
    undefined,
  ])('rejects unsupported chain %s', (chainId) => {
    expect(isPackPartnerChainId(chainId)).toBe(false);
  });
});

describe('getPackPartnerSettlement', () => {
  it.each([SolScope.Mainnet, SolScope.Devnet])(
    'extracts the token on %s',
    (chainId) => {
      const result = getPackPartnerSettlement(`${chainId}/token:${mint}`);

      expect(result).toEqual({
        assetId: `${chainId}/token:${mint}`,
        chainId,
        mint,
      });
    },
  );

  it.each([
    undefined,
    '',
    'invalid',
    `${SolScope.Testnet}/token:${mint}`,
    `${SolScope.Devnet}/slip44:501`,
    'eip155:1/erc20:0x123',
  ])('rejects unsupported settlement %s', (assetId) => {
    expect(getPackPartnerSettlement(assetId)).toBeUndefined();
  });
});

describe('getPackPartnerCardIdentity', () => {
  it.each([SolScope.Mainnet, SolScope.Devnet])(
    'extracts the NFT on %s',
    (chainId) => {
      const result = getPackPartnerCardIdentity(
        `pack_partner:${chainId}:${mint}`,
      );

      expect(result).toEqual({ chainId, partnerCardId: mint });
    },
  );

  it.each([
    null,
    undefined,
    '',
    `other:${SolScope.Devnet}:${mint}`,
    `pack_partner:${SolScope.Testnet}:${mint}`,
    `pack_partner:${SolScope.Devnet}:`,
    `pack_partner:${SolScope.Devnet}:with space`,
    `pack_partner:${SolScope.Devnet}:with/slash`,
    `pack_partner:${SolScope.Devnet}:extra:component`,
  ])('rejects unsupported card ID %s', (cardId) => {
    expect(getPackPartnerCardIdentity(cardId)).toBeUndefined();
  });
});
