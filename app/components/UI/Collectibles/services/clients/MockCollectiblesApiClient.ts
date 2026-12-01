import BigNumber from 'bignumber.js';
import { bytesToHex, stringToBytes } from '@metamask/utils';
import { mockArtworkBaseUrl } from '../../mocks/artwork';
import {
  normalizePackCatalogueRequest,
  type CollectiblesApiClient,
  type CollectiblesRarity,
  type IndexedPack,
  type IndexedPayment,
  type OpenedPack,
  type OpenedPacksRequest,
  type PackInsights,
  type RarityCounts,
  type PackCatalogue,
  type CataloguePack,
} from './CollectiblesApiClient';
import {
  PACK_PARTNER_ENVIRONMENT,
  PACK_PARTNER_ENVIRONMENTS,
  type PackPartnerEnvironment,
} from '../../providers/pack-partner/constants/environment';

// Authenticated devnet capture, 2026-11-26. Only eligible public machines are discoverable.
type Machine = Omit<
  CataloguePack,
  | 'openedCount'
  | 'volumeUsd'
  | 'pulledSinceLastEpic'
  | 'epicDelta'
  | 'epicRatio'
>;
const machines: readonly Machine[] = [
  {
    packType: 'pack_partner:pokemon_25',
    imageUrl: `${mockArtworkBaseUrl}/pokemon-core.webp`,
    categoryId: 'pokemon',
    category: 'Pokémon',
    code: 'pokemon_25',
    name: 'Starter Pokémon Gacha Pack',
    shortName: 'PKMN 25',
    price: 25,
    priceAmount: '25000000',
    instantBuybackPercent: 85,
    maxValue: 500,
    menuOrder: 4,
    odds: { common: 0.75, uncommon: 0.2, rare: 0.04, epic: 0.01 },
    tierRanges: {
      common: { start: 13, end: 30 },
      uncommon: { start: 30, end: 55 },
      rare: { start: 55, end: 125 },
      epic: { start: 125, end: 500 },
    },
    expectedValue: 27.595467895482603,
  },
  {
    packType: 'pack_partner:pokemon_50',
    imageUrl: `${mockArtworkBaseUrl}/pokemon-charged.webp`,
    categoryId: 'pokemon',
    category: 'Pokémon',
    code: 'pokemon_50',
    name: 'Elite Pokémon Gacha Pack',
    shortName: 'PKMN 50',
    price: 50,
    priceAmount: '50000000',
    instantBuybackPercent: 85,
    maxValue: 5001,
    menuOrder: 9,
    odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 },
    tierRanges: {
      common: { start: 30, end: 60 },
      uncommon: { start: 60, end: 110 },
      rare: { start: 110, end: 250 },
      epic: { start: 250, end: 5001 },
    },
    expectedValue: 54.79959049969754,
  },
  {
    packType: 'pack_partner:onepiece_50',
    imageUrl: `${mockArtworkBaseUrl}/one-piece-charged.webp`,
    categoryId: 'one-piece',
    category: 'One Piece',
    code: 'onepiece_50',
    name: 'One Piece 50',
    shortName: 'One Piece 50',
    price: 50,
    priceAmount: '50000000',
    instantBuybackPercent: 85,
    maxValue: 5001,
    menuOrder: null,
    odds: { common: 0.75, uncommon: 0.2, rare: 0.04, epic: 0.01 },
    tierRanges: {
      common: { start: 25, end: 50 },
      uncommon: { start: 50, end: 100 },
      rare: { start: 100, end: 250 },
      epic: { start: 250, end: 5001 },
    },
    expectedValue: 62.1107386495727,
  },
];
const categories = [
  { id: 'one-piece', name: 'One Piece' },
  { id: 'pokemon', name: 'Pokémon' },
];
const categoryByPackType: Readonly<Record<string, string>> = Object.fromEntries(
  machines.map((machine) => [machine.packType, machine.categoryId]),
);
const packNames: Readonly<Record<string, string>> = {
  'pack_partner:pokemon_25': 'Pokémon Core Pack',
  'pack_partner:pokemon_50': 'Pokémon Charged Pack',
  'pack_partner:onepiece_50': 'One Piece Charged Pack',
};
// Counted from the newest ordered devnet winners through the first observed Epic.
const epicStreaks: Readonly<Record<string, number | null>> = {
  'pack_partner:pokemon_25': 6,
  'pack_partner:pokemon_50': 60,
  'pack_partner:onepiece_50': 4,
};
const capturedAtMs = Date.parse('2026-11-26T19:08:03.882Z');

