import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { strings } from '../../../../locales/i18n';
import { selectIsMoneyAccountVisible } from '../Money/selectors/visibility';
import type { UseMoneyVaultApyOptions } from '../Money/hooks/useMoneyVaultApy';
import { MONEY_VAULT_POLL_DEADLINE } from '../Money/utils/moneyPolling';
import type { NetworkTier } from '../../../hooks/useNetworkTier';
import WalletHomeFundingList from './WalletHomeFundingList';
import { WalletHomeFundingListSelectors } from './WalletHomeFundingList.testIds';

const mockDispatch = jest.fn();
const mockUseSelector = jest.fn();
let mockFunded = false;
let mockIsMoneyAccountVisible = true;
let mockIsFocused = true;
let mockNetworkTier: NetworkTier | null = 'WIFI';

jest.mock('../../../hooks/useIsScreenFocused', () => ({
  useIsScreenFocused: () => mockIsFocused,
}));

jest.mock('../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetworkTier,
}));

jest.mock('../Money/selectors/visibility', () => ({
  selectIsMoneyAccountVisible: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector: unknown) => mockUseSelector(selector),
}));

jest.mock('../../../actions/onboarding', () => ({
  suppressWalletHomeOnboardingSteps: (reason: string) => ({
    type: 'SUPPRESS_WALLET_HOME_ONBOARDING_STEPS',
    reason,
  }),
}));

jest.mock(
  '../WalletHomeOnboardingSteps/useWalletHomeOnboardingFundStepBalanceGate',
  () => ({
    useWalletHomeOnboardingFundStepBalanceGate: () => mockFunded,
  }),
);

let mockApyPercent: number | undefined = 7;
let mockIsBaseApyLoading = false;
const mockUseMoneyVaultApy = jest.fn((_options?: UseMoneyVaultApyOptions) => ({
  apyPercent: mockApyPercent,
  isBaseApyLoading: mockIsBaseApyLoading,
}));
jest.mock('../Money/hooks/useMoneyVaultApy', () => ({
  __esModule: true,
  default: (options?: UseMoneyVaultApyOptions) => mockUseMoneyVaultApy(options),
}));

jest.mock('../Money/hooks/useMoneyAccountFunded', () => ({
  __esModule: true,
  default: () => ({ isMoneyFunded: false, isMoneyBalanceLoading: false }),
}));

const mockOnReceivePress = jest.fn();
const mockOnBuyPress = jest.fn();
jest.mock('./useWalletHomeFundingListActions', () => ({
  HOME_FUNDING_LIST_OPTION: { RECEIVE: 'receive', BUY: 'buy' },
  HOME_FUNDING_LIST_POSITION: { RECEIVE: 0, BUY: 1 },
  useWalletHomeFundingListActions: () => ({
    onReceivePress: mockOnReceivePress,
    onBuyPress: mockOnBuyPress,
  }),
}));

const mockUseViewed = jest.fn();
jest.mock('./useWalletHomeFundingListViewed', () => ({
  useWalletHomeFundingListViewed: (params: unknown) => mockUseViewed(params),
}));

