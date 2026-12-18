import type { InfiniteData } from '@tanstack/react-query';
import type { FeedItem, FeedResponse } from '../types';

export const FEED_PAGE_LIMIT = 30;

type Window = InfiniteData<FeedResponse, string | undefined>;

export const feedItemTime = (item: FeedItem): number => {
  const occurred = Date.parse(item.occurredAt ?? '');
  return Number.isFinite(occurred) ? occurred : item.timestamp * 1000;
};

/** Equal timestamps can straddle a cursor. Socket arrivals above the newest
 * HTTP timestamp may also have arrived while the request was in flight. */
export function feedWindowContains(
  page: FeedResponse,
): (time: number) => boolean {
  const times = page.items.map(feedItemTime);
  const lower = page.pagination.olderCursor ? Math.min(...times) : -Infinity;
  const upper = times.length ? Math.max(...times) : Infinity;
  return (time) => time > lower && time <= upper;
}

/** Rows strictly older than the last returned item can have been pushed off
 * page one. Do not infer deletion there, or rebuild old opaque cursors. */
export function reconcileFeedWindow(
  previous: Window | undefined,
  page: FeedResponse,
  maxPages?: number,
): Window {
  const result: Window = { pages: [page], pageParams: [undefined] };
  if (!previous || !page.pagination.olderCursor || !page.items.length) {
    return result;
  }
  const id = (item: FeedItem) => item.feedItemId ?? item.positionId;
  const seen = new Set(page.items.map(id));
  const oldest = Math.min(...page.items.map(feedItemTime));
  for (const [index, retained] of previous.pages.entries()) {
    if (maxPages && result.pages.length >= maxPages) break;
    const items = retained.items.filter((item) => {
      const key = id(item);
      if (seen.has(key) || feedItemTime(item) > oldest) return false;
      seen.add(key);
      return true;
    });
    if (items.length) {
      result.pageParams.push(
        previous.pageParams[index] ?? page.pagination.olderCursor,
      );
      result.pages.push(
        items.length === retained.items.length
          ? retained
          : { ...retained, items },
      );
    }
  }
  return result;
}
/**
 * react-query only stops paginating on `undefined`; guard the empty cursor
 * so an exhausted feed doesn't loop back to the first page.
 */
const cursor = (value?: string | null): string | undefined =>
  value === '' ? undefined : (value ?? undefined);

export const getSocialFeedNextPageParam = (
  lastPage: FeedResponse,
): string | undefined => cursor(lastPage.pagination?.olderCursor);

/**
 * Cursor for the page a bounded feed dropped off the top. `undefined` while
 * the first page loaded is the newest one (its param is `undefined`), so the
 * top of the feed never asks for newer posts; realtime and refresh bring those.
 * An empty page also stops it, in case the API keeps returning a cursor once
 * nothing newer is left.
 */
export const getSocialFeedPreviousPageParam = (
  firstPage: FeedResponse,
  _pages: FeedResponse[],
  firstPageParam: string | undefined,
): string | undefined =>
  firstPageParam === undefined || (firstPage.items ?? []).length === 0
    ? undefined
    : cursor(firstPage.pagination?.newerCursor);