// Public NFT facts. Wallets and pack IDs are anonymized. Direct NFT metadata supplies
// Set, grade and artwork. A missing species trait or payment record stays unknown.
interface CapturedOpening {
  packId: string;
  packType: string;
  recipient: string;
  openedAt: string;
  mint: string;
  name: string | null;
  imageUrl: string | null;
  thumbnailUrl?: string;
  rarity: CollectiblesRarity | null;
  insuredValue: string | null;
  grade: string | null;
}
const capture: readonly CapturedOpening[] = [
  {
    packId: 'd76f342578b3052470a46eb098a81bdab63010667a09da1f1bdbdb9c6233bf34',
    packType: 'pack_partner:pokemon_25',
    recipient: 'X464Sm4M7rmS24D2r7LYV2EYPDgELrzqHyHAQzJGDZR',
    openedAt: '2026-11-26T18:47:31.397Z',
    mint: 'A7PXNgMCipBAmxMBCPdg8N3C2zJ4Wh5HQVg64wnVCdhG',
    name: 'Prismatic Evolutions - PRE EN - English',
    imageUrl:
      'https://dq63y5568o1bp.cloudfront.net/c0FfCn9kOv3kSaR_XSVDc2OEYR8i2jgQQgz0JPkuyBY',
    rarity: 'common',
    insuredValue: '13',
    grade: 'MINT 9',
    thumbnailUrl:
      'https://dq63y5568o1bp.cloudfront.net/Esb0O_fCHxkS__jDpPAEtDoXsaMHFw7u5oO0mk3-Xuc',
  },
  {
    packId: '0f13f13589bc87772ffc52e9b7c4f14e516e2ac3a0f412eefaf6c18f0b1915c9',
    packType: 'pack_partner:pokemon_25',
    recipient: 'C8wJ2syh5XucAyQr1RPKVPH4HGw3snVxfPpLSMuioBka',
    openedAt: '2026-11-26T18:10:10.634Z',
    mint: 'H4xNchknJ7jb4iyc8ufRWbSnFa1sP7XgzsyXxWLstSUq',
    name: 'Topps',
    imageUrl:
      'https://dq63y5568o1bp.cloudfront.net/qFiOklZKhfEBhWYv--CiBi6HVikeDh-srUaHzVMKKrw',
    rarity: 'rare',
    insuredValue: '112',
    grade: 'GEM-MT 10',
    thumbnailUrl:
      'https://dq63y5568o1bp.cloudfront.net/o-YpegpRdabFH22x31ga3ltvIZRsSWEWUi-c7ITr8V8',
  },
  {
    packId: '2f4bbb49f92af95c77957d6a2268a2254aa96b8d79ab6d9d8cbbaf35787bb0e9',
    packType: 'pack_partner:pokemon_25',
    recipient: '3aN4A1rohy8q4ET9NmFb9fPFNU45H2q4KTnsZq71PE8a',
    openedAt: '2026-11-26T18:06:09.017Z',
    mint: '8KDN8vrCHXM8EqvJQ1YvgbHBsQjXUmyLcKo8Q43xsMV4',
    name: 'Pokemon Sword & Shield Brilliant Stars',
    imageUrl:
      'https://dq63y5568o1bp.cloudfront.net/Fpj1qwE6QS4BUeV7u6729IIvk9VJ6LxrunoWbQX-_n8',
    rarity: 'epic',
    insuredValue: '280',
    grade: 'GEM-MT 10',
    thumbnailUrl:
      'https://dq63y5568o1bp.cloudfront.net/6BmuDy4ybXOAhU8xKlHU-XxkURQpsCkgMfvHxj-LXRs',
  },
  {
    packId: '232e23d12000c8d36aeeab399f5d4977a33d002fd83798b401c9a235a29e57e2',
    packType: 'pack_partner:pokemon_50',
    recipient: 'X464Sm4M7rmS24D2r7LYV2EYPDgELrzqHyHAQzJGDZR',
    openedAt: '2026-11-26T15:39:04.460Z',
    mint: 'BTMP38AK69G6awWSkCXCr7cJ1xuWVr6z28vpEMVM3ScK',
    name: 'Pokemon Neo Discovery',
    imageUrl:
      'https://dq63y5568o1bp.cloudfront.net/LUAhKEOJEGvVpSNt_gVv0hFqkytWB-DPiYhWl1X_MKU',
    rarity: 'common',
    insuredValue: '43',
    grade: 'MINT 9',
    thumbnailUrl:
      'https://dq63y5568o1bp.cloudfront.net/5LgYXcWRWuN4iowEBHhjOP7Fu8ZraxqvcFZo3AwxVjc',
  },
  {
    packId: '5c68c2fb6e8ce2e04e5ba90c67d693c4f3a2ded57e783cd0731e534a5d5173d5',
    packType: 'pack_partner:pokemon_50',
    recipient: '55Q9Db1m6pUreP95sipfJnGJUGkogTs4wXTzJ6uSYD34',
    openedAt: '2026-11-26T08:48:51.117Z',
    mint: '5TH6mFm8mzM2srnoQWKBo5p2rPPRFNWmhxzVaWNP1pLx',
    name: 'Cadet Sweets Ltd. Footballers',
    imageUrl:
      'https://dq63y5568o1bp.cloudfront.net/QvnrBtDv5OkdmMM6ZUn1UV2K3TsK3J3d6eaChu1UU2A',
    rarity: 'uncommon',
    insuredValue: '67',
    grade: 'GEM-MT 10',
    thumbnailUrl:
      'https://dq63y5568o1bp.cloudfront.net/VxzlkAWKcWRmHQRIQZuA3hQRBcH6juE8ZFxlDnZwRzY',
  },
  {
    packId: 'd0cbb0822e3eea5c00ca9caf79d191b6289943927ddef91743e3521f21034d4d',
    packType: 'pack_partner:onepiece_50',
    recipient: 'FbGkBBLi7Xg41Bo9og4A16edEwhNaCzb1LhhhYKwbZxy',
    openedAt: '2026-11-25T20:39:25.319Z',
    mint: '8rW2TQ8csCCmkpgi5LDx9LDaZPhTXeHPZ5JhsAjT7o2p',
    name: 'Topps',
    imageUrl:
      'https://dq63y5568o1bp.cloudfront.net/hFe8T7hvvWyWBSy5Olrs_w105ZVDe0B3myB_W3wlUYg',
    rarity: 'epic',
    insuredValue: '1142',
    grade: 'GEM-MT 10',
    thumbnailUrl:
      'https://dq63y5568o1bp.cloudfront.net/eO_hrPNsFvLSd8dRRcfsEMYDqJosV1GFt_DFHHPmhMg',
  },
  {
    packId: 'ec51fcbefa07ff53221b3bafac926b7cf463cef436e9a55d0f1a22c70d46d01b',
    packType: 'pack_partner:pokemon_50',
    recipient: '55Q9Db1m6pUreP95sipfJnGJUGkogTs4wXTzJ6uSYD34',
    openedAt: '2026-11-25T15:35:55.099Z',
    mint: 'H9bPvQtJb8TngM3DjvzVuXQ7aqDopwFBWqkdiEkRx7mn',
    name: 'Pokemon Game',
    imageUrl: 'https://arweave.net/tvv1d_bdeuKL0gf4OsP5K6Cx3TfCg-WBq_UH4thiqW4',
    rarity: 'epic',
    insuredValue: '500',
    grade: 'MINT 9',
    thumbnailUrl:
      'https://dq63y5568o1bp.cloudfront.net/1TTcAMOxYwr4yl9uDmK3A5xwfC4PPgB6B_Sfeq17z-Q',
  },
];

