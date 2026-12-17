import type { ApiCard } from '../../../services/clients/CollectiblesApiCard.schema';
/**
 * API response aliases and current-session PackPartner execution models.
 * Keep these names inside this provider. Application code
 * imports the direct Collectibles aliases in ../../../types instead.
 * No separate generic schema or identity mapper is needed for a single provider.
 */

/**
 * State-bearing shapes are type aliases, not interfaces: `BaseController`
 * requires `Json`-compatible state, which needs the implicit index signature
 * that only type aliases get.
 */

import type { PackPartnerChainId } from '../utils/network';
import type { ApiCataloguePack } from '../../../services/clients/CollectiblesApi.types';

/** Card rarity returned by Collectibles API. */
export type PackPartnerRarity = NonNullable<ApiCard['rarity']>;

/** NFT standard advertised by Pack Partner. */
export type PackPartnerNftStandard = NonNullable<ApiCard['nftStandard']>;

/** Minimal reference to the selected Solana account used for every action. */
export interface PackPartnerAccount {
  /** InternalAccount id (UUID), used by the Solana Snap. */
  id: string;
  /** Base58 address, used by PackPartner and as the state key. */
  address: string;
}

/** Pack type returned by Collectibles API, without a partner display model. */
export type PackPartnerPack = ApiCataloguePack;

/** Buyback quote returned by Collectibles API, in base units. */
export type PackPartnerBuyback = NonNullable<ApiCard['buyback']>;

/** Options explicitly reviewed in the purchase sheet. */
export interface PackPartnerPurchaseOptions {
  quantity: number;
  turbo: boolean;
}

/**
 * Sale state shown on a card. It is a projection of the account's
 * `PackPartnerBuybackOperation`, or the automatic Turbo payout of an opened pack; it is
 * never stored on owned cards.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PackPartnerSale = {
  status: 'pending' | 'completed';
  /** Confirmed provider-side Turbo payout, never a client-side inferred sale. */
  automatic?: boolean;
  /** Refund in USDC base units, as a decimal string. */
  amount: string;
  /** Buyback transaction signature, once known. */
  signature?: string;
  /** Epoch ms. */
  updatedAt: number;
};

/** API card with current-session sale progress; server fields remain unchanged. */
// Raw metadata is not read by the UI. Excluding its recursive JSON type keeps
// Immer's transient controller state finite; no response fields are transformed.
export type PackPartnerCard = Omit<ApiCard, 'metadata'> & {
  sale?: PackPartnerSale;
};

/**
 * Lifecycle of one pack purchase:
 *
 * generated -> submitted -> paid -> opened
 *
 * `submitted` is recorded right after signing, before the payment is sent:
 * it includes attempted submissions whose response was lost. `expired`
 * (never paid) and `failed` (refund confirmed) are terminal. An uncertain
 * submission can be reconciled by memo. Indexed paid purchases can be opened
 * by the buyer while still inside the partner opening window.
 */
export type PackPartnerPackOperationStatus =
  | 'generated'
  | 'submitted'
  | 'paid'
  | 'opened'
  | 'expired'
  | 'failed';

/** Error codes surfaced to the UI. See `services/errors.ts`. */
export type PackPartnerErrorCode =
  | 'CONFIGURATION_ERROR'
  | 'NETWORK_ERROR'
  | 'RATE_LIMITED'
  | 'MACHINE_UNAVAILABLE'
  | 'INVALID_RESPONSE'
  | 'SIGNING_REJECTED'
  | 'SNAP_UNSUPPORTED'
  | 'SUBMIT_FAILED'
  | 'PACK_EXPIRED'
  | 'PACK_FAILED'
  | 'OPEN_PENDING'
  | 'BUYBACK_UNAVAILABLE'
  | 'OFFER_CHANGED'
  | 'COMMAND_PENDING'
  | 'SALE_PENDING'
  | 'NOT_FOUND'
  | 'UNKNOWN';

/** Serializable error stored in controller state. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PackPartnerErrorState = {
  code: PackPartnerErrorCode;
};

/**
 * Current-session purchase state, keyed by its partner memo. Historical purchases
 * remain in API queries and enter this state only when the user chooses to open one.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PackPartnerPackOperation = {
  memo: string;
  /** Same identifier in the opening command and the indexed pack history. */
  packId?: string;
  /** Settlement asset from the reviewed catalogue or indexed purchase. */
  assetId?: string;
  /** Network selected in the catalogue, passed to the Snap while signing. */
  chainId?: PackPartnerChainId;
  /** Server admission ID for this individual payment. */
  operationId?: string;
  signature?: string;
  /** Confirmed Turbo payout in USDC base units when there is no NFT to reveal. */
  turboPayoutAmount?: string;
  /** Ordered memos of the purchase; also present for a single reviewed pack. */
  batchMemos?: string[];
  /** PackPartner yoloId, or the single-pack memo. */
  batchId?: string;
  /** Presentation progress; opening and Turbo never wait for it. */
  revealed?: boolean;
  /** Opening command attempted; subsequent calls only read its outcome. */
  openingAttempted?: boolean;
  revealCompleted?: boolean;
  turbo?: boolean;
  /**
   * The awarded card, once `opened`. It is the opening's receipt, shown by the
   * reveal and the batch summary; owned cards always come from PackPartner.
   */
  result?: PackPartnerCard;
  packCode: string;
  packName: string;
  /** Reviewed price in USDC base units. */
  price: string;
  /** Price the user confirmed, in USDC base units: the amount signed. */
  priceAmount: string;
  status: PackPartnerPackOperationStatus;
  /** Epoch ms of `generatePack`. */
  createdAt: number;
  /** Epoch ms of the last transition. */
  updatedAt: number;
  /**
   * Base64 partially signed tx from `generatePack`. In memory only, while
   * `generated`; never persisted.
   */
  transaction?: string;
  /**
   * Public ID of the awarded card, kept in memory for the current reveal.
   */
  cardId?: string;
  /** Last error. The operation stays resumable unless the status is terminal. */
  error?: PackPartnerErrorState;
};

/**
 * One manual buyback, keyed by cardId. An attempted submission uses the
 * server operation ID to observe a previously submitted sale.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PackPartnerBuybackOperation = {
  cardId: string;
  operationId?: string;
  /** Memo for the transaction reviewed by the Snap. */
  memo: string;
  /**
   * `pending`: prepared, signing or submitted, outcome unknown.
   * `completed`: PackPartner confirmed the buyback.
   */
  status: 'pending' | 'completed';
  /** Refund in USDC base units, as a decimal string. */
  amount: string;
  /** False until the signed transaction is handed to `/submitTransaction`. */
  submissionAttempted: boolean;
  /** Buyback transaction signature, once known. */
  signature?: string;
  /** Epoch ms of `POST /buyback`. */
  createdAt: number;
  /** Epoch ms of the last transition. */
  updatedAt: number;
};

/** Pack fields needed to start a purchase. */
export type PackPartnerPackRef = Pick<
  PackPartnerPack,
  'external_id' | 'packType' | 'name' | 'price' | 'priceAmount' | 'assetId'
>;

/** Result of a successful buyback. */
export interface PackPartnerSaleResult {
  cardId: string;
  /** Refund in USDC base units, as a decimal string. */
  amount: string;
  signature: string;
}
