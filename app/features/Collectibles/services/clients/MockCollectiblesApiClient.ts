import { HttpError } from '@metamask/controller-utils';
import { SolScope } from '@metamask/keyring-api';
import type { ApiCard } from './CollectiblesApiCard.schema';
import type {
  CollectiblesApiClient,
  OpenedPack,
  PageRequest,
  Page,
  OpenedPacksRequest,
  CollectiblesListFilters,
  CollectiblesEpicInterval,
} from './CollectiblesApi.types';
import { hourMs } from '../../Collectibles.constants';
import { createCollection } from './fixtures/collection';
import fixture from './fixtures/devnet.json';
import walletCards from './fixtures/walletCards.json';
import { mockRevealedCard } from '#app/features/Collectibles/services/clients/fixtures/revealedCard';

const packStats = new Map(Object.entries(fixture.packStats.byType));

function page<Item>(
  items: Item[],
  { cursor, limit = 20 }: PageRequest,
): Page<Item> {
  const offset = Number(cursor) || 0;
  const end = offset + limit;
  return {
    items: items.slice(offset, end),
    nextCursor: end < items.length ? String(end) : null,
  };
}

function matches(
  { category, text }: CollectiblesListFilters,
  id?: string | null,
  name?: string | null,
): boolean {
  return (
    (!category || category === id) &&
    (!text || Boolean(name?.toLowerCase().includes(text.toLowerCase())))
  );
}

function compareNullable(
  a: number | null,
  b: number | null,
  direction: number,
): number {
  if (a === null || b === null) {
    return Number(a === null) - Number(b === null);
  }
  return (a - b) * direction;
}

const categoryByPackType: Record<string, string> =
  fixture.categories.categoryByPackType;

function matchesOpening(
  pack: OpenedPack,
  request: OpenedPacksRequest,
): boolean {
  return (
    matches(request, categoryByPackType[pack.packType], pack.card.name) &&
    (!request.packType || pack.packType === request.packType) &&
    (!request.rarity || pack.card.rarity === request.rarity)
  );
}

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

/** Fixture-backed API responses for UI development; signing is disabled. */
export class MockCollectiblesApiClient implements CollectiblesApiClient {
  private previewCollection?: ReturnType<typeof createCollection>;

  /** Anchor offer expiry once, when the preview data is first requested. */
  private get collection(): ReturnType<typeof createCollection> {
    return (this.previewCollection ??= createCollection(Date.now()));
  }

  private feedStartedAt?: number;

