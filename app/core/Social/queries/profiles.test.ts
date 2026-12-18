import { InfiniteQueryObserver, QueryClient } from '@tanstack/react-query';
import { createPosition, createPositionsResponse } from '../testUtils';
import { cachePolicy } from './cachePolicy';
import {
  flattenTraderPositionPages,
  getTraderPositionKey,
  paginatedTraderPositionsOptions,
  replaceFirstTraderPositionsPage,
  traderPositionsOptions,
} from './profiles';

const first = createPositionsResponse();
const other = createPositionsResponse({
  positions: [createPosition({ positionId: 'another' })],
});

describe('trader position pagination', () => {
  it.each(['open', 'closed'] as const)(
    'retains all loaded %s pages on a forward-only profile',
    async (status) => {
      const client = new QueryClient();
      const options = paginatedTraderPositionsOptions(status, 'trader');
      const policy =
        status === 'open'
          ? cachePolicy.openPositions
          : cachePolicy.closedPositions;
      const observer = new InfiniteQueryObserver(client, {
        ...options,
        queryFn: async ({ pageParam }) =>
          createPositionsResponse({
            pagination: { hasMore: pageParam < 11, nextPage: pageParam + 1 },
          }),
      });

      for (let page = 1; page <= 11; page++) {
        await observer.fetchNextPage();
      }

      expect(options).toMatchObject(policy);
      expect(options.queryKey).not.toEqual(
        traderPositionsOptions(status, 'trader').queryKey,
      );
      expect(observer.getCurrentResult().data?.pageParams).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
      ]);
      expect(observer.getCurrentResult().hasNextPage).toBe(false);
      expect(observer.getCurrentResult().hasPreviousPage).toBe(false);
      client.clear();
    },
  );

  it('uses explicit page parameters in both directions after eviction', async () => {
    const client = new QueryClient();
    const observer = new InfiniteQueryObserver(client, {
      ...paginatedTraderPositionsOptions('open', 'trader'),
      maxPages: 2,
      initialPageParam: 4,
      queryFn: async ({ pageParam }) =>
        createPositionsResponse({
          pagination: { hasMore: true, nextPage: pageParam + 1 },
        }),
    });

    await observer.fetchNextPage();
    await observer.fetchNextPage();
    const forward = await observer.fetchNextPage();
    const backward = await observer.fetchPreviousPage();

    expect(forward.data?.pageParams).toEqual([5, 6]);
    expect(backward.data?.pageParams).toEqual([4, 5]);
    client.clear();
  });

  it.each([
    { hasMore: false, nextPage: 2 },
    { hasMore: true, nextPage: 1 },
    { hasMore: true, nextPage: undefined },
  ])('stops when pagination cannot advance: %p', (pagination) => {
    const page = createPositionsResponse({ pagination });
    const { getNextPageParam } = paginatedTraderPositionsOptions(
      'closed',
      'trader',
    );

    const next = getNextPageParam(page, [page], 1, [1]);

    expect(next).toBeUndefined();
  });

  it('updates only page one by parameter and skips an evicted page', () => {
    const data = { pages: [other, first], pageParams: [7, 1] };

    const replaced = replaceFirstTraderPositionsPage(data, other);
    const skipped = replaceFirstTraderPositionsPage(
      { ...data, pageParams: [6, 7] },
      first,
    );

    expect(replaced).toEqual({ pages: [other, other], pageParams: [7, 1] });
    expect(data.pages).toEqual([other, first]);
    expect(skipped).toBeUndefined();
    expect(replaceFirstTraderPositionsPage(undefined, other)).toBeUndefined();
  });

  it('restarts from the actual page one on manual refresh after eviction', () => {
    const data = { pages: [other, other], pageParams: [6, 7] };

    const result = replaceFirstTraderPositionsPage(data, first, true);

    expect(result).toEqual({ pages: [first], pageParams: [1] });
  });

  it('keeps the newer copy of overlapping positions in list order', () => {
    const duplicate = createPosition({ pnlPercent: 90 });
    const pages = [
      first,
      createPositionsResponse({ positions: [duplicate, ...other.positions] }),
    ];

    const rows = flattenTraderPositionPages(pages);

    expect(rows).toEqual([...first.positions, ...other.positions]);
    expect(flattenTraderPositionPages(undefined)).toEqual([]);
  });

  it('falls back to the token and chain for a legacy row missing its ID', () => {
    const position = createPosition({ positionId: undefined });

    const key = getTraderPositionKey(position);

    expect(key).toBe(`${position.tokenAddress}-${position.chain}`);
  });
});
