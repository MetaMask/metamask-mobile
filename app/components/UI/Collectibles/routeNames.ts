import type { NavigatorScreenParams } from '@react-navigation/native';

export const collectiblesRoutes = {
  root: 'Collectibles',
  home: 'CollectiblesHome',
  buySheet: 'CollectiblesBuySheet',
  card: 'CollectiblesCard',
  packDetail: 'CollectiblesPackDetail',
} as const;

export const collectiblesTabs = [
  'popular',
  'packs',
  'collection',
  'marketplace',
] as const;

export type CollectiblesTab = (typeof collectiblesTabs)[number];

export interface CollectiblesHomeParams {
  tab?: CollectiblesTab;
}

export interface PackDetailParams {
  packType: string;
}

export interface BuySheetParams {
  packType: string;
}

export type CardParams = { cardId: string } | { mockPurchase: true };

export type CollectiblesStackParamList = Record<
  typeof collectiblesRoutes.home,
  CollectiblesHomeParams | undefined
> &
  Record<typeof collectiblesRoutes.buySheet, BuySheetParams> &
  Record<typeof collectiblesRoutes.card, CardParams> &
  Record<typeof collectiblesRoutes.packDetail, PackDetailParams>;

export type CollectiblesParamList = ReactNavigation.RootParamList &
  Record<
    typeof collectiblesRoutes.root,
    NavigatorScreenParams<CollectiblesStackParamList> | undefined
  > &
  // useLinkProps requires a root-compatible type even for a link inside CollectiblesLayout.
  Pick<
    CollectiblesStackParamList,
    typeof collectiblesRoutes.buySheet | typeof collectiblesRoutes.packDetail
  >;