  /** Release one sample every five seconds after Just Opened mounts. No timers. */
  private get openings(): OpenedPack[] {
    const start = this.feedStartedAt;
    const samples = fixture.openedPacks as OpenedPack[];
    if (start === undefined) return this.collection.feed;
    const count = Math.floor((Date.now() - start) / 5000);
    const recent = samples.slice(0, count).map((pack, index) => ({
      ...pack,
      opening: {
        ...pack.opening,
        occurredAt: new Date(start + (index + 1) * 5000).toISOString(),
      },
    }));
    return [...recent.reverse(), ...this.collection.feed];
  }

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
  async open(packId: string): ReturnType<CollectiblesApiClient['open']> {
    return this.opening(packId);
  }
  async opening(packId: string): ReturnType<CollectiblesApiClient['opening']> {
    const pack = this.openings.find((item) => item.packId === packId);
    return pack
      ? { packId, status: 'opened', cardId: pack.card.cardId }
      : { status: 'pending', packId };
  }
  async getWalletCards(
    _address?: string,
    _signal?: AbortSignal,
    filters: CollectiblesListFilters = {},
  ): ReturnType<CollectiblesApiClient['getWalletCards']> {
    return {
      ...walletCards,
      asOf: this.collection.asOf,
      items: this.collection.cards.filter((card) =>
        matches(filters, card.categoryId, card.name),
      ),
    };
  }
  async getWalletCardsBalance(): ReturnType<
    CollectiblesApiClient['getWalletCardsBalance']
  > {
    return {
      totalInsuredValue: walletCards.totalInsuredValue,
      asOf: this.collection.asOf,
    };
  }
  async getCard(cardId?: string): ReturnType<CollectiblesApiClient['getCard']> {
    if (cardId === mockRevealedCard.cardId) {
      return { ...mockRevealedCard, external_id: cardId };
    }
    const owned = this.collection.cards.find((card) => card.cardId === cardId);
    if (owned) return owned;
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
      externalCategoryId: null,
      nftStandard: null,
    };
  }
  async getPackTypeCards(
    packType: string,
    cursor?: string,
    limit?: number,
  ): ReturnType<CollectiblesApiClient['getPackTypeCards']> {
    const pack = await this.getPackType({ packType });
    const categories =
      pack.categoryId === 'sports'
        ? ['basketball', 'football', 'baseball']
        : [pack.categoryId];
    const pool = this.collection.cards.filter((card) =>
      categories.includes(card.categoryId ?? ''),
    );
    const cards: ApiCard[] = pool.map((card) => ({
      ...card,
      sourcePackType: packType,
      acquiredAt: null,
      memoId: null,
      buyback: undefined,
    }));
    return page(cards, { cursor, limit });
  }
  async getPackTypes(
    request: Parameters<CollectiblesApiClient['getPackTypes']>[0],
  ): ReturnType<CollectiblesApiClient['getPackTypes']> {
    const items = fixture.catalogue.items.filter(({ pack }) =>
      matches(request, pack.categoryId, pack.name),
    );
    const direction = request.order === 'asc' ? 1 : -1;
    items.sort((a, b) => {
      switch (request.sort) {
        case 'price':
          return direction * (Number(a.pack.price) - Number(b.pack.price));
        case 'volume':
          return (
            direction * (Number(a.stats.volumeUsd) - Number(b.stats.volumeUsd))
          );
        case 'openedCount':
          return direction * (a.stats.openedCount - b.stats.openedCount);
        case 'epicRatio':
          return compareNullable(
            a.stats.epicRatio,
            b.stats.epicRatio,
            direction,
          );
        default:
          return 0;
      }
    });
    return { ...fixture.catalogue, items };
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

  async getPackTypeEpicIntervals({
    packType,
    limit = 20,
  }: Parameters<
    CollectiblesApiClient['getPackTypeEpicIntervals']
  >[0]): ReturnType<CollectiblesApiClient['getPackTypeEpicIntervals']> {
    const epic = (fixture.openedPacks as OpenedPack[]).find(
      (pack) => pack.packType === packType && pack.card.rarity === 'epic',
    );
    if (!epic) return { items: [] };

    const { packId, chainId, packName, card, opening } = epic;
    const counts = [
      packStats.get(packType)?.pulledSinceLastEpic ?? 0,
      150,
      22,
      47,
      19,
      0,
      86,
      124,
      3,
      92,
      44,
      187,
      12,
      75,
      60,
      15,
      201,
      23,
      9,
      38,
    ];
    // Anchor the preview history to the matching Epic and space older pulls a day apart.
    const latest = Date.parse(opening.occurredAt);
    const boundary = (
      index: number,
    ): Pick<CollectiblesEpicInterval, 'startPackId' | 'startOpenedAt'> => {
      const time = latest - index * 24 * hourMs;
      return {
        startPackId:
          index === 0 ? packId : 'ee' + String(time).padStart(62, '0'),
        startOpenedAt: new Date(time).toISOString(),
      };
    };
    const items = counts
      .slice(0, limit)
      .map((pullCount, index): CollectiblesEpicInterval => {
        const start = boundary(index);
        if (!index)
          return {
            ...start,
            pullCount,
            status: 'ongoing',
            endPack: null,
          };
        const end = boundary(index - 1);
        return {
          ...start,
          pullCount,
          status: 'completed',
          endPack: {
            packId: end.startPackId,
            chainId,
            packType,
            packName,
            opening: { occurredAt: end.startOpenedAt },
            card,
          },
        };
      });
    return { items };
  }

  async getPacks(
    request: Parameters<CollectiblesApiClient['getPacks']>[0],
  ): ReturnType<CollectiblesApiClient['getPacks']> {
    if (request.sort === 'openedAt') this.feedStartedAt ??= Date.now();
    const days = { '24h': 1, '7d': 7, '30d': 30 };
    const from = request.window
      ? Date.now() - days[request.window] * 24 * hourMs
      : Date.parse(request.from ?? '');
    const items = this.openings.filter(
      (pack) =>
        matchesOpening(pack, request) &&
        (!Number.isFinite(from) ||
          Date.parse(pack.opening.occurredAt) >= from) &&
        (!request.to || pack.opening.occurredAt <= request.to),
    );
    const direction = request.order === 'asc' ? 1 : -1;
    if (request.sort === 'openedAt') {
      items.sort(
        (a, b) =>
          direction *
          (Date.parse(a.opening.occurredAt) - Date.parse(b.opening.occurredAt)),
      );
      const start = request.cursor
        ? items.findIndex((pack) => pack.packId === request.cursor) + 1
        : 0;
      const slice = items.slice(start, start + (request.limit ?? 20));
      return {
        items: slice,
        nextCursor:
          start + slice.length < items.length
            ? slice[slice.length - 1].packId
            : null,
      };
    }
    return items
      .sort(
        (a, b) =>
          direction *
          (Number(a.card.insuredValue) - Number(b.card.insuredValue)),
      )
      .slice(0, request.limit ?? 20);
  }

  async getCategories(): ReturnType<CollectiblesApiClient['getCategories']> {
    return fixture.categories;
  }
  async getCardStats({
    cardId,
  }: {
    cardId: string;
  }): ReturnType<CollectiblesApiClient['getCardStats']> {
    const pack = this.openings.find((item) => item.card.cardId === cardId);
    return {
      lastOpening: pack
        ? {
            packId: pack.packId,
            recipient: pack.recipient,
            openedAt: pack.opening.occurredAt,
          }
        : null,
    };
  }
  async getPack({
    packId,
  }: {
    packId: string;
  }): ReturnType<CollectiblesApiClient['getPack']> {
    const pack = this.openings.find((item) => item.packId === packId);
    if (!pack) throw new HttpError(404, 'Pack not found');
    return pack;
  }
  async getWalletStats(): ReturnType<CollectiblesApiClient['getWalletStats']> {
    return {
      ...fixture.walletSummary,
      buybackCount: 1,
      buybackAmounts: [
        {
          tokenId: fixture.catalogue.items[0].pack.assetId,
          amount: '425000000',
        },
      ],
    };
  }
  async getWalletLeaderboard(
    request: Parameters<CollectiblesApiClient['getWalletLeaderboard']>[0],
  ): ReturnType<CollectiblesApiClient['getWalletLeaderboard']> {
    const scores = {
      volume: ['4500000000', '2150000000', '900000000'],
      epic: ['12', '7', '3'],
      packs: ['84', '61', '28'],
      pokedex: ['3', '2', '1'],
    };
    return page(
      fixture.openedPacks.map(({ recipient }, index) => ({
        address: recipient.address,
        score: scores[request.sort ?? 'volume'][index],
      })),
      request,
    );
  }
  async getWalletPacks(
    request: Parameters<CollectiblesApiClient['getWalletPacks']>[0],
  ): ReturnType<CollectiblesApiClient['getWalletPacks']> {
    const items = this.collection.openings.filter(
      (pack) =>
        matchesOpening(pack, request) &&
        (!request.status || request.status === pack.status) &&
        (!request.since || pack.opening.occurredAt >= request.since),
    );
    return page(items, request);
  }
  async getWalletsPokedex({
    generation,
  }: Parameters<CollectiblesApiClient['getWalletsPokedex']>[0]): ReturnType<
    CollectiblesApiClient['getWalletsPokedex']
  > {
    const entries = fixture.pokedex.entries.filter(
      (item) => !generation || generation === item.generation,
    );
    return {
      entries,
      completedCount: entries.filter((item) => item.unlocked).length,
      totalCount: entries.length,
    };
  }

  async getWalletsStats(): ReturnType<
    CollectiblesApiClient['getWalletsStats']
  > {
    return fixture.walletSummary;
  }
}
