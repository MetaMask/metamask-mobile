import type { HardwareTier } from '../../../../util/deviceCapability';
import type { NetworkTier } from '../../../../hooks/useNetworkTier';

/**
 * How much work the chart social markers may do on this device + connection
 * (see `app/util/deviceCapability/README.md`). The two tiers are read
 * separately and never folded into one flag; `null` (unknown) on either side
 * falls back to the product default, never to the constrained path.
 */
export interface SocialMarkersDevicePolicy {
  /** Whether new requests may be sent. Already-cached pages still render. */
  canFetch: boolean;
  /** Max `followed-by-me` pages the background pager loads. */
  maxPages: number;
  /** Whether new avatar images may be downloaded (cached ones still show). */
  canDownloadAvatars: boolean;
  /** Max distinct avatar images resolved per chart (newest trades first). */
  maxAvatarImages: number;
}

/** Server cap on `?page` (20 items/page → 500 positions). */
export const DEFAULT_MAX_PAGES = 25;
/** Default distinct avatar downloads per chart (newest trades first). */
export const DEFAULT_MAX_AVATAR_IMAGES = 100;
/** LOW hardware: fewer pages to map/group and fewer images to decode. */
export const LOW_HARDWARE_MAX_PAGES = 5;
export const LOW_HARDWARE_MAX_AVATAR_IMAGES = 30;

/**
 * Maps the hardware + network tiers to the markers' fetch policy.
 *
 * - `NONE` network: no requests (cached data still shows).
 * - `SLOW_CELLULAR`: page 1 only and no avatar downloads (initials unless
 * already cached) to save radio, on any hardware.
 * - `LOW` hardware: reduced page cap and avatar cap.
 * - `null` on either side / `WIFI` / `FAST_CELLULAR` on MID/HIGH: default.
 */
export const getSocialMarkersDevicePolicy = (
  hardwareTier: HardwareTier | null,
  networkTier: NetworkTier | null,
): SocialMarkersDevicePolicy => {
  const isLowHardware = hardwareTier === 'LOW';
  const isOffline = networkTier === 'NONE';
  const isSlowCellular = networkTier === 'SLOW_CELLULAR';
  let maxPages = isLowHardware ? LOW_HARDWARE_MAX_PAGES : DEFAULT_MAX_PAGES;
  if (isSlowCellular) maxPages = 1;

  return {
    canFetch: !isOffline,
    maxPages,
    canDownloadAvatars: !isOffline && !isSlowCellular,
    maxAvatarImages: isLowHardware
      ? LOW_HARDWARE_MAX_AVATAR_IMAGES
      : DEFAULT_MAX_AVATAR_IMAGES,
  };
};
