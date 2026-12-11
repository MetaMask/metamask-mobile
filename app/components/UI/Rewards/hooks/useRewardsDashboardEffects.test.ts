/**
 * The effects both Rewards dashboards run. The dashboard view tests cover the
 * screens; this pins the shared behaviour on its own, so a regression shows
 * here before it shows on either screen.
 */
import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { useRewardsDashboardEffects } from './useRewardsDashboardEffects';
import Routes from '../../../../constants/navigation/Routes';
import { strings } from '../../../../../locales/i18n';
import { SCREEN_TRANSITION_FALLBACK_MS } from '../../../hooks/useScreenTransitionComplete';
import { selectHideCurrentAccountNotOptedInBannerArray } from '../../../../reducers/rewards/selectors';
import { selectSelectedAccountGroup } from '../../../../selectors/multichainAccounts/accountTreeController';
import { selectInternalAccountsByGroupId } from '../../../../selectors/multichainAccounts/accounts';
import { isHardwareAccount } from '../../../../util/address';
import { useRewardOptinSummary } from './useRewardOptinSummary';
import { useBulkLinkState } from './useBulkLinkState';
import { resetNotSupportedSheetSession } from '../utils/notSupportedSheetSession';
import { useRewardsCampaignOutcomeToasts } from './useRewardsCampaignOutcomeToasts';

const mockNavigate = jest.fn();
type TransitionListener = (event: { data?: { closing?: boolean } }) => void;
const mockTransitionEndListeners = new Set<TransitionListener>();

function emitOpeningTransition() {
  mockTransitionEndListeners.forEach((listener) => {
    listener({ data: { closing: false } });
  });
}

// Runs every focus effect on each render, so a `rerender` is a later focus.
jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual('react');
  return {
    useNavigation: () => ({
      navigate: mockNavigate,
      isFocused: () => true,
      addListener: (event: string, listener: TransitionListener) => {
        if (event === 'transitionEnd') {
          mockTransitionEndListeners.add(listener);
          return () => {
            mockTransitionEndListeners.delete(listener);
          };
        }
        return jest.fn();
      },
    }),
    useFocusEffect: (effect: () => void | (() => void)) => {
      ReactActual.useEffect(() => effect());
    },
  };
});

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));

jest.mock('./useRewardsCampaignOutcomeToasts', () => ({
  useRewardsCampaignOutcomeToasts: jest.fn(),
}));
jest.mock('./useReferralDetails', () => ({ useReferralDetails: jest.fn() }));
jest.mock('./useRewardOptinSummary', () => ({
  useRewardOptinSummary: jest.fn(),
}));
jest.mock('./useBulkLinkState', () => ({ useBulkLinkState: jest.fn() }));
jest.mock('./useMoneyAccountSweepstakesOptIn', () => ({
  useResumePendingMasSeriesOptIn: jest.fn(),
}));
jest.mock('../../../../reducers/rewards/selectors', () => ({
  selectHideCurrentAccountNotOptedInBannerArray: jest.fn(),
}));
jest.mock(
  '../../../../selectors/multichainAccounts/accountTreeController',
  () => ({ selectSelectedAccountGroup: jest.fn() }),
);
jest.mock('../../../../selectors/multichainAccounts/accounts', () => ({
  selectInternalAccountsByGroupId: jest.fn(),
}));
jest.mock('../../../../util/address', () => ({ isHardwareAccount: jest.fn() }));

const mockRefresh = jest.fn(async () => undefined);
const mockResumeBulkLink = jest.fn();

interface SelectorState {
  group?: { id: string } | null;
  hidden?: { accountGroupId: string; hide: boolean }[];
  accounts?: { address: string }[];
}

function setSelectors({
  group = { id: 'group-default' },
  hidden = [],
  accounts = [],
}: SelectorState = {}) {
  (useSelector as jest.Mock).mockImplementation((selector: unknown) => {
    if (selector === selectHideCurrentAccountNotOptedInBannerArray) {
      return hidden;
    }
    if (selector === selectSelectedAccountGroup) {
      return group;
    }
    if (selector === selectInternalAccountsByGroupId) {
      return () => accounts;
    }
    return undefined;
  });
}

function setOptInSummary(partiallySupported: boolean | undefined) {
  jest.mocked(useRewardOptinSummary).mockReturnValue({
    currentAccountGroupPartiallySupported: partiallySupported,
    refresh: mockRefresh,
  } as unknown as ReturnType<typeof useRewardOptinSummary>);
}