const chainId = PACK_PARTNER_ENVIRONMENTS.devnet.scope;

export const devnetOpenings: readonly IndexedPack[] = capture.map((row) => ({
  packId: row.packId,
  realizedPnl: null,
  revision: 1,
  chainId,
  packType: row.packType,
  packName: packNames[row.packType],
  status: 'opened',
  buyer: null,
  recipient: { namespace: 'solana', address: row.recipient },
  purchase: null,
  buyback: null,
  opening: { occurredAt: row.openedAt, transactionId: null },
  turbo: null,
  card: {
    metadata: {
      name: row.name,
      image: row.imageUrl,
      thumbnail: row.thumbnailUrl ?? row.imageUrl,
    },
    cardId: chainId + '/asset:' + row.mint,
    name: row.name,
    imageUrl: row.imageUrl,
    thumbnailUrl: row.thumbnailUrl ?? row.imageUrl,
    grade: row.grade,
    insuredValue:
      row.insuredValue === null
        ? null
        : new BigNumber(row.insuredValue).shiftedBy(6).toFixed(0),
    rarity: row.rarity,
    pokedexEntryId: null,
  },
  enrichmentStatus:
    row.name && row.imageUrl && row.rarity && row.insuredValue !== null
      ? 'complete'
      : 'pending',
}));

