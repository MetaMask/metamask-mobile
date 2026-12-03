import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CaipAccountId } from '@metamask/utils';
import { useProvenLinkableSocialAccounts } from './useProvenLinkableSocialAccounts';
import type { LinkableSocialAccount } from './useLinkableSocialAccounts';

const EVM_A = '0xA000000000000000000000000000000000000001';
const EVM_B = '0xB000000000000000000000000000000000000002';

const row = (address: string): LinkableSocialAccount =>
  ({
    id: address,
    address,
    linkedAddresses: [`eip155:1:${address}` as CaipAccountId],
  }) as LinkableSocialAccount;

let mockRows: LinkableSocialAccount[] = [];
let mockUnlocked = true;
const mockFetchProfileAccounts = jest.fn();
let mockProfileId: string | undefined = 'p1';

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
    call: (...args: unknown[]): unknown => mockFetchProfileAccounts(...args),
  },
}));
jest.mock('../../../../util/social/useSocialProfileId', () => ({
  useSocialProfileId: (): unknown => ({
    profileId: mockProfileId,
    isLoading: false,
  }),
}));
jest.mock('../../../../util/Logger', () => ({ log: jest.fn() }));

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

describe('useProvenLinkableSocialAccounts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRows = [row(EVM_A), row(EVM_B)];
    mockUnlocked = true;
    mockProfileId = 'p1';
  });

  it('returns no rows while loading', () => {
    mockFetchProfileAccounts.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useProvenLinkableSocialAccounts(), {
      wrapper,
    });
    expect(result.current).toMatchObject({ accounts: [], status: 'loading' });
  });

  it('keeps only verified rows', async () => {
    mockFetchProfileAccounts.mockResolvedValue([
      { account: EVM_A, scopes: ['eip155:0'], verified: true },
      { account: EVM_B, scopes: ['eip155:0'], verified: false },
    ]);
    const { result } = renderHook(() => useProvenLinkableSocialAccounts(), {
      wrapper,
    });
    await waitFor(() => expect(result.current.status).toBe('filtered'));
    expect(mockFetchProfileAccounts).toHaveBeenCalledWith(
      'ProfileMetricsService:getAccounts',
    );
    expect(result.current.accounts.map((a) => a.address)).toEqual([EVM_A]);
    expect(result.current.totalRows).toBe(2);
  });

  it('reports none-proven when nothing is verified', async () => {
    mockFetchProfileAccounts.mockResolvedValue([]);
    const { result } = renderHook(() => useProvenLinkableSocialAccounts(), {
      wrapper,
    });
    await waitFor(() => expect(result.current.status).toBe('none-proven'));
    expect(result.current.accounts).toEqual([]);
  });

  it('returns every row without calling Auth when signed out', () => {
    mockProfileId = undefined;
    const { result } = renderHook(() => useProvenLinkableSocialAccounts(), {
      wrapper,
    });
    expect(result.current.status).toBe('fallback');
    expect(result.current.accounts).toHaveLength(2);
    expect(mockFetchProfileAccounts).not.toHaveBeenCalled();
  });

  it('falls back to every row when Auth fails', async () => {
    mockFetchProfileAccounts.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useProvenLinkableSocialAccounts(), {
      wrapper,
    });
    await waitFor(() => expect(result.current.status).toBe('fallback'), {
      timeout: 4000,
    });
    expect(result.current.accounts).toHaveLength(2);
  });
});