function setBulkLink(overrides: {
  wasInterrupted: boolean;
  isRunning: boolean;
}) {
  jest.mocked(useBulkLinkState).mockReturnValue({
    ...overrides,
    resumeBulkLink: mockResumeBulkLink,
  } as unknown as ReturnType<typeof useBulkLinkState>);
}

describe('useRewardsDashboardEffects', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTransitionEndListeners.clear();
    resetNotSupportedSheetSession();
    setSelectors();
    setOptInSummary(undefined);
    setBulkLink({ wasInterrupted: false, isRunning: false });
    jest.mocked(isHardwareAccount).mockReturnValue(false);
  });

  describe('campaign outcome toasts', () => {
    it('mounts the outcome toasts once on the dashboard', () => {
      renderHook(() => useRewardsDashboardEffects());

      expect(useRewardsCampaignOutcomeToasts).toHaveBeenCalledTimes(1);
    });
  });

  describe('interrupted bulk link', () => {
    it('resumes an interrupted bulk link on focus', () => {
      setBulkLink({ wasInterrupted: true, isRunning: false });

      renderHook(() => useRewardsDashboardEffects());

      expect(mockResumeBulkLink).toHaveBeenCalledTimes(1);
    });

    it('leaves a bulk link that is already running alone', () => {
      setBulkLink({ wasInterrupted: true, isRunning: true });

      renderHook(() => useRewardsDashboardEffects());

      expect(mockResumeBulkLink).not.toHaveBeenCalled();
    });
  });

  describe('opt-in summary refresh', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('skips the refresh on the first focus, when the summary has just fetched', () => {
      renderHook(() => useRewardsDashboardEffects());

      act(() => {
        jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
        emitOpeningTransition();
      });

      expect(mockRefresh).not.toHaveBeenCalled();
    });

    it('refreshes after the next focus transition ends', () => {
      const { rerender } = renderHook(() => useRewardsDashboardEffects());

      rerender(undefined);
      expect(mockRefresh).not.toHaveBeenCalled();

      act(() => {
        emitOpeningTransition();
      });

      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });

    it('refreshes after the fallback when the next focus stays visible', () => {
      const { rerender } = renderHook(() => useRewardsDashboardEffects());

      rerender(undefined);

      act(() => {
        jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
      });

      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });

    it('does not refresh when the next focus blurs before it settles', () => {
      const { rerender, unmount } = renderHook(() =>
        useRewardsDashboardEffects(),
      );

      rerender(undefined);
      unmount();

      act(() => {
        emitOpeningTransition();
        jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
      });

      expect(mockRefresh).not.toHaveBeenCalled();
    });
  });

  describe('account-not-supported sheet', () => {
    it('shows the general sheet once per account group', () => {
      setSelectors({ group: { id: 'group-once' } });
      setOptInSummary(false);

      const { rerender } = renderHook(() => useRewardsDashboardEffects());

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_INFO_SHEET_MODAL,
        {
          title: strings(
            'rewards.dashboard_modal_info.account_not_supported.title',
          ),
          description: strings(
            'rewards.dashboard_modal_info.account_not_supported.description_general',
          ),
        },
      );

      rerender(undefined);

      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });

    it('uses the hardware description when the group holds a hardware account', () => {
      setSelectors({
        group: { id: 'group-hardware' },
        accounts: [{ address: '0xhardware' }],
      });
      setOptInSummary(false);
      jest.mocked(isHardwareAccount).mockReturnValue(true);

      renderHook(() => useRewardsDashboardEffects());

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_INFO_SHEET_MODAL,
        expect.objectContaining({
          description: strings(
            'rewards.dashboard_modal_info.account_not_supported.description_hardware',
          ),
        }),
      );
    });

    it('stays off while the opt-in state is still unknown', () => {
      setSelectors({ group: { id: 'group-unknown' } });
      setOptInSummary(undefined);

      renderHook(() => useRewardsDashboardEffects());

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('stays off when the group has hidden the banner', () => {
      setSelectors({
        group: { id: 'group-hidden' },
        hidden: [{ accountGroupId: 'group-hidden', hide: true }],
      });
      setOptInSummary(false);

      renderHook(() => useRewardsDashboardEffects());

      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });
});
