import type { NavigatorScreenParams } from '@react-navigation/native';

export const collectiblesRoutes = {
  root: 'Collectibles',
  home: 'CollectiblesHome',
  buySheet: 'CollectiblesBuySheet',
  revealedCard: 'CollectiblesRevealedCard',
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

export interface BuySheetParams {
  packCode: string;
  name: string;
  priceUsd: number;
}

export type RevealedCardParams = { cardId: string } | { mockPurchase: true };

export interface CollectiblesStackParamList {
  [collectiblesRoutes.home]: CollectiblesHomeParams | undefined;
  [collectiblesRoutes.buySheet]: BuySheetParams;
  [collectiblesRoutes.revealedCard]: RevealedCardParams;
}

export type CollectiblesParamList = ReactNavigation.RootParamList &
  Record<
    typeof collectiblesRoutes.root,
    NavigatorScreenParams<CollectiblesStackParamList> | undefined
  > &
  // useLinkProps requires a root-compatible type even for a link inside CollectiblesLayout.
  Pick<CollectiblesStackParamList, typeof collectiblesRoutes.buySheet>;
