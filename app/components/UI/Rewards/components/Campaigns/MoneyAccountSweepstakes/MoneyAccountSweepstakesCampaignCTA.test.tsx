import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import MoneyAccountSweepstakesCampaignCTA from './MoneyAccountSweepstakesCampaignCTA';
import { CAMPAIGN_CTA_TEST_IDS } from '../CampaignOptInCta';
import {
  CampaignType,
  type CampaignDto,
} from '../../../../../../core/Engine/controllers/rewards-controller/types';
import { CampaignOptInError } from '../../../../../../core/Engine/controllers/rewards-controller/services/rewards-data-service';
import Routes from '../../../../../../constants/navigation/Routes';
import { ConfirmationLaunchSource } from '../../../../../Views/confirmations/components/confirm/confirm-component';
import { createMoneyAccountSweepstakesLocalizedText } from './testUtils';
import { selectSocialLeaderboardEnabled } from '../../../../../../selectors/featureFlagController/socialLeaderboard';
import { selectProfileControllerProfile } from '../../../../../../selectors/profileController';

const mockNavigate = jest.fn();
const mockOpenComposer = jest.fn();
const mockUseSelector = jest.fn();
let mockIsSocialV1Enabled = false;
let mockProfile: { profileId?: string } | undefined;

jest.mock('react-redux', () => ({
  useSelector: (selector: unknown) => mockUseSelector(selector),
}));

jest.mock(
  '../../../../../Views/SocialLeaderboard/hooks/useOpenSocialPostComposer',
  () => ({
    useOpenSocialPostComposer: () => ({ openComposer: mockOpenComposer }),
  }),
);
let mockFocusEffectCallback: (() => void) | null;
let mockIsGeoRestricted: boolean;
let mockIsGeoLoading: boolean;
let mockOptedInAny: boolean;
let mockIsParticipationLoading: boolean;
let mockBindingConflict: boolean;
let mockHasActionableAddMoneyOptions: boolean;
const mockEnsureOptedIn = jest.fn(
  async (): Promise<{
    success: boolean;
    reason?: 'binding-conflict' | 'refused';
    refusal?: { status: number; code?: string };
  }> => ({ success: true }),
);
const mockEnsureBound = jest.fn(
  async (): Promise<'bound' | 'conflict' | 'unavailable'> => 'bound',
);
const mockShowToast = jest.fn();
const mockEntriesClosed = jest.fn(() => ({ variant: 'icon' }));
let latestOptInSheetProps: {
  title?: string;
  onOptIn?: () => Promise<boolean>;
  onClose?: () => void;
} | null;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
  }),
  useFocusEffect: (callback: () => void) => {
    mockFocusEffectCallback = callback;
  },
}));

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({ style: (..._args: unknown[]) => ({}) }),
}));

jest.mock('../../../hooks/useCampaignGeoRestriction', () => ({
  __esModule: true,
  default: () => ({
    isGeoRestricted: mockIsGeoRestricted,
    isGeoLoading: mockIsGeoLoading,
  }),
}));

jest.mock('../../../hooks/useMoneyAccountSweepstakesParticipation', () => ({
  useMoneyAccountSweepstakesParticipation: () => ({
    optedInAny: mockOptedInAny,
    isLoading: mockIsParticipationLoading,
  }),
}));

jest.mock('../../../hooks/useMoneyAccountSweepstakesOptIn', () => ({
  useMoneyAccountSweepstakesOptIn: () => ({
    ensureOptedIn: mockEnsureOptedIn,
  }),
}));

jest.mock('../../../hooks/useMoneyAccountSweepstakesBinding', () => ({
  useMoneyAccountSweepstakesBinding: () => ({
    ensureBound: mockEnsureBound,
    bindingConflict: mockBindingConflict,
  }),
}));

jest.mock('../../../hooks/useHasActionableAddMoneyOptions', () => ({
  useHasActionableAddMoneyOptions: () => mockHasActionableAddMoneyOptions,
}));

jest.mock('../../../hooks/useRewardsToast', () => ({
  __esModule: true,
  default: () => ({
    showToast: mockShowToast,
    RewardsToastOptions: {
      entriesClosed: mockEntriesClosed,
    },
  }),
}));

jest.mock('../CampaignOptInSheet', () => {
  const ReactActual = jest.requireActual('react');
  const { View, Pressable } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: {
      title: string;
      onOptIn: () => Promise<boolean>;
      onClose: () => void;
    }) => {
      latestOptInSheetProps = props;
      return ReactActual.createElement(
        View,
        { testID: 'campaign-opt-in-sheet' },
        ReactActual.createElement(Pressable, {
          testID: 'campaign-opt-in-sheet-close',
          onPress: props.onClose,
        }),
      );
    },
  };
});

