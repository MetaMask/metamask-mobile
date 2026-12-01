import type { CollectiblesPack } from '../../types/collectibles';

/** Collectibles API transport contracts. */
export interface CollectiblesAccount {
  namespace: 'solana';
  address: string;
}
export type CollectiblesRarity = 'common' | 'uncommon' | 'rare' | 'epic';
export type RarityCounts = Record<CollectiblesRarity, number>;
export interface Page<Item> {
  items: Item[];
  nextCursor: string | null;
}
export interface PageRequest {
  cursor?: string;
  limit?: number;
}
export interface IndexedCard {
  metadata: Record<string, unknown> | null;
  cardId: string;
  name: string | null;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  rarity: CollectiblesRarity | null;
  insuredValue: string | null;
  pokedexEntryId: number | null;
  grade: string | null;
}
export interface IndexedPayment {
  occurredAt: string;
  transactionId: string;
  /** Integer token base units; monetary values are never floating point. */
  amount: string;
  token: { id: string; decimals: number };
  amountUsd: string | null;
}
export interface IndexedPack {
  packId: string;
  revision: number;
  realizedPnl: string | null;
  chainId: string;
  /** Opaque provider-qualified pack type. Do not parse this identifier. */
  packType: string;
  packName: string;
  status: 'purchased' | 'opened' | 'bought_back';
  buyer: CollectiblesAccount | null;
  recipient: CollectiblesAccount | null;
  purchase: IndexedPayment | null;
  opening: { occurredAt: string; transactionId: string | null } | null;
  buyback:
    | (IndexedPayment & {
        seller: CollectiblesAccount;
        recipient: CollectiblesAccount;
      })
    | null;
  card: IndexedCard | null;
  turbo: boolean | null;
  enrichmentStatus: 'pending' | 'complete' | null;
}
export interface PackInsights {
  openedLast7d: number;
  pulledSinceLastEpic: number | null;
  rarityCounts24h: RarityCounts;
}
export type PackCatalogueRequest = {
  /** MetaMask category ID, for example "pokemon". */
  category?: string;
  sort?: 'featured' | 'price' | 'openedCount' | 'volume' | 'epicRatio';
  order?: 'asc' | 'desc';
} & (
  | { window?: '24h' | '7d' | '30d'; from?: never; to?: never }
  | { window?: never; from: string; to: string }
);

export function normalizePackCatalogueRequest(request: PackCatalogueRequest) {
  const sort = request.sort ?? 'featured';
  const period =
    request.from === undefined
      ? { window: request.window ?? '7d' }
      : {
          from: new Date(request.from).toISOString(),
          to: new Date(request.to).toISOString(),
        };
  return {
    ...period,
    ...(request.category ? { category: request.category } : {}),
    sort,
    order:
      request.order ??
      (sort === 'featured' || sort === 'price' ? 'asc' : 'desc'),
  } as const;
}

export interface CatalogueCategory {
  id: string;
  name: string;
}

export interface CataloguePack extends CollectiblesPack {
  /** Provider-qualified model, distinct from an individual purchase ID. */
  packType: string;
  /** Illustration for this pack type, when supplied by the catalogue client. */
  imageUrl?: string;
  categoryId: string;
  category: string;
  openedCount: number;
  /** Purchase volume in USD in the selected window. */
  volumeUsd: string | null;
  pulledSinceLastEpic: number | null;
  /** Observed pulls minus the expected interval 1/p. */
  epicDelta: number | null;
  /** Observed pulls divided by the expected interval. */
  epicRatio: number | null;
}

export interface PackCatalogue {
  /** Effective UTC activity interval, inclusive start and exclusive end. */
  from: string;
  to: string;
  items: CataloguePack[];
  /** All eligible categories, including when one category is selected. */
  categories: CatalogueCategory[];
}

/** One indexed opening, valued in USD when the card was pulled. */
export type OpenedPack = IndexedPack & {
  opening: NonNullable<IndexedPack['opening']>;
  card: IndexedCard;
};
export interface OpenedPacksRequest {
  sort?: 'insuredValue';
  order?: 'asc' | 'desc';
  category?: string;
  window?: '24h' | '7d' | '30d';
  from?: string;
  to?: string;
  packType?: string;
  rarity?: CollectiblesRarity;
  /** Default 20, maximum 100. */
  limit?: number;
}
export interface WalletSummary {
  spentUsd: string | null;
  openedPackCount: number;
  epicCount: number;
  pokedexCompletedCount: number;
  pokedexTotalCount: number;
}
export interface PokedexEntry {
  id: number;
  name: string;
  generation: number;
  imageUrl: string;
  unlocked: boolean;
  firstOpenedAt: string | null;
  /** Number of indexed openings of this species by the requested recipients. */
  pullCount: number;
  lastOpenedAt: string | null;
}
export interface Pokedex {
  entries: PokedexEntry[];
  completedCount: number;
  totalCount: number;
}
export interface CollectiblesApiClient {
  /** GET /v1/pack-types. Returns the complete eligible catalogue in server order. */
  getPackTypes(
    request: PackCatalogueRequest &
      Required<Pick<PackCatalogueRequest, 'sort'>>,
  ): Promise<PackCatalogue>;
  /** GET /v1/pack-types/{packType}/stats */
  getPackTypeStats(request: { packType: string }): Promise<PackInsights>;
  /** GET /v1/cards/{cardId}/stats. The path takes the network-local identifier. */
  getCardStats(request: { cardId: string }): Promise<{
    lastOpening: {
      packId: string;
      recipient: CollectiblesAccount | null;
      openedAt: string;
    } | null;
  }>;
  /** GET /v1/packs */
  getPacks(request: OpenedPacksRequest): Promise<OpenedPack[]>;
  getWalletHistory(
    request: PageRequest & {
      account: CollectiblesAccount;
      status?: IndexedPack['status'];
      category?: string;
      packType?: string;
      rarity?: CollectiblesRarity;
      since?: string;
    },
  ): Promise<Page<IndexedPack>>;
  getPokedex(request: {
    accounts: CollectiblesAccount[];
    generation?: number;
  }): Promise<Pokedex>;
  getWalletSummary(request: {
    accounts: CollectiblesAccount[];
  }): Promise<WalletSummary>;
}
