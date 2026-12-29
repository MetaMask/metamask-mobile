import type { ApiCard } from '../services/clients/CollectiblesApiCard.schema';
import fixture from '../services/clients/fixtures/devnet.json';
import type {
  CataloguePackStats,
  OpenedPack,
} from '../services/clients/CollectiblesApi.types';
import { MAINNET_ASSET } from './settlement';
import { SolAccountType, SolScope } from '@metamask/keyring-api';
import { createMockSnapInternalAccount } from '../../../util/test/accountsControllerTestUtils';
import type {
  CollectiblesCard,
  CollectiblesPack,
  CollectiblesPackOperation,
  CollectiblesWalletAccount,
} from '../types/collectibles';

export const MOCK_INTERNAL_ACCOUNT = createMockSnapInternalAccount(
  '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
  'Solana Account',
  SolAccountType.DataAccount,
);

export const MOCK_ACCOUNT: CollectiblesWalletAccount = {
  id: MOCK_INTERNAL_ACCOUNT.id,
  address: MOCK_INTERNAL_ACCOUNT.address,
};

/**
 * Pack fixture: 50 USDC, 85% buyback. `priceAmount` follows `price` unless
 * overridden.
 */
export const createPack = (
  overrides: Partial<CollectiblesPack> = {},
): CollectiblesPack => ({
  code: overrides.external_id ?? 'pokemon_50',
  external_id: 'pokemon_50',
  packType: 'pack_partner:' + (overrides.external_id ?? 'pokemon_50'),
  categoryId: 'pokemon',
  name: 'Elite Pokemon Pack',
  shortName: 'PKMN 50',
  assetId: MAINNET_ASSET,
  category: 'Pokemon',
  price: '50000000',
  priceAmount: overrides.price ?? '50000000',
  instantBuybackPercent: 85,
  odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 },
  maxValue: '1500000000',
  menuOrder: 1,
  ...overrides,
});

/** Catalogue item fixture: `createPack` with empty activity stats. */
export const createPackTypeItem = (
  pack: Partial<CollectiblesPack> = {},
  stats: Partial<CataloguePackStats> = {},
): { pack: CollectiblesPack; stats: CataloguePackStats } => ({
  pack: createPack(pack),
  stats: {
    openedCount: 0,
    volumeUsd: null,
    epicDelta: null,
    epicRatio: null,
    pulledSinceLastEpic: null,
    ...stats,
  },
});

/** Owned card fixture, buyback unknown, no image. */
export const createCard = (
  overrides: Partial<CollectiblesCard> = {},
): ApiCard & CollectiblesCard => ({
  cardId: `pack_partner:${SolScope.Mainnet}:MintAaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`,
  external_id: 'MintAaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  imageUrl: null,
  thumbnailUrl: null,
  metadata: null,
  externalCategoryId: null,
  nftStandard: null,
  name: 'Charizard Holo',
  set: 'Base Set',
  grade: 'GEM-MT 10',
  gradingCompany: 'PSA',
  insuredValue: '120000000',
  rarity: 'rare',
  acquiredAt: new Date(1_000).toISOString(),
  buyback: { status: 'unknown' },
  ...overrides,
});

/**
 * Pack operation fixture, `generated`. `priceAmount` follows `price` unless
 * overridden.
 */
export const createOperation = (
  overrides: Partial<CollectiblesPackOperation> = {},
): CollectiblesPackOperation => ({
  memo: 'memo-1',
  packCode: 'pokemon_50',
  packName: 'Elite Pokemon Pack',
  assetId: MAINNET_ASSET,
  price: '50000000',
  priceAmount: overrides.price ?? '50000000',
  status: 'generated',
  createdAt: 1_000,
  updatedAt: 1_000,
  ...overrides,
});

/** Indexed opening; use the same nested card and payment contract as the API. */
export const createOpening = (
  overrides: Partial<OpenedPack> = {},
): OpenedPack => ({
  ...(fixture.openedPacks[2] as OpenedPack),
  ...overrides,
});
