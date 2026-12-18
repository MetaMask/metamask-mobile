import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from '@tanstack/react-query';
import type { CaipAccountId } from '@metamask/utils';
import { useVerifiedLinkableSocialAccounts } from './useVerifiedLinkableSocialAccounts';
import { verifiedAccountsQueryKey } from './verifiedAccountsQueries';
import type { LinkableSocialAccount } from './useLinkableSocialAccounts';

const EVM_A = '0xA000000000000000000000000000000000000001';
const EVM_B = '0xB000000000000000000000000000000000000002';

const SOL_A = 'SolanaAddressA1111111111111111111111111';
const SOL_B = 'SolanaAddressB2222222222222222222222222';

const row = (address: string, solana: string): LinkableSocialAccount =>
  ({
    id: address,
    address,
    linkedAddresses: [
      `eip155:1:${address}` as CaipAccountId,
      `solana:5eykt:${solana}` as CaipAccountId,
    ],
  }) as LinkableSocialAccount;

let mockRows: LinkableSocialAccount[] = [];
let mockUnlocked = true;
let mockProfileId: string | undefined = 'p1';
const mockMessengerCall = jest.fn();
const mockLoggerError = jest.fn();

jest.mock('./useLinkableSocialAccounts', () => ({
  useLinkableSocialAccounts: (): unknown => mockRows,
}));
jest.mock('react-redux', () => ({
  useSelector: (): boolean => mockUnlocked,
}));
jest.mock('../../../../selectors/keyringController', () => ({
  selectIsUnlocked: function selectIsUnlocked(): boolean {
    return true;
  },
}));
jest.mock('../../../../core/Engine', () => ({
  controllerMessenger: {
    call: (...args: unknown[]): unknown => mockMessengerCall(...args),
  },
}));
jest.mock(
  '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId',
  () => ({
    useSocialProfileId: (): unknown => ({
      profileId: mockProfileId,
      isLoading: false,
    }),
  }),
);
jest.mock('../../../../util/Logger', () => ({
  error: (...args: unknown[]): unknown => mockLoggerError(...args),
}));

const wrapper = ({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

describe('useVerifiedLinkableSocialAccounts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRows = [row(EVM_A, SOL_A), row(EVM_B, SOL_B)];
    mockUnlocked = true;
    mockProfileId = 'p1';
  });

  it('returns no rows while loading', () => {
    mockMessengerCall.mockReturnValue(new Promise(() => undefined));

    const { result } = renderHook(() => useVerifiedLinkableSocialAccounts(), {
      wrapper,
    });

    expect(result.current).toEqual({
      accounts: [],
      unsupportedAccounts: [],
      isLoading: true,
    });
  });

  it('keeps only the rows Auth verified', async () => {
    mockMessengerCall.mockResolvedValue([
      { account: EVM_A, scopes: ['eip155:0'], verified: true },
      { account: EVM_B, scopes: ['eip155:0'], verified: false },
      { account: SOL_A, scopes: ['solana'], verified: true },
      { account: SOL_B, scopes: ['solana'], verified: false },
    ]);

    const { result } = renderHook(() => useVerifiedLinkableSocialAccounts(), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'ProfileMetricsService:fetchVerifiedAccounts',
    );
    expect(result.current.accounts.map((a) => a.address)).toEqual([EVM_A]);
    expect(result.current.unsupportedAccounts.map((a) => a.address)).toEqual([
      EVM_B,
    ]);
  });

  it('keeps the row of the current link even when it is unverified', async () => {
    mockMessengerCall.mockResolvedValue([
      { account: EVM_A, scopes: ['eip155:0'], verified: true },
      { account: SOL_A, scopes: ['solana'], verified: true },
    ]);

    const { result } = renderHook(
      () => useVerifiedLinkableSocialAccounts({ keepAddress: EVM_B }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.accounts.map((a) => a.address)).toEqual([
      EVM_A,
      EVM_B,
    ]);
  });

  it('returns every row while loading when asked to show them', () => {
    mockMessengerCall.mockReturnValue(new Promise(() => undefined));

    const { result } = renderHook(
      () => useVerifiedLinkableSocialAccounts({ showWhileLoading: true }),
      { wrapper },
    );

    expect(result.current).toEqual({
      accounts: mockRows,
      unsupportedAccounts: [],
      isLoading: true,
    });
  });

  it('returns every row without calling Auth when signed out', () => {
    mockProfileId = undefined;

    const { result } = renderHook(() => useVerifiedLinkableSocialAccounts(), {
      wrapper,
    });

    expect(result.current).toEqual({
      accounts: mockRows,
      unsupportedAccounts: [],
      isLoading: false,
    });
    expect(mockMessengerCall).not.toHaveBeenCalled();
  });

  it('returns every row when Auth fails', async () => {
    mockMessengerCall.mockRejectedValue(new Error('boom'));

    const { result } = renderHook(() => useVerifiedLinkableSocialAccounts(), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false), {
      timeout: 4000,
    });
    expect(result.current.accounts).toEqual(mockRows);
  });

  it('reports the failed operation without the raw account error', async () => {
    mockMessengerCall.mockRejectedValue(new Error(`Cannot verify ${EVM_A}`));

    const { result } = renderHook(() => useVerifiedLinkableSocialAccounts(), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false), {
      timeout: 4000,
    });
    await waitFor(() =>
      expect(mockLoggerError).toHaveBeenCalledWith(
        new Error('Social operation failed'),
        {
          tags: {
            feature: 'social',
            operation: 'fetch_profile_accounts',
            kind: 'unknown',
          },
        },
      ),
    );
  });

  it('returns every row when the device is offline', async () => {
    onlineManager.setOnline(false);
    mockMessengerCall.mockRejectedValue(new Error('offline'));

    try {
      const { result } = renderHook(() => useVerifiedLinkableSocialAccounts(), {
        wrapper,
      });

      await waitFor(() => expect(result.current.isLoading).toBe(false), {
        timeout: 4000,
      });
      expect(result.current.accounts).toEqual(mockRows);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('keeps using the verified list when a later refetch fails', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const sharedWrapper = ({
      children,
    }: {
      children: React.ReactNode;
    }): React.ReactElement => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    mockMessengerCall.mockResolvedValueOnce([
      { account: EVM_A, scopes: ['eip155:0'], verified: true },
      { account: SOL_A, scopes: ['solana'], verified: true },
    ]);
    const { result } = renderHook(() => useVerifiedLinkableSocialAccounts(), {
      wrapper: sharedWrapper,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    mockMessengerCall.mockRejectedValue(new Error('boom'));
    await act(async () => {
      await client.refetchQueries({ queryKey: verifiedAccountsQueryKey('p1') });
    });
    // The hook reports the failure only once it has rendered with the error,
    // so this is the point where it has seen the failed refetch.
    await waitFor(() => expect(mockLoggerError).toHaveBeenCalled());

    // The refetch failed, yet the list from the first read is still cached.
    const state = client.getQueryState(verifiedAccountsQueryKey('p1'));
    expect(state?.status).toBe('error');
    expect(state?.data).toBeDefined();
    expect(result.current.accounts.map((a) => a.address)).toEqual([EVM_A]);
    expect(result.current.unsupportedAccounts.map((a) => a.address)).toEqual([
      EVM_B,
    ]);
  });
});
