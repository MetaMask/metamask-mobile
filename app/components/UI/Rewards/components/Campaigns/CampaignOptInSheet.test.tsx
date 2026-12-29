import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import CampaignOptInSheet from './CampaignOptInSheet';
import {
  type CampaignDto,
  CampaignType,
} from '../../../../../core/Engine/controllers/rewards-controller/types';
import { CampaignOptInError } from '../../../../../core/Engine/controllers/rewards-controller/services/rewards-data-service';
import { strings } from '../../../../../../locales/i18n';
import { useOptInToCampaign } from '../../hooks/useOptInToCampaign';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import {
  createMockUseAnalyticsHook,
  createMockEventBuilder,
} from '../../../../../util/test/analyticsMock';
import { MetaMetricsEvents } from '../../../../../core/Analytics';

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    ...actual,
    BottomSheet: ({
      children,
      testID,
    }: {
      children?: React.ReactNode;
      testID?: string;
    }) => ReactActual.createElement(View, { testID }, children),
  };
});

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => {
    const tw = (..._args: unknown[]) => ({});
    tw.style = jest.fn(() => ({}));
    return tw;
  },
}));

jest.mock('../ContentfulRichText/ContentfulRichText', () => {
  const ReactActual = jest.requireActual('react');
  const { View, Text: RNText } = jest.requireActual('react-native');
  return {
    __esModule: true,
    isDocument: (val: unknown) =>
      val !== null &&
      typeof val === 'object' &&
      'nodeType' in (val as Record<string, unknown>) &&
      (val as Record<string, unknown>).nodeType === 'document',
    default: ({ testID }: { testID?: string }) =>
      ReactActual.createElement(
        View,
        { testID },
        ReactActual.createElement(RNText, null, 'Rich text content'),
      ),
  };
});

jest.mock('../../hooks/useOptInToCampaign');
const mockUseOptInToCampaign = useOptInToCampaign as jest.MockedFunction<
  typeof useOptInToCampaign
>;

jest.mock('../../../../hooks/useAnalytics/useAnalytics');

const mockTrackEvent = jest.fn();
const mockCreateEventBuilder = jest.fn(() => createMockEventBuilder());

const mockShowToast = jest.fn();
const mockRewardsToastOptionsSuccess = jest.fn((title: string) => ({ title }));
jest.mock('../../hooks/useRewardsToast', () => ({
  __esModule: true,
  default: () => ({
    showToast: mockShowToast,
    RewardsToastOptions: {
      success: mockRewardsToastOptionsSuccess,
      error: jest.fn(),
    },
  }),
}));

jest.mock('../RewardsErrorBanner', () => {
  const ReactActual = jest.requireActual('react');
  const { View, Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      title,
      description,
      testID,
    }: {
      title: string;
      description: string;
      testID?: string;
    }) =>
      ReactActual.createElement(
        View,
        { testID: testID ?? 'error-banner' },
        ReactActual.createElement(Text, null, title),
        ReactActual.createElement(Text, null, description),
      ),
  };
});

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => {
    const translations: Record<string, string> = {
      'rewards.campaign.opt_in_sheet_title': 'Join Campaign',
      'rewards.campaign_details.opt_in_error': 'Failed to join campaign',
      'rewards.campaign.opt_in_cta': 'Join',
    };
    return translations[key] || key;
  },
}));

const createTestCampaign = (
  overrides: Partial<CampaignDto> = {},
): CampaignDto => ({
  id: 'campaign-1',
  type: CampaignType.ONDO_HOLDING,
  name: 'Test Campaign',
  startDate: '2027-01-01T00:00:00.000Z',
  endDate: '2027-12-31T23:59:59.999Z',
  termsAndConditions: null,
  excludedRegions: [],
  details: null,
  featured: true,
  showUpcomingDate: false,
  ...overrides,
});

const mockOptInToCampaign = jest.fn();