function sumUsd(payments: IndexedPayment[]): string | null {
  let sum = new BigNumber(0);
  for (const payment of payments) {
    if (payment.amountUsd === null) return null;
    sum = sum.plus(payment.amountUsd);
  }
  return sum.toFixed();
}
// Verified settlement for a retired devnet machine.
const saleAccount = {
  namespace: 'solana',
  address: '8SH5EwDCGKZzcBwkCpTRVUD7PimnyETa1mQdLp6nC39w',
} as const;
const saleToken = {
  id: `${chainId}/token:Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr`,
  decimals: 6,
};
const sale: IndexedPack = {
  realizedPnl: '-7500000',
  packId: 'ec14c0fe2cafb23b95a8a141f4a120fc33f4285cc7b56a5007489f6213e75ac1',
  revision: 3,
  packType: 'pack_partner:pokemon_cnft',
  packName: 'pack_partner:pokemon_cnft',
  chainId,
  buyer: saleAccount,
  recipient: saleAccount,
  turbo: false,
  status: 'bought_back',
  enrichmentStatus: 'complete',
  purchase: {
    occurredAt: '2026-11-06T10:15:05.000Z',
    amount: '50000000',
    amountUsd: null,
    transactionId:
      '3A1P9UEdNoRmCj4oMjb8aqj28fBUuW5vCXDgYgvxaHACMgFTAqNWxNkRNDmF9G2UZfxh7auMaeZbBCxDfNpzT3Ni',
    token: saleToken,
  },
  buyback: {
    occurredAt: '2026-11-06T10:15:54.000Z',
    amount: '42500000',
    amountUsd: null,
    transactionId:
      '41nTVwfPzbESCYxCP8E9B5iUHDzTLXwpzYd2CB4P3D5NxRLqPanibe4XhSbfTS2apNn3RCpQ8EJZeyPTY5qREGw8',
    token: saleToken,
    seller: saleAccount,
    recipient: saleAccount,
  },
  opening: {
    occurredAt: '2026-11-06T10:15:08.000Z',
    transactionId:
      '43GsyqbNfbJriJ7QNfj8YNSEPAZurXJbca95M3kApejRfqxENxNLcfXvZV7Njx6UTm2jT7CURtgmvKKYeKMJQ4M3',
  },
  card: {
    cardId: `${chainId}/asset:7bGr6GxLVhoNGiRaGp1zVxwf1SfR8VWXqHeRSYkv1ka9`,
    metadata: null,
    insuredValue: '50000000',
    rarity: 'common',
    name: '50 cnft',
    grade: 'MINT 9',
    imageUrl:
      'https://dq63y5568o1bp.cloudfront.net/gcXTMHIc6NO0Y2_ej-aKMq6qjb2EWa0BIqVWVE2kU4I',
    thumbnailUrl:
      'https://dq63y5568o1bp.cloudfront.net/gcXTMHIc6NO0Y2_ej-aKMq6qjb2EWa0BIqVWVE2kU4I',
    pokedexEntryId: null,
  },
};

