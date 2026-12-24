import type {
  ApiCard,
  CatalogueCategory,
  WalletCards,
  WalletCardBalance,
} from './CollectiblesApiCard.schema';
import type { SolScope } from '@metamask/keyring-api';

/**
 * Collectibles API wire format. Every money field is an unsigned integer
 * string at six decimals (USD and USDC both use 1,000,000 units per dollar),
 * as declared by `contracts/openapi.json` in va-mmcx-collectibles-api. The
 * client returns these values unchanged; conversions to display amounts happen
 * only at the presentation boundary with `usdFromBaseUnits`.
 */
export type BaseUnits = string;

/** Collectibles API transport contracts. */
export interface CollectiblesAccount {
  namespace: 'solana';
  address: string;
}
export type CollectiblesRarity = 'common' | 'uncommon' | 'rare' | 'epic';
export type RarityCounts = Record<CollectiblesRarity, number>;
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- Messenger requires JSON-compatible response types.
export type Page<Item> = {
  items: Item[];
  nextCursor: string | null;
};
export interface PageRequest {
  cursor?: string;
  limit?: number;
}
export interface IndexedCard extends Pick<ApiCard, 'cardId' | 'external_id'> {
  metadata: Record<string, unknown> | null;
  name: string | null;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  rarity: CollectiblesRarity | null;
  /** Insured value at opening, in base units. */
  insuredValue: BaseUnits | null;
  pokedexEntryId: number | null;
  /** Every species the card counts for; empty when none is known. */
  pokedexEntryIds?: number[];
  grade: string | null;
}
export interface IndexedPayment {
  occurredAt: string;
  transactionId: string;
  /** Integer token base units; monetary values are never floating point. */
  amount: BaseUnits;
  token: { id: string; decimals: number };
  /** USD value in base units. The API indexes only payments with a known value. */
  amountUsd: BaseUnits;
}
export interface IndexedPack {
  packId: string;
  /** Original provider pack reference (memo), null when unknown. */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- Match the public API contract.
  external_id: string | null;
  /** Original partner memo when indexed. The public pack ID cannot substitute for it. */
  memoId: string | null;
  revision: number;
  /** Buyback amount minus purchase amount, in signed USD base units. */
  realizedPnl: string | null;
  chainId: string;
  /** Opaque provider-qualified pack type. Do not parse this identifier. */
  packType: string;
  packName: string;
  status: 'purchased' | 'opened' | 'bought_back' | 'refunded';
  buyer: CollectiblesAccount | null;
  recipient: CollectiblesAccount | null;
  purchase: IndexedPayment | null;
  /** Confirmed reimbursement. Older receipts may have no recorded destination. */
  refund: (IndexedPayment & { recipient: CollectiblesAccount | null }) | null;
  opening: {
    occurredAt: string;
    transactionId: string | null;
    /** Payment of a gifted pack, when the opening redeemed a gift. */
    giftTransactionId?: string;
  } | null;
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

/** Display data for the Epic that closed an interval. */
type EpicIntervalEndPack = Pick<
  IndexedPack,
  'packId' | 'chainId' | 'packType' | 'packName'
> & {
  opening: Pick<NonNullable<IndexedPack['opening']>, 'occurredAt'>;
  card: IndexedCard;
};

/** Ordinary openings between Epics; both Epic boundaries are excluded. */
export type CollectiblesEpicInterval = {
  startPackId: string;
  startOpenedAt: string;
  pullCount: number;
} & (
  | { status: 'ongoing'; endPack: null }
  | { status: 'completed'; endPack: EpicIntervalEndPack }
);

/** Newest first, including the ongoing interval. Empty until an Epic is observed. */
export interface CollectiblesEpicIntervals {
  items: CollectiblesEpicInterval[];
}

/** Filters on the displayed name and MetaMask category ID, combined when both are supplied. */
export interface CollectiblesListFilters {
  text?: string;
  category?: string;
}

export type PackCatalogueWindow =
  | { window?: '24h' | '7d' | '30d'; from?: never; to?: never }
  | { window?: never; from: string; to: string };

export type PackCatalogueRequest = CollectiblesListFilters &
  PackCatalogueWindow & {
    sort?: 'featured' | 'price' | 'openedCount' | 'volume' | 'epicRatio';
    order?: 'asc' | 'desc';
  };

export type { CatalogueCategory };

/** Price band of one rarity, in base units. */
export interface ApiTierRange {
  start: BaseUnits;
  end: BaseUnits;
}

/** Product details shared by the catalogue and the individual pack-type endpoint. */
export interface ApiCataloguePack {
  code: string;
  /** Settlement asset, including the chain, in CAIP-19 format. */
  assetId: string;
  imageUrl?: string | null;
  availableCount?: number | null;
  /** Original provider pack type ID; do not derive it from packType. */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- Match the public API contract.
  external_id: string;
  name: string;
  shortName: string;
  price: BaseUnits;
  /** Price used for signing, in USDC base units. Equal to `price`. */
  priceAmount: BaseUnits;
  odds: Record<CollectiblesRarity, number>;
  tierRanges?: Record<CollectiblesRarity, ApiTierRange>;
  expectedValue?: BaseUnits;
  menuOrder: number | null;
  instantBuybackPercent: number;
  /** Upper bound of the Epic band, not the highest card of the pack. */
  maxValue: BaseUnits;
  packType: string;
  categoryId: string;
  category: string;
}

export interface CataloguePackStats {
  openedCount: number;
  volumeUsd: BaseUnits | null;
  epicDelta: number | null;
  epicRatio: number | null;
  pulledSinceLastEpic: number | null;
}

/** Activity for one pack type, including the resolved interval and fixed-window counters. */
export interface PackInsights extends CataloguePackStats {
  from: string;
  to: string;
  openedLast7d: number;
  rarityCounts24h: RarityCounts;
}

/** `GET /v1/pack-types` response. */
export interface ApiPackCatalogue {
  from: string;
  to: string;
  items: { pack: ApiCataloguePack; stats: CataloguePackStats }[];
  categories: CatalogueCategory[];
}

/** Screens and cached reads use the wire contract unchanged. */
export type CataloguePack = ApiCataloguePack;
export type PackCatalogue = ApiPackCatalogue;

/** One indexed opening, valued in USD when the card was pulled. */
export type OpenedPack = IndexedPack & {
  opening: NonNullable<IndexedPack['opening']>;
  card: IndexedCard;
};
export interface OpenedPacksRequest extends CollectiblesListFilters {
  sort?: 'insuredValue' | 'openedAt';
  cursor?: string;
  order?: 'asc' | 'desc';
  window?: '24h' | '7d' | '30d';
  from?: string;
  to?: string;
  packType?: string;
  rarity?: CollectiblesRarity;
  /** Default 20, maximum 100. */
  limit?: number;
}
/** Chronological public feed; the API accepts its canonical pack type and pagination limit. */
export type RecentOpeningsRequest = Omit<
  OpenedPacksRequest,
  'sort' | 'order'
> & { cursor?: string };
export interface WalletSummary {
  /** Sum of verified purchases, in USD base units. Zero when there are none. */
  spentUsd: BaseUnits;
  openedPackCount: number;
  epicCount: number;
  pokedexCompletedCount: number;
  pokedexTotalCount: number;
}
export interface CollectiblesCategories {
  categories: CatalogueCategory[];
  categoryByPackType: Record<string, string>;
}
export interface CardStats {
  lastOpening: {
    packId: string;
    recipient: CollectiblesAccount | null;
    openedAt: string;
  } | null;
}
export interface WalletStats extends WalletSummary {
  buybackCount: number;
  buybackAmounts: { tokenId: string; amount: BaseUnits }[];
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
interface PreparedTransaction {
  chainId: SolScope.Mainnet | SolScope.Devnet;
  operationId: string;
  packId: string | null;
  memo: string;
  transaction: string;
  amount: string;
}

export interface PackPartnerReceipt {
  operationId: string;
  wallet: string;
  kind: 'purchase' | 'buyback';
  packId: string | null;
  packType: string | null;
  cardId: string | null;
  status: 'pending' | 'confirmed' | 'failed';
  createdAt: string;
  signature: string;
  amount: string;
  memo: string;
}

/** Read one wallet receipt by operation ID or page through its pending receipts. */
type WalletReceiptQuery = { wallet: string; status?: 'pending' } & (
  | { operationId: string; cursor?: never }
  | { operationId?: never; cursor?: string }
);

export type PackOpeningReceipt = { packId: string } & (
  | { status: 'pending' }
  | { status: 'refunded' }
  | { status: 'turbo_paid'; amount: string }
  | { status: 'opened'; cardId: string; rarity?: CollectiblesRarity }
);

export interface CollectiblesApiClient {
  readonly signingEnabled: boolean;
  preparePurchase(request: {
    wallet: string;
    packType: string;
    quantity: number;
    turbo?: boolean;
  }): Promise<{
    batchId: string | null;
    transactions: PreparedTransaction[];
  }>;
  prepareBuyback(request: {
    wallet: string;
    cardId: string;
  }): Promise<PreparedTransaction>;
  submit(request: {
    operationId: string;
    signedTransaction: string;
  }): Promise<PackPartnerReceipt>;
  transactions(request: WalletReceiptQuery): Promise<Page<PackPartnerReceipt>>;
  open(packId: string): Promise<PackOpeningReceipt>;
  opening(packId: string): Promise<PackOpeningReceipt>;

