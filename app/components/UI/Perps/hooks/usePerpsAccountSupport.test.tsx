import React from 'react';
import Logger from '../../../../util/Logger';
import { Provider } from 'react-redux';
import { configureStore, createAction, createReducer } from '@reduxjs/toolkit';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type {
  GetAccountSupportParams,
  PerpsAccountSupport,
  PerpsProviderType,
} from '@metamask/perps-controller';
import { usePerpsAccountSupport } from './usePerpsAccountSupport';

const mockNetworkTier = jest.fn();
const mockHardwareTier = jest.fn();
jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetworkTier(),
}));
jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: () => mockHardwareTier(),
}));
jest.mock('../selectors/selectedAccountAddress', () => ({
  selectPerpsSelectedAccountAddress: (state: { signer: string }) =>
    state.signer,
}));
jest.mock('../../../../util/Logger', () => ({ error: jest.fn() }));
const mockGetAccountSupport = jest.fn();
const mockTrace = jest.fn();
const mockEndTrace = jest.fn();

jest.mock('../../../../util/trace', () => ({
  ...jest.requireActual('../../../../util/trace'),
  trace: (...args: unknown[]) => mockTrace(...args),
  endTrace: (...args: unknown[]) => mockEndTrace(...args),
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      getAccountSupport: (params?: GetAccountSupportParams) =>
        mockGetAccountSupport(params),
    },
  },
}));

interface SupportContext {
  address: string;
  provider: PerpsProviderType;
  isTestnet: boolean;
}

const DEFAULT_CONTEXT: SupportContext = {
  address: '0xabc',
  provider: 'hyperliquid',
  isTestnet: false,
};

const buildState = ({ address, provider, isTestnet }: SupportContext) => ({
  signer: address,
  engine: {
    backgroundState: {
      AccountsController: {
        internalAccounts: {
          selectedAccount: 'account-1',
          accounts: { 'account-1': { id: 'account-1', address } },
        },
      },
      PerpsController: { activeProvider: provider, isTestnet },
    },
  },
});

const setContext = createAction<Partial<SupportContext>>('test/setContext');

