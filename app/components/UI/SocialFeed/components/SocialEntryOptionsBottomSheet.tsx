import {
  ActionListItem,
  BottomSheetDialog,
  Box,
  IconName,
  toast,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Modal, Platform, Pressable } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { useSocialScope } from '#app/core/Social';
import { strings } from '../../../../../locales/i18n';
import { useSocialProfileId } from '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId';
import { useTheme } from '../../../../util/theme';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { SocialEvent } from '../../../Views/SocialLeaderboard/analytics/socialEvents';
import ShareButtonSpinner from '../../../Views/SocialLeaderboard/components/ShareButtonSpinner';
import { useSocialPostShare } from '../../../Views/SocialLeaderboard/hooks/useSocialPostShare';
import { useSocialBlockLists } from '../hooks/useSocialBlockLists';
import {
  type SocialModerationTarget,
  useSocialModerationActions,
} from '../hooks/useSocialModerationActions';
import { SocialEntryReportReason } from '../reportReasons';
import type { SocialV1FeedPost } from '../types';
import { isViewerSocialAuthor } from '../utils/isViewerSocialAuthor';
import SocialImpersonationSupport from './SocialImpersonationSupport';
import SocialReportReasonPicker from './SocialReportReasonPicker';
import { SocialEntryOptionsBottomSheetSelectorsIDs } from './SocialEntryOptionsBottomSheet.testIds';
import BottomSheetHeaderGlass from '../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

export { SocialEntryReportReason };

export interface SocialEntryOptionsTarget extends SocialModerationTarget {
  /** Feed data needed to share a published post or its underlying position. */
  post?: SocialV1FeedPost;
  /**
   * Set `false` to hide Share post and Copy link, e.g. on the single-post page
   * the link already leads to. Defaults to showing them.
   */
  allowShare?: boolean;
}

export interface SocialEntryOptionsBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  post?: SocialV1FeedPost;
  /** Whether Share post and Copy link are offered. Defaults to true. */
  allowShare?: boolean;
  /** Whether the post can be reported: only a post with a comment can. */
  canReport?: boolean;
  /** Whether the post author can be blocked. */
  canBlockUser?: boolean;
  onReport?: (reason: SocialEntryReportReason) => void;
  onHidePost?: () => void;
  onBlockUser?: () => void;
}

interface SocialEntryOptionsContextValue {
  open: (target: SocialEntryOptionsTarget) => void;
  isEntryHidden: (target: SocialEntryOptionsTarget) => boolean;
  /** Blocked by the block lists or by this session's Block user action. */
  isAuthorBlocked: (authorId: string) => boolean;
}

const SocialEntryOptionsContext =
  createContext<SocialEntryOptionsContextValue | null>(null);

/**
 * The post options sheet: share, report, hide the post, or block its author.
 */
const SocialEntryOptionsBottomSheetInner: React.FC<
  Omit<SocialEntryOptionsBottomSheetProps, 'isOpen'>
