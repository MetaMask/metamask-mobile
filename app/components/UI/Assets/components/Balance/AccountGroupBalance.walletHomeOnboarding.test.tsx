import React from 'react';
import { act } from '@testing-library/react-native';

import AccountGroupBalance from './AccountGroupBalance';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { initialOnboardingState } from '../../../../../reducers/onboarding';
import {
  SUPPRESS_WALLET_HOME_ONBOARDING_STEPS,
  setWalletHomeOnboardingStepsStep,
} from '../../../../../actions/onboarding';

jest.mock('../../../BalanceEmptyState', () => {
  const { View: V } = jest.requireActual('react-native');
  return ({ testID }: { testID?: string }) => <V testID={testID} />;
});

jest.mock('../../../WalletHomeFundingList/WalletHomeZeroBalanceEntry', () => {
  const { View: V } = jest.requireActual('react-native');
  return ({ testID }: { testID?: string }) => <V testID={testID} />;
});

const mockStepsProps = jest.fn();
jest.mock('../../../WalletHomeOnboardingSteps', () => {
  const { View: V } = jest.requireActual('react-native');
  return (props: { testID?: string }) => {
    mockStepsProps(props);
    return <V testID={props.testID} />;
  };
});

let mockMoneyFunded = false;
let mockMoneyLoading = false;
jest.mock('../../../Money/hooks/useMoneyAccountFunded', () => {
  const useMoneyAccountFunded = () => ({
    isMoneyFunded: mockMoneyFunded,
    isMoneyBalanceLoading: mockMoneyLoading,
  });
  return {
    __esModule: true,
    default: useMoneyAccountFunded,
    useMoneyAccountFunded,
  };
});

jest.mock('../../../../../selectors/assets/balances', () => ({
  selectUnifiedBalanceBySelectedAccountGroup: jest.fn(() => () => null),
  selectBalanceChangeBySelectedAccountGroup: jest.fn(() => () => null),
  selectAccountGroupBalanceForEmptyState: jest.fn(() => null),
}));

jest.mock('../../../../../selectors/networkController', () => ({
  ...jest.requireActual('../../../../../selectors/networkController'),
  selectEvmChainId: jest.fn(() => '0x1'),
  selectChainId: jest.fn(() => '0x1'),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    reset: jest.fn(),
  }),
}));

jest.mock('../../../../../components/hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: jest.fn(),
    createEventBuilder: jest.fn(() => ({ record: jest.fn() })),
  }),
}));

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

jest.mock('../../../Ramp/hooks/useRampNavigation', () => ({
  useRampNavigation: () => ({ goToBuy: jest.fn() }),
}));

jest.mock('../../../../Views/Wallet/hooks/useBalanceRefresh', () => ({
  useBalanceRefresh: jest.fn(() => ({ refreshBalance: jest.fn() })),
}));

jest.mock('./useAccountGroupBalanceFetchState', () => ({
  useAccountGroupBalanceFetchState: jest.fn(() => true),
}));

jest.mock('./useWalletHomeOnboardingBalanceRefreshEffect', () => ({
  useWalletHomeOnboardingBalanceRefreshEffect: jest.fn(),
}));

const onboardingEligibleEmptyBalance = {
  ...initialOnboardingState,
  completedOnboarding: true,
  walletHomeOnboardingStepsEligible: true,
  walletHomeOnboardingSkipInitialBalanceWait: true,
  walletHomeOnboardingSteps: {
    suppressedReason: null,
    stepIndex: 0,
  },
};

