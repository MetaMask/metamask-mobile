import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import { strings } from '../../../../../locales/i18n';

/**
 * Announces a resume in progress and a resume failure to screen readers.
 *
 * Live regions miss users whose focus stays on the action that started the
 * resume. Announce both states so VoiceOver and TalkBack hear them
 * (WCAG 4.1.3 status messages, 3.3.1 error identification).
 *
 * @param isResuming - Whether a resume request is in flight.
 * @param resumeErrorMessage - Error text from the last failed resume, if any.
 */
export function useResumeAnnouncements(
  isResuming: boolean,
  resumeErrorMessage: string | null | undefined,
): void {
  useEffect(() => {
    if (!isResuming) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(
      strings('pro_hub.membership.resume_in_progress'),
    );
  }, [isResuming]);

  useEffect(() => {
    if (!resumeErrorMessage) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(resumeErrorMessage);
  }, [resumeErrorMessage]);
}