> = ({
  onClose,
  post,
  onReport,
  onHidePost,
  onBlockUser,
  allowShare = true,
  canReport = true,
  canBlockUser = true,
}) => {
  const glassHeadersEnabled = useSelector(selectGlassHeadersEnabled) === true;
  const networkTier = useNetworkTier();
  const isGlassHeader =
    glassHeadersEnabled &&
    getHardwareTier() !== 'LOW' &&
    networkTier !== 'NONE';
  const tw = useTailwind();
  const { colors } = useTheme();
  const { canShare, canCopyLink, share, copyLink, isSharing } =
    useSocialPostShare({ post, source: SocialEvent.Source.FEED_OVERFLOW_MENU });
  const [shareAction, setShareAction] = useState<'share' | 'copy'>('share');
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return (): void => {
      mounted.current = false;
    };
  }, []);
  const [step, setStep] = useState<'options' | 'reasons' | 'support'>(
    'options',
  );
  const [selectedReason, setSelectedReason] =
    useState<SocialEntryReportReason | null>(null);

  const handleShare = (): void => {
    setShareAction('share');
    // Stay open with the spinner until the native share sheet is requested.
    share(() => {
      if (mounted.current) {
        onClose();
      }
    });
  };
  const handleCopyLink = (): void => {
    setShareAction('copy');
    copyLink(() => {
      if (mounted.current) {
        onClose();
      }
      toast({
        title: strings('social_leaderboard.entry_options.link_copied'),
        showCloseButton: false,
      });
    });
  };

  const handleReport = useCallback(() => {
    setStep('reasons');
  }, []);

  const handleSubmitReport = useCallback(() => {
    if (!selectedReason) {
      return;
    }
    // Impersonation is handled by customer support, not the social API.
    if (selectedReason === SocialEntryReportReason.Impersonation) {
      setStep('support');
      return;
    }
    onReport?.(selectedReason);
    onClose();
  }, [onClose, onReport, selectedReason]);

  const handleHidePost = useCallback(() => {
    onHidePost?.();
    onClose();
  }, [onClose, onHidePost]);

  const handleBlockUser = useCallback(() => {
    onBlockUser?.();
    onClose();
  }, [onBlockUser, onClose]);

  const overlay = (
    <SafeAreaProvider>
      <GestureHandlerRootView style={tw.style('flex-1')}>
        <Box className="absolute inset-0">
          <Pressable
            style={tw.style('absolute inset-0', {
              backgroundColor: colors.overlay.default,
            })}
            onPress={onClose}
            accessibilityRole="button"
            testID={SocialEntryOptionsBottomSheetSelectorsIDs.BACKDROP}
          />
          <BottomSheetDialog
            onClose={onClose}
            testID={
              step === 'support'
                ? SocialEntryOptionsBottomSheetSelectorsIDs.IMPERSONATION_SUPPORT
                : step === 'reasons'
                  ? SocialEntryOptionsBottomSheetSelectorsIDs.REPORT_REASON_SHEET
                  : SocialEntryOptionsBottomSheetSelectorsIDs.SHEET
            }
          >
            <BottomSheetHeaderGlass
              isGlass={isGlassHeader}
              onClose={onClose}
              closeButtonProps={{
                testID:
                  step === 'reasons'
                    ? SocialEntryOptionsBottomSheetSelectorsIDs.REPORT_REASON_CLOSE_BUTTON
                    : SocialEntryOptionsBottomSheetSelectorsIDs.CLOSE_BUTTON,
              }}
            >
              {strings(
                step === 'support'
                  ? 'social_leaderboard.entry_options.impersonation_support_title'
                  : step === 'reasons'
                    ? 'social_leaderboard.entry_options.report_reason_title'
                    : 'social_leaderboard.entry_options.title',
              )}
            </BottomSheetHeaderGlass>
            {step === 'support' ? (
              <SocialImpersonationSupport onDismiss={onClose} />
            ) : step === 'reasons' ? (
              <SocialReportReasonPicker
                selectedReason={selectedReason}
                onSelectReason={setSelectedReason}
                onSubmit={handleSubmitReport}
              />
            ) : (
              <Box className="pb-4">
                {canShare && allowShare ? (
                  <>
                    <ActionListItem
                      iconName={IconName.Share}
                      label={strings(
                        'social_leaderboard.entry_options.share_post',
                      )}
                      onPress={handleShare}
                      isDisabled={isSharing}
                      endAccessory={
                        isSharing && shareAction === 'share' ? (
                          <ShareButtonSpinner />
                        ) : undefined
                      }
                      testID={
                        SocialEntryOptionsBottomSheetSelectorsIDs.SHARE_POST
                      }
                    />
                    {canCopyLink ? (
                      <ActionListItem
                        iconName={IconName.Link}
                        label={strings(
                          'social_leaderboard.entry_options.copy_link',
                        )}
                        onPress={handleCopyLink}
                        isDisabled={isSharing}
                        endAccessory={
                          isSharing && shareAction === 'copy' ? (
                            <ShareButtonSpinner />
                          ) : undefined
                        }
                        testID={
                          SocialEntryOptionsBottomSheetSelectorsIDs.COPY_LINK
                        }
                      />
                    ) : null}
                    <Box className="mx-4 my-2 border-b border-muted" />
                  </>
                ) : null}
                {canReport ? (
                  <ActionListItem
                    iconName={IconName.Flag}
                    label={strings('social_leaderboard.entry_options.report')}
                    onPress={handleReport}
                    testID={SocialEntryOptionsBottomSheetSelectorsIDs.REPORT}
                  />
                ) : null}
                <ActionListItem
                  iconName={IconName.EyeSlash}
                  label={strings('social_leaderboard.entry_options.hide_post')}
                  onPress={handleHidePost}
                  testID={SocialEntryOptionsBottomSheetSelectorsIDs.HIDE_POST}
                />
                {canBlockUser ? (
                  <ActionListItem
                    iconName={IconName.UserCircle}
                    label={strings(
                      'social_leaderboard.entry_options.block_user',
                    )}
                    onPress={handleBlockUser}
                    testID={
                      SocialEntryOptionsBottomSheetSelectorsIDs.BLOCK_USER
                    }
                  />
                ) : null}
              </Box>
            )}
          </BottomSheetDialog>
        </Box>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );

  // iOS PagerView page 0 (Trending) cannot present an RN Modal — even when
  // the Modal is hosted outside the pager. FullWindowOverlay opens a new
  // UIWindow instead (same as HardwareWalletProvider / design-system Toaster).
  // Nested Modals cannot present from that window, so iOS skips Modal.
  // Android FullWindowOverlay is a plain View and would break layout.
  if (Platform.OS === 'ios') {
    return <FullWindowOverlay>{overlay}</FullWindowOverlay>;
  }

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      presentationStyle="overFullScreen"
      onRequestClose={onClose}
    >
      {overlay}
    </Modal>
  );
};

