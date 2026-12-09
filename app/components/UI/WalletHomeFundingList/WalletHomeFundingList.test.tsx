import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Skeleton } from '../../../component-library/components-temp/Skeleton';
import { strings } from '../../../../locales/i18n';
import WalletHomeFundingList from './WalletHomeFundingList';
import { WalletHomeFundingListSelectors } from './WalletHomeFundingList.testIds';

const mockDispatch = jest.fn();
let mockFunded = false;
let mockIsMoneyAccountVisible = true;

jest.mock('../Money/selectors/visibility', () => ({
  selectIsMoneyAccountVisible: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector: unknown) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const visibility = require('../Money/selectors/visibility') as {
      selectIsMoneyAccountVisible: unknown;
    };
    if (selector === visibility.selectIsMoneyAccountVisible) {
      return mockIsMoneyAccountVisible;
    }
    return undefined;
  },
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
    mockIsMoneyAccountVisible = true;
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
      screen.queryByText(strings('wallet.home_funding_list.subtitle_prefix')),
    ).toBeNull();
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
      screen.queryByTestId(WalletHomeFundingListSelectors.RECEIVE_ROW),
    ).toBeNull();
    expect(mockUseViewed).toHaveBeenCalledWith({ isAwaitingBalance: true });
    expect(mockDispatch).not.toHaveBeenCalled();
    // Title + subtitle header skeletons, plus 2 rows × 3 skeletons.
    expect(screen.UNSAFE_getAllByType(Skeleton)).toHaveLength(8);
  });

  it('omits subtitle skeleton in the loading shell when Money is not visible', () => {
    mockIsMoneyAccountVisible = false;
    render(<WalletHomeFundingList isAwaitingBalance />);

    expect(
      screen.getByTestId(WalletHomeFundingListSelectors.LOADING),
    ).toBeOnTheScreen();
    // Title header skeleton only, plus 2 rows × 3 skeletons.
    expect(screen.UNSAFE_getAllByType(Skeleton)).toHaveLength(7);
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