// Representative species only. The devnet sample contains no verified species associations.
const speciesCatalogue = [
  { id: 1, name: 'Bulbasaur', generation: 1 },
  { id: 25, name: 'Pikachu', generation: 1 },
  { id: 152, name: 'Chikorita', generation: 2 },
];

const spriteRoot =
  'https://raw.githubusercontent.com/PokeAPI/sprites/c0542f7c51215d9672439012838c99f520596cbd/sprites/pokemon';

function walletAddresses(accounts: { address: string }[]): Set<string> {
  if (accounts.length === 0 || accounts.length > 32) {
    throw new RangeError('Expected between one and 32 Solana accounts.');
  }
  return new Set(accounts.map(({ address }) => address));
}

function lastActivity(pack: IndexedPack): string {
  return (
    pack.buyback?.occurredAt ??
    pack.opening?.occurredAt ??
    pack.purchase?.occurredAt ??
    ''
  );
}

/** Project the frozen devnet index through a session clock so rolling windows stay reproducible. */
export function devnetSnapshotTime(capturedAt: string, now: number): string {
  return new Date(now + Date.parse(capturedAt) - capturedAtMs).toISOString();
}

const dayMs = 86_400_000;
const windowDays = { '24h': 1, '7d': 7, '30d': 30 } as const;

function inWindow(
  timestamp: string | undefined,
  from: number,
  to: number,
): boolean {
  if (!timestamp) return false;
  const at = Date.parse(timestamp);
  return at >= from && at < to;
}

function openingAt(pack: IndexedPack, now: number): IndexedPack {
  const shift = <Event extends { occurredAt: string }>(
    event: Event | null,
  ): Event | null =>
    event && {
      ...event,
      occurredAt: devnetSnapshotTime(event.occurredAt, now),
    };
  return {
    ...pack,
    opening: shift(pack.opening),
    purchase: shift(pack.purchase),
    buyback: shift(pack.buyback),
  };
}

/** A read-only devnet capture. Each mock instance preserves the gaps between the original events. */
export class MockCollectiblesApiClient implements CollectiblesApiClient {
  readonly #machines: typeof machines;
  readonly #history: IndexedPack[];

  constructor(environment: PackPartnerEnvironment = PACK_PARTNER_ENVIRONMENT) {
    const now = Date.now();
    this.#machines = environment === 'devnet' ? machines : [];
    this.#history =
      environment === 'devnet'
        ? [...devnetOpenings, sale].map((pack) => openingAt(pack, now))
        : [];
  }

  private counts(packType: string, from: number, to: number): RarityCounts {
    const counts: RarityCounts = { common: 0, uncommon: 0, rare: 0, epic: 0 };
    for (const pack of this.#history) {
      if (
        pack.packType === packType &&
        pack.card?.rarity &&
        inWindow(pack.opening?.occurredAt, from, to)
      ) {
        counts[pack.card.rarity] += 1;
      }
    }
    return counts;
  }

  async getPackTypeStats({
    packType,
  }: {
    packType: string;
  }): Promise<PackInsights> {
    const now = Date.now();
    return {
      openedLast7d: Object.values(
        this.counts(packType, now - 7 * dayMs, now),
      ).reduce((sum, n) => sum + n, 0),
      rarityCounts24h: this.counts(packType, now - dayMs, now),
      pulledSinceLastEpic: this.#machines.length
        ? (epicStreaks[packType] ?? null)
        : null,
    };
  }

  async getCardStats({
    cardId,
  }: {
    cardId: string;
  }): ReturnType<CollectiblesApiClient['getCardStats']> {
    const latest = this.#history
      .filter(
        (pack) =>
          pack.card?.cardId === chainId + '/asset:' + cardId && pack.opening,
      )
      .sort(
        (a, b) =>
          (b.opening?.occurredAt ?? '').localeCompare(
            a.opening?.occurredAt ?? '',
          ) || b.packId.localeCompare(a.packId),
      )[0];
    return {
      lastOpening: latest?.opening
        ? {
            openedAt: latest.opening.occurredAt,
            packId: latest.packId,
            recipient: latest.recipient,
          }
        : null,
    };
  }

