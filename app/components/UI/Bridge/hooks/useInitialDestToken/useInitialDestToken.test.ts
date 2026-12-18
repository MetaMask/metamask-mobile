import { initialState } from '../../_mocks_/initialState';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import type { RootState } from '../../../../../reducers';
import { useInitialDestToken } from '.';
import { act, waitFor } from '@testing-library/react-native';
import { BridgeViewMode, BridgeToken } from '../../types';
import { getSwapDestToken } from '../../utils/getSwapDestToken';
import { getNativeSourceToken } from '../../utils/tokenUtils';
import { SolScope, BtcScope } from '@metamask/keyring-api';
import { selectChainId } from '../../../../../selectors/networkController';
import {
  resetBridgeState,
  selectBip44DefaultPair,
  selectBridgeViewMode,
  selectSourceToken,
  setBridgeViewMode,
  setDestToken,
} from '../../../../../core/redux/slices/bridge';
import { FeatureId } from '@metamask/bridge-controller';
import { useBridgeMoneyToken } from '../useBridgeMoneyToken';
import { useSwapsFeatureId } from '../useSwapsFeatureId';
import { MONEY_AS_DEFAULT_DESTINATION_AB_KEY } from '../../utils/moneyAsDefaultDestinationAbTestConfig';
import { MONEY_AS_DEFAULT_DEST_READY_TIMEOUT_MS } from '../useMoneyAsDefaultDestReady';

jest.mock('../useBridgeMoneyToken', () => ({
  useBridgeMoneyToken: jest.fn(() => undefined),
}));

jest.mock('../useSwapsFeatureId', () => ({
  useSwapsFeatureId: jest.fn(),
}));

const mockUseMoneyToken = jest.mocked(useBridgeMoneyToken);
const mockUseSwapsFeatureId = jest.mocked(useSwapsFeatureId);

const withAbTestFlag = (variant: string) => ({
  ...initialState,
  engine: {
    ...initialState.engine,
    backgroundState: {
      ...initialState.engine.backgroundState,
      RemoteFeatureFlagController: {
        ...initialState.engine.backgroundState.RemoteFeatureFlagController,
        remoteFeatureFlags: {
          ...initialState.engine.backgroundState.RemoteFeatureFlagController
            .remoteFeatureFlags,
          [MONEY_AS_DEFAULT_DESTINATION_AB_KEY]: variant,
        },
      },
    },
  },
});

const withGeolocationStatus = (
  state: typeof initialState,
  status: 'error' | 'loading' | 'complete' | 'idle',
) => ({
  ...state,
  engine: {
    ...state.engine,
    backgroundState: {
      ...state.engine.backgroundState,
      GeolocationController: {
        location: 'UNKNOWN',
        status,
      },
    },
  },
});

const withUnfetchedFlags = (state: typeof initialState) => ({
  ...state,
  engine: {
    ...state.engine,
    backgroundState: {
      ...state.engine.backgroundState,
      RemoteFeatureFlagController: {
        ...state.engine.backgroundState.RemoteFeatureFlagController,
        cacheTimestamp: 0,
        remoteFeatureFlags: {},
      },
    },
  },
});

// Mock dependencies
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
}));

jest.mock('../../../../../core/redux/slices/bridge', () => {
  const actual = jest.requireActual('../../../../../core/redux/slices/bridge');
  return {
    __esModule: true,
    ...actual,
    default: actual.default,
    setDestToken: jest.fn(actual.setDestToken),
    selectBridgeViewMode: jest.fn().mockReturnValue('Bridge'),
    selectBip44DefaultPair: jest.fn(actual.selectBip44DefaultPair),
    selectSourceToken: jest.fn(actual.selectSourceToken),
  };
});

jest.mock('../../../../../selectors/networkController', () => {
  const actual = jest.requireActual(
    '../../../../../selectors/networkController',
  );
  return {
    ...actual,
    selectChainId: jest.fn(actual.selectChainId),
  };
});

jest.mock('../useInitialSourceToken', () => ({
  getNativeSourceToken: jest.fn().mockReturnValue({
    address: '0x456',
    symbol: 'NATIVE',
    decimals: 18,
    name: 'Native Token',
    chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  }),
}));