const renderAccountSupport = (
  options?: Parameters<typeof usePerpsAccountSupport>[2],
) => {
  let context = DEFAULT_CONTEXT;
  const store = configureStore({
    reducer: createReducer(buildState(context), (builder) => {
      builder.addCase(setContext, (_state, action) => {
        context = { ...context, ...action.payload };
        return buildState(context);
      });
    }),
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  const hook = renderHook(
    () => usePerpsAccountSupport('test-screen', undefined, options),
    {
      wrapper,
    },
  );

  return {
    ...hook,
    changeContext: (change: Partial<SupportContext>) =>
      act(() => {
        store.dispatch(setContext(change));
      }),
  };
};

const holdNextSupportRead = () => {
  let resolveSupport: (support: PerpsAccountSupport) => void = () => undefined;
  mockGetAccountSupport.mockReturnValueOnce(
    new Promise<PerpsAccountSupport>((resolve) => {
      resolveSupport = resolve;
    }),
  );
  return (support: PerpsAccountSupport) => resolveSupport(support);
};

describe('usePerpsAccountSupport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAccountSupport.mockResolvedValue({ isSupported: true });
  });

  it('prefetches account support without opening the modal', async () => {
    const { result } = renderAccountSupport();

    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalledTimes(1));

    expect(result.current.unsupportedContentKey).toBeNull();
  });

  it('does not present an unsupported result after its order attempt retires', async () => {
    const { result } = renderAccountSupport({ skipPrefetch: true });
    const resolve = holdNextSupportRead();
    let retired = false;
    const decision = result.current.checkAccountSupport('hyperliquid', {
      isRetired: () => retired,
    });
    retired = true;
    await act(async () => {
      resolve({ isSupported: false, reason: 'multi_sig_account' });
      expect(await decision).toBe('stale');
    });
    expect(result.current.unsupportedContentKey).toBeNull();
  });

  it('skips the prefetch when skipPrefetch is set', async () => {
    renderAccountSupport({ skipPrefetch: true });

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockGetAccountSupport).not.toHaveBeenCalled();
  });

  it('fails open on a prefetch failure without reporting an error', async () => {
    mockGetAccountSupport.mockRejectedValueOnce(
      new Error('PROVIDER_LIFECYCLE_STALE'),
    );
    const { result } = renderAccountSupport();

    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalledTimes(1));

    expect(Logger.error).not.toHaveBeenCalled();
    expect(result.current.unsupportedContentKey).toBeNull();

    // The action-time read still reports.
    mockGetAccountSupport.mockRejectedValueOnce(
      new Error('PROVIDER_LIFECYCLE_STALE'),
    );
    await act(async () => {
      await result.current.checkAccountSupport('hyperliquid');
    });
    expect(Logger.error).toHaveBeenCalledTimes(1);
  });

  it('blocks an action and opens the modal for a multi-signature account', async () => {
    mockGetAccountSupport.mockResolvedValue({
      isSupported: false,
      reason: 'multi_sig_account',
    });
    const { result } = renderAccountSupport();

    let support = 'supported';
    await act(async () => {
      support = await result.current.checkAccountSupport('hyperliquid');
    });

    expect(support).toBe('unsupported');
    expect(mockGetAccountSupport).toHaveBeenLastCalledWith({
      providerId: 'hyperliquid',
    });
    expect(result.current.unsupportedContentKey).toBe('account_not_supported');
  });

  it.each([
    { name: 'account', change: { address: '0xdef' } },
    { name: 'network', change: { isTestnet: true } },
    { name: 'provider', change: { provider: 'lighter' as const } },
  ])(
    'hides the explanation when the $name changes while the next read is pending',
    async ({ change }) => {
      mockGetAccountSupport.mockResolvedValue({
        isSupported: false,
        reason: 'multi_sig_account',
      });
      const hook = renderAccountSupport();
      await act(async () => {
        await hook.result.current.checkAccountSupport();
      });
      expect(hook.result.current.unsupportedContentKey).toBe(
        'account_not_supported',
      );
      holdNextSupportRead();

      hook.changeContext(change);

      expect(hook.result.current.unsupportedContentKey).toBeNull();
    },
  );

  it('checks the requested execution provider instead of the default provider', async () => {
    mockGetAccountSupport.mockImplementation(
      async (params?: GetAccountSupportParams): Promise<PerpsAccountSupport> =>
        params?.providerId === 'lighter'
          ? { isSupported: true }
          : { isSupported: false, reason: 'multi_sig_account' },
    );
    const { result } = renderAccountSupport();

    let support = 'stale';
    await act(async () => {
      support = await result.current.checkAccountSupport('lighter');
    });

    expect(support).toBe('supported');
    expect(mockGetAccountSupport).toHaveBeenLastCalledWith({
      providerId: 'lighter',
    });
    expect(result.current.unsupportedContentKey).toBeNull();
  });

  it.each([
    { name: 'account', change: { address: '0xdef' } },
    { name: 'network', change: { isTestnet: true } },
    {
      name: 'default provider route',
      change: { provider: 'lighter' as const },
    },
  ])(
    'returns stale when the $name changes during a default-route check',
    async ({ change }) => {
      const hook = renderAccountSupport();
      await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalled());
      const resolveSupport = holdNextSupportRead();

      let checkPromise: Promise<string> = Promise.resolve('supported');
      act(() => {
        checkPromise = hook.result.current.checkAccountSupport();
      });
      hook.changeContext(change);
      let support = 'supported';
      await act(async () => {
        resolveSupport({ isSupported: true });
        support = await checkPromise;
      });

      expect(support).toBe('stale');
      expect(hook.result.current.unsupportedContentKey).toBeNull();
    },
  );

  it('returns stale when the watched signing venue changes during an explicit check', async () => {
    const hook = renderAccountSupport();
    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalled());
    hook.changeContext({ provider: 'lighter' });
    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalledTimes(2));
    const resolveSupport = holdNextSupportRead();

    let checkPromise: Promise<string> = Promise.resolve('supported');
    act(() => {
      checkPromise = hook.result.current.checkAccountSupport('lighter', {
        bindActiveProvider: true,
      });
    });
    hook.changeContext({ provider: 'hyperliquid' });
    let support = 'supported';
    await act(async () => {
      resolveSupport({ isSupported: false, reason: 'multi_sig_account' });
      support = await checkPromise;
    });

    expect(support).toBe('stale');
    expect(hook.result.current.unsupportedContentKey).toBeNull();
  });

  it('opens the modal when the watched signing venue stays unsupported', async () => {
    const hook = renderAccountSupport();
    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalled());
    const resolveSupport = holdNextSupportRead();

    let checkPromise: Promise<string> = Promise.resolve('supported');
    act(() => {
      checkPromise = hook.result.current.checkAccountSupport('hyperliquid', {
        bindActiveProvider: true,
      });
    });
    let support = 'supported';
    await act(async () => {
      resolveSupport({ isSupported: false, reason: 'multi_sig_account' });
      support = await checkPromise;
    });

    expect(support).toBe('unsupported');
    expect(hook.result.current.unsupportedContentKey).toBe(
      'account_not_supported',
    );
  });

  it('keeps an explicit execution route current when only the default provider changes', async () => {
    const hook = renderAccountSupport();
    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalled());
    const resolveSupport = holdNextSupportRead();

    let checkPromise: Promise<string> = Promise.resolve('stale');
    act(() => {
      checkPromise = hook.result.current.checkAccountSupport('lighter');
    });
    hook.changeContext({ provider: 'lighter' });
    let support = 'stale';
    await act(async () => {
      resolveSupport({ isSupported: true });
      support = await checkPromise;
    });

    expect(support).toBe('supported');
  });

  it('returns unmounted when the caller unmounts during a supported check', async () => {
    const hook = renderAccountSupport();
    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalled());
    const resolveSupport = holdNextSupportRead();

    let checkPromise: Promise<string> = Promise.resolve('supported');
    act(() => {
      checkPromise = hook.result.current.checkAccountSupport();
    });
    hook.unmount();
    let support = 'supported';
    await act(async () => {
      resolveSupport({ isSupported: true });
      support = await checkPromise;
    });

    expect(support).toBe('unmounted');
  });

  it('returns unsupported when the caller unmounts during an unsupported check', async () => {
    const hook = renderAccountSupport();
    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalled());
    const resolveSupport = holdNextSupportRead();

    let checkPromise: Promise<string> = Promise.resolve('supported');
    act(() => {
      checkPromise = hook.result.current.checkAccountSupport();
    });
    hook.unmount();
    let support = 'supported';
    await act(async () => {
      resolveSupport({ isSupported: false, reason: 'multi_sig_account' });
      support = await checkPromise;
    });

    expect(support).toBe('unsupported');
    expect(hook.result.current.unsupportedContentKey).toBeNull();
  });

  it('returns stale when the account changes before the caller unmounts', async () => {
    const hook = renderAccountSupport();
    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalled());
    const resolveSupport = holdNextSupportRead();

    let checkPromise: Promise<string> = Promise.resolve('supported');
    act(() => {
      checkPromise = hook.result.current.checkAccountSupport();
    });
    hook.changeContext({ address: '0xdef' });
    hook.unmount();
    let support = 'supported';
    await act(async () => {
      resolveSupport({ isSupported: true });
      support = await checkPromise;
    });

    expect(support).toBe('stale');
  });

  it('returns stale when the account changes after the caller unmounts', async () => {
    const hook = renderAccountSupport();
    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalled());
    const resolveSupport = holdNextSupportRead();

    let checkPromise: Promise<string> = Promise.resolve('supported');
    act(() => {
      checkPromise = hook.result.current.checkAccountSupport();
    });
    hook.unmount();
    hook.changeContext({ address: '0xdef' });
    let support = 'supported';
    await act(async () => {
      resolveSupport({ isSupported: true });
      support = await checkPromise;
    });

    expect(support).toBe('stale');
  });

  it('does not trace the background prefetch', async () => {
    renderAccountSupport();

    await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalledTimes(1));

    expect(mockTrace).not.toHaveBeenCalled();
  });

  it.each([
    {
      outcome: 'unsupported',
      read: () =>
        mockGetAccountSupport.mockResolvedValue({
          isSupported: false,
          reason: 'multi_sig_account',
        }),
    },
    {
      outcome: 'supported',
      read: () =>
        mockGetAccountSupport.mockRejectedValue(new Error('Unavailable')),
    },
  ])(
    'measures an action-time check that ends $outcome in a named trace',
    async ({ outcome, read }) => {
      read();
      const { result } = renderAccountSupport();
      await waitFor(() => expect(mockGetAccountSupport).toHaveBeenCalled());

      await act(async () => {
        await result.current.checkAccountSupport('lighter');
      });

      expect(mockTrace).toHaveBeenCalledTimes(1);
      const [traceRequest] = mockTrace.mock.calls[0];
      expect(traceRequest).toEqual(
        expect.objectContaining({
          name: 'Perps Account Support Check',
          op: 'perps.operation',
          tags: { provider: 'lighter', source: 'test-screen' },
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith({
        name: 'Perps Account Support Check',
        id: traceRequest.id,
        data: { result: outcome },
      });
    },
  );

  it('fails open when the support query fails', async () => {
    mockGetAccountSupport.mockRejectedValue(new Error('Network unavailable'));
    const { result } = renderAccountSupport();

    let support = 'stale';
    await act(async () => {
      support = await result.current.checkAccountSupport();
    });

    expect(support).toBe('supported');
    expect(Logger.error).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        context: {
          name: 'usePerpsAccountSupport.readAccountSupport',
          data: { providerId: 'hyperliquid', network: 'mainnet' },
        },
      }),
    );
    expect(result.current.unsupportedContentKey).toBeNull();
  });

  it.each([
    ['NONE', 'HIGH'],
    ['SLOW_CELLULAR', 'LOW'],
  ])(
    'skips prefetch on %s and %s without skipping the action check',
    async (network, hardware) => {
      mockNetworkTier.mockReturnValue(network);
      mockHardwareTier.mockReturnValue(hardware);
      const { result } = renderAccountSupport();
      expect(mockGetAccountSupport).not.toHaveBeenCalled();
      await act(async () => {
        await result.current.checkAccountSupport();
      });
      expect(mockGetAccountSupport).toHaveBeenCalledTimes(1);
    },
  );
});
