/**
 * Application names for API responses and transient purchase/reveal state.
 * Cards, packs and openings retain the API field names, nullable values and
 * base-unit amounts. These aliases do not transform or validate HTTP responses.
 */
export type {
  PackPartnerPack as CollectiblesPack,
  PackPartnerCard as CollectiblesCard,
  PackPartnerRarity as CollectiblesRarity,
  PackPartnerNftStandard as CollectiblesNftStandard,
  PackPartnerBuyback as CollectiblesBuyback,
  PackPartnerSale as CollectiblesSale,
  PackPartnerErrorCode as CollectiblesErrorCode,
  PackPartnerErrorState as CollectiblesErrorState,
  PackPartnerPackRef as CollectiblesPackRef,
  PackPartnerSaleResult as CollectiblesSaleResult,
  PackPartnerAccount as CollectiblesWalletAccount,
  PackPartnerPurchaseOptions as CollectiblesPurchaseOptions,
  PackPartnerPackOperationStatus as CollectiblesPackOperationStatus,
  PackPartnerPackOperation as CollectiblesPackOperation,
  PackPartnerBuybackOperation as CollectiblesBuybackOperation,
} from '../providers/pack-partner/types/packPartner';
import type { ApiCard } from '../services/clients/CollectiblesApiCard.schema';
import type {
  IndexedCard,
  Page,
} from '../services/clients/CollectiblesApi.types';
/** Live pool cards and historical previews share API names and base units. */
export type CollectiblesInventoryCard = Pick<
  IndexedCard,
  | 'cardId'
  | 'name'
  | 'imageUrl'
  | 'thumbnailUrl'
  | 'insuredValue'
  | 'rarity'
  | 'grade'
> &
  Partial<
    Pick<
      ApiCard,
      | 'external_id'
      | 'set'
      | 'backImageUrl'
      | 'backThumbnailUrl'
      | 'gradingCompany'
      | 'gradingId'
      | 'year'
      | 'externalCategoryId'
      | 'categoryId'
      | 'listedPrice'
      | 'sourcePackType'
    >
  >;

export type CollectiblesPackTypeCardsPage = Page<ApiCard>;

export type { OpenedPack as CollectiblesOpening } from '../services/clients/CollectiblesApi.types';
