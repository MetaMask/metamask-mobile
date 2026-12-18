import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import {
  type BlockOptions,
  changeSocialBlock,
  getSocialScope,
  useSocialReady,
  useSocialScope,
} from '#app/core/Social';
import { strings } from '../../../../../locales/i18n';
import { useSocialProfileId } from '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId';
import { useRequireSocialProfileOnboarding } from '../../../Views/SocialLeaderboard/hooks/useRequireSocialProfileOnboarding';
import {
  SocialEvent,
  useTrackSocialActionBlocked,
} from '../../../Views/SocialLeaderboard/analytics';
import type { SocialGate } from '../../../Views/SocialLeaderboard/analytics/socialEvents';
import { SocialEntryReportReason } from '../reportReasons';
import { isViewerSocialAuthor } from '../utils/isViewerSocialAuthor';

/** Block and report need a Social profile. */
const MODERATION_GATE: SocialGate = {
  trigger: SocialEvent.OnboardingTrigger.MODERATION,
};

/** The post an action is about. */
export interface SocialModerationTarget {
  postId: string;
  authorId: string;
  authorHandle: string;
  /** The post's comment, when it has one. Reporting needs it. */
  commentId?: string;
}

/** Hides the post at once, and shows it again if the request fails. */
export interface SocialModerationOptimisticUpdate {
  apply: () => void;
  revert: () => void;
}

export interface SocialModerationActions {
  /** Hides the post. Without a comment the hide lasts for the session only. */
  hidePost: (
    target: SocialModerationTarget,
    update: SocialModerationOptimisticUpdate,
  ) => void;
  /** Blocks the post's author. */
  blockUser: (
    target: SocialModerationTarget,
    update: SocialModerationOptimisticUpdate,
  ) => void;
  /** Reports the post's comment and hides it. A post without one can't be reported. */
  report: (
    target: SocialModerationTarget,
    reason: string,
    update: SocialModerationOptimisticUpdate,
  ) => void;
}

/**
 * The moderation actions behind the post options sheet. Each one asks for
 * social profile onboarding first, hides the post at once with a toast, and
 * submits the block in the background. Self-targeting block and
 * report actions are ignored before their optimistic updates. On failure the
 * post comes back with an error toast.
 */
export const useSocialModerationActions = (): SocialModerationActions => {
  const onBlocked = useTrackSocialActionBlocked(
    SocialEvent.Screen.POST_OPTIONS_SHEET,
  );
  const { ensureSocialProfileOnboarding } = useRequireSocialProfileOnboarding({
    onBlocked,
  });
  const { profileId, isLoading: isViewerProfileLoading } = useSocialProfileId();
  const client = useQueryClient();
  const scope = useSocialScope();
  const ready = useSocialReady();

  const run = useCallback(
    (
      update: SocialModerationOptimisticUpdate,
      confirmation: string,
      block?: BlockOptions,
    ) => {
      if (
        !ensureSocialProfileOnboarding(MODERATION_GATE) ||
        !ready ||
        scope !== getSocialScope()
      ) {
        return;
      }
      update.apply();
      toast({ title: confirmation, showCloseButton: false });
      if (!block) {
        return;
      }
      changeSocialBlock(client, { block }, scope).then(
        (applied) => {
          if (!applied && scope === getSocialScope()) {
            update.revert();
          }
        },
        () => {
          if (scope !== getSocialScope()) {
            return;
          }
          update.revert();
          toast({
            severity: ToastSeverity.Danger,
            title: strings('social_leaderboard.entry_options.action_failed'),
            showCloseButton: false,
          });
        },
      );
    },
    [client, ensureSocialProfileOnboarding, ready, scope],
  );

  const hidePost = useCallback<SocialModerationActions['hidePost']>(
    (target, update) => {
      const { commentId } = target;
      run(
        update,
        strings('social_leaderboard.entry_options.post_hidden_confirmation'),
        commentId ? { commentId } : undefined,
      );
    },
    [run],
  );

  const blockUser = useCallback<SocialModerationActions['blockUser']>(
    (target, update) => {
      if (
        isViewerProfileLoading ||
        isViewerSocialAuthor(target.authorId, profileId)
      ) {
        return;
      }

      run(
        update,
        strings('social_leaderboard.entry_options.user_blocked_confirmation', {
          username: target.authorHandle,
        }),
        { profileId: target.authorId },
      );
    },
    [isViewerProfileLoading, profileId, run],
  );

  const report = useCallback<SocialModerationActions['report']>(
    (target, reason, update) => {
      const { commentId } = target;
      if (
        !commentId ||
        reason === SocialEntryReportReason.Impersonation ||
        isViewerProfileLoading ||
        isViewerSocialAuthor(target.authorId, profileId)
      ) {
        return;
      }
      run(
        update,
        strings('social_leaderboard.entry_options.report_confirmation'),
        { commentId, reason },
      );
    },
    [isViewerProfileLoading, profileId, run],
  );

  return { hidePost, blockUser, report };
};