describe('CampaignOptInSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTrackEvent.mockClear();
    mockCreateEventBuilder
      .mockClear()
      .mockReturnValue(createMockEventBuilder());
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        trackEvent: mockTrackEvent,
        createEventBuilder: mockCreateEventBuilder,
      }),
    );
    mockShowToast.mockClear();
    mockRewardsToastOptionsSuccess.mockClear();
    mockUseOptInToCampaign.mockReturnValue({
      optInToCampaign: mockOptInToCampaign,
      isOptingIn: false,
      optInError: undefined,
      clearOptInError: jest.fn(),
    });
  });

  it('renders the sheet title', () => {
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    expect(getByTestId('campaign-opt-in-sheet-title')).toHaveTextContent(
      'Join Campaign',
    );
  });

  it('renders the description when termsAndConditions is a Contentful document', () => {
    const { getByTestId } = render(
      <CampaignOptInSheet
        campaign={createTestCampaign({
          termsAndConditions: { nodeType: 'document', content: [] },
        })}
      />,
    );
    expect(getByTestId('campaign-opt-in-sheet-description')).toBeDefined();
  });

  it('does not render the description when termsAndConditions is null', () => {
    const { queryByTestId } = render(
      <CampaignOptInSheet
        campaign={createTestCampaign({ termsAndConditions: null })}
      />,
    );
    expect(queryByTestId('campaign-opt-in-sheet-description')).toBeNull();
  });

  it('renders the CTA button', () => {
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    expect(getByTestId('campaign-opt-in-cta')).toBeDefined();
  });

  it('calls optInToCampaign with the campaign id when CTA is pressed', () => {
    mockOptInToCampaign.mockResolvedValue({ optedIn: true });
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    fireEvent.press(getByTestId('campaign-opt-in-cta'));
    expect(mockOptInToCampaign).toHaveBeenCalledWith('campaign-1');
  });

  it('calls onClose after successful opt-in', async () => {
    const onClose = jest.fn();
    mockOptInToCampaign.mockResolvedValue({ optedIn: true });
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} onClose={onClose} />,
    );
    fireEvent.press(getByTestId('campaign-opt-in-cta'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('tracks REWARDS_CAMPAIGN_OPT_IN_COMPLETED event with campaign_id after successful opt-in', async () => {
    mockOptInToCampaign.mockResolvedValue({ optedIn: true });
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    fireEvent.press(getByTestId('campaign-opt-in-cta'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.REWARDS_CAMPAIGN_OPT_IN_COMPLETED,
    );
    const builderInstance = mockCreateEventBuilder.mock.results[0].value;
    expect(builderInstance.addProperties).toHaveBeenCalledWith({
      campaign_id: 'campaign-1',
    });
  });

  it('tracks REWARDS_CAMPAIGN_OPT_IN_FAILED when opt-in returns optedIn false', async () => {
    mockOptInToCampaign.mockResolvedValue({ optedIn: false });
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    fireEvent.press(getByTestId('campaign-opt-in-cta'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.REWARDS_CAMPAIGN_OPT_IN_FAILED,
    );
    const builderInstance = mockCreateEventBuilder.mock.results[0].value;
    expect(builderInstance.addProperties).toHaveBeenCalledWith({
      campaign_id: 'campaign-1',
      failure_reason: 'not_opted_in',
    });
  });

  it('tracks REWARDS_CAMPAIGN_OPT_IN_FAILED when opt-in throws', async () => {
    mockOptInToCampaign.mockRejectedValue(new Error('API error'));
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    fireEvent.press(getByTestId('campaign-opt-in-cta'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.REWARDS_CAMPAIGN_OPT_IN_FAILED,
    );
    const builderInstance = mockCreateEventBuilder.mock.results[0].value;
    expect(builderInstance.addProperties).toHaveBeenCalledWith({
      campaign_id: 'campaign-1',
      failure_reason: 'API error',
    });
  });

  it('shows success toast after successful opt-in', async () => {
    mockOptInToCampaign.mockResolvedValue({ optedIn: true });
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    fireEvent.press(getByTestId('campaign-opt-in-cta'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockShowToast).toHaveBeenCalledTimes(1);
    expect(mockRewardsToastOptionsSuccess).toHaveBeenCalledWith(
      'rewards.campaign.opt_in_success_toast',
    );
  });

  it('does not show toast when opt-in throws', async () => {
    mockOptInToCampaign.mockRejectedValue(new Error('API error'));
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    fireEvent.press(getByTestId('campaign-opt-in-cta'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('does not show toast or close when optedIn is false', async () => {
    const onClose = jest.fn();
    mockOptInToCampaign.mockResolvedValue({ optedIn: false });
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} onClose={onClose} />,
    );
    fireEvent.press(getByTestId('campaign-opt-in-cta'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not call onClose when opt-in throws', async () => {
    const onClose = jest.fn();
    mockOptInToCampaign.mockRejectedValue(new Error('API error'));
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} onClose={onClose} />,
    );
    fireEvent.press(getByTestId('campaign-opt-in-cta'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('renders the close button', () => {
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    expect(getByTestId('campaign-opt-in-sheet-close')).toBeDefined();
  });

  it('calls onClose when close button is pressed', () => {
    const onClose = jest.fn();
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} onClose={onClose} />,
    );
    fireEvent.press(getByTestId('campaign-opt-in-sheet-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows error banner when optInError is set', () => {
    mockUseOptInToCampaign.mockReturnValue({
      optInToCampaign: mockOptInToCampaign,
      isOptingIn: false,
      optInError: 'Something went wrong',
      clearOptInError: jest.fn(),
    });
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    expect(getByTestId('campaign-opt-in-error-banner')).toBeDefined();
  });

  it('does not show error banner when there is no error', () => {
    const { queryByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    expect(queryByTestId('campaign-opt-in-error-banner')).toBeNull();
  });

  it('shows loading state on the CTA while opting in', () => {
    mockUseOptInToCampaign.mockReturnValue({
      optInToCampaign: mockOptInToCampaign,
      isOptingIn: true,
      optInError: undefined,
      clearOptInError: jest.fn(),
    });
    const { getByTestId } = render(
      <CampaignOptInSheet campaign={createTestCampaign()} />,
    );
    // Button still renders while loading
    expect(getByTestId('campaign-opt-in-cta')).toBeDefined();
  });

  it('shows error banner when custom onOptIn returns false', async () => {
    const onOptIn = jest.fn().mockResolvedValue(false);
    const onClose = jest.fn();
    const { getByTestId, findByTestId } = render(
      <CampaignOptInSheet
        campaign={createTestCampaign()}
        onOptIn={onOptIn}
        onClose={onClose}
      />,
    );

    fireEvent.press(getByTestId('campaign-opt-in-cta'));

    expect(await findByTestId('campaign-opt-in-error-banner')).toBeDefined();
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.REWARDS_CAMPAIGN_OPT_IN_FAILED,
    );
    const builderInstance = mockCreateEventBuilder.mock.results[0].value;
    expect(builderInstance.addProperties).toHaveBeenCalledWith({
      campaign_id: 'campaign-1',
      failure_reason: 'opt_in_rejected',
    });
  });

  it('shows error banner when custom onOptIn throws', async () => {
    const onOptIn = jest.fn().mockRejectedValue(new Error('Network down'));
    const onClose = jest.fn();
    const { getByTestId, findByTestId } = render(
      <CampaignOptInSheet
        campaign={createTestCampaign()}
        onOptIn={onOptIn}
        onClose={onClose}
      />,
    );

    fireEvent.press(getByTestId('campaign-opt-in-cta'));

    expect(await findByTestId('campaign-opt-in-error-banner')).toBeDefined();
    expect(onClose).not.toHaveBeenCalled();
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.REWARDS_CAMPAIGN_OPT_IN_FAILED,
    );
    const builderInstance = mockCreateEventBuilder.mock.results[0].value;
    expect(builderInstance.addProperties).toHaveBeenCalledWith({
      campaign_id: 'campaign-1',
      failure_reason: 'Network down',
    });
  });

  it('explains the refusal when custom onOptIn throws a coded opt-in error', async () => {
    const onOptIn = jest
      .fn()
      .mockRejectedValue(
        new CampaignOptInError(400, 'SOCIAL_PROFILE_ALREADY_JOINED'),
      );
    const { getByTestId, findByText } = render(
      <CampaignOptInSheet
        campaign={createTestCampaign()}
        onOptIn={onOptIn}
        onClose={jest.fn()}
      />,
    );

    fireEvent.press(getByTestId('campaign-opt-in-cta'));

    expect(
      await findByText(
        strings(
          'rewards.campaign_details.opt_in_error_social_profile_already_joined',
        ),
      ),
    ).toBeOnTheScreen();
  });

  it('closes and toasts when custom onOptIn succeeds', async () => {
    const onOptIn = jest.fn().mockResolvedValue(true);
    const onClose = jest.fn();
    const { getByTestId, queryByTestId } = render(
      <CampaignOptInSheet
        campaign={createTestCampaign()}
        onOptIn={onOptIn}
        onClose={onClose}
      />,
    );

    fireEvent.press(getByTestId('campaign-opt-in-cta'));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(queryByTestId('campaign-opt-in-error-banner')).toBeNull();
    expect(mockShowToast).toHaveBeenCalledTimes(1);
  });
});
