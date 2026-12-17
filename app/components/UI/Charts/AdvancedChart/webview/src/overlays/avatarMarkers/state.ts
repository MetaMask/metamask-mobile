// Module-local state for the avatar marker overlay (ASSETS-4102). Confined to
// this folder: only the overlay reads or mutates it.

import type { AvatarMarker } from '../../messages/contract';

interface AvatarMarkerState {
  /** Full marker set from the last SET_AVATAR_MARKERS; null when cleared. */
  markers: AvatarMarker[] | null;
  /** `avatarUrl` -> resolved `data:` URI. */
  avatars: Record<string, string>;
}

const state: AvatarMarkerState = { markers: null, avatars: {} };

export function getAvatarMarkers(): AvatarMarker[] | null {
  return state.markers;
}

export function getAvatarImages(): Record<string, string> {
  return state.avatars;
}

export function setAvatarMarkerData(
  markers: AvatarMarker[] | null,
  avatars: Record<string, string> | null | undefined,
): void {
  state.markers = markers?.length ? markers : null;
  state.avatars = avatars ?? {};
}
