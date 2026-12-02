import { createSelector } from 'reselect';
import { selectRemoteFeatureFlags } from '..';

/**
 * Whether the moderation decision screens and the appeal form are available:
 * the `aiSocialPostAppealEnabled` remote flag, version-gated.
 *
 * TEMP (build only): forced to `true` for a test build. Do not merge.
 */
export const selectSocialPostAppealEnabled = createSelector(
  selectRemoteFeatureFlags,
  () => true,
);
