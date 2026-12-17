import { strings } from '../../../../../locales/i18n';
import {
  SocialEvent,
  type SocialOnboardingTrigger,
} from '../analytics/socialEvents';

export interface ProfileGateSheetCopy {
  title: string;
  description: string;
}

const PREFIX = 'social_leaderboard.profile_gate_sheet';

/** `@` is part of the title wording, so a pasted handle must not repeat it. */
const toUsername = (targetUsername?: string): string | undefined => {
  const username = targetUsername?.trim().replace(/^@+/, '');
  return username === '' ? undefined : username;
};

/**
 * Title and description for the tapped action. Without the trader's handle the
 * wording stays generic instead of showing a blank or placeholder name.
 */
export const getProfileGateSheetCopy = (
  trigger: SocialOnboardingTrigger,
  targetUsername?: string,
): ProfileGateSheetCopy => {
  const username = toUsername(targetUsername);
  switch (trigger) {
    case SocialEvent.OnboardingTrigger.REACT:
      return {
        title: username
          ? strings(`${PREFIX}.react_title`, { username })
          : strings(`${PREFIX}.react_title_generic`),
        description: strings(`${PREFIX}.react_description`),
      };
    case SocialEvent.OnboardingTrigger.COPY_TRADE:
      return {
        title: username
          ? strings(`${PREFIX}.copy_trade_title`, { username })
          : strings(`${PREFIX}.copy_trade_title_generic`),
        description: strings(`${PREFIX}.copy_trade_description`),
      };
    case SocialEvent.OnboardingTrigger.FOLLOW:
      return {
        title: username
          ? strings(`${PREFIX}.follow_title`, { username })
          : strings(`${PREFIX}.follow_title_generic`),
        description: username
          ? strings(`${PREFIX}.follow_description`, { username })
          : strings(`${PREFIX}.follow_description_generic`),
      };
    default:
      return {
        title: strings(`${PREFIX}.generic_title`),
        description: strings(`${PREFIX}.generic_description`),
      };
  }
};
