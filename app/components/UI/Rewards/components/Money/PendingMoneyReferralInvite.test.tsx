import React from 'react';
import { Provider } from 'react-redux';
import { act, render, waitFor } from '@testing-library/react-native';
import { earnRatesFixture } from '../../../../../../tests/component-view/presets/rewardsMoney';
import configureStore from '../../../../../util/test/configureStore';
import Routes from '../../../../../constants/navigation/Routes';
import {
  clearPendingReferralCode,
  setPendingReferralCode,
  setReferralLinkPending,
  type ReferralMeEntry,
} from '../../../../../reducers/rewardsMoney';
import type { ReferralMeDto } from '../../../../../core/Engine/controllers/rewards-money-controller/types';
// eslint-disable-next-line import-x/no-namespace
import * as SettingsSelectors from '../../../../../selectors/settings';
// eslint-disable-next-line import-x/no-namespace
import * as RewardsMoneyFlagSelectors from '../../../../../selectors/featureFlagController/rewardsMoneyController';
import { setPendingSocialPreviewTarget } from '../../../../Views/SocialLeaderboard/TraderPreviewSheet/pendingSocialPreviewTarget';
import PendingMoneyReferralInvite, {
  MONEY_REFERRAL_APP_INSTALLATION_TIMEOUT_MS,
  MONEY_REFERRAL_INVITE_LOAD_BUDGET_MS,
} from './PendingMoneyReferralInvite';

const PROFILE_ID = 'profile-1';

const mockNavigate = jest.fn();
const mockGetCurrentRoute = jest.fn();
const mockFetchReferralMe = jest.fn();
const mockDetectAppInstallation = jest.fn();

jest.mock(
  '../../../../../core/DeeplinkManager/util/deeplinks/deepLinkAnalytics',
  () => ({
    detectAppInstallation: () => mockDetectAppInstallation(),
  }),
);

jest.mock('../../../../../core/NavigationService', () => ({
  __esModule: true,
  default: {
    get navigation() {
      return { navigate: mockNavigate };
    },
    getCurrentRoute: () => mockGetCurrentRoute(),
  },
}));

jest.mock('../../hooks/useReferralMe', () => ({
  useReferralMe: () => ({
    profileId: undefined,
    fetchReferralMe: mockFetchReferralMe,
  }),
}));

const buildReferralMe = (
  overrides: Partial<ReferralMeDto> = {},
): ReferralMeDto => ({
  roles: [],
  ui_variant: 'NONE',
  user_type: 'REGULAR',
  status: 'ACTIVE',
  referral_code: null,
  referral_code_status: null,
  referred_by: null,
  earn_rates: earnRatesFixture(),
  localized_text: {} as ReferralMeDto['localized_text'],
  invite_hero: null,
  excluded_regions: [],
  ...overrides,
});

const arrangeGates = ({
  isBasicFunctionalityEnabled = true,
  isRewardsMoneyEnabled = true,
}: {
  isBasicFunctionalityEnabled?: boolean;
  isRewardsMoneyEnabled?: boolean;
} = {}) => {
  jest
    .spyOn(SettingsSelectors, 'selectBasicFunctionalityEnabled')
    .mockReturnValue(isBasicFunctionalityEnabled);
  jest
    .spyOn(RewardsMoneyFlagSelectors, 'selectRewardsMoneyControllerEnabled')
    .mockReturnValue(isRewardsMoneyEnabled);
};

