import type { IndexedPack } from '../services/clients/CollectiblesApi.types';

export const devnetPendingPurchase = {
  packId: '4ace69bb12e4c2568d537ee8bc99faafacae7d4fcc0f4596d4886f777fc07d5f',
  memoId: 'sample-6d3ce1d7-716f-4451-8c82-8a38a712b92e',
  external_id: 'sample-6d3ce1d7-716f-4451-8c82-8a38a712b92e',
  revision: 1,
  chainId: 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1',
  packType: 'pack_partner:pokemon_25',
  packName: 'Pokémon Core Pack',
  buyer: {
    namespace: 'solana',
    address: '8SH5EwDCGKZzcBwkCpTRVUD7PimnyETa1mQdLp6nC39w',
  },
  recipient: null,
  turbo: false,
  status: 'purchased',
  realizedPnl: null,
  enrichmentStatus: null,
  opening: null,
  card: null,
  buyback: null,
  purchase: {
    occurredAt: '2026-11-26T18:59:53.000Z',
    amount: '25000000',
    amountUsd: '25000000',
    token: {
      id: 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1/token:Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr',
      decimals: 6,
    },
    transactionId:
      '3BLsi3sfgRjrzEH4EDcmkcf63hJ3f1yQQ8qLC9rDLComr2yo6Lj3UB9zcu3mGpPUXf7VhQNVvPrNGm7K25MZN3j6',
  },
  refund: null,
} satisfies IndexedPack;