jest.mock('../../../../../../../locales/i18n', () => ({
  strings: (key: string) => {
    const map: Record<string, string> = {
      'rewards.campaign.opt_in_cta': 'Opt in',
      'rewards.campaign.geo_loading': 'Checking eligibility',
      'rewards.campaign.geo_locked_toast_title': 'Not available in your region',
      'rewards.campaign.geo_locked_toast_description':
        "This campaign isn't available where you are. Check back later for new campaigns.",
    };
    return map[key] ?? key;
  },
}));

const localizedText = createMoneyAccountSweepstakesLocalizedText();

function buildCampaign(overrides: Partial<CampaignDto> = {}): CampaignDto {
  return {
    id: 'mas-campaign-1',
    type: CampaignType.MONEY_ACCOUNT_SWEEPSTAKES,
    name: 'Money Account Sweepstakes',
    startDate: '2025-01-01T00:00:00.000Z',
    endDate: '2026-12-31T23:59:59.999Z',
    termsAndConditions: null,
    excludedRegions: [],
    details: null,
    featured: true,
    showUpcomingDate: false,
    ...overrides,
  };
}

describe('MoneyAccountSweepstakesCampaignCTA', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFocusEffectCallback = null;
    mockIsGeoRestricted = false;
    mockIsGeoLoading = false;
    mockOptedInAny = false;
    mockIsParticipationLoading = false;
    mockBindingConflict = false;
    mockHasActionableAddMoneyOptions = true;
    mockIsSocialV1Enabled = false;
    mockProfile = undefined;
    mockUseSelector.mockImplementation((selector: unknown) => {
      if (selector === selectSocialLeaderboardEnabled) {
        return mockIsSocialV1Enabled;
      }
      if (selector === selectProfileControllerProfile) {
        return mockProfile;
      }
      return undefined;
    });
    latestOptInSheetProps = null;
    mockEnsureOptedIn.mockResolvedValue({ success: true });
    mockEnsureBound.mockResolvedValue('bound');
  });

  it('renders nothing when series status is upcoming', () => {
    const { queryByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="upcoming"
        localizedText={localizedText}
      />,
    );

    expect(queryByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON)).toBeNull();
  });

  it('renders nothing when series status is previous', () => {
    const { queryByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="previous"
        localizedText={localizedText}
      />,
    );

    expect(queryByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON)).toBeNull();
  });

  it('checks the region after Join the Sweepstakes is pressed and blocks restricted users', () => {
    mockIsGeoRestricted = true;

    const { getByTestId, getByText } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    expect(getByText('Join the Sweepstakes')).toBeOnTheScreen();
    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));

    expect(mockEntriesClosed).toHaveBeenCalledWith(
      'Not available in your region',
      "This campaign isn't available where you are. Check back later for new campaigns.",
    );
    expect(mockShowToast).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('navigates to add money when already opted in and binding succeeds', async () => {
    mockOptedInAny = true;

    const { getByTestId, getByText } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    expect(getByText('Add funds')).toBeOnTheScreen();
    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));

    await waitFor(() => {
      expect(mockEnsureBound).toHaveBeenCalledTimes(1);
      // The Rewards launch source lands the funded user on Money home pushed
      // over this campaign, so back returns to Rewards.
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.ADD_MONEY_SHEET,
        params: { launchedFrom: ConfirmationLaunchSource.Rewards },
      });
    });
  });

  it('navigates immediately and toasts after returning when no Add Money options are actionable', async () => {
    mockOptedInAny = true;
    mockHasActionableAddMoneyOptions = false;

    const { getByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.ADD_MONEY_SHEET,
        params: { launchedFrom: ConfirmationLaunchSource.Rewards },
      });
    });
    expect(mockShowToast).not.toHaveBeenCalled();

    // Simulate returning to the campaign screen after dismissing Add Money.
    act(() => {
      mockFocusEffectCallback?.();
    });

    expect(mockEntriesClosed).toHaveBeenCalledWith(
      'No balance to deposit into Money Account',
      'Deposit crypto or mUSD in your wallet before transferring them to Money Account.',
    );
    expect(mockShowToast).toHaveBeenCalledTimes(1);
  });

  it('shows binding conflict toast instead of navigating when already opted in', async () => {
    mockOptedInAny = true;
    mockEnsureBound.mockResolvedValue('conflict');

    const { getByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));

    await waitFor(() => {
      expect(mockEntriesClosed).toHaveBeenCalledWith(
        'Money Account already linked',
        'Money Account already binds to another Rewards profile.',
      );
      expect(mockShowToast).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  it('blocks add money when bindingConflict is already known', async () => {
    mockOptedInAny = true;
    mockBindingConflict = true;

    const { getByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledTimes(1);
      expect(mockEnsureBound).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  it('opens the Social tab instead of the sheet when a profile is required and missing', () => {
    mockIsSocialV1Enabled = true;
    const { getByTestId, queryByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign({ socialProfileRequired: true })}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));

    expect(mockOpenComposer).toHaveBeenCalledTimes(1);
    expect(queryByTestId('campaign-opt-in-sheet')).toBeNull();
  });

  it('opens the opt-in sheet when Social V1 is on and the user already has a profile', () => {
    mockIsSocialV1Enabled = true;
    mockProfile = { profileId: 'profile-1' };
    const { getByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign({ socialProfileRequired: true })}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));

    expect(getByTestId('campaign-opt-in-sheet')).toBeOnTheScreen();
    expect(mockOpenComposer).not.toHaveBeenCalled();
  });

  it('opens the opt-in sheet when not yet opted in', () => {
    const { getByTestId, queryByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    expect(queryByTestId('campaign-opt-in-sheet')).toBeNull();

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));

    expect(getByTestId('campaign-opt-in-sheet')).toBeOnTheScreen();
    expect(latestOptInSheetProps?.title).toBe('Join the Sweepstakes');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('keeps the official rules link inside the opt-in sheet', () => {
    const { getByText, queryByText } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    expect(getByText('Join the Sweepstakes')).toBeOnTheScreen();
    expect(queryByText('View official rules')).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(latestOptInSheetProps).toBeNull();
  });

  it('returns to the campaign dashboard after a successful opt-in', async () => {
    const { getByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));
    expect(latestOptInSheetProps?.onOptIn).toBeDefined();

    await act(async () => {
      await latestOptInSheetProps?.onOptIn?.();
    });
    fireEvent.press(getByTestId('campaign-opt-in-sheet-close'));

    expect(mockEnsureOptedIn).toHaveBeenCalledTimes(1);
    expect(mockEnsureOptedIn).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows binding conflict toast and closes the sheet when opt-in hits conflict', async () => {
    mockEnsureOptedIn.mockResolvedValue({
      success: false,
      reason: 'binding-conflict',
    });

    const { getByTestId, queryByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));
    await act(async () => {
      await latestOptInSheetProps?.onOptIn?.();
    });

    await waitFor(() => {
      expect(queryByTestId('campaign-opt-in-sheet')).toBeNull();
    });
    expect(mockEntriesClosed).toHaveBeenCalledWith(
      'Money Account already linked',
      'Money Account already binds to another Rewards profile.',
    );
    expect(mockShowToast).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('rejects the sheet opt-in with the refusal so the sheet can explain it', async () => {
    mockEnsureOptedIn.mockResolvedValue({
      success: false,
      reason: 'refused',
      refusal: { status: 400, code: 'SOCIAL_PROFILE_ALREADY_JOINED' },
    });

    const { getByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));
    let error: unknown;
    await act(async () => {
      error = await latestOptInSheetProps?.onOptIn?.().catch((e: unknown) => e);
    });

    expect(error).toBeInstanceOf(CampaignOptInError);
    expect(error).toMatchObject({
      status: 400,
      code: 'SOCIAL_PROFILE_ALREADY_JOINED',
    });
  });

  it('returns false, so the sheet keeps the generic banner, when the refusal code is unknown', async () => {
    mockEnsureOptedIn.mockResolvedValue({
      success: false,
      reason: 'refused',
      refusal: { status: 400, code: 'SOMETHING_NEW' },
    });

    const { getByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));
    let optInResult: boolean | undefined;
    await act(async () => {
      optInResult = await latestOptInSheetProps?.onOptIn?.();
    });

    expect(optInResult).toBe(false);
  });

  it('returns false, so the sheet keeps the generic banner, when the refusal has no code', async () => {
    mockEnsureOptedIn.mockResolvedValue({
      success: false,
      reason: 'refused',
      refusal: { status: 400 },
    });

    const { getByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));
    let optInResult: boolean | undefined;
    await act(async () => {
      optInResult = await latestOptInSheetProps?.onOptIn?.();
    });

    expect(optInResult).toBe(false);
  });

  it('does not navigate when opt-in fails before sheet close', async () => {
    mockEnsureOptedIn.mockResolvedValue({ success: false });

    const { getByTestId } = render(
      <MoneyAccountSweepstakesCampaignCTA
        campaign={buildCampaign()}
        seriesStatus="active"
        localizedText={localizedText}
      />,
    );

    fireEvent.press(getByTestId(CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON));
    await act(async () => {
      await latestOptInSheetProps?.onOptIn?.();
    });
    fireEvent.press(getByTestId('campaign-opt-in-sheet-close'));

    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
