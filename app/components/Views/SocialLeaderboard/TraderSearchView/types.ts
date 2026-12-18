/**
 * A search result paired with the viewer's current follow state. The result
 * row shows only the avatar, the display name and the handle. `isFollowing` is
 * derived on the client, as for the leaderboard rows.
 */
export interface TraderSearchItem {
  profileId: string;
  /** The handle, without the leading `@`. */
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isFollowing: boolean;
  isFollowReady: boolean;
}

/**
 * What the search view renders:
 * - `idle`: the query is shorter than the minimum, nothing to show.
 * - `loading`: waiting for the first results, with none to show meanwhile.
 * - `results`: at least one trader to list, or the previous query's results
 * while the next one loads.
 * - `empty`: the search finished with no matches.
 * - `error`: the search failed or the device is offline.
 */
export type TraderSearchStatus =
  | 'idle'
  | 'loading'
  | 'results'
  | 'empty'
  | 'error';
