import { strings } from '../../../../../locales/i18n';
import { CampaignOptInError } from '../../../../core/Engine/controllers/rewards-controller/services/rewards-data-service';

/**
 * Refusal codes the rewards API returns for a campaign opt-in, mapped to the
 * locale key of the message that explains them.
 */
const OPT_IN_ERROR_MESSAGE_KEYS: Record<string, string> = {
  SOCIAL_PROFILE_ALREADY_JOINED:
    'rewards.campaign_details.opt_in_error_social_profile_already_joined',
  SOCIAL_PROFILE_REQUIRED:
    'rewards.campaign_details.opt_in_error_social_profile_required',
  SOCIAL_PROFILE_AMBIGUOUS:
    'rewards.campaign_details.opt_in_error_social_profile_ambiguous',
  SOCIAL_PROFILE_UNAVAILABLE:
    'rewards.campaign_details.opt_in_error_social_profile_unavailable',
  SUBSCRIPTION_DELETED:
    'rewards.campaign_details.opt_in_error_subscription_deleted',
};

/**
 * Whether the refusal code has its own message. Only the codes listed above
 * qualify; an unknown or missing code does not.
 *
 * @param code - The refusal code from the API response body, if any.
 * @returns True when `code` has a specific message.
 */
export const hasCampaignOptInRefusalMessage = (code?: string): boolean =>
  code !== undefined &&
  Object.prototype.hasOwnProperty.call(OPT_IN_ERROR_MESSAGE_KEYS, code);

/**
 * Message to show when a campaign opt-in fails.
 *
 * A refusal whose code is known gets its own explanation. Anything else keeps
 * the error's own message, or the generic opt-in failure text when the thrown
 * value is not an error.
 *
 * @param error - The value thrown by the opt-in call.
 * @returns The text to show the user.
 */
export const getCampaignOptInErrorMessage = (error: unknown): string => {
  if (
    error instanceof CampaignOptInError &&
    hasCampaignOptInRefusalMessage(error.code)
  ) {
    return strings(OPT_IN_ERROR_MESSAGE_KEYS[error.code as string]);
  }
  return error instanceof Error
    ? error.message
    : strings('rewards.campaign_details.opt_in_error');
};
