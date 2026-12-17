import { renderHook, act } from '@testing-library/react-hooks';
import { useDispatch, useSelector } from 'react-redux';
import { useOptInToCampaign } from './useOptInToCampaign';
import Engine from '../../../../core/Engine';
import { selectRewardsSubscriptionId } from '../../../../selectors/rewards';
import { selectProfileControllerProfile } from '../../../../selectors/profileController';
import { setCampaignParticipantStatus } from '../../../../reducers/rewards';
import { getCampaignOptInErrorMessage } from '../utils/campaignOptInErrorMessage';

jest.mock('react-redux', () => ({
  useDispatch: jest.fn(),
  useSelector: jest.fn(),
}));

jest.mock('../../../../core/Engine', () => ({
  controllerMessenger: { call: jest.fn() },
}));

jest.mock('../../../../selectors/rewards', () => ({
  selectRewardsSubscriptionId: jest.fn(),
}));

jest.mock('../../../../selectors/profileController', () => ({
  selectProfileControllerProfile: jest.fn(),
}));

jest.mock('../../../../reducers/rewards', () => ({
  setCampaignParticipantStatus: jest.fn((payload) => ({
    type: 'rewards/setCampaignParticipantStatus',
    payload,
  })),
}));

jest.mock('../utils/campaignOptInErrorMessage', () => ({
  getCampaignOptInErrorMessage: jest.fn((error: unknown) =>
    error instanceof Error ? error.message : 'generic opt-in error',
  ),
}));

const mockGetCampaignOptInErrorMessage =
  getCampaignOptInErrorMessage as jest.MockedFunction<
    typeof getCampaignOptInErrorMessage
  >;

const mockCall = Engine.controllerMessenger.call as jest.MockedFunction<
  typeof Engine.controllerMessenger.call
>;
const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;
const mockUseDispatch = useDispatch as jest.MockedFunction<typeof useDispatch>;
const mockSetCampaignParticipantStatus =
  setCampaignParticipantStatus as unknown as jest.MockedFunction<
    typeof setCampaignParticipantStatus
  >;

const SUB_ID = 'sub-123';
const CAMPAIGN_ID = 'camp-456';
const STATUS = { optedIn: true, participantCount: 42 };

function setupSelectors(subscriptionId: string | null, username?: string) {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectRewardsSubscriptionId) return subscriptionId;
    if (selector === selectProfileControllerProfile) {
      return username ? { profileId: 'profile-1', username } : undefined;
    }
    return undefined;
  });
}

describe('useOptInToCampaign', () => {
  const mockDispatch = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseDispatch.mockReturnValue(mockDispatch);
  });

  it('returns null when subscriptionId is missing', async () => {
    setupSelectors(null);
    const { result } = renderHook(() => useOptInToCampaign());
    let returnValue;
    await act(async () => {
      returnValue = await result.current.optInToCampaign(CAMPAIGN_ID);
    });
    expect(returnValue).toBeNull();
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('calls the controller and returns status on success', async () => {
    setupSelectors(SUB_ID);
    mockCall.mockResolvedValueOnce(STATUS as never);

    const { result } = renderHook(() => useOptInToCampaign());
    let returnValue;
    await act(async () => {
      returnValue = await result.current.optInToCampaign(CAMPAIGN_ID);
    });

    expect(mockCall).toHaveBeenCalledWith(
      'RewardsController:optInToCampaign',
      CAMPAIGN_ID,
      SUB_ID,
    );
    expect(mockDispatch).toHaveBeenCalledWith(
      setCampaignParticipantStatus({
        subscriptionId: SUB_ID,
        campaignId: CAMPAIGN_ID,
        status: STATUS,
      }),
    );
    expect(mockSetCampaignParticipantStatus).toHaveBeenCalledWith({
      subscriptionId: SUB_ID,
      campaignId: CAMPAIGN_ID,
      status: STATUS,
    });
    expect(returnValue).toEqual(STATUS);
  });

  it('sends the profile username only when the profile has one', async () => {
    setupSelectors(SUB_ID, ' ada ');
    mockCall.mockResolvedValueOnce(STATUS as never);

    const { result } = renderHook(() => useOptInToCampaign());
    await act(async () => {
      await result.current.optInToCampaign(CAMPAIGN_ID);
    });

    expect(mockCall).toHaveBeenCalledWith(
      'RewardsController:optInToCampaign',
      CAMPAIGN_ID,
      SUB_ID,
      'ada',
    );
  });

  it('omits a blank profile username', async () => {
    setupSelectors(SUB_ID, '   ');
    mockCall.mockResolvedValueOnce(STATUS as never);

    const { result } = renderHook(() => useOptInToCampaign());
    await act(async () => {
      await result.current.optInToCampaign(CAMPAIGN_ID);
    });

    expect(mockCall).toHaveBeenCalledWith(
      'RewardsController:optInToCampaign',
      CAMPAIGN_ID,
      SUB_ID,
    );
    expect(result.current.isOptingIn).toBe(false);
    expect(result.current.optInError).toBeUndefined();
  });

  it('sets optInError and rethrows on failure', async () => {
    setupSelectors(SUB_ID);
    mockCall.mockRejectedValueOnce(new Error('Network error') as never);

    const { result } = renderHook(() => useOptInToCampaign());
    await act(async () => {
      await expect(result.current.optInToCampaign(CAMPAIGN_ID)).rejects.toThrow(
        'Network error',
      );
    });

    expect(result.current.optInError).toBe('Network error');
    expect(result.current.isOptingIn).toBe(false);
  });

  it('sets optInError to the message for the thrown error and rethrows it', async () => {
    setupSelectors(SUB_ID);
    const error = new Error('Opt-in to campaign failed: 400');
    mockGetCampaignOptInErrorMessage.mockReturnValueOnce(
      'This social profile has already joined this campaign.',
    );
    mockCall.mockRejectedValueOnce(error);

    const { result } = renderHook(() => useOptInToCampaign());
    await act(async () => {
      await expect(result.current.optInToCampaign(CAMPAIGN_ID)).rejects.toBe(
        error,
      );
    });

    expect(mockGetCampaignOptInErrorMessage).toHaveBeenCalledWith(error);
    expect(result.current.optInError).toBe(
      'This social profile has already joined this campaign.',
    );
  });

  it('clears optInError when clearOptInError is called', async () => {
    setupSelectors(SUB_ID);
    mockCall.mockRejectedValueOnce(new Error('err') as never);

    const { result } = renderHook(() => useOptInToCampaign());
    await act(async () => {
      await expect(
        result.current.optInToCampaign(CAMPAIGN_ID),
      ).rejects.toThrow();
    });
    expect(result.current.optInError).toBeDefined();

    act(() => result.current.clearOptInError());
    expect(result.current.optInError).toBeUndefined();
  });
});
