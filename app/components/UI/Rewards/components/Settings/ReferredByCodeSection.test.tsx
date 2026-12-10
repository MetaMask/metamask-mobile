import React from 'react';
import { ActivityIndicator } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import {
  createMockEventBuilder,
  createMockUseAnalyticsHook,
} from '../../../../../util/test/analyticsMock';
import { useAcceptMoneyReferralCode } from '../../hooks/useAcceptMoneyReferralCode';
import { useReferralMe } from '../../hooks/useReferralMe';
import { useValidateMoneyReferralCode } from '../../hooks/useValidateMoneyReferralCode';
import type { ReferralMeEntry } from '../../../../../reducers/rewardsMoney';
import {
  selectMoneyReferralAllowedForGeo,
  selectReferralMeEntry,
  selectSettingsReferralAvailable,
} from '../../../../../reducers/rewardsMoney/selectors';
import ReferredByCodeSection from './ReferredByCodeSection';
import { REFERRED_BY_CODE_SECTION_TEST_IDS } from './ReferredByCodeSection.testIds';
import { MONEY_REFERRAL_CODE_MAX_LENGTH } from '../../utils/moneyReferralCode';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: jest.fn(),
  }),
}));

jest.mock('../../../../../reducers/rewardsMoney/selectors', () => ({
  selectReferralMeEntry: jest.fn(),
  selectMoneyReferralAllowedForGeo: jest.fn(),
  selectSettingsReferralAvailable: jest.fn(() => true),
}));

jest.mock('react-redux', () => ({
  useSelector: (selector: (state: unknown) => unknown) => selector({}),
}));

jest.mock('../../../../hooks/useAnalytics/useAnalytics');

jest.mock('../../hooks/useReferralMe', () => ({
  useReferralMe: jest.fn(),
}));

jest.mock('../../hooks/useValidateMoneyReferralCode', () => ({
  MONEY_REFERRAL_CODE_MAX_LENGTH: 24,
  MONEY_REFERRAL_CODE_MIN_LENGTH: 3,
  useValidateMoneyReferralCode: jest.fn(),
}));

jest.mock('../../hooks/useAcceptMoneyReferralCode', () => ({
  useAcceptMoneyReferralCode: jest.fn(),
}));

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

const mockFetchReferralMe = jest.fn().mockResolvedValue({ status: 'settled' });
const mockSetReferralCode = jest.fn();
const mockAcceptReferralCode = jest.fn();
const mockClearError = jest.fn();
const mockTrackEvent = jest.fn();
const mockCreateEventBuilder = jest.fn(() => createMockEventBuilder());

const openEntry = {
  loading: false,
  error: false,
  data: {
    referred_by: null,
    localized_text: {
      settingsReferralTitle: 'Referral Code',
      settingsReferralLinkedDescription:
        'Earn rewards for both you and your friend.',
      settingsReferralNotLinkedDescription:
        'Have a referral code? Enter it below and you will be linked.',
      settingsReferralPlaceholder: 'Enter referral code',
      settingsReferralApply: 'Apply',
      inviteTermsLearnMore: 'Learn more',
      inviteTermsUrl: 'https://link.metamask.io/rewards/terms',
    },
  },
} as ReferralMeEntry;

const renderSection = (
  props: React.ComponentProps<typeof ReferredByCodeSection> = {},
) => render(<ReferredByCodeSection {...props} />);

