/**
 * Remembers which post's reaction menu should reopen after the user is sent to
 * Social onboarding from it.
 *
 * Mounted rows register how to open their own menu. Resuming calls the current
 * row's opener, never a callback from the tap, because that row may have been
 * unmounted or re-rendered while onboarding was on screen.
 */
type ReactionOpener = () => void;

let pendingPostId: string | null = null;
const openers = new Map<string, ReactionOpener>();

export const setPendingReactionResume = (postId: string): void => {
  pendingPostId = postId;
};

export const clearPendingReactionResume = (): void => {
  pendingPostId = null;
};

/**
 * Registers the opener for a mounted row. Returns the cleanup that removes it,
 * but only if it is still the registered opener.
 */
export const registerReactionOpener = (
  postId: string,
  open: ReactionOpener,
): (() => void) => {
  openers.set(postId, open);
  return () => {
    if (openers.get(postId) === open) {
      openers.delete(postId);
    }
  };
};

/**
 * Opens the pending menu when its row is mounted. Clears the pending entry only
 * when it runs. Returns `false` and keeps the entry when no row is mounted.
 */
export const resumePendingReaction = (): boolean => {
  const postId = pendingPostId;
  if (postId === null) {
    return false;
  }
  const open = openers.get(postId);
  if (!open) {
    return false;
  }
  pendingPostId = null;
  open();
  return true;
};

/**
 * Returns `true` and clears the pending entry when it belongs to `postId`.
 * Returns `false` and leaves the entry alone otherwise.
 */
export const takePendingReactionResume = (postId: string): boolean => {
  if (pendingPostId !== postId) {
    return false;
  }
  pendingPostId = null;
  return true;
};
