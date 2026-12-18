import type { QueryKey } from '@metamask/base-data-service';
import type { Json } from '@metamask/type-utils';
import {
  infiniteQueryOptions,
  queryOptions,
  type InfiniteData,
} from '@tanstack/react-query';
import { COLLECTIBLES_API_SCOPE } from '#app/features/Collectibles/services/clients/collectiblesApiScope';
import type {
  CataloguePack,
  CollectiblesApiClient,
  CollectiblesListFilters,
  PackCatalogue,
  PackCatalogueRequest,
  Page,
  PageRequest,
} from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import type {
  ApiCard,
  WalletCardBalance,
  WalletCards,
} from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';
import type { CollectiblesApiDataService } from '#app/features/Collectibles/services/data-services/CollectiblesApiDataService';

export interface PackTypeCardsRequest extends PageRequest {
  packType: string;
}

export interface WalletCardsRequest extends CollectiblesListFilters {
  address: string;
}

export interface CardRequest {
  cardId: string;
  includeOffer?: boolean;
}

type ClientMethod = Exclude<keyof CollectiblesApiClient, 'signingEnabled'>;
type Request<Method extends ClientMethod> = Parameters<
  CollectiblesApiClient[Method]
>[0];
type Result<Method extends ClientMethod> = Awaited<
  ReturnType<CollectiblesApiClient[Method]>
>;

function apiKey(
  method: keyof CollectiblesApiDataService,
  request?: object,
): QueryKey {
  return [
    `CollectiblesApiDataService:${method}`,
    COLLECTIBLES_API_SCOPE,
    request as Json,
  ];
}

function apiQuery<Data>(
  method: keyof CollectiblesApiDataService,
  request?: object,
) {
  return queryOptions<Data, Error, Data, QueryKey>({
    queryKey: apiKey(method, request),
  });
}

export function getNextPackTypeCardsCursor(
  lastPage: Page<ApiCard>,
  _pages: readonly Page<ApiCard>[],
  _lastParam: unknown,
  pageParams: readonly unknown[],
) {
  return lastPage.nextCursor && !pageParams.includes(lastPage.nextCursor)
    ? lastPage.nextCursor
    : undefined;
}

export function packTypesQuery(request: PackCatalogueRequest = {}) {
  return apiQuery<PackCatalogue>('getPackTypes', request);
}

export function packTypeQuery(packType: string) {
  return apiQuery<CataloguePack>('getPackType', { packType });
}

export function packTypeStatsQuery(request: Request<'getPackTypeStats'>) {
  return apiQuery<Result<'getPackTypeStats'>>('getPackTypeStats', request);
}

export function packTypeEpicIntervalsQuery(
  request: Request<'getPackTypeEpicIntervals'>,
) {
  return apiQuery<Result<'getPackTypeEpicIntervals'>>(
    'getPackTypeEpicIntervals',
    request,
  );
}

export function packCategoriesQuery() {
  return apiQuery<Result<'getPackCategories'>>('getPackCategories');
}

export function openedPacksQuery(request: Request<'getPacks'>) {
  return apiQuery<Result<'getPacks'>>('getPacks', request);
}

export function packQuery(request: Request<'getPack'>) {
  return apiQuery<Result<'getPack'>>('getPack', request);
}

export function cardQuery(request: CardRequest) {
  return apiQuery<ApiCard>('getCard', request);
}

export function cardStatsQuery(request: Request<'getCardStats'>) {
  return apiQuery<Result<'getCardStats'>>('getCardStats', request);
}

export function buybackOfferQuery(cardId: string) {
  return apiQuery<NonNullable<ApiCard['buyback']>>('getBuybackOffer', {
    cardId,
  });
}

export function walletCardsQuery(request: WalletCardsRequest) {
  return apiQuery<WalletCards>('getWalletCards', request);
}

export function walletCardsBalanceQuery(address: string) {
  return apiQuery<WalletCardBalance>('getWalletCardsBalance', { address });
}

export function walletStatsQuery(request: Request<'getWalletStats'>) {
  return apiQuery<Result<'getWalletStats'>>('getWalletStats', request);
}

export function walletLeaderboardQuery(
  request: Request<'getWalletLeaderboard'>,
) {
  return apiQuery<Result<'getWalletLeaderboard'>>(
    'getWalletLeaderboard',
    request,
  );
}

export function walletsPokedexQuery(request: Request<'getWalletsPokedex'>) {
  return apiQuery<Result<'getWalletsPokedex'>>('getWalletsPokedex', request);
}

export function walletsStatsQuery(request: Request<'getWalletsStats'>) {
  return apiQuery<Result<'getWalletsStats'>>('getWalletsStats', request);
}

export function walletPacksQuery(request: Request<'getWalletPacks'>) {
  return infiniteQueryOptions<
    Result<'getWalletPacks'>,
    Error,
    InfiniteData<Result<'getWalletPacks'>>,
    QueryKey,
    string | null
  >({
    queryKey: apiKey('getWalletPacks', request),
    initialPageParam: request.cursor ?? null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function packTypeCardsQuery(request: PackTypeCardsRequest) {
  return infiniteQueryOptions<
    Page<ApiCard>,
    Error,
    InfiniteData<Page<ApiCard>>,
    QueryKey,
    string | null
  >({
    queryKey: apiKey('getPackTypeCards', request),
    initialPageParam: request.cursor ?? null,
    getNextPageParam: getNextPackTypeCardsCursor,
  });
}