const testState = {
  onboarding: onboardingEligibleEmptyBalance,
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

describe('AccountGroupBalance / wallet home onboarding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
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
    mockMoneyFunded = false;
    mockMoneyLoading = false;
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it('does not suppress when stale positive aggregate corrects to zero', () => {
    const {
      selectUnifiedBalanceBySelectedAccountGroup,
      selectAccountGroupBalanceForEmptyState,
    } = jest.requireMock('../../../../../selectors/assets/balances');

    let groupBalanceSnapshot = {
      walletId: 'wallet-1',
      groupId: 'wallet-1/group-1',
      totalBalanceInUserCurrency: 42,
      userCurrency: 'usd',
    };
    let emptyAggSnapshot = {
      totalBalanceInUserCurrency: 42,
      userCurrency: 'usd',
    };

    (
      selectUnifiedBalanceBySelectedAccountGroup as jest.Mock
    ).mockImplementation(() => () => groupBalanceSnapshot);
    (selectAccountGroupBalanceForEmptyState as jest.Mock).mockImplementation(
      () => emptyAggSnapshot,
    );

    const { store } = renderWithProvider(<AccountGroupBalance />, {
      state: testState,
    });
    const dispatchSpy = jest.spyOn(store, 'dispatch');

    groupBalanceSnapshot = {
      walletId: 'wallet-1',
      groupId: 'wallet-1/group-1',
      totalBalanceInUserCurrency: 0,
      userCurrency: 'usd',
    };
    emptyAggSnapshot = {
      totalBalanceInUserCurrency: 0,
      userCurrency: 'usd',
    };
    act(() => {
      store.dispatch(setWalletHomeOnboardingStepsStep(0));
    });

    act(() => {
      jest.advanceTimersByTime(3000);
    });

    const suppressCalls = dispatchSpy.mock.calls.filter(
      (call) => call[0]?.type === SUPPRESS_WALLET_HOME_ONBOARDING_STEPS,
    );
    expect(suppressCalls).toHaveLength(0);
  });

  it('opens the fund-step gate when the account is funded only in Money', () => {
    const {
      selectUnifiedBalanceBySelectedAccountGroup,
      selectAccountGroupBalanceForEmptyState,
    } = jest.requireMock('../../../../../selectors/assets/balances');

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
    mockMoneyFunded = true;

    renderWithProvider(<AccountGroupBalance />, { state: testState });

    act(() => {
      jest.advanceTimersByTime(3000);
    });

    const lastProps = mockStepsProps.mock.calls.at(-1)?.[0];
    expect(lastProps?.canAdvanceFundStepAfterBalance).toBe(true);
  });

  it('does not hold a crypto-funded fund step on its loading shell while Money loads', () => {
    const {
      selectUnifiedBalanceBySelectedAccountGroup,
      selectAccountGroupBalanceForEmptyState,
    } = jest.requireMock('../../../../../selectors/assets/balances');

    (
      selectUnifiedBalanceBySelectedAccountGroup as jest.Mock
    ).mockImplementation(() => () => ({
      walletId: 'wallet-1',
      groupId: 'wallet-1/group-1',
      totalBalanceInUserCurrency: 42,
      userCurrency: 'usd',
    }));
    (selectAccountGroupBalanceForEmptyState as jest.Mock).mockImplementation(
      () => ({
        totalBalanceInUserCurrency: 42,
        userCurrency: 'usd',
      }),
    );
    mockMoneyLoading = true;

    renderWithProvider(<AccountGroupBalance />, {
      state: {
        ...testState,
        onboarding: {
          ...onboardingEligibleEmptyBalance,
          walletHomeOnboardingSkipInitialBalanceWait: false,
        },
      },
    });

    const lastProps = mockStepsProps.mock.calls.at(-1)?.[0];
    expect(lastProps?.isAwaitingBalance).toBe(false);
  });

  it('waits for a pending Money read while the crypto balance is zero', () => {
    const {
      selectUnifiedBalanceBySelectedAccountGroup,
      selectAccountGroupBalanceForEmptyState,
    } = jest.requireMock('../../../../../selectors/assets/balances');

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
    mockMoneyLoading = true;

    renderWithProvider(<AccountGroupBalance />, {
      state: {
        ...testState,
        onboarding: {
          ...onboardingEligibleEmptyBalance,
          walletHomeOnboardingSkipInitialBalanceWait: false,
        },
      },
    });

    const lastProps = mockStepsProps.mock.calls.at(-1)?.[0];
    expect(lastProps?.isAwaitingBalance).toBe(true);
  });

  it('does not dispatch account_funded when fund step advances to trade with positive balance', () => {
    const {
      selectUnifiedBalanceBySelectedAccountGroup,
      selectAccountGroupBalanceForEmptyState,
    } = jest.requireMock('../../../../../selectors/assets/balances');

    let groupBalanceSnapshot = {
      walletId: 'wallet-1',
      groupId: 'wallet-1/group-1',
      totalBalanceInUserCurrency: 0,
      userCurrency: 'usd',
    };
    let emptyAggSnapshot = {
      totalBalanceInUserCurrency: 0,
      userCurrency: 'usd',
    };

    (
      selectUnifiedBalanceBySelectedAccountGroup as jest.Mock
    ).mockImplementation(() => () => groupBalanceSnapshot);
    (selectAccountGroupBalanceForEmptyState as jest.Mock).mockImplementation(
      () => emptyAggSnapshot,
    );

    const { store } = renderWithProvider(<AccountGroupBalance />, {
      state: testState,
    });
    const dispatchSpy = jest.spyOn(store, 'dispatch');

    act(() => {
      jest.advanceTimersByTime(3000);
    });

    groupBalanceSnapshot = {
      walletId: 'wallet-1',
      groupId: 'wallet-1/group-1',
      totalBalanceInUserCurrency: 200,
      userCurrency: 'usd',
    };
    emptyAggSnapshot = {
      totalBalanceInUserCurrency: 200,
      userCurrency: 'usd',
    };
    act(() => {
      store.dispatch(setWalletHomeOnboardingStepsStep(1));
    });

    const suppressCalls = dispatchSpy.mock.calls.filter(
      (call) => call[0]?.type === SUPPRESS_WALLET_HOME_ONBOARDING_STEPS,
    );
    expect(suppressCalls).toHaveLength(0);
  });
});