const SocialEntryOptionsBottomSheet: React.FC<
  SocialEntryOptionsBottomSheetProps
> = ({ isOpen, ...innerProps }) => {
  if (!isOpen) {
    return null;
  }

  return <SocialEntryOptionsBottomSheetInner {...innerProps} />;
};

const withId = (ids: Set<string>, id: string) => new Set(ids).add(id);

const withoutId = (ids: Set<string>, id: string) => {
  const next = new Set(ids);
  next.delete(id);
  return next;
};

const SocialEntryOptionsHost: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const { hidePost, blockUser, report } = useSocialModerationActions();
  const { blockedProfileIds, blockedCommentIds } = useSocialBlockLists();
  const scope = useSocialScope();
  const [localScope, setLocalScope] = useState(scope);
  const { profileId, isLoading: isViewerProfileLoading } = useSocialProfileId();
  const [target, setTarget] = useState<SocialEntryOptionsTarget | null>(null);
  // Hidden at once on the viewer's action, before the block lists refetch.
  const [hiddenPostIds, setHiddenPostIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [blockedAuthorIds, setBlockedAuthorIds] = useState<Set<string>>(
    () => new Set(),
  );
  if (scope !== localScope) {
    setLocalScope(scope);
    setTarget(null);
    setHiddenPostIds(new Set());
    setBlockedAuthorIds(new Set());
  }
  // Bridge only the synchronous press → query notification gap. Once the
  // shared list takes over, an unblock on a stacked profile must be visible.
  useEffect(() => {
    if (blockedAuthorIds.size > 0) {
      const remaining = [...blockedAuthorIds].filter(
        (id) => !blockedProfileIds.has(id),
      );
      if (remaining.length !== blockedAuthorIds.size) {
        setBlockedAuthorIds(new Set(remaining));
      }
    }
  }, [blockedAuthorIds, blockedProfileIds]);
  const open = useCallback((nextTarget: SocialEntryOptionsTarget) => {
    setTarget(nextTarget);
  }, []);
  const onClose = useCallback(() => setTarget(null), []);
  const isEntryHidden = useCallback(
    (entry: SocialEntryOptionsTarget) =>
      hiddenPostIds.has(entry.postId) ||
      blockedAuthorIds.has(entry.authorId) ||
      blockedProfileIds.has(entry.authorId) ||
      (entry.commentId !== undefined && blockedCommentIds.has(entry.commentId)),
    [blockedAuthorIds, blockedCommentIds, blockedProfileIds, hiddenPostIds],
  );
  const isAuthorBlocked = useCallback(
    (authorId: string) =>
      blockedAuthorIds.has(authorId) || blockedProfileIds.has(authorId),
    [blockedAuthorIds, blockedProfileIds],
  );
  const hidePostLocally = useCallback(
    (postId: string) => ({
      apply: () => setHiddenPostIds((current) => withId(current, postId)),
      revert: () => setHiddenPostIds((current) => withoutId(current, postId)),
    }),
    [],
  );
  const handleHidePost = useCallback(() => {
    if (target) {
      hidePost(target, hidePostLocally(target.postId));
    }
  }, [hidePost, hidePostLocally, target]);
  const handleBlockUser = useCallback(() => {
    if (target) {
      blockUser(target, {
        apply: () =>
          setBlockedAuthorIds((current) => withId(current, target.authorId)),
        revert: () =>
          setBlockedAuthorIds((current) => withoutId(current, target.authorId)),
      });
    }
  }, [blockUser, target]);
  const handleReport = useCallback(
    (reason: SocialEntryReportReason) => {
      if (target) {
        report(target, reason, hidePostLocally(target.postId));
      }
    },
    [hidePostLocally, report, target],
  );
  const canModerateAuthor = Boolean(
    target &&
      !isViewerProfileLoading &&
      !isViewerSocialAuthor(target.authorId, profileId),
  );
  const value = useMemo(
    () => ({ open, isEntryHidden, isAuthorBlocked }),
    [isAuthorBlocked, isEntryHidden, open],
  );

  return (
    <SocialEntryOptionsContext.Provider value={value}>
      {children}
      <SocialEntryOptionsBottomSheet
        key={target?.postId}
        isOpen={target !== null}
        onClose={onClose}
        post={target?.post}
        allowShare={target?.allowShare}
        canReport={Boolean(target?.commentId) && canModerateAuthor}
        canBlockUser={canModerateAuthor}
        onHidePost={handleHidePost}
        onBlockUser={handleBlockUser}
        onReport={handleReport}
      />
    </SocialEntryOptionsContext.Provider>
  );
};

