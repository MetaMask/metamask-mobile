/**
 * Application-facing names for the current PackPartner model.
 * These are compile-time aliases, not a second schema or runtime mapper.
 * PackPartner remains authoritative until a second provider demonstrates
 * a concrete difference; its adapter can initially target this same shape.
 */
export type {
  PackPartnerPack as CollectiblesPack,
  PackPartnerCard as CollectiblesCard,
  PackPartnerBuyback as CollectiblesBuyback,
  PackPartnerPackRef as CollectiblesPackRef,
  PackPartnerAccount as CollectiblesWalletAccount,
  PackPartnerPackOperationStatus as CollectiblesPackOperationStatus,
  PackPartnerPackOperation as CollectiblesPackOperation,
  PackPartnerBuybackOperation as CollectiblesBuybackOperation,
} from '../providers/pack-partner/types/packPartner';