  async getPacks({
    category,
    window: timeWindow,
    order = 'desc',
    packType,
    rarity,
    from,
    to,
    limit = 20,
  }: OpenedPacksRequest): Promise<OpenedPack[]> {
    const until = to === undefined ? Date.now() : Date.parse(to);
    const since =
      from === undefined
        ? until - windowDays[timeWindow ?? '7d'] * dayMs
        : Date.parse(from);
    if (
      !Number.isFinite(since) ||
      !Number.isFinite(until) ||
      since >= until ||
      until - since > 30 * dayMs ||
      (from === undefined) !== (to === undefined) ||
      (timeWindow !== undefined && from !== undefined) ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new RangeError('Invalid Greatest Hits range or limit.');
    }
    const hits: OpenedPack[] = [];
    for (const pack of this.#history) {
      if (
        !pack.opening ||
        !pack.card ||
        pack.card.insuredValue === null ||
        !this.#machines.some((machine) => machine.packType === pack.packType) ||
        (category !== undefined &&
          (categoryByPackType[pack.packType] ?? 'others') !== category) ||
        (packType !== undefined && packType !== pack.packType) ||
        (rarity !== undefined && rarity !== pack.card.rarity) ||
        !inWindow(pack.opening.occurredAt, since, until)
      )
        continue;
      hits.push({ ...pack, opening: pack.opening, card: pack.card });
    }
    return hits
      .sort((a, b) => {
        const comparison =
          new BigNumber(a.card.insuredValue ?? 0).comparedTo(
            b.card.insuredValue ?? 0,
          ) ?? 0;
        return (
          (order === 'asc' ? comparison : -comparison) ||
          b.opening.occurredAt.localeCompare(a.opening.occurredAt) ||
          a.packId.localeCompare(b.packId)
        );
      })
      .slice(0, limit);
  }