/**
 * Hosts the options sheet outside `PagerView`. On iOS this is a
 * FullWindowOverlay (PagerView page 0 cannot present RN Modal); on Android
 * it remains a Modal.
 *
 * Nested providers reuse the outermost one, so a feed embedded in a screen
 * that already hosts the sheet shares its hidden posts and blocked authors
 * instead of opening a second sheet.
 */
export const SocialEntryOptionsProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const outer = useContext(SocialEntryOptionsContext);
  if (outer) {
    return <>{children}</>;
  }
  return <SocialEntryOptionsHost>{children}</SocialEntryOptionsHost>;
};

/**
 * Opens the moderation sheet. When a {@link SocialEntryOptionsProvider} is
 * mounted, the Modal is hosted there; otherwise the caller must render
 * `sheet` so unit tests and standalone rows still work.
 */
export const useSocialEntryOptions = (
  target: SocialEntryOptionsTarget,
): {
  open: () => void;
  sheet: React.ReactNode;
  isHidden: boolean;
} => {
  const hosted = useContext(SocialEntryOptionsContext);
  const { hidePost, blockUser, report } = useSocialModerationActions();
  const { profileId, isLoading: isViewerProfileLoading } = useSocialProfileId();
  const scope = useSocialScope();
  const [localOpen, setLocalOpen] = useState(false);
  const [hiddenScope, setHiddenScope] = useState<typeof scope>();
  const openLocal = useCallback(() => setLocalOpen(true), []);
  const closeLocal = useCallback(() => setLocalOpen(false), []);
  const hideLocally = useMemo(
    () => ({
      apply: () => setHiddenScope(scope),
      revert: () => setHiddenScope(undefined),
    }),
    [scope],
  );

  if (hosted) {
    return {
      open: () => hosted.open(target),
      sheet: null,
      isHidden: hosted.isEntryHidden(target),
    };
  }

  const canModerateAuthor =
    !isViewerProfileLoading &&
    !isViewerSocialAuthor(target.authorId, profileId);

  return {
    open: openLocal,
    isHidden: hiddenScope === scope,
    sheet: (
      <SocialEntryOptionsBottomSheet
        isOpen={localOpen}
        onClose={closeLocal}
        post={target.post}
        allowShare={target.allowShare}
        canReport={Boolean(target.commentId) && canModerateAuthor}
        canBlockUser={canModerateAuthor}
        onHidePost={() => hidePost(target, hideLocally)}
        onBlockUser={() => blockUser(target, hideLocally)}
        onReport={(reason) => report(target, reason, hideLocally)}
      />
    ),
  };
};

/**
 * Whether a post is hidden for the viewer: by their own action this session,
 * or by their block lists. Reads them from the {@link SocialEntryOptionsProvider}
 * every feed is mounted under; without one nothing is hidden.
 */
export const useSocialEntryModeration = () => {
  const hosted = useContext(SocialEntryOptionsContext);
  return {
    isEntryHidden: hosted?.isEntryHidden ?? (() => false satisfies boolean),
    isAuthorBlocked: hosted?.isAuthorBlocked ?? (() => false satisfies boolean),
  };
};

export default SocialEntryOptionsBottomSheet;