const renderInvite = ({
  pendingReferralCode = 'KOL1',
  referralMe = buildReferralMe(),
  referralMeError = false,
  geoLocation = null,
  isReferralLinkPending = false,
}: {
  pendingReferralCode?: string | null;
  referralMe?: ReferralMeDto | null;
  referralMeError?: boolean;
  geoLocation?: string | null;
  isReferralLinkPending?: boolean;
} = {}) => {
  const referralMeEntries: Record<string, ReferralMeEntry> = referralMe
    ? {
        [PROFILE_ID]: {
          loading: false,
          error: referralMeError,
          data: referralMe,
        },
      }
    : {};
  const store = configureStore({
    rewardsMoney: {
      referralMe: referralMeEntries,
      pendingReferralCode,
      isReferralLinkPending,
    },
    ...(geoLocation
      ? {
          engine: {
            backgroundState: {
              GeolocationController: {
                location: geoLocation,
                status: 'complete' as const,
              },
            },
          },
        }
      : {}),
  });
  const view = render(
    <Provider store={store}>
      <PendingMoneyReferralInvite />
    </Provider>,
  );
  return { ...view, store };
};

describe('PendingMoneyReferralInvite', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    arrangeGates();
    mockGetCurrentRoute.mockReturnValue({ name: Routes.WALLET_VIEW });
    mockFetchReferralMe.mockResolvedValue({
      status: 'settled',
      profileId: PROFILE_ID,
    });
    mockDetectAppInstallation.mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does nothing when no deeplink left a code', () => {
    renderInvite({ pendingReferralCode: null });

    expect(mockFetchReferralMe).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens the invite sheet with the code for an eligible user', async () => {
    const { store } = renderInvite();

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL1', entryType: 'deeplink' },
      );
    });
    expect(mockFetchReferralMe).toHaveBeenCalledWith({ forceFresh: true });
    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
  });

  it('opens the invite as restored context in the first session after a Branch install', async () => {
    mockDetectAppInstallation.mockResolvedValue(false);

    renderInvite();

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL1', entryType: 'restored_context' },
      );
    });
  });

  it('waits for the referral link to be handled before reading', async () => {
    const { store } = renderInvite({ isReferralLinkPending: true });
    expect(mockFetchReferralMe).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();

    await act(async () => {
      store.dispatch(setReferralLinkPending(false));
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL1', entryType: 'deeplink' },
      );
    });
  });

  it('waits while the Social trader preview is open', async () => {
    setPendingSocialPreviewTarget({
      kind: 'trader',
      traderId: 'trader-1',
      stage: 'previewing',
    });
    renderInvite();
    expect(mockFetchReferralMe).not.toHaveBeenCalled();

    await act(async () => {
      setPendingSocialPreviewTarget(null);
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL1', entryType: 'deeplink' },
      );
    });
  });

  describe('load budget', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('opens the invite when the read outlasts the load budget', async () => {
      mockFetchReferralMe.mockReturnValue(new Promise(() => undefined));
      const { store } = renderInvite();

      await act(async () => {
        jest.advanceTimersByTime(MONEY_REFERRAL_INVITE_LOAD_BUDGET_MS);
      });

      expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL1', entryType: 'deeplink' },
      );
    });

    it('does not let a hung app-installation check consume the load budget', async () => {
      mockDetectAppInstallation.mockReturnValue(new Promise(() => undefined));
      const { store } = renderInvite();

      act(() => {
        jest.advanceTimersByTime(
          MONEY_REFERRAL_APP_INSTALLATION_TIMEOUT_MS - 1,
        );
      });
      expect(mockNavigate).not.toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(1);
      });

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL1', entryType: 'deeplink' },
      );
      expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
    });

    it('keeps the invite open when eligibility settles after the load budget', async () => {
      let settleRead: (value: unknown) => void = () => undefined;
      mockFetchReferralMe.mockReturnValue(
        new Promise((resolve) => {
          settleRead = resolve;
        }),
      );
      renderInvite();
      act(() => {
        jest.advanceTimersByTime(MONEY_REFERRAL_INVITE_LOAD_BUDGET_MS);
      });

      await act(async () => {
        settleRead({ status: 'settled', profileId: PROFILE_ID });
      });

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL1', entryType: 'deeplink' },
      );
    });

    it('keeps the code when the read settles within the load budget', async () => {
      const { store } = renderInvite();
      await act(async () => {
        await Promise.resolve();
      });

      act(() => {
        jest.advanceTimersByTime(MONEY_REFERRAL_INVITE_LOAD_BUDGET_MS);
      });

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
    });
  });

  it('drops the code without a read when basic functionality is off', () => {
    arrangeGates({ isBasicFunctionalityEnabled: false });

    const { store } = renderInvite();

    expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
    expect(mockFetchReferralMe).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('drops the code without a read when Rewards Money is disabled', () => {
    arrangeGates({ isRewardsMoneyEnabled: false });

    const { store } = renderInvite();

    expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
    expect(mockFetchReferralMe).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a KOL referrer',
      buildReferralMe({ roles: ['REFERRER'], user_type: 'KOL' }),
    ],
    ['a referee', buildReferralMe({ roles: ['REFEREE'] })],
  ])('drops the code when the user is %s', async (_label, referralMe) => {
    const { store } = renderInvite({ referralMe });

    await waitFor(() => {
      expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('keeps the code for a regular referrer, who can accept an invite', async () => {
    const { store } = renderInvite({
      referralMe: buildReferralMe({
        roles: ['REFERRER'],
        user_type: 'REGULAR',
      }),
    });

    await waitFor(() => {
      expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
    });
  });

  it('drops the code and does not navigate when a settled entry has error true and stale REFEREE data', async () => {
    const { store } = renderInvite({
      referralMe: buildReferralMe({ roles: ['REFEREE'] }),
      referralMeError: true,
    });

    await waitFor(() => {
      expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('drops the code when the device is in an excluded region', async () => {
    const { store } = renderInvite({
      referralMe: buildReferralMe({ excluded_regions: ['GB'] }),
      geoLocation: 'GB',
    });

    await waitFor(() => {
      expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens the invite when the read was discarded', async () => {
    mockFetchReferralMe.mockResolvedValue({
      status: 'discarded',
      profileId: PROFILE_ID,
    });

    const { store } = renderInvite();

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL1', entryType: 'deeplink' },
      );
    });
    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
  });

  it('opens the invite when the read failed', async () => {
    mockFetchReferralMe.mockRejectedValue(new Error('network'));

    const { store } = renderInvite();

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL1', entryType: 'deeplink' },
      );
    });
    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
  });

  it('opens the invite when the read settled without data', async () => {
    const { store } = renderInvite({ referralMe: null });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL1', entryType: 'deeplink' },
      );
    });
    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
  });

  it('does not open a second sheet when the invite is already showing', async () => {
    mockGetCurrentRoute.mockReturnValue({
      name: Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
    });

    const { store } = renderInvite();

    await waitFor(() => {
      expect(mockFetchReferralMe).toHaveBeenCalled();
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
  });

  it('offers a newer code that replaces the pending one', async () => {
    const { store } = renderInvite();
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      store.dispatch(setPendingReferralCode('KOL2'));
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenLastCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL2', entryType: 'deeplink' },
      );
    });
  });

  it('offers a newer code once the sheet showing the older one closes', async () => {
    mockGetCurrentRoute.mockReturnValue({
      name: Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
    });
    const { store } = renderInvite();
    await act(async () => {
      store.dispatch(setPendingReferralCode('KOL2'));
    });
    expect(mockNavigate).not.toHaveBeenCalled();

    mockGetCurrentRoute.mockReturnValue({ name: Routes.WALLET_VIEW });
    await act(async () => {
      store.dispatch(clearPendingReferralCode('KOL1'));
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        { referralCode: 'KOL2', entryType: 'deeplink' },
      );
    });
  });

  it('does not open the invite after unmount', async () => {
    jest.useFakeTimers();
    mockFetchReferralMe.mockReturnValue(new Promise(() => undefined));
    const { unmount } = renderInvite();

    unmount();
    await act(async () => {
      jest.advanceTimersByTime(MONEY_REFERRAL_INVITE_LOAD_BUDGET_MS);
    });

    expect(mockNavigate).not.toHaveBeenCalled();
    jest.useRealTimers();
  });
});