describe('WalletHomeFundingList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFunded = false;
    mockApyPercent = 7;
    mockIsBaseApyLoading = false;
    mockIsMoneyAccountVisible = true;
    mockIsFocused = true;
    mockNetworkTier = 'WIFI';
    mockUseSelector.mockImplementation((selector: unknown) => {
      if (selector === selectIsMoneyAccountVisible) {
        return mockIsMoneyAccountVisible;
      }
      return undefined;
    });
  });

  it('renders Receive then Buy without trade or notifications rows', () => {
    render(<WalletHomeFundingList />);

    expect(
      screen.getByTestId(WalletHomeFundingListSelectors.RECEIVE_ROW),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(WalletHomeFundingListSelectors.BUY_ROW),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(strings('wallet.home_onboarding_steps.trade_title')),
    ).toBeNull();
    expect(
      screen.queryByText(
        strings('wallet.home_onboarding_steps.notifications_title'),
      ),
    ).toBeNull();
    expect(mockUseMoneyVaultApy).toHaveBeenCalledWith({
      enabled: true,
      baseVaultRefetchInterval: MONEY_VAULT_POLL_DEADLINE,
      positionsRefetchInterval: MONEY_VAULT_POLL_DEADLINE,
    });
  });

  it.each([
    {
      name: 'resolved APY',
      setup: () => undefined,
      expectApy: true,
    },
    {
      name: 'unresolved APY',
      setup: () => {
        mockApyPercent = undefined;
      },
      expectApy: false,
    },
    {
      name: 'loading APY',
      setup: () => {
        mockIsBaseApyLoading = true;
      },
      expectApy: false,
    },
  ])('shows subtitle for $name', ({ setup, expectApy }) => {
    setup();
    render(<WalletHomeFundingList />);

    if (expectApy) {
      expect(
        screen.getByText(
          strings('wallet.home_funding_list.subtitle_apy', { percentage: 7 }),
        ),
      ).toBeOnTheScreen();
      return;
    }
    expect(
      screen.getByText(strings('wallet.home_funding_list.subtitle_no_apy')),
    ).toBeOnTheScreen();
  });

  it('hides Money description when Money account is not visible', () => {
    mockIsMoneyAccountVisible = false;
    render(<WalletHomeFundingList />);

    expect(
      screen.getByText(strings('wallet.home_funding_list.title')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(
        strings('wallet.home_funding_list.subtitle_apy', { percentage: 7 }),
      ),
    ).toBeNull();
    expect(
      screen.queryByText(strings('wallet.home_funding_list.subtitle_no_apy')),
    ).toBeNull();
    expect(
      screen.queryByText(strings('wallet.home_funding_list.subtitle_prefix'), {
        exact: false,
      }),
    ).toBeNull();
    expect(mockUseMoneyVaultApy).toHaveBeenCalledWith({
      enabled: false,
      baseVaultRefetchInterval: MONEY_VAULT_POLL_DEADLINE,
      positionsRefetchInterval: MONEY_VAULT_POLL_DEADLINE,
    });
  });

  it('exposes accessible row buttons and calls handlers on press', () => {
    render(<WalletHomeFundingList />);

    expect(
      screen.getByRole('button', {
        name: `${strings('wallet.home_funding_list.receive_title')}, ${strings('wallet.home_funding_list.most_used_badge')}, ${strings('wallet.home_funding_list.receive_subtitle')}`,
      }),
    ).toBeOnTheScreen();
    fireEvent.press(
      screen.getByTestId(WalletHomeFundingListSelectors.RECEIVE_ROW),
    );
    fireEvent.press(screen.getByTestId(WalletHomeFundingListSelectors.BUY_ROW));
    expect(mockOnReceivePress).toHaveBeenCalledTimes(1);
    expect(mockOnBuyPress).toHaveBeenCalledTimes(1);
  });

  it('shows a loading shell and skips suppress / viewed until balance settles', () => {
    mockFunded = true;
    render(<WalletHomeFundingList isAwaitingBalance />);

    expect(
      screen.getByTestId(WalletHomeFundingListSelectors.LOADING),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(WalletHomeFundingListSelectors.LOADING_SUBTITLE),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(WalletHomeFundingListSelectors.RECEIVE_ROW),
    ).toBeNull();
    expect(mockUseViewed).toHaveBeenCalledWith({ isAwaitingBalance: true });
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('omits subtitle skeleton in the loading shell when Money is not visible', () => {
    mockIsMoneyAccountVisible = false;
    render(<WalletHomeFundingList isAwaitingBalance />);

    expect(
      screen.getByTestId(WalletHomeFundingListSelectors.LOADING),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(WalletHomeFundingListSelectors.LOADING_SUBTITLE),
    ).toBeNull();
    expect(mockUseMoneyVaultApy).toHaveBeenCalledWith({
      enabled: false,
      baseVaultRefetchInterval: MONEY_VAULT_POLL_DEADLINE,
      positionsRefetchInterval: MONEY_VAULT_POLL_DEADLINE,
    });
  });

  it.each([
    {
      name: 'the screen is blurred',
      pause: () => {
        mockIsFocused = false;
      },
    },
    {
      name: 'the network tier is none',
      pause: () => {
        mockNetworkTier = 'NONE';
      },
    },
  ])('pauses Money APY polling when $name', ({ pause }) => {
    pause();
    render(<WalletHomeFundingList />);

    expect(mockUseMoneyVaultApy).toHaveBeenCalledWith({
      enabled: true,
      baseVaultRefetchInterval: false,
      positionsRefetchInterval: false,
    });
  });

  it('keeps polling when the network tier is unresolved', () => {
    mockNetworkTier = null;
    render(<WalletHomeFundingList />);

    expect(mockUseMoneyVaultApy).toHaveBeenCalledWith({
      enabled: true,
      baseVaultRefetchInterval: MONEY_VAULT_POLL_DEADLINE,
      positionsRefetchInterval: MONEY_VAULT_POLL_DEADLINE,
    });
  });

  it('suppresses with account_funded once funded after the shell clears', () => {
    mockFunded = true;
    render(<WalletHomeFundingList />);

    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'SUPPRESS_WALLET_HOME_ONBOARDING_STEPS',
      reason: 'account_funded',
    });
  });

  it('does not suppress while unfunded', () => {
    render(<WalletHomeFundingList />);
    expect(mockDispatch).not.toHaveBeenCalled();
  });
});
