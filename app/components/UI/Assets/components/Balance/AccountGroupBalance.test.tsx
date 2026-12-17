import React from 'react';
import { StyleSheet } from 'react-native';
import { act } from '@testing-library/react-native';

import AccountGroupBalance from './AccountGroupBalance';
import { WalletViewSelectorsIDs } from '../../../../Views/Wallet/WalletView.testIds';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { useAccountGroupBalanceFetchState } from './useAccountGroupBalanceFetchState';
import { selectCurrentCurrency } from '../../../../../selectors/currencyRateController';

jest.mock('../../../BalanceEmptyState', () => {
  const { View: V } = jest.requireActual('react-native');
  return ({ testID }: { testID?: string }) => <V testID={testID} />;
});

jest.mock('../../../WalletHomeFundingList/WalletHomeZeroBalanceEntry', () => {
  const { View: V } = jest.requireActual('react-native');
  return ({ testID }: { testID?: string }) => <V testID={testID} />;
});

jest.mock('../../../WalletHomeOnboardingSteps', () => {
  const { View: V } = jest.requireActual('react-native');
  return ({ testID }: { testID?: string }) => <V testID={testID} />;
});

const mockFormatCurrency = jest.fn((value: number, currency: string) =>
  currency.toUpperCase() === 'USD'
    ? `$${value.toFixed(2)}`
    : `${value.toFixed(2)} ${currency.toUpperCase()}`,
);

jest.mock('../../../../hooks/useFormatters', () => ({
  useFormatters: () => ({
    formatCurrency: mockFormatCurrency,
  }),
}));

jest.mock('../../../Ramp/hooks/useRampNavigation', () => ({
  useRampNavigation: () => ({ goToBuy: jest.fn() }),
}));

let mockMoneyFunded = false;
jest.mock('../../../Money/hooks/useMoneyAccountFunded', () => {
  const useMoneyAccountFunded = () => ({
    isMoneyFunded: mockMoneyFunded,
    isMoneyBalanceLoading: false,
  });
  return {
    __esModule: true,
    default: useMoneyAccountFunded,
    useMoneyAccountFunded,
  };
});

jest.mock('../../../../Views/Wallet/hooks/useBalanceRefresh', () => ({
  useBalanceRefresh: jest.fn(() => ({ refreshBalance: jest.fn() })),
}));

jest.mock('./useAccountGroupBalanceFetchState', () => ({
  useAccountGroupBalanceFetchState: jest.fn(() => false),
}));

jest.mock('./useWalletHomeOnboardingBalanceRefreshEffect', () => ({
  useWalletHomeOnboardingBalanceRefreshEffect: jest.fn(),
}));

jest.mock('../../../../../selectors/assets/balances', () => ({
  // Factory: selectUnifiedBalanceBySelectedAccountGroup(popularChainIds?) -> (state) => value
  selectUnifiedBalanceBySelectedAccountGroup: jest.fn(() => () => null),
  // Factory: selectBalanceChangeBySelectedAccountGroup(period, popularChainIds?) -> (state) => value
  selectBalanceChangeBySelectedAccountGroup: jest.fn(() => () => null),
  // This selector is used to display the BalanceEmptyState
  selectAccountGroupBalanceForEmptyState: jest.fn(() => null),
}));

// Mock onboarding selectors (BalanceEmptyState and AccountGroupBalance use these)
jest.mock('../../../../../selectors/onboarding', () => ({
  selectShouldShowWalletHomeOnboardingSteps: jest.fn(() => false),
  selectWalletHomeOnboardingStepsEligible: jest.fn(() => false),
  selectWalletHomeOnboardingSkipInitialBalanceWait: jest.fn(() => false),
  selectWalletHomeOnboardingSteps: jest.fn(() => ({
    suppressedReason: null,
    stepIndex: 0,
  })),
}));

jest.mock('../../../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn(() => 'usd'),
}));

// This selector is used to determine if the current network is a testnet for BalanceEmptyState display logic
jest.mock('../../../../../selectors/networkController', () => ({
  ...jest.requireActual('../../../../../selectors/networkController'),
  selectEvmChainId: jest.fn(() => '0x1'), // Ethereum mainnet (not a testnet)
  selectChainId: jest.fn(() => '0x1'), // BalanceEmptyState also needs this
}));

// Mock navigation hooks used by BalanceEmptyState
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    reset: jest.fn(),
  }),
}));

// Mock metrics hook used by BalanceEmptyState
jest.mock('../../../../../components/hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: jest.fn(),
    createEventBuilder: jest.fn(() => ({ record: jest.fn() })),
  }),
}));

