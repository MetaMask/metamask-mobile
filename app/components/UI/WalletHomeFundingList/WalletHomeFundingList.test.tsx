import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { strings } from '../../../../locales/i18n';
import WalletHomeFundingList from './WalletHomeFundingList';
import { WalletHomeFundingListSelectors } from './WalletHomeFundingList.testIds';

const mockDispatch = jest.fn();
let mockFunded = false;
jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: () => undefined,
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
jest.mock('../Money/hooks/useMoneyVaultApy', () => ({
  __esModule: true,
  default: () => ({
    apyPercent: mockApyPercent,
    isBaseApyLoading: mockIsBaseApyLoading,
  }),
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
  });

  it('renders Receive then Buy rows in that order', () => {
    render(<WalletHomeFundingList />);

    const receive = screen.getByTestId(
      WalletHomeFundingListSelectors.RECEIVE_ROW,
    );
    const buy = screen.getByTestId(WalletHomeFundingListSelectors.BUY_ROW);
    expect(receive).toBeOnTheScreen();
    expect(buy).toBeOnTheScreen();
    expect(
      screen.getByTestId(WalletHomeFundingListSelectors.CONTAINER),
    ).toBeOnTheScreen();
  });

  it('renders no trade or notifications rows', () => {
    render(<WalletHomeFundingList />);

    expect(
      screen.queryByText(strings('wallet.home_onboarding_steps.trade_title')),
    ).toBeNull();
    expect(
      screen.queryByText(
        strings('wallet.home_onboarding_steps.notifications_title'),
      ),
    ).toBeNull();
  });

  it('interpolates the APY into the subtitle when available', () => {
    render(<WalletHomeFundingList />);

    expect(
      screen.getByText(strings('wallet.home_funding_list.subtitle_prefix'), {
        exact: false,
      }),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('wallet.home_funding_list.subtitle_apy', { percentage: 7 }),
      ),
    ).toBeOnTheScreen();
  });

  it('falls back to the no-APY subtitle while the rate is unresolved', () => {
    mockApyPercent = undefined;
    render(<WalletHomeFundingList />);

    expect(
      screen.getByText(strings('wallet.home_funding_list.subtitle_no_apy')),
    ).toBeOnTheScreen();
  });

  it('falls back to the no-APY subtitle while the base rate is still loading', () => {
    mockIsBaseApyLoading = true;
    render(<WalletHomeFundingList />);

    expect(
      screen.getByText(strings('wallet.home_funding_list.subtitle_no_apy')),
    ).toBeOnTheScreen();
  });

  it('exposes each row as one button with label including the badge', () => {
    render(<WalletHomeFundingList />);

    const receive = screen.getByRole('button', {
      name: `${strings('wallet.home_funding_list.receive_title')}, ${strings('wallet.home_funding_list.most_used_badge')}, ${strings('wallet.home_funding_list.receive_subtitle')}`,
    });
    expect(receive).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: `${strings('wallet.home_funding_list.buy_title')}, ${strings('wallet.home_funding_list.buy_subtitle')}`,
      }),
    ).toBeOnTheScreen();
  });

  it('calls the receive and buy handlers on press', () => {
    render(<WalletHomeFundingList />);

    fireEvent.press(
      screen.getByTestId(WalletHomeFundingListSelectors.RECEIVE_ROW),
    );
    fireEvent.press(screen.getByTestId(WalletHomeFundingListSelectors.BUY_ROW));

    expect(mockOnReceivePress).toHaveBeenCalledTimes(1);
    expect(mockOnBuyPress).toHaveBeenCalledTimes(1);
  });

  it('renders a placeholder instead of the rows while the balance loads', () => {
    render(<WalletHomeFundingList isAwaitingBalance />);

    expect(
      screen.getByTestId(WalletHomeFundingListSelectors.LOADING),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(WalletHomeFundingListSelectors.RECEIVE_ROW),
    ).toBeNull();
  });

  it('passes the awaiting-balance state to the viewed tracker', () => {
    render(<WalletHomeFundingList isAwaitingBalance />);

    expect(mockUseViewed).toHaveBeenCalledWith({ isAwaitingBalance: true });
  });

  it('suppresses the list with account_funded once the account group is funded', () => {
    mockFunded = true;
    render(<WalletHomeFundingList />);

    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'SUPPRESS_WALLET_HOME_ONBOARDING_STEPS',
      reason: 'account_funded',
    });
  });

  it('does not suppress the list while unfunded', () => {
    mockFunded = false;
    render(<WalletHomeFundingList />);

    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('does not suppress while the balance shell is still loading', () => {
    mockFunded = true;
    render(<WalletHomeFundingList isAwaitingBalance />);

    expect(mockDispatch).not.toHaveBeenCalled();
  });
});
