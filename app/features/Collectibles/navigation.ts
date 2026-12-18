import type { NavigatorScreenParams } from '@react-navigation/native';

export const collectiblesRoutes = {
  root: 'Collectibles',
  home: 'CollectiblesHome',
  reveal: 'CollectiblesReveal',
  cardDetail: 'CollectiblesCardDetail',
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
  openBuySheet?: string | true;
}

export interface PackDetailParams {
  packType: string;
}

export interface CardParams {
  cardId: string;
}

export type CollectiblesStackParamList = Record<
  typeof collectiblesRoutes.home,
  CollectiblesHomeParams | undefined
> &
  Record<typeof collectiblesRoutes.reveal, CardParams> &
  Record<typeof collectiblesRoutes.cardDetail, CardParams> &
  Record<typeof collectiblesRoutes.packDetail, PackDetailParams>;

export type CollectiblesParamList = ReactNavigation.RootParamList &
  Record<
    typeof collectiblesRoutes.root,
    NavigatorScreenParams<CollectiblesStackParamList> | undefined
  > &
  // useLinkProps requires a root-compatible type even for a link inside CollectiblesLayout.
  CollectiblesStackParamList;
