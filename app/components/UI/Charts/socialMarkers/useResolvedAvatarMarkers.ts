import { useEffect, useMemo } from 'react';
import type { AvatarMarker } from '../AdvancedChart/AdvancedChart.types';
import { ensureAvatarDataUris, useAvatarDataUris } from './avatarDataUriStore';

/**
 * Resolves each marker's remote `avatarUrl` to a `data:` URI on the RN side so
 * the WebView never fetches a remote host directly. This keeps the chart
 * WebView CSP tight (`img-src 'self' data:` — no external avatar host needed)
 * and lets avatars load even when the WebView itself can't reach the CDN.
 *
 * Downloads and caching live in the session-wide `avatarDataUriStore`, which
 * this hook reads via `useSyncExternalStore`: a remounted TDP gets cached
 * avatars on its first render, and a download that outlives its screen still
 * lands for the next mount. Resolved images are returned once in an `avatars`
 * table keyed by URL (markers keep `avatarUrl` as the key), so hundreds of
 * markers from the same few traders don't each carry a copy of the data URI
 * over the bridge. While a URL is still resolving — or if it fails — it has no
 * table entry and the overlay shows the initials fallback.
 */

const isHttpUrl = (url: string | undefined): url is string =>
  typeof url === 'string' && /^https?:\/\//i.test(url);

/**
 * Distinct remote avatar URLs to download, newest trade first, capped at
 * `maxImages`. Markers are chronological and the chart opens on the newest
 * candles, so the cap keeps the faces drawn on first paint while older,
 * off-screen traders fall back to initials. `maxImages <= 0` downloads none.
 */
export const selectAvatarUrlsToResolve = (
  markers: readonly AvatarMarker[],
  maxImages: number,
): string[] => {
  const urls: string[] = [];
  if (maxImages <= 0) return urls;
  const seen = new Set<string>();
  for (let i = markers.length - 1; i >= 0; i--) {
    const url = markers[i].avatarUrl;
    if (!isHttpUrl(url) || seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
    if (urls.length >= maxImages) break;
  }
  return urls;
};

/** Markers (avatarUrl kept as a lookup key) + the url -> data URI table. */
export interface ResolvedAvatarMarkers {
  markers: AvatarMarker[];
  /** Only resolved entries; a missing key renders the initials fallback. */
  avatars: Record<string, string>;
}

export interface UseResolvedAvatarMarkersOptions {
  /**
   * Max distinct avatar images to resolve / send, newest trades first (device
   * policy). Defaults to no cap.
   */
  maxImages?: number;
  /**
   * Whether missing images may be downloaded (false offline / on slow
   * cellular). Images already in the session cache are still sent.
   */
  allowDownloads?: boolean;
}

export const useResolvedAvatarMarkers = (
  markers: AvatarMarker[],
  {
    maxImages = Number.POSITIVE_INFINITY,
    allowDownloads = true,
  }: UseResolvedAvatarMarkersOptions = {},
): ResolvedAvatarMarkers => {
  const remoteUrls = useMemo(
    () => selectAvatarUrlsToResolve(markers, maxImages),
    [markers, maxImages],
  );

  const cache = useAvatarDataUris();

  useEffect(() => {
    if (allowDownloads) ensureAvatarDataUris(remoteUrls);
  }, [remoteUrls, allowDownloads]);

  // Only URLs referenced by the current markers are sent to the WebView.
  const avatars = useMemo(() => {
    const table: Record<string, string> = {};
    for (const url of remoteUrls) {
      const dataUri = cache[url];
      if (dataUri) table[url] = dataUri;
    }
    return table;
  }, [remoteUrls, cache]);

  return useMemo(() => ({ markers, avatars }), [markers, avatars]);
};

export default useResolvedAvatarMarkers;
