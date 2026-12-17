import Routes from '../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import {
  hasAcceptedSocialTerms,
  recordSocialTermsAcceptanceForExistingProfile,
} from '../terms/socialTermsAcceptance';
import ReactQueryService from '../../../../core/ReactQueryService';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import {
  ensureSocialSession,
  getSocialScope,
  isSocialReady,
  traderProfileOptions,
} from '#app/core/Social';
import { setPendingSocialPreviewTarget } from './pendingSocialPreviewTarget';
import { buildSharedPositionPreviewQuery } from './useSharedPositionPreview';

/**
 * Starts loading what the sheet shows before it opens. The sheet sizes itself
 * from its first layout, so content that is already there avoids a jump.
 */
const prefetchPreview = async (
  link: SocialTraderPreviewLink,
): Promise<void> => {
  const scope = isSocialReady()
    ? getSocialScope()
    : await ensureSocialSession();
  if (!isSocialReady() || getSocialScope() !== scope) {
    return;
  }
  const { queryClient } = ReactQueryService;
  const profile = queryClient.prefetchQuery(
    traderProfileOptions(link.traderId, scope),
  );
  if (link.kind === 'position') {
    await Promise.all([
      profile,
      queryClient.prefetchQuery(
        buildSharedPositionPreviewQuery(link.positionId, link.traderId),
      ),
    ]);
    return;
  }
  await profile;
};

export type SocialTraderPreviewLink =
  | { kind: 'trader'; traderId: string }
  | { kind: 'position'; traderId: string; positionId: string };

/**
 * Entry gate for Social profile and position links. A user who has not joined
 * Social (terms not accepted on this device) lands on Home with a preview of
 * the trader, and the link is kept so onboarding can open it afterwards.
 *
 * @param navigation - Root navigation.
 * @param link - The profile or position the link points to.
 * @returns `true` when the preview opened and the caller must stop, `false`
 * when the user has joined and the caller opens the link as usual.
 */
export const openSocialTraderPreviewIfNotJoined = (
  navigation: Pick<AppNavigationProp, 'navigate'>,
  link: SocialTraderPreviewLink,
): boolean => {
  recordSocialTermsAcceptanceForExistingProfile();
  if (hasAcceptedSocialTerms()) {
    return false;
  }
  setPendingSocialPreviewTarget({ ...link, stage: 'previewing' });
  prefetchPreview(link).catch(() =>
    DevLogger.log('[openSocialTraderPreview] Prefetch failed'),
  );
  navigation.navigate(Routes.WALLET.HOME);
  navigation.navigate(Routes.SOCIAL.TRADER_PREVIEW_SHEET, {
    traderId: link.traderId,
    ...(link.kind === 'position' ? { positionId: link.positionId } : {}),
  });
  return true;
};
