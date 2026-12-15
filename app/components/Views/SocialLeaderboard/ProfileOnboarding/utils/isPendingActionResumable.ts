import type { PendingSocialPreviewTarget } from '../../TraderPreviewSheet/pendingSocialPreviewTarget';

interface PendingActionState {
  /** The link the user opened before joining Social, if any. */
  previewTarget: PendingSocialPreviewTarget | null;
  /** Whether a gated action is waiting to run once onboarding ends. */
  hasPendingEntry: boolean;
}

/**
 * Whether finishing onboarding will resume the action that sent the user
 * here: opening the trader link they came from, or running the gated action.
 * Mirrors the order of the exits in the onboarding ready step. Both paths
 * resume a trader link first, then a gated action.
 *
 * @param state - What is waiting to resume, and the onboarding path taken.
 * @returns `true` when finishing will resume the user's action.
 */
export const isPendingActionResumable = ({
  previewTarget,
  hasPendingEntry,
}: PendingActionState): boolean =>
  previewTarget?.stage === 'onboarding' || hasPendingEntry;
