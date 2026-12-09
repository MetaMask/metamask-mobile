import { SolScope } from '@metamask/keyring-api';
import type { ApiCard } from './CollectiblesApiCard.schema';
import type {
  CollectiblesApiClient,
  OpenedPack,
} from './CollectiblesApi.types';
import fixture from './fixtures/devnet.json';

const offlineOpening: Awaited<ReturnType<CollectiblesApiClient['open']>> = {
  packId: 'demo',
  status: 'pending',
};
const offlineTransaction: Awaited<ReturnType<CollectiblesApiClient['submit']>> =
  {
    operationId: 'demo',
    packId: null,
    packType: null,
    cardId: null,
    wallet: '',
    kind: 'purchase',
    status: 'pending',
    createdAt: '2026-01-01T00:00:00Z',
    memo: 'demo',
    signature: '',
    amount: '0',
  };

/** Fixed API responses. Devnet examples come from the anonymized partner capture. */
export class MockCollectiblesApiClient implements CollectiblesApiClient {
  readonly signingEnabled = false;
  async preparePurchase(): ReturnType<
    CollectiblesApiClient['preparePurchase']
  > {
    return { batchId: null, transactions: [] };
  }
  async prepareBuyback(): ReturnType<CollectiblesApiClient['prepareBuyback']> {
    return {
      chainId: SolScope.Devnet,
      operationId: 'demo',
      packId: null,
      memo: 'demo',
      transaction: '',
      amount: '0',
    };
  }
  async submit(): ReturnType<CollectiblesApiClient['submit']> {
    return offlineTransaction;
  }
  async transactions(): ReturnType<CollectiblesApiClient['transactions']> {
    return { items: [], nextCursor: null };
  }
  async open(): ReturnType<CollectiblesApiClient['open']> {
    return offlineOpening;
  }
  async opening(): ReturnType<CollectiblesApiClient['opening']> {
    return offlineOpening;
  }
  async getWalletCards(): ReturnType<CollectiblesApiClient['getWalletCards']> {
    return {
      items: [],
      nextCursor: null,
      totalInsuredValue: '0',
      asOf: '2026-11-26T12:00:00.000Z',
    };
  }
  async getWalletCardsBalance(): ReturnType<
    CollectiblesApiClient['getWalletCardsBalance']
  > {
    return { totalInsuredValue: '0', asOf: '2026-11-26T12:00:00.000Z' };
  }
  async getCard(): ReturnType<CollectiblesApiClient['getCard']> {
    return fixture.card as ApiCard;
  }
  async getPackTypeCards(): ReturnType<
    CollectiblesApiClient['getPackTypeCards']
  > {
    return { items: [fixture.card as ApiCard], nextCursor: null };
  }
  async getPackTypes(
    _request: Parameters<CollectiblesApiClient['getPackTypes']>[0],
  ): ReturnType<CollectiblesApiClient['getPackTypes']> {
    return fixture.catalogue;
  }

  async getPackTypeStats(
    _request: Parameters<CollectiblesApiClient['getPackTypeStats']>[0],
  ): ReturnType<CollectiblesApiClient['getPackTypeStats']> {
    return fixture.packStats;
  }

  async getPackTypeEpicIntervals(
    _request: Parameters<CollectiblesApiClient['getPackTypeEpicIntervals']>[0],
  ): ReturnType<CollectiblesApiClient['getPackTypeEpicIntervals']> {
    return {
      items: [
        {
          status: 'ongoing',
          startPackId: '00000000-0000-4000-8000-000000000002',
          startOpenedAt: '2026-12-02T12:00:00.000Z',
          endPackId: null,
          endOpenedAt: null,
          pullCount: 30,
        },
        {
          status: 'completed',
          startPackId: '00000000-0000-4000-8000-000000000001',
          startOpenedAt: '2026-12-01T12:00:00.000Z',
          endPackId: '00000000-0000-4000-8000-000000000002',
          endOpenedAt: '2026-12-02T12:00:00.000Z',
          pullCount: 150,
        },
      ],
    };
  }

  async getPacks(
    request: Parameters<CollectiblesApiClient['getPacks']>[0],
  ): ReturnType<CollectiblesApiClient['getPacks']> {
    return request.sort === 'openedAt'
      ? { items: fixture.openedPacks as OpenedPack[], nextCursor: null }
      : (fixture.openedPacks as OpenedPack[]);
  }

  async getPackCategories(): ReturnType<
    CollectiblesApiClient['getPackCategories']
  > {
    return {
      categories: [
        { id: 'pokemon', label: 'Pokémon', iconKey: 'pokemon', sortOrder: 1 },
        {
          id: 'one-piece',
          label: 'One Piece',
          iconKey: 'one-piece',
          sortOrder: 2,
        },
      ],
      categoryByPackType: {
        'pack_partner:pokemon_25': 'pokemon',
        'pack_partner:pokemon_50': 'pokemon',
        'pack_partner:onepiece_50': 'one-piece',
      },
    };
  }
  async getCardStats(): ReturnType<CollectiblesApiClient['getCardStats']> {
    return { lastOpening: null };
  }
  async getPack(): ReturnType<CollectiblesApiClient['getPack']> {
    return fixture.openedPacks[0] as OpenedPack;
  }
  async getWalletStats(): ReturnType<CollectiblesApiClient['getWalletStats']> {
    return { ...fixture.walletSummary, buybackCount: 0, buybackAmounts: [] };
  }
  async getWalletLeaderboard(): ReturnType<
    CollectiblesApiClient['getWalletLeaderboard']
  > {
    return { items: [], nextCursor: null };
  }
  async getWalletPacks(
    _request: Parameters<CollectiblesApiClient['getWalletPacks']>[0],
  ): ReturnType<CollectiblesApiClient['getWalletPacks']> {
    return fixture.walletHistory;
  }

  async getWalletsPokedex(
    _request: Parameters<CollectiblesApiClient['getWalletsPokedex']>[0],
  ): ReturnType<CollectiblesApiClient['getWalletsPokedex']> {
    return fixture.pokedex;
  }

  async getWalletsStats(
    _request: Parameters<CollectiblesApiClient['getWalletsStats']>[0],
  ): ReturnType<CollectiblesApiClient['getWalletsStats']> {
    return fixture.walletSummary;
  }
}
