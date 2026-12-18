import { HttpError } from '@metamask/controller-utils';
import { SolScope } from '@metamask/keyring-api';
import type { ApiCard } from './CollectiblesApiCard.schema';
import type {
  CollectiblesApiClient,
  OpenedPack,
} from './CollectiblesApi.types';
import fixture from './fixtures/devnet.json';
import walletCards from './fixtures/walletCards.json';
import { mockRevealedCard } from '#app/features/Collectibles/services/clients/fixtures/revealedCard';

const packStats = new Map(Object.entries(fixture.packStats.byType));

function compareEpicRatios(
  a: number | null,
  b: number | null,
  direction: number,
) {
  if (a === null || b === null) {
    return Number(a === null) - Number(b === null);
  }
  return (a - b) * direction;
}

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

/** Static API responses for UI development; signing is disabled. */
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
    const { items, nextCursor, totalInsuredValue, asOf, categories } =
      walletCards;
    return {
      items: items as ApiCard[],
      nextCursor,
      totalInsuredValue,
      asOf,
      categories,
    };
  }
  async getWalletCardsBalance(): ReturnType<
    CollectiblesApiClient['getWalletCardsBalance']
  > {
    const { totalInsuredValue, asOf } = walletCards;
    return { totalInsuredValue, asOf };
  }
  async getCard(cardId?: string): ReturnType<CollectiblesApiClient['getCard']> {
    if (cardId === mockRevealedCard.cardId) {
      return { ...mockRevealedCard, external_id: cardId };
    }
    const ownedCard = walletCards.items.find((card) => card.cardId === cardId);
    if (ownedCard) {
      return ownedCard as ApiCard;
    }
    const opening = fixture.openedPacks.find(
      ({ card }) => card.cardId === cardId,
    );
    if (!opening || cardId === fixture.card.cardId) {
      return fixture.card as ApiCard;
    }
    return {
      ...opening.card,
      rarity: opening.card.rarity as ApiCard['rarity'],
      acquiredAt: null,
      category: null,
      nftStandard: null,
    };
  }
  async getPackTypeCards(): ReturnType<
    CollectiblesApiClient['getPackTypeCards']
  > {
    return { items: [fixture.card as ApiCard], nextCursor: null };
  }
  async getPackTypes(
    request: Parameters<CollectiblesApiClient['getPackTypes']>[0],
  ): ReturnType<CollectiblesApiClient['getPackTypes']> {
    const direction = request.order === 'asc' ? 1 : -1;

    if (request.sort === 'epicRatio') {
      const items = [...fixture.catalogue.items].sort((a, b) =>
        compareEpicRatios(a.stats.epicRatio, b.stats.epicRatio, direction),
      );
      return { ...fixture.catalogue, items };
    }

    if (request.sort === 'openedCount') {
      const items = [...fixture.catalogue.items].sort(
        (a, b) => (a.stats.openedCount - b.stats.openedCount) * direction,
      );
      return { ...fixture.catalogue, items };
    }

    return fixture.catalogue;
  }

  async getPackType({
    packType,
  }: Parameters<CollectiblesApiClient['getPackType']>[0]): ReturnType<
    CollectiblesApiClient['getPackType']
  > {
    const item = fixture.catalogue.items.find(
      ({ pack }) => pack.packType === packType,
    );
    if (!item) throw new HttpError(404, 'Pack type not found');
    return item.pack;
  }

  async getPackTypeStats({
    packType,
  }: Parameters<CollectiblesApiClient['getPackTypeStats']>[0]): ReturnType<
    CollectiblesApiClient['getPackTypeStats']
  > {
    return packStats.get(packType) ?? fixture.packStats.empty;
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
    return fixture.packCategories;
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
