import { HttpError } from '@metamask/controller-utils';
import type {
  FeedItem,
  FetchPositionByIdOptions,
  FetchPositionsOptions,
  Pagination,
  Position,
  PositionsResponse,
} from '../types';
import {
  withQuery,
  type Endpoint,
  type RequestOptions,
  type SocialRequest,
} from './request';

export interface FetchTokenPositionsOptions {
  assetId: string;
  page?: number;
}

/** Both holder rankings return feed rows, but use numbered pagination. */
export interface LargestPositionsResponse {
  items: FeedItem[];
  pagination: Pagination;
}

export interface FetchOpenPositionForAssetOptions {
  walletAddress: string;
  assetId: string;
}

export interface OpenPositionPnl {
  pnlStatus: 'ready' | 'in-progress';
  isOpen: boolean;
  positionAmount: number;
  boughtUsd: number;
  soldUsd: number;
  realizedPnl: number;
  costBasis: number;
  currentValueUSD?: number | null;
  pnlValueUsd?: number | null;
  pnlPercent?: number | null;
}

function validatePnl(pnl: OpenPositionPnl): OpenPositionPnl {
  if (
    (pnl?.pnlStatus !== 'ready' && pnl?.pnlStatus !== 'in-progress') ||
    typeof pnl.isOpen !== 'boolean' ||
    ![
      pnl.positionAmount,
      pnl.boughtUsd,
      pnl.soldUsd,
      pnl.realizedPnl,
      pnl.costBasis,
    ].every(Number.isFinite) ||
    ![pnl.currentValueUSD, pnl.pnlValueUsd, pnl.pnlPercent].every(
      (value) => value == null || Number.isFinite(value),
    )
  ) {
    throw new TypeError('Malformed Social position PnL');
  }
  return pnl;
}

export interface PositionEndpoints {
  fetchTokenHoldersPage: Endpoint<
    LargestPositionsResponse,
    [FetchTokenPositionsOptions & { anonymous?: boolean }]
  >;
  fetchFollowingTokenPositions: Endpoint<
    LargestPositionsResponse,
    [FetchTokenPositionsOptions]
  >;
  fetchOpenPositionForAsset: Endpoint<
    OpenPositionPnl | null,
    [FetchOpenPositionForAssetOptions]
  >;
  fetchPositionById: Endpoint<Position | null, [FetchPositionByIdOptions]>;
  fetchOpenPositions: Endpoint<PositionsResponse, [FetchPositionsOptions]>;
  fetchClosedPositions: Endpoint<PositionsResponse, [FetchPositionsOptions]>;
}

export const positionEndpoints = (
  request: SocialRequest,
): PositionEndpoints => {
  async function fetchRanking(
    operation: 'fetchTokenHoldersPage' | 'fetchFollowingTokenPositions',
    { assetId, page }: FetchTokenPositionsOptions,
    options?: RequestOptions,
    anonymous = false,
  ): Promise<LargestPositionsResponse> {
    const followed = operation === 'fetchFollowingTokenPositions';
    const path = `/api/v1/positions/${encodeURIComponent(assetId)}${
      followed ? '/followed-by-me' : ''
    }`;
    try {
      const result = await request<LargestPositionsResponse>(
        operation,
        withQuery(path, { page: page && page > 1 ? page : undefined }),
        {
          ...options,
          auth: followed ? 'required' : anonymous ? 'none' : 'optional',
        },
      );
      return {
        items: Array.isArray(result?.items) ? result.items : [],
        pagination: result?.pagination ?? { hasMore: false },
      };
    } catch (error) {
      // Unindexed assets have no holders. Charts also hide unsupported assets.
      if (
        error instanceof HttpError &&
        (error.httpStatus === 404 || (followed && error.httpStatus === 400))
      ) {
        return { items: [], pagination: { hasMore: false } };
      }
      throw error;
    }
  }

  return {
    async fetchTokenHoldersPage(params, options) {
      return fetchRanking(
        'fetchTokenHoldersPage',
        params,
        options,
        params.anonymous,
      );
    },

    async fetchFollowingTokenPositions(params, options) {
      return fetchRanking('fetchFollowingTokenPositions', params, options);
    },

    async fetchOpenPositionForAsset({ walletAddress, assetId }, options) {
      try {
        const pnl = await request<OpenPositionPnl>(
          'fetchOpenPositionForAsset',
          `/api/v2/traders/${encodeURIComponent(walletAddress)}/${encodeURIComponent(assetId)}/open`,
          options,
        );
        return validatePnl(pnl);
      } catch (error) {
        if (
          error instanceof HttpError &&
          (error.httpStatus === 403 || error.httpStatus === 404)
        ) {
          return null;
        }
        throw error;
      }
    },

    async fetchPositionById({ positionId }, options) {
      try {
        return await request<Position>(
          'fetchPositionById',
          `/api/v1/traders/position/${encodeURIComponent(positionId)}`,
          options,
        );
      } catch (error) {
        if (error instanceof HttpError && error.httpStatus === 404) {
          return null;
        }
        throw error;
      }
    },

    async fetchOpenPositions({ addressOrId, chain, limit, page }, options) {
      return request(
        'fetchOpenPositions',
        withQuery(
          `/api/v2/traders/${encodeURIComponent(addressOrId)}/positions/open`,
          { chain, limit, page },
        ),
        options,
      );
    },

    async fetchClosedPositions(
      { addressOrId, chain, sort, limit, page },
      options,
    ) {
      return request(
        'fetchClosedPositions',
        withQuery(
          `/api/v1/traders/${encodeURIComponent(addressOrId)}/positions/closed`,
          { chain, sort, limit, page },
        ),
        options,
      );
    },
  };
};