describe('ReferredByCodeSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        trackEvent: mockTrackEvent,
        createEventBuilder: mockCreateEventBuilder,
      }),
    );
    jest.mocked(useReferralMe).mockReturnValue({
      profileId: 'profile-1',
      fetchReferralMe: mockFetchReferralMe,
    });
    jest.mocked(useValidateMoneyReferralCode).mockReturnValue({
      referralCode: '',
      setReferralCode: mockSetReferralCode,
      validateCode: jest.fn(),
      isValidating: false,
      isValid: false,
      isUnknownError: false,
    });
    mockAcceptReferralCode.mockResolvedValue({ accepted: true });
    jest.mocked(useAcceptMoneyReferralCode).mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: false,
      errorMessage: '',
      refusalReason: null,
      acceptBlockedUntil: null,
      clearError: mockClearError,
    });
    jest.mocked(selectReferralMeEntry).mockReturnValue(openEntry);
    jest.mocked(selectMoneyReferralAllowedForGeo).mockReturnValue(true);
    jest.mocked(selectSettingsReferralAvailable).mockReturnValue(true);
  });

  it('renders nothing while referral me has not been cached', () => {
    jest.mocked(useReferralMe).mockReturnValue({
      profileId: undefined,
      fetchReferralMe: mockFetchReferralMe,
    });
    jest.mocked(selectReferralMeEntry).mockReturnValue(undefined);

    const { queryByTestId } = renderSection();

    expect(queryByTestId('referred-by-code-section-loading')).toBeNull();
    expect(queryByTestId('referred-by-code-section')).toBeNull();
    expect(queryByTestId('referred-by-code-input')).toBeNull();
    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('renders nothing when referral me has no cached payload', () => {
    jest.mocked(selectReferralMeEntry).mockReturnValue({
      loading: false,
      error: true,
      data: null,
    });

    const { queryByTestId } = renderSection();

    expect(queryByTestId('referred-by-code-section')).toBeNull();
    expect(queryByTestId('referred-by-code-section-loading')).toBeNull();
    expect(queryByTestId('referred-by-code-input')).toBeNull();
    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('renders nothing when the money referral is unavailable', () => {
    jest.mocked(selectSettingsReferralAvailable).mockReturnValue(false);

    const { queryByTestId } = renderSection();

    expect(queryByTestId('referred-by-code-section')).toBeNull();
    expect(queryByTestId('referred-by-code-input')).toBeNull();
    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('uppercases the typed code and drops separators', () => {
    const { getByTestId, getByText } = renderSection();

    expect(getByText('Referral Code')).toBeOnTheScreen();
    expect(
      getByText(
        'Have a referral code? Enter it below and you will be linked.',
        { exact: false },
      ),
    ).toBeOnTheScreen();
    expect(getByText('Apply')).toBeOnTheScreen();

    fireEvent.changeText(getByTestId('referred-by-code-input'), 'ab-12cd');

    expect(mockClearError).toHaveBeenCalled();
    expect(mockSetReferralCode).toHaveBeenCalledWith('AB12CD');
  });

  it('caps the typed code at the Money code max length', () => {
    const { getByTestId } = renderSection();

    fireEvent.changeText(
      getByTestId('referred-by-code-input'),
      'a'.repeat(MONEY_REFERRAL_CODE_MAX_LENGTH + 6),
    );

    expect(mockSetReferralCode).toHaveBeenCalledWith(
      'A'.repeat(MONEY_REFERRAL_CODE_MAX_LENGTH),
    );
  });

  it('keeps Apply disabled before the code reaches the minimum length', () => {
    jest.mocked(useValidateMoneyReferralCode).mockReturnValue({
      referralCode: 'AB',
      setReferralCode: mockSetReferralCode,
      validateCode: jest.fn(),
      isValidating: false,
      isValid: false,
      isUnknownError: false,
    });

    const { getByTestId, queryByTestId } = renderSection();

    expect(getByTestId('referred-by-code-apply')).toBeDisabled();
    expect(queryByTestId('referred-by-code-error')).toBeNull();
  });

  it('shows the validating spinner and keeps Apply disabled while the code validates', () => {
    jest.mocked(useValidateMoneyReferralCode).mockReturnValue({
      referralCode: 'ABC123',
      setReferralCode: mockSetReferralCode,
      validateCode: jest.fn(),
      isValidating: true,
      isValid: false,
      isUnknownError: false,
    });

    const { getByTestId, queryByTestId, UNSAFE_queryAllByType } =
      renderSection();

    expect(UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(1);
    expect(getByTestId('referred-by-code-apply')).toBeDisabled();
    expect(queryByTestId('referred-by-code-error')).toBeNull();
  });

  it('enables Apply once the code validates', () => {
    jest.mocked(useValidateMoneyReferralCode).mockReturnValue({
      referralCode: 'ABC123',
      setReferralCode: mockSetReferralCode,
      validateCode: jest.fn(),
      isValidating: false,
      isValid: true,
      isUnknownError: false,
    });

    const { getByTestId, queryByTestId } = renderSection();

    expect(getByTestId('referred-by-code-apply')).toBeEnabled();
    expect(queryByTestId('referred-by-code-error')).toBeNull();
  });

  it('shows an invalid code the same way as the invite sheet', () => {
    jest.mocked(useValidateMoneyReferralCode).mockReturnValue({
      referralCode: 'ABC123',
      setReferralCode: mockSetReferralCode,
      validateCode: jest.fn(),
      isValidating: false,
      isValid: false,
      isUnknownError: false,
    });

    const { getByTestId } = renderSection();

    expect(getByTestId('referred-by-code-error')).toHaveTextContent(
      'rewards.error_messages.invalid_referral_code',
    );
    expect(getByTestId('referred-by-code-error')).toHaveProp(
      'accessibilityRole',
      'alert',
    );
    expect(getByTestId('referred-by-code-error')).toHaveProp(
      'accessibilityLiveRegion',
      'polite',
    );
    expect(getByTestId('referred-by-code-apply')).toBeDisabled();
  });

  it('shows an unknown validation failure', () => {
    jest.mocked(useValidateMoneyReferralCode).mockReturnValue({
      referralCode: 'ABC123',
      setReferralCode: mockSetReferralCode,
      validateCode: jest.fn(),
      isValidating: false,
      isValid: false,
      isUnknownError: true,
    });

    const { getByTestId } = renderSection();

    expect(getByTestId('referred-by-code-error')).toHaveTextContent(
      'rewards.error_messages.something_went_wrong',
    );
  });

  it('shows a geo block and disables apply', () => {
    jest.mocked(selectMoneyReferralAllowedForGeo).mockReturnValue(false);
    jest.mocked(useValidateMoneyReferralCode).mockReturnValue({
      referralCode: 'ABC123',
      setReferralCode: mockSetReferralCode,
      validateCode: jest.fn(),
      isValidating: false,
      isValid: true,
      isUnknownError: false,
    });

    const { getByTestId } = renderSection();

    expect(getByTestId('referred-by-code-error')).toHaveTextContent(
      'rewards.onboarding.not_supported_region_description',
    );
    expect(getByTestId('referred-by-code-apply')).toBeDisabled();
    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('shows the register refusal from the accept hook', () => {
    jest.mocked(useValidateMoneyReferralCode).mockReturnValue({
      referralCode: 'ABC123',
      setReferralCode: mockSetReferralCode,
      validateCode: jest.fn(),
      isValidating: false,
      isValid: true,
      isUnknownError: false,
    });
    jest.mocked(useAcceptMoneyReferralCode).mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: false,
      errorMessage: 'rewards.error_messages.referrer_cannot_be_referred',
      refusalReason: 'kol_cannot_register',
      acceptBlockedUntil: null,
      clearError: mockClearError,
    });

    const { getByTestId } = renderSection();

    expect(getByTestId('referred-by-code-error')).toHaveTextContent(
      'rewards.error_messages.referrer_cannot_be_referred',
    );
  });

  it('shows the terms link after the not-linked description', () => {
    const { getByTestId } = renderSection();

    expect(
      getByTestId(REFERRED_BY_CODE_SECTION_TEST_IDS.TERMS_LINK),
    ).toHaveTextContent('Learn more');
  });

  it('shows a dual-role user the stored code in a disabled field with no Apply button', () => {
    jest.mocked(selectReferralMeEntry).mockReturnValue({
      ...openEntry,
      data: {
        ...openEntry.data,
        roles: ['REFERRER', 'REFEREE'],
        user_type: 'REGULAR',
        referred_by: { referral_code: 'FRIEND1' },
      },
    } as unknown as ReferralMeEntry);

    const { getByDisplayValue, getByTestId, getByText, queryByTestId } =
      renderSection();

    expect(
      getByText('Earn rewards for both you and your friend.', { exact: false }),
    ).toBeOnTheScreen();
    expect(getByDisplayValue('FRIEND1')).toBeOnTheScreen();
    expect(getByTestId(REFERRED_BY_CODE_SECTION_TEST_IDS.INPUT)).toBeDisabled();
    expect(
      queryByTestId(REFERRED_BY_CODE_SECTION_TEST_IDS.APPLY),
    ).not.toBeOnTheScreen();
  });

  it('shows the terms link after the linked description too', () => {
    jest.mocked(selectReferralMeEntry).mockReturnValue({
      ...openEntry,
      data: {
        ...openEntry.data,
        referred_by: { referral_code: 'KOL1' },
      },
    } as ReferralMeEntry);

    const { getByTestId, getByText } = renderSection();

    expect(
      getByText('Earn rewards for both you and your friend.', { exact: false }),
    ).toBeOnTheScreen();
    expect(
      getByTestId(REFERRED_BY_CODE_SECTION_TEST_IDS.TERMS_LINK),
    ).toHaveTextContent('Learn more');
  });

  describe('analytics', () => {
    it('does not track viewed or declined when the offer is on screen', () => {
      renderSection();

      expect(mockTrackEvent).not.toHaveBeenCalled();
      expect(mockCreateEventBuilder).not.toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
      );
    });

    it('tracks accepted only after apply succeeds', async () => {
      jest.mocked(useValidateMoneyReferralCode).mockReturnValue({
        referralCode: 'ABC123',
        setReferralCode: mockSetReferralCode,
        validateCode: jest.fn(),
        isValidating: false,
        isValid: true,
        isUnknownError: false,
      });

      const { getByTestId } = renderSection();
      fireEvent.press(getByTestId('referred-by-code-apply'));

      await waitFor(() => expect(mockTrackEvent).toHaveBeenCalledTimes(1));
      const acceptedBuilder = mockCreateEventBuilder.mock.results[0]?.value;
      expect(acceptedBuilder.addProperties).toHaveBeenCalledWith({
        referral_code: 'ABC123',
        interaction_type: 'accepted',
      });
    });

    it('does not track a refused apply, and a later accept still tracks accepted', async () => {
      mockAcceptReferralCode
        .mockResolvedValueOnce({
          accepted: false,
          refusalReason: 'invalid_code',
        })
        .mockResolvedValueOnce({ accepted: true });
      jest.mocked(useValidateMoneyReferralCode).mockReturnValue({
        referralCode: 'ABC123',
        setReferralCode: mockSetReferralCode,
        validateCode: jest.fn(),
        isValidating: false,
        isValid: true,
        isUnknownError: false,
      });

      const { getByTestId } = renderSection();
      fireEvent.press(getByTestId('referred-by-code-apply'));

      await act(async () => {
        await mockAcceptReferralCode.mock.results[0]?.value;
      });
      expect(mockTrackEvent).not.toHaveBeenCalled();

      fireEvent.press(getByTestId('referred-by-code-apply'));

      await waitFor(() => expect(mockTrackEvent).toHaveBeenCalledTimes(1));
      const acceptedBuilder = mockCreateEventBuilder.mock.results[0]?.value;
      expect(acceptedBuilder.addProperties).toHaveBeenCalledWith({
        referral_code: 'ABC123',
        interaction_type: 'accepted',
      });
    });
  });
});