  getWalletCards(
    address: string,
    signal?: AbortSignal,
    filters?: CollectiblesListFilters,
  ): Promise<WalletCards>;
  getWalletCardsBalance(address: string): Promise<WalletCardBalance>;
  getCard(cardId: string, includeOffer?: boolean): Promise<ApiCard>;
  getPackTypeCards(
    packType: string,
    cursor?: string,
    limit?: number,
  ): Promise<Page<ApiCard>>;

  /**
   * GET /v1/pack-types. Returns the complete eligible catalogue in server order,
   * in the API wire format (base units).
   */
  getPackTypes(request: PackCatalogueRequest): Promise<ApiPackCatalogue>;
  /** GET /v1/pack-types/{packType}. The same product details as catalogue items. */
  getPackType(request: { packType: string }): Promise<ApiCataloguePack>;
  /** GET /v1/pack-types/{packType}/stats */
  getPackTypeStats(
    request: { packType: string } & PackCatalogueWindow,
  ): Promise<PackInsights>;
  /** GET /v1/pack-types/{packType}/epic-intervals */
  getPackTypeEpicIntervals(request: {
    packType: string;
    /** Maximum intervals, including the ongoing one; API default 20, range 1–100. */
    limit?: number;
  }): Promise<CollectiblesEpicIntervals>;
  /** GET /v1/packs */
  getPacks(
    request: OpenedPacksRequest,
  ): Promise<OpenedPack[] | Page<OpenedPack>>;
  getCategories(): Promise<CollectiblesCategories>;
  getCardStats(request: { cardId: string }): Promise<CardStats>;
  getPack(request: { packId: string }): Promise<IndexedPack>;
  getWalletStats(request: { address: string }): Promise<WalletStats>;
  getWalletLeaderboard(
    request: PageRequest & {
      sort?: 'volume' | 'epic' | 'packs' | 'pokedex';
    },
  ): Promise<Page<{ address: string; score: string }>>;
  /** GET /v1/wallets/{address}/packs. Includes each pack the wallet bought or received once. */
  getWalletPacks(
    request: PageRequest &
      CollectiblesListFilters & {
        account: CollectiblesAccount;
        status?: IndexedPack['status'];
        packType?: string;
        rarity?: CollectiblesRarity;
        since?: string;
      },
  ): Promise<Page<IndexedPack>>;
  /** GET /v1/wallets/pokedex */
  getWalletsPokedex(request: {
    accounts: CollectiblesAccount[];
    generation?: number;
  }): Promise<Pokedex>;
  /** GET /v1/wallets/stats */
  getWalletsStats(request: {
    accounts: CollectiblesAccount[];
  }): Promise<WalletSummary>;
}

/** Narrow command dependency of the provider; implemented by the same API client. */
export type CollectiblesApiCommands = Pick<
  CollectiblesApiClient,
  | 'signingEnabled'
  | 'preparePurchase'
  | 'prepareBuyback'
  | 'submit'
  | 'transactions'
  | 'open'
  | 'opening'
  | 'getCard'
>;
