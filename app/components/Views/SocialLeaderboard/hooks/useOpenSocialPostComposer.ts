import React, { useCallback } from 'react';
import {
  IconAlert,
  IconAlertSeverity,
  IconSize,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import type { Position } from '@metamask/social-controllers';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import Routes from '../../../../constants/navigation/Routes';
import { selectInternalAccounts } from '../../../../selectors/accountsController';
import { selectSelectedAccountGroupInternalAccounts } from '../../../../selectors/multichainAccounts/accountTreeController';
import {
  SocialEvent,
  useTrackSocialActionBlocked,
  type SocialEventSource,
  type SocialPostTrigger,
} from '../analytics';
import { useMyProfile } from '../MyProfileView/hooks';
import { navigateToSocialOnboarding } from '../ProfileOnboarding/navigateToSocialOnboarding';
import { resolveSocialPostComposerWallet } from '../navigation/resolveSocialPostComposerWallet';
import type {
  SocialPostComposerBlankEntry,
  SocialPostComposerEntryPoint,
} from '../SocialPostComposerView/SocialPostComposerView.types';

/** Share context when a host screen opens the composer with a position. */
export interface OpenComposerPositionOptions {
  /** Pre-attach this position instead of opening the position picker. */
  position: Position;
  /** Where the share was started from. */
  entryPoint: SocialPostComposerEntryPoint;
  /** Button that opened the composer. Sent as `post_trigger`. */
  postTrigger?: SocialPostTrigger;
}

/** A blank composer opened from a post button. */
export interface OpenComposerBlankOptions {
  composerEntry: SocialPostComposerBlankEntry;
  /** Surface that opened the composer, sent as the `source` of its screen view. */
  analyticsSource?: SocialEventSource;
  /** Button that opened the composer. Sent as `post_trigger`. */
  postTrigger?: SocialPostTrigger;
}

export type OpenComposerOptions =
  | OpenComposerPositionOptions
  | OpenComposerBlankOptions;

export interface UseOpenSocialPostComposerResult {
  openComposer: (options?: OpenComposerOptions) => void;
}

/**
 * Opens the Social post composer scoped to the onboarding-linked wallet.
 * Does not change the globally selected account.
 */
export const useOpenSocialPostComposer =
  (): UseOpenSocialPostComposerResult => {
    const navigation = useNavigation<AppNavigationProp>();
    const onBlocked = useTrackSocialActionBlocked(
      SocialEvent.Screen.POST_COMPOSER,
    );
    const { profile } = useMyProfile();
    const internalAccounts = useSelector(selectInternalAccounts);
    const selectedGroupAccounts = useSelector(
      selectSelectedAccountGroupInternalAccounts,
    );

    // prettier-ignore
    const openComposer = useCallback((options?: OpenComposerOptions) => {
      const result = resolveSocialPostComposerWallet({
        linkedAccountId: profile?.linkedAccountId,
        linkedAccountAddress: profile?.linkedAccountAddress,
        internalAccounts: internalAccounts.map((account) => ({
          id: account.id,
          address: account.address,
          name: account.metadata.name,
        })),
        selectedGroupAccountIds: selectedGroupAccounts.map(
          (account) => account.id,
        ),
        selectedGroupAddresses: selectedGroupAccounts.map(
          (account) => account.address,
        ),
      });

      if (result.action === 'onboarding') {
        onBlocked?.({
          blocked_action: SocialEvent.OnboardingTrigger.POST_COMPOSER,
          blocked_reason: SocialEvent.BlockedReason.PROFILE_ONBOARDING,
          ...(options && 'composerEntry' in options
            ? { composer_entry: options.composerEntry }
            : {}),
        });
        navigateToSocialOnboarding(navigation.navigate, {
          trigger: SocialEvent.OnboardingTrigger.POST_COMPOSER,
        });
        return;
      }

      if (result.action === 'blocked') {
        toast({
          severity: ToastSeverity.Danger,
          title: strings('social_leaderboard.composer.linked_account_missing'),
          showCloseButton: false,
        });
        return;
      }

      if (result.showLinkedAccountToast) {
        toast({
          title: strings('social_leaderboard.composer.showing_linked_account', {
            account: result.accountLabel,
          }),
          startAccessory: React.createElement(IconAlert, {
            severity: IconAlertSeverity.Info,
            size: IconSize.Lg,
          }),
          showCloseButton: false,
        });
      }

      if (options) {
        navigation.navigate(Routes.SOCIAL.POST_COMPOSER, options);
        return;
      }
      navigation.navigate(Routes.SOCIAL.POST_COMPOSER);
    }, [
      internalAccounts,
      navigation,
      onBlocked,
      profile?.linkedAccountAddress,
      profile?.linkedAccountId,
      selectedGroupAccounts,
    ]);

    return { openComposer };
  };

export default useOpenSocialPostComposer;
