import {
  array,
  enums,
  literal,
  nullable,
  number,
  optional,
  record,
  string,
  pattern,
  type as struct,
  type Infer,
} from '@metamask/superstruct';

import { JsonStruct } from '@metamask/utils';

const baseUnits = pattern(string(), /^\d+$/u);
const storedCardStruct = struct({
  cardId: pattern(string(), /\S/u),
  external_id: string(),
  name: nullable(string()),
  imageUrl: nullable(string()),
  thumbnailUrl: nullable(string()),
  insuredValue: nullable(baseUnits),
  grade: nullable(string()),
  acquiredAt: nullable(string()),
  category: nullable(string()),
  // Older complete snapshots predate the MetaMask category mapping.
  categoryId: optional(nullable(string())),
  rarity: nullable(enums(['common', 'uncommon', 'rare', 'epic'])),
  nftStandard: nullable(enums(['core', 'pnft', 'nft', 'cnft-core', 'unknown'])),
  metadata: nullable(record(string(), JsonStruct)),
  backImageUrl: optional(nullable(string())),
  backThumbnailUrl: optional(nullable(string())),
  listedPrice: optional(nullable(baseUnits)),
  gradingCompany: optional(nullable(string())),
  gradingId: optional(nullable(string())),
  year: optional(nullable(string())),
  set: optional(nullable(string())),
  memoId: optional(nullable(string())),
  sourcePackType: optional(nullable(string())),
  buyback: optional(
    struct({
      status: enums(['unknown', 'available', 'unavailable']),
      amount: optional(baseUnits),
      assetId: optional(string()),
      expiresAt: optional(number()),
    }),
  ),
});
/** Trusted API contract; runtime schemas in this file are only for offline snapshots. */
export type ApiCard = Infer<typeof storedCardStruct>;

const walletCardBalanceStruct = struct({
  totalInsuredValue: nullable(baseUnits),
  asOf: string(),
});
// Persist the API response unchanged; incompatible POC snapshots are discarded.
export const walletCardSnapshotStruct = struct({
  ...walletCardBalanceStruct.schema,
  items: array(storedCardStruct),
  nextCursor: literal(null),
});
export type WalletCardBalance = Infer<typeof walletCardBalanceStruct>;
export type WalletCards = WalletCardBalance & {
  items: ApiCard[];
  nextCursor: string | null;
  /** Categories represented in this wallet, in catalogue order. */
  categories?: { id: string; name: string; sortOrder: number }[];
};
