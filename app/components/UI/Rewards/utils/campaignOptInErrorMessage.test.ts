import {
  getCampaignOptInErrorMessage,
  hasCampaignOptInRefusalMessage,
} from './campaignOptInErrorMessage';
import { CampaignOptInError } from '../../../../core/Engine/controllers/rewards-controller/services/rewards-data-service';

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

describe('getCampaignOptInErrorMessage', () => {
  it.each([
    [
      'SOCIAL_PROFILE_ALREADY_JOINED',
      'rewards.campaign_details.opt_in_error_social_profile_already_joined',
    ],
    [
      'SOCIAL_PROFILE_REQUIRED',
      'rewards.campaign_details.opt_in_error_social_profile_required',
    ],
    [
      'SOCIAL_PROFILE_AMBIGUOUS',
      'rewards.campaign_details.opt_in_error_social_profile_ambiguous',
    ],
    [
      'SOCIAL_PROFILE_UNAVAILABLE',
      'rewards.campaign_details.opt_in_error_social_profile_unavailable',
    ],
    [
      'SUBSCRIPTION_DELETED',
      'rewards.campaign_details.opt_in_error_subscription_deleted',
    ],
  ])('returns the message for the %s refusal', (code, expectedKey) => {
    expect(
      getCampaignOptInErrorMessage(new CampaignOptInError(400, code)),
    ).toBe(expectedKey);
  });

  it('keeps the error message when the refusal code is not known', () => {
    const error = new CampaignOptInError(400, 'SOMETHING_NEW');

    expect(getCampaignOptInErrorMessage(error)).toBe(
      'Opt-in to campaign failed: 400',
    );
  });

  it('keeps the error message when the refusal has no code', () => {
    const error = new CampaignOptInError(500);

    expect(getCampaignOptInErrorMessage(error)).toBe(
      'Opt-in to campaign failed: 500',
    );
  });

  it('does not treat an inherited object key as a known code', () => {
    const error = new CampaignOptInError(400, 'constructor');

    expect(getCampaignOptInErrorMessage(error)).toBe(
      'Opt-in to campaign failed: 400',
    );
  });

  it('keeps the message of an error that is not a refusal', () => {
    expect(getCampaignOptInErrorMessage(new Error('Network error'))).toBe(
      'Network error',
    );
  });

  it('returns the generic opt-in failure text for a value that is not an error', () => {
    expect(getCampaignOptInErrorMessage('boom')).toBe(
      'rewards.campaign_details.opt_in_error',
    );
  });
});

describe('hasCampaignOptInRefusalMessage', () => {
  it('is true only for a code with its own message', () => {
    expect(hasCampaignOptInRefusalMessage('SOCIAL_PROFILE_REQUIRED')).toBe(
      true,
    );
    expect(hasCampaignOptInRefusalMessage('SOMETHING_NEW')).toBe(false);
    expect(hasCampaignOptInRefusalMessage(undefined)).toBe(false);
  });
});