// AccountGroupBalance uses `popularNetworks` from useNetworkEnablement (arrays, not controller methods)
jest.mock(
  '../../../../hooks/useNetworkEnablement/useNetworkEnablement',
  () => ({
    useNetworkEnablement: () => ({
      popularNetworks: [],
      popularEvmNetworks: [],
      popularMultichainNetworks: [],
    }),
  }),
);

interface BalanceComponentNode {
  findAll: (
    predicate: (node: BalanceComponentNode) => boolean,
  ) => BalanceComponentNode[];
  props: { animated?: boolean };
  type: string | { displayName?: string; name?: string };
}

const findComponent = (
  root: BalanceComponentNode,
  displayName: string,
): BalanceComponentNode | undefined =>
  root.findAll((node) => {
    if (typeof node.type === 'string') {
      return false;
    }

    return (
      node.type.displayName === displayName || node.type.name === displayName
    );
  })[0];

const testState = {
  engine: {
    backgroundState: {
      ...backgroundState,
      PreferencesController: {
        ...backgroundState.PreferencesController,
        privacyMode: false,
      },
    },
  },
};

describe('AccountGroupBalance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset mock implementations to default (null) before each test
    const {
      selectUnifiedBalanceBySelectedAccountGroup,
      selectAccountGroupBalanceForEmptyState,
      selectBalanceChangeBySelectedAccountGroup,
    } = jest.requireMock('../../../../../selectors/assets/balances');
    (
      selectUnifiedBalanceBySelectedAccountGroup as jest.Mock
    ).mockImplementation(() => () => null);
    (selectAccountGroupBalanceForEmptyState as jest.Mock).mockImplementation(
      () => null,
    );
    (selectBalanceChangeBySelectedAccountGroup as jest.Mock).mockImplementation(
      () => () => null,
    );
    jest.mocked(useAccountGroupBalanceFetchState).mockReturnValue(false);
    jest.mocked(selectCurrentCurrency).mockReturnValue('usd');
    mockMoneyFunded = false;
  });

  it('renders without crashing when balance is not ready', () => {
    const { getByTestId } = renderWithProvider(<AccountGroupBalance />, {
      state: testState,
    });

    // Component should render the balance container even when loading
    expect(getByTestId('balance-container')).toBeOnTheScreen();
    // Visible 16px to the action buttons after the font ink inset; the gap to
    // the header is the header's to apply.
    const style = StyleSheet.flatten(
      getByTestId('balance-container').props.style,
    );
    expect(style.marginBottom).toBe(10);
    expect(style.marginTop).toBeUndefined();
    expect(
      getByTestId(WalletViewSelectorsIDs.TOTAL_BALANCE_TEXT),
    ).toHaveTextContent('$0.00');
  });

  it('uses the selected currency for the loading balance placeholder', () => {
    jest.mocked(selectCurrentCurrency).mockReturnValue('eur');

    const { getByTestId } = renderWithProvider(<AccountGroupBalance />, {
      state: testState,
    });

    expect(
      getByTestId(WalletViewSelectorsIDs.TOTAL_BALANCE_TEXT),
    ).toHaveTextContent('0.00 EUR');
  });

  it('renders formatted balance when balance data is fetched', () => {
    const { selectUnifiedBalanceBySelectedAccountGroup } = jest.requireMock(
      '../../../../../selectors/assets/balances',
    );
    jest.mocked(useAccountGroupBalanceFetchState).mockReturnValue(true);
    (
      selectUnifiedBalanceBySelectedAccountGroup as jest.Mock
    ).mockImplementation(() => () => ({
      walletId: 'wallet-1',
      groupId: 'wallet-1/group-1',
      totalBalanceInUserCurrency: 123.45,
      userCurrency: 'usd',
    }));

    const { getByTestId } = renderWithProvider(<AccountGroupBalance />, {
      state: testState,
    });

    const el = getByTestId(WalletViewSelectorsIDs.TOTAL_BALANCE_TEXT);
    expect(el).toBeOnTheScreen();
  });

  it('renders empty state when fetched account group balance is zero', () => {
    const {
      selectAccountGroupBalanceForEmptyState,
      selectUnifiedBalanceBySelectedAccountGroup,
    } = jest.requireMock('../../../../../selectors/assets/balances');
    jest.mocked(useAccountGroupBalanceFetchState).mockReturnValue(true);

    // Mock the regular balance selector to return zero balance data
    (
      selectUnifiedBalanceBySelectedAccountGroup as jest.Mock
    ).mockImplementation(() => () => ({
      walletId: 'wallet-1',
      groupId: 'wallet-1/group-1',
      totalBalanceInUserCurrency: 0, // Zero on current network
      userCurrency: 'usd',
    }));

    // Mock the empty state selector to return zero balance across all mainnet networks
    (selectAccountGroupBalanceForEmptyState as jest.Mock).mockImplementation(
      () => ({
        totalBalanceInUserCurrency: 0, // Zero across all mainnet networks
        userCurrency: 'usd',
      }),
    );

    const { getByTestId } = renderWithProvider(<AccountGroupBalance />, {
      state: testState,
    });

    const el = getByTestId(
      WalletViewSelectorsIDs.BALANCE_EMPTY_STATE_CONTAINER,
    );
    expect(el).toBeOnTheScreen();
  });

  it('does not render the empty state when the account is funded only in Money', () => {
    const {
      selectAccountGroupBalanceForEmptyState,
      selectUnifiedBalanceBySelectedAccountGroup,
    } = jest.requireMock('../../../../../selectors/assets/balances');
    jest.mocked(useAccountGroupBalanceFetchState).mockReturnValue(true);
    mockMoneyFunded = true;

    (
      selectUnifiedBalanceBySelectedAccountGroup as jest.Mock
    ).mockImplementation(() => () => ({
      walletId: 'wallet-1',
      groupId: 'wallet-1/group-1',
      totalBalanceInUserCurrency: 0,
      userCurrency: 'usd',
    }));
    (selectAccountGroupBalanceForEmptyState as jest.Mock).mockImplementation(
      () => ({
        totalBalanceInUserCurrency: 0,
        userCurrency: 'usd',
      }),
    );

    const { getByTestId, queryByTestId } = renderWithProvider(
      <AccountGroupBalance />,
      { state: testState },
    );

    expect(
      queryByTestId(WalletViewSelectorsIDs.BALANCE_EMPTY_STATE_CONTAINER),
    ).not.toBeOnTheScreen();
    expect(
      getByTestId(WalletViewSelectorsIDs.TOTAL_BALANCE_TEXT),
    ).toBeOnTheScreen();
  });

  it('does not recreate the balance selector on re-render when popularNetworks content is unchanged', () => {
    // `useNetworkEnablement` is mocked to return a brand new `popularNetworks` array
    // literal on every call (as the real hook does). If `chainIdsForBalance` were not
    // stabilized by content, `groupBalanceSelector`'s useMemo would treat every render
    // as a change and call this factory again on every render, discarding the
    // selector's internal reselect cache each time (the root cause of the max update
    // depth / infinite loop this hook was written to avoid).
    const { selectUnifiedBalanceBySelectedAccountGroup } = jest.requireMock(
      '../../../../../selectors/assets/balances',
    );

    const { rerender } = renderWithProvider(<AccountGroupBalance />, {
      state: testState,
    });
    rerender(<AccountGroupBalance suspendRiveForCurtain={false} />);
    rerender(<AccountGroupBalance suspendRiveForCurtain />);

    expect(selectUnifiedBalanceBySelectedAccountGroup).toHaveBeenCalledTimes(1);
  });

  it('skips the balance roll only on the render that leaves privacy mode', () => {
    const { selectUnifiedBalanceBySelectedAccountGroup } = jest.requireMock(
      '../../../../../selectors/assets/balances',
    );
    jest.mocked(useAccountGroupBalanceFetchState).mockReturnValue(true);
    (
      selectUnifiedBalanceBySelectedAccountGroup as jest.Mock
    ).mockImplementation(() => () => ({
      walletId: 'wallet-1',
      groupId: 'wallet-1/group-1',
      totalBalanceInUserCurrency: 123.45,
      userCurrency: 'usd',
    }));

    const hiddenState = {
      ...testState,
      engine: {
        backgroundState: {
          ...testState.engine.backgroundState,
          PreferencesController: {
            ...testState.engine.backgroundState.PreferencesController,
            privacyMode: true,
          },
        },
      },
    };
    const rendered = renderWithProvider(<AccountGroupBalance />, {
      state: hiddenState,
    });
    const { rerender, store } = rendered;
    const root = rendered.UNSAFE_root as unknown as BalanceComponentNode;

    expect(findComponent(root, 'AnimatedBalanceText')).toBeUndefined();

    // useSelector keeps its cached result until the store snapshot changes.
    store.replaceReducer((state, action) => {
      if (!state) {
        throw new Error('Missing store state');
      }
      if (action.type !== 'TEST_SET_PRIVACY_MODE') {
        return state;
      }

      return {
        ...state,
        engine: {
          ...state.engine,
          backgroundState: {
            ...state.engine.backgroundState,
            PreferencesController: {
              ...state.engine.backgroundState.PreferencesController,
              privacyMode: false,
            },
          },
        },
      };
    });
    act(() => {
      store.dispatch({ type: 'TEST_SET_PRIVACY_MODE' });
    });

    expect(findComponent(root, 'AnimatedBalanceText')?.props.animated).toBe(
      false,
    );

    rerender(<AccountGroupBalance />);

    expect(findComponent(root, 'AnimatedBalanceText')?.props.animated).toBe(
      true,
    );
  });
});
