import type { HardwareTier } from '../../../../util/deviceCapability';
import type { NetworkTier } from '../../../../hooks/useNetworkTier';
import {
  DEFAULT_MAX_AVATAR_IMAGES,
  DEFAULT_MAX_PAGES,
  getSocialMarkersDevicePolicy,
  LOW_HARDWARE_MAX_AVATAR_IMAGES,
  LOW_HARDWARE_MAX_PAGES,
  type SocialMarkersDevicePolicy,
} from './socialMarkersDevicePolicy';

const DEFAULT_POLICY: SocialMarkersDevicePolicy = {
  canFetch: true,
  maxPages: DEFAULT_MAX_PAGES,
  canDownloadAvatars: true,
  maxAvatarImages: DEFAULT_MAX_AVATAR_IMAGES,
};

describe('getSocialMarkersDevicePolicy', () => {
  it.each<[HardwareTier | null, NetworkTier | null]>([
    [null, null],
    ['HIGH', 'WIFI'],
    ['MID', 'FAST_CELLULAR'],
    ['HIGH', null],
    [null, 'WIFI'],
  ])('uses the product default for %s hardware / %s network', (hw, net) => {
    expect(getSocialMarkersDevicePolicy(hw, net)).toEqual(DEFAULT_POLICY);
  });

  it('never treats null network as offline on LOW hardware', () => {
    expect(getSocialMarkersDevicePolicy('LOW', null)).toEqual({
      canFetch: true,
      maxPages: LOW_HARDWARE_MAX_PAGES,
      canDownloadAvatars: true,
      maxAvatarImages: LOW_HARDWARE_MAX_AVATAR_IMAGES,
    });
  });

  it.each<HardwareTier | null>(['LOW', 'MID', 'HIGH', null])(
    'blocks new requests and downloads when offline (%s hardware)',
    (hw) => {
      const policy = getSocialMarkersDevicePolicy(hw, 'NONE');
      expect(policy.canFetch).toBe(false);
      expect(policy.canDownloadAvatars).toBe(false);
    },
  );

  it.each<HardwareTier | null>(['LOW', 'MID', 'HIGH', null])(
    'loads page 1 only and skips avatar downloads on slow cellular (%s hardware)',
    (hw) => {
      expect(getSocialMarkersDevicePolicy(hw, 'SLOW_CELLULAR')).toMatchObject({
        canFetch: true,
        maxPages: 1,
        canDownloadAvatars: false,
      });
    },
  );

  it('reduces the page and avatar caps on LOW hardware with a fast link', () => {
    expect(getSocialMarkersDevicePolicy('LOW', 'WIFI')).toEqual({
      canFetch: true,
      maxPages: LOW_HARDWARE_MAX_PAGES,
      canDownloadAvatars: true,
      maxAvatarImages: LOW_HARDWARE_MAX_AVATAR_IMAGES,
    });
  });
});