describe('useInitialDestToken', () => {
  const mockSourceToken: BridgeToken = {
    address: '0x123',
    symbol: 'MOCK',
    decimals: 18,
    name: 'Mock Token',
    chainId: SolScope.Mainnet,
  };

  const mockBitcoinSourceToken: BridgeToken = {
    address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    symbol: 'BTC',
    decimals: 8,
    name: 'Bitcoin',
    chainId: BtcScope.Mainnet,
  };

  const mockMoneyToken: BridgeToken = {
    address: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
    symbol: 'MUSD',
    name: 'MetaMask USD',
    decimals: 6,
    chainId: '0x1',
    isMoneyToken: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSwapsFeatureId.mockReturnValue(FeatureId.UNIFIED_SWAP_BRIDGE);
    mockUseMoneyToken.mockReturnValue(undefined);
    // clearAllMocks leaves implementations in place, so restore the selectors
    // individual tests stub out to their real ones.
    const actualSlice = jest.requireActual(
      '../../../../../core/redux/slices/bridge',
    );
    (selectBip44DefaultPair as unknown as jest.Mock).mockImplementation(
      actualSlice.selectBip44DefaultPair,
    );
    (selectSourceToken as unknown as jest.Mock).mockImplementation(
      actualSlice.selectSourceToken,
    );
  });

  it('should not set dest token when not in swap mode', () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Bridge,
    );

    renderHookWithProvider(() => useInitialDestToken(mockSourceToken), {
      state: initialState,
    });

    expect(setDestToken).not.toHaveBeenCalled();
  });

  it('does not set dest in bridge mode when no source is anchored', () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Bridge,
    );
    (selectSourceToken as unknown as jest.Mock).mockReturnValue(undefined);

    renderHookWithProvider(() => useInitialDestToken(), {
      state: initialState,
    });

    expect(setDestToken).not.toHaveBeenCalled();
  });

  it('should set default dest token when in swap mode and default token exists', async () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Swap,
    );
    (selectChainId as unknown as jest.Mock).mockReturnValue(SolScope.Mainnet);

    renderHookWithProvider(() => useInitialDestToken(mockSourceToken), {
      state: initialState,
    });

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(
        getSwapDestToken(SolScope.Mainnet),
      );
    });
  });

  it('should set default dest token when in unified mode and default token exists', async () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Unified,
    );
    (selectChainId as unknown as jest.Mock).mockReturnValue(SolScope.Mainnet);

    renderHookWithProvider(() => useInitialDestToken(mockSourceToken), {
      state: initialState,
    });

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(
        getSwapDestToken(SolScope.Mainnet),
      );
    });
  });

  it('skips dest init when dest token is already in redux', () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Unified,
    );

    renderHookWithProvider(() => useInitialDestToken(mockSourceToken), {
      state: {
        ...initialState,
        bridge: {
          ...initialState.bridge,
          destToken: {
            address: '0xalreadyset',
            symbol: 'SET',
            name: 'Already Set',
            decimals: 18,
            chainId: '0x1',
          },
        },
      },
    });

    expect(setDestToken).not.toHaveBeenCalled();
  });

  it('falls back to native dest when solana source matches the chain default dest', async () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Unified,
    );
    (selectChainId as unknown as jest.Mock).mockReturnValue(SolScope.Mainnet);
    const solDefaultDest = getSwapDestToken(SolScope.Mainnet);

    renderHookWithProvider(() => useInitialDestToken(solDefaultDest), {
      state: initialState,
    });

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(
        getNativeSourceToken(SolScope.Mainnet),
      );
    });
  });

  it('falls back to native dest when evm source matches the chain default dest', async () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Unified,
    );
    (selectChainId as unknown as jest.Mock).mockReturnValue('0x1');
    const evmDefaultDest = getSwapDestToken('0x1');
    if (!evmDefaultDest) {
      throw new Error('expected mainnet default dest');
    }
    const mixedCaseSource: BridgeToken = {
      ...evmDefaultDest,
      address: evmDefaultDest.address.toUpperCase(),
    };

    renderHookWithProvider(() => useInitialDestToken(mixedCaseSource), {
      state: initialState,
    });

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(getNativeSourceToken('0x1'));
    });
  });

  it('waits for the bridge view mode before initializing the destination', async () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockImplementation(
      (state: RootState) => state.bridge.bridgeViewMode,
    );
    const { store } = renderHookWithProvider(
      () => useInitialDestToken(mockSourceToken),
      { state: initialState },
    );

    expect(setDestToken).not.toHaveBeenCalled();

    act(() => {
      store.dispatch(setBridgeViewMode(BridgeViewMode.Unified));
    });

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(
        getSwapDestToken(SolScope.Mainnet),
      );
    });
  });

  it('derives the dest token from the selected source token when none comes in on the route', async () => {
    // A tab switch can leave the source token anchored to a chain other than
    // the wallet's selected one, so the dest default must follow the source.
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Unified,
    );
    (selectChainId as unknown as jest.Mock).mockReturnValue('0x1');
    (selectBip44DefaultPair as unknown as jest.Mock).mockReturnValue(undefined);
    (selectSourceToken as unknown as jest.Mock).mockReturnValue({
      address: '0x0000000000000000000000000000000000000000',
      symbol: 'POL',
      decimals: 18,
      name: 'Polygon',
      chainId: '0x89',
    });

    renderHookWithProvider(() => useInitialDestToken(), {
      state: initialState,
    });

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(getSwapDestToken('0x89'));
    });
  });

  it('falls through to the chain default dest when no source is anchored and no pair exists', async () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Unified,
    );
    (selectChainId as unknown as jest.Mock).mockReturnValue('0x1');
    (selectBip44DefaultPair as unknown as jest.Mock).mockReturnValue(undefined);
    (selectSourceToken as unknown as jest.Mock).mockReturnValue(undefined);

    renderHookWithProvider(() => useInitialDestToken(), {
      state: initialState,
    });

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(getSwapDestToken('0x1'));
    });
  });

  it('does not use the bip44 dest for a bitcoin source when no pair exists', () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Unified,
    );
    (selectChainId as unknown as jest.Mock).mockReturnValue(BtcScope.Mainnet);
    (selectBip44DefaultPair as unknown as jest.Mock).mockReturnValue(undefined);

    renderHookWithProvider(() => useInitialDestToken(mockBitcoinSourceToken), {
      state: initialState,
    });

    expect(setDestToken).not.toHaveBeenCalled();
  });

  it('sets the bip44 default pair dest asset when no source token is anchored yet', async () => {
    // Fresh Swaps entry: useInitialSourceToken applies the pair's source asset,
    // so the pair's dest asset is the matching half.
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Unified,
    );
    (selectChainId as unknown as jest.Mock).mockReturnValue('0x1');
    (selectSourceToken as unknown as jest.Mock).mockReturnValue(undefined);

    renderHookWithProvider(() => useInitialDestToken(), {
      state: initialState,
    });

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'mUSD', chainId: '0x1' }),
      );
    });
  });

  it('keeps the dest token on the source chain when the source is only set in Redux', async () => {
    // A fresh entry can have a source token pre-seeded in Redux without a
    // destination, so derive the destination from that source's chain.
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Unified,
    );
    (selectChainId as unknown as jest.Mock).mockReturnValue('0x1');
    (selectSourceToken as unknown as jest.Mock).mockReturnValue({
      address: '0x0000000000000000000000000000000000000000',
      symbol: 'BNB',
      decimals: 18,
      name: 'BNB',
      chainId: '0x38',
    });

    renderHookWithProvider(() => useInitialDestToken(), {
      state: initialState,
    });

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(getSwapDestToken('0x38'));
    });
    expect(setDestToken).not.toHaveBeenCalledWith(
      expect.objectContaining({ chainId: '0x1' }),
    );
  });

  it('consumes the initial destination token only once per mount', async () => {
    const firstToken: BridgeToken = {
      address: '0x0000000000000000000000000000000000000001',
      symbol: 'FIRST',
      name: 'First Token',
      decimals: 18,
      chainId: '0x1',
    };
    const secondToken: BridgeToken = {
      ...firstToken,
      address: '0x0000000000000000000000000000000000000002',
      symbol: 'SECOND',
      name: 'Second Token',
    };
    let initialDestToken = firstToken;
    const { rerender } = renderHookWithProvider(
      () => useInitialDestToken(mockSourceToken, initialDestToken),
      { state: initialState },
    );
    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(firstToken);
    });
    jest.mocked(setDestToken).mockClear();

    initialDestToken = secondToken;
    rerender(undefined);

    expect(setDestToken).not.toHaveBeenCalled();
  });

  it('consumes a new destination token when the initialization key changes', async () => {
    const firstToken: BridgeToken = {
      address: '0x0000000000000000000000000000000000000001',
      symbol: 'FIRST',
      name: 'First Token',
      decimals: 18,
      chainId: '0x1',
    };
    const secondToken: BridgeToken = {
      ...firstToken,
      address: '0x0000000000000000000000000000000000000002',
      symbol: 'SECOND',
      name: 'Second Token',
    };
    let initialDestToken = firstToken;
    let initializationKey = 'trace-1';
    const { rerender } = renderHookWithProvider(
      () =>
        useInitialDestToken(
          mockSourceToken,
          initialDestToken,
          initializationKey,
        ),
      { state: initialState },
    );
    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(firstToken);
    });
    jest.mocked(setDestToken).mockClear();

    initialDestToken = secondToken;
    initializationKey = 'trace-2';
    rerender(undefined);

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(secondToken);
    });
  });

  it('restores the default destination token for a new entry after state reset', async () => {
    (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
      BridgeViewMode.Unified,
    );
    (selectChainId as unknown as jest.Mock).mockReturnValue(SolScope.Mainnet);
    let initializationKey = 'trace-1';
    const { rerender, store } = renderHookWithProvider(
      () => useInitialDestToken(mockSourceToken, undefined, initializationKey),
      { state: initialState },
    );
    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledTimes(1);
    });
    jest.mocked(setDestToken).mockClear();

    act(() => {
      store.dispatch(resetBridgeState());
    });
    initializationKey = 'trace-2';
    rerender(undefined);

    await waitFor(() => {
      expect(setDestToken).toHaveBeenCalledWith(
        getSwapDestToken(SolScope.Mainnet),
      );
    });
  });

  describe('BIP44 Bitcoin functionality', () => {
    it('should set bip44 default pair dest asset when source token is Bitcoin and bip44DefaultPair exists', async () => {
      // Arrange - Bitcoin source token from Asset Details page
      (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
        BridgeViewMode.Unified,
      );
      // Set chainId to Bitcoin to ensure correct bip44 pair selection
      (selectChainId as unknown as jest.Mock).mockReturnValue(BtcScope.Mainnet);

      // Act - Bitcoin source token
      renderHookWithProvider(
        () => useInitialDestToken(mockBitcoinSourceToken),
        { state: initialState },
      );

      // Assert - Should set Ethereum as destination token based on bip44DefaultPair
      await waitFor(() => {
        expect(setDestToken).toHaveBeenCalledWith({
          symbol: 'ETH',
          name: 'Ethereum',
          address: '0x0000000000000000000000000000000000000000',
          decimals: 18,
          image:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/slip44/60.png',
          chainId: '0x1',
        });
      });
    });

    it('should set bip44 default pair dest asset when the Bitcoin source token only comes from Redux', async () => {
      // Bitcoin has no same-chain swap dest, so its default pair is Ethereum's
      // asset whether the source arrives on the route or is already in Redux.
      (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
        BridgeViewMode.Unified,
      );
      (selectChainId as unknown as jest.Mock).mockReturnValue(BtcScope.Mainnet);
      (selectSourceToken as unknown as jest.Mock).mockReturnValue(
        mockBitcoinSourceToken,
      );

      renderHookWithProvider(() => useInitialDestToken(), {
        state: initialState,
      });

      await waitFor(() => {
        expect(setDestToken).toHaveBeenCalledWith(
          expect.objectContaining({ symbol: 'ETH', chainId: '0x1' }),
        );
      });
    });
  });

  describe('money as default destination A/B test', () => {
    it('sets dest to the money token for treatment on first load', async () => {
      (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
        BridgeViewMode.Unified,
      );
      mockUseMoneyToken.mockReturnValue(mockMoneyToken);

      renderHookWithProvider(() => useInitialDestToken(mockSourceToken), {
        state: withAbTestFlag('treatment'),
      });

      await waitFor(() => {
        expect(setDestToken).toHaveBeenCalledWith(mockMoneyToken);
      });
    });

    it('keeps chain default dest for control when money token exists', async () => {
      (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
        BridgeViewMode.Swap,
      );
      (selectChainId as unknown as jest.Mock).mockReturnValue(SolScope.Mainnet);
      mockUseMoneyToken.mockReturnValue(mockMoneyToken);

      renderHookWithProvider(() => useInitialDestToken(mockSourceToken), {
        state: withAbTestFlag('control'),
      });

      await waitFor(() => {
        expect(setDestToken).toHaveBeenCalledWith(
          getSwapDestToken(SolScope.Mainnet),
        );
      });
      expect(setDestToken).not.toHaveBeenCalledWith(mockMoneyToken);
    });

    it('does not override an explicit initial dest token', async () => {
      const explicitDest: BridgeToken = {
        address: '0x0000000000000000000000000000000000000009',
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
        chainId: '0x1',
      };
      mockUseMoneyToken.mockReturnValue(mockMoneyToken);

      renderHookWithProvider(
        () => useInitialDestToken(mockSourceToken, explicitDest),
        { state: withAbTestFlag('treatment') },
      );

      await waitFor(() => {
        expect(setDestToken).toHaveBeenCalledWith(explicitDest);
      });
      expect(setDestToken).not.toHaveBeenCalledWith(mockMoneyToken);
    });

    it('does not set money dest when the source is a money token', async () => {
      (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
        BridgeViewMode.Unified,
      );
      (selectChainId as unknown as jest.Mock).mockReturnValue(SolScope.Mainnet);
      mockUseMoneyToken.mockReturnValue(mockMoneyToken);

      renderHookWithProvider(() => useInitialDestToken(mockMoneyToken), {
        state: withAbTestFlag('treatment'),
      });

      await waitFor(() => {
        expect(setDestToken).toHaveBeenCalled();
      });
      expect(setDestToken).not.toHaveBeenCalledWith(mockMoneyToken);
    });

    it('does not set dest while geolocation is loading', () => {
      (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
        BridgeViewMode.Unified,
      );
      mockUseMoneyToken.mockReturnValue(mockMoneyToken);

      renderHookWithProvider(() => useInitialDestToken(mockSourceToken), {
        state: withGeolocationStatus(withAbTestFlag('treatment'), 'loading'),
      });

      expect(setDestToken).not.toHaveBeenCalled();
    });

    it('sets an explicit dest token before money assignment is ready', async () => {
      const explicitDest: BridgeToken = {
        address: '0x0000000000000000000000000000000000000009',
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
        chainId: '0x1',
      };
      mockUseMoneyToken.mockReturnValue(mockMoneyToken);

      renderHookWithProvider(
        () => useInitialDestToken(mockSourceToken, explicitDest),
        {
          state: withGeolocationStatus(withAbTestFlag('treatment'), 'loading'),
        },
      );

      await waitFor(() => {
        expect(setDestToken).toHaveBeenCalledWith(explicitDest);
      });
    });

    it('sets chain default dest after the readiness timeout when flags have not loaded', () => {
      jest.useFakeTimers();
      (selectBridgeViewMode as unknown as jest.Mock).mockReturnValue(
        BridgeViewMode.Swap,
      );
      (selectChainId as unknown as jest.Mock).mockReturnValue(SolScope.Mainnet);

      try {
        renderHookWithProvider(() => useInitialDestToken(mockSourceToken), {
          state: withUnfetchedFlags(initialState),
        });

        expect(setDestToken).not.toHaveBeenCalled();

        act(() => {
          jest.advanceTimersByTime(MONEY_AS_DEFAULT_DEST_READY_TIMEOUT_MS);
        });

        expect(setDestToken).toHaveBeenCalledWith(
          getSwapDestToken(SolScope.Mainnet),
        );
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