  async getWalletHistory({
    account,
    status,
    category,
    packType,
    rarity,
    since,
    cursor,
    limit = 50,
  }: Parameters<CollectiblesApiClient['getWalletHistory']>[0]): ReturnType<
    CollectiblesApiClient['getWalletHistory']
  > {
    const start = since === undefined ? undefined : Date.parse(since);
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (start !== undefined && !Number.isFinite(start))
    ) {
      throw new RangeError('Invalid wallet history range or limit.');
    }
    const rows = this.#history
      .filter(
        (pack) =>
          pack.recipient?.address === account.address &&
          (!packType || pack.packType === packType) &&
          (!rarity || pack.card?.rarity === rarity) &&
          (!status || pack.status === status) &&
          (!category ||
            (categoryByPackType[pack.packType] ?? 'others') === category) &&
          (start === undefined || Date.parse(lastActivity(pack)) >= start),
      )
      .sort(
        (left, right) =>
          Date.parse(lastActivity(right)) - Date.parse(lastActivity(left)) ||
          right.packId.localeCompare(left.packId),
      );
    // A cursor belongs to this account and these filters. Page size may change.
    const cursorFor = (pack: IndexedPack): string =>
      bytesToHex(
        stringToBytes(
          JSON.stringify([
            account.address,
            status,
            category,
            packType,
            rarity,
            start,
            pack.packId,
          ]),
        ),
      );
    const after =
      cursor === undefined
        ? -1
        : rows.findIndex((pack) => cursorFor(pack) === cursor);
    if (cursor !== undefined && after === -1) {
      throw new RangeError('Unrecognized wallet history cursor.');
    }
    const items = rows.slice(after + 1, after + 1 + limit);
    return {
      items,
      nextCursor:
        after + 1 + limit < rows.length
          ? cursorFor(items[items.length - 1])
          : null,
    };
  }

  async getPokedex({
    accounts,
    generation,
  }: Parameters<CollectiblesApiClient['getPokedex']>[0]): ReturnType<
    CollectiblesApiClient['getPokedex']
  > {
    if (
      generation !== undefined &&
      (!Number.isInteger(generation) || generation < 1 || generation > 100)
    ) {
      throw new RangeError('Invalid Pokédex generation.');
    }
    const wallets = walletAddresses(accounts);
    const entries = speciesCatalogue.map((species) => {
      const pulls = this.#history
        .flatMap((pack) =>
          pack.card?.pokedexEntryId === species.id &&
          pack.recipient &&
          wallets.has(pack.recipient.address) &&
          pack.opening
            ? [pack.opening.occurredAt]
            : [],
        )
        .sort((a, b) => Date.parse(a) - Date.parse(b));
      return {
        ...species,
        imageUrl: `${spriteRoot}/${species.id}.png`,
        unlocked: pulls.length > 0,
        firstOpenedAt: pulls[0] ?? null,
        lastOpenedAt: pulls[pulls.length - 1] ?? null,
        pullCount: pulls.length,
      };
    });
    return {
      entries:
        generation === undefined
          ? entries
          : entries.filter((entry) => entry.generation === generation),
      completedCount: entries.filter((entry) => entry.unlocked).length,
      totalCount: entries.length,
    };
  }

  async getWalletSummary({
    accounts,
  }: Parameters<CollectiblesApiClient['getWalletSummary']>[0]): ReturnType<
    CollectiblesApiClient['getWalletSummary']
  > {
    const wallets = walletAddresses(accounts);
    const species = new Set<number>();
    let openedPackCount = 0;
    let epicCount = 0;
    const purchases: IndexedPayment[] = [];
    for (const pack of this.#history) {
      const payer = pack.buyer ?? pack.recipient;
      if (pack.purchase && payer && wallets.has(payer.address)) {
        purchases.push(pack.purchase);
      }
      if (
        pack.opening &&
        pack.recipient &&
        wallets.has(pack.recipient.address)
      ) {
        openedPackCount += 1;
        if (pack.card?.rarity === 'epic') epicCount += 1;
        if (pack.card?.pokedexEntryId) species.add(pack.card.pokedexEntryId);
      }
    }
    return {
      spentUsd: sumUsd(purchases),
      openedPackCount,
      epicCount,
      pokedexCompletedCount: species.size,
      pokedexTotalCount: speciesCatalogue.length,
    };
  }

  async getPackTypes(
    request: Parameters<CollectiblesApiClient['getPackTypes']>[0],
  ): Promise<PackCatalogue> {
    const query = normalizePackCatalogueRequest(request);
    const { sort, order } = query;
    const to = query.to === undefined ? Date.now() : Date.parse(query.to);
    const from =
      query.from === undefined
        ? to - windowDays[query.window] * dayMs
        : Date.parse(query.from);
    if (from >= to || to - from > 30 * dayMs) {
      throw new RangeError(
        'Pack activity requires a positive interval of at most 30 days.',
      );
    }
    const items: CataloguePack[] = [];
    for (const machine of this.#machines) {
      if (query.category && query.category !== machine.categoryId) continue;
      const streak = epicStreaks[machine.packType] ?? null;
      const epicRatio =
        streak === null || !machine.odds.epic
          ? null
          : streak * machine.odds.epic;
      if (sort === 'epicRatio' && epicRatio === null) continue;
      const records = this.#history.filter(
        (pack) => pack.packType === machine.packType,
      );
      const openedCount = Object.values(
        this.counts(machine.packType, from, to),
      ).reduce((sum, count) => sum + count, 0);
      const payments = records.flatMap(({ purchase }) =>
        purchase && inWindow(purchase.occurredAt, from, to) ? [purchase] : [],
      );
      items.push({
        ...machine,
        openedCount,
        volumeUsd: sumUsd(payments),
        pulledSinceLastEpic: streak,
        epicRatio,
        epicDelta:
          streak === null || !machine.odds.epic
            ? null
            : streak - 1 / machine.odds.epic,
      });
    }
    const value = (item: CataloguePack): number | null => {
      if (sort === 'featured') return item.menuOrder;
      if (sort === 'volume')
        return item.volumeUsd === null ? null : Number(item.volumeUsd);
      return item[sort];
    };
    items.sort((a, b) => {
      const left = value(a),
        right = value(b);
      if (left === null && right !== null) return 1;
      if (right === null && left !== null) return -1;
      return (
        ((left ?? 0) - (right ?? 0)) * (order === 'desc' ? -1 : 1) ||
        a.packType.localeCompare(b.packType)
      );
    });
    return {
      items,
      categories: this.#machines.length ? categories : [],
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
    };
  }
}
