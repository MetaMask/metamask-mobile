import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ProfileAccount } from '@metamask/profile-sync-controller/sdk';
import { useLogSocialQueryError } from '../../../../util/social/socialServiceTelemetry';
import type { LinkableSocialAccount } from './useLinkableSocialAccounts';
import {
  partitionByVerification,
  useVerifiedSocialAccounts,
} from './useVerifiedSocialAccounts';

const mockGetProfileAccounts = jest.fn();

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      AuthenticationController: {
        getProfileAccounts: (): unknown => mockGetProfileAccounts(),
      },
    },
  },
}));

jest.mock('../../../../util/social/socialServiceTelemetry', () => ({
  useLogSocialQueryError: jest.fn(),
}));

const VERIFIED_ADDRESS = '0x00000000000000000000000000000000000000Aa';
const UNVERIFIED_ADDRESS = '0x00000000000000000000000000000000000000Bb';
const UNLISTED_ADDRESS = '0x00000000000000000000000000000000000000Cc';

const row = (id: string, address: string): LinkableSocialAccount => ({
  id,
  name: id,
  address,
  balanceLabel: '',
  linkedAddresses: [`eip155:1:${address}`],
  accountGroup: null,
  walletTitle: '',
});

const profileAccount = (
  account: string,
  verified: boolean,
): ProfileAccount => ({
  account,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  profile_id: 'profile-1',
  verified,
});

const verifiedRow = row('verified', VERIFIED_ADDRESS);
const unverifiedRow = row('unverified', UNVERIFIED_ADDRESS);
const unlistedRow = row('unlisted', UNLISTED_ADDRESS);
const ROWS = [verifiedRow, unverifiedRow, unlistedRow];

const PROFILE_ACCOUNTS = [
  profileAccount(VERIFIED_ADDRESS.toLowerCase(), true),
  profileAccount(UNVERIFIED_ADDRESS, false),
];

const createWrapper = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return ({ children }: { children: React.ReactNode }): React.ReactElement =>
    React.createElement(QueryClientProvider, { client }, children);
};

describe('partitionByVerification', () => {
  it('keeps only rows whose address the profile verified, ignoring address case', () => {
    const result = partitionByVerification(ROWS, PROFILE_ACCOUNTS);

    expect(result.verifiedAccounts).toEqual([verifiedRow]);
    expect(result.unverifiedAccounts).toEqual([unverifiedRow, unlistedRow]);
  });

  describe('account groups with non-EVM addresses', () => {
    const SOLANA_SCOPE = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
    const SOLANA_ADDRESS = '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV';
    const BITCOIN_ADDRESS = 'bc1q5cwyrjn2cvxuskex5ed68xl3m4c7007yjn09rq';
    const TRON_ADDRESS = 'TCXrZ9gYkLvoNH4FLhF8YZuNAP3Bh9UxDg';

    const groupRow: LinkableSocialAccount = {
      ...verifiedRow,
      linkedAddresses: [
        `eip155:1:${VERIFIED_ADDRESS}`,
        `${SOLANA_SCOPE}:${SOLANA_ADDRESS}`,
        `bip122:000000000019d6689c085ae165831e93:${BITCOIN_ADDRESS}`,
        `tron:728126428:${TRON_ADDRESS}`,
      ],
    };

    it('keeps a row whose EVM and Solana addresses are verified, whatever its Bitcoin and Tron status', () => {
      const result = partitionByVerification(
        [groupRow],
        [
          profileAccount(VERIFIED_ADDRESS, true),
          profileAccount(SOLANA_ADDRESS, true),
          profileAccount(BITCOIN_ADDRESS, false),
          profileAccount(TRON_ADDRESS, false),
        ],
      );

      expect(result.verifiedAccounts).toEqual([groupRow]);
    });

    it('moves a row with a verified EVM address but an unverified Solana address to unverified', () => {
      const result = partitionByVerification(
        [groupRow],
        [
          profileAccount(VERIFIED_ADDRESS, true),
          profileAccount(SOLANA_ADDRESS, false),
        ],
      );

      expect(result.verifiedAccounts).toEqual([]);
      expect(result.unverifiedAccounts).toEqual([groupRow]);
    });

    it('moves a row whose Solana address is not listed to unverified', () => {
      const result = partitionByVerification(
        [groupRow],
        [profileAccount(VERIFIED_ADDRESS, true)],
      );

      expect(result.unverifiedAccounts).toEqual([groupRow]);
    });

    it('matches Solana addresses with their exact case', () => {
      const result = partitionByVerification(
        [groupRow],
        [
          profileAccount(VERIFIED_ADDRESS, true),
          profileAccount(SOLANA_ADDRESS.toLowerCase(), true),
        ],
      );

      expect(result.unverifiedAccounts).toEqual([groupRow]);
    });
  });

  it('keeps every row linkable when the profile accounts are unavailable', () => {
    const result = partitionByVerification(ROWS, null);

    expect(result.verifiedAccounts).toEqual(ROWS);
    expect(result.unverifiedAccounts).toEqual([]);
  });
});

describe('useVerifiedSocialAccounts', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('returns no rows until the profile accounts load', () => {
    mockGetProfileAccounts.mockReturnValue(new Promise(() => undefined));

    const { result } = renderHook(() => useVerifiedSocialAccounts(ROWS), {
      wrapper: createWrapper(),
    });

    expect(result.current).toEqual({
      verifiedAccounts: [],
      unverifiedAccounts: [],
      isPending: true,
    });
  });

  it('splits rows by the verified flag once the profile accounts load', async () => {
    mockGetProfileAccounts.mockResolvedValue(PROFILE_ACCOUNTS);

    const { result } = renderHook(() => useVerifiedSocialAccounts(ROWS), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.verifiedAccounts).toEqual([verifiedRow]);
    });
    expect(result.current.unverifiedAccounts).toEqual([
      unverifiedRow,
      unlistedRow,
    ]);
    expect(result.current.isPending).toBe(false);
  });

  it('keeps every row linkable and reports the failure when the request fails', async () => {
    const error = new Error('network down');
    mockGetProfileAccounts.mockRejectedValue(error);

    const { result } = renderHook(() => useVerifiedSocialAccounts(ROWS), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.verifiedAccounts).toEqual(ROWS);
    });
    expect(result.current.unverifiedAccounts).toEqual([]);
    expect(useLogSocialQueryError).toHaveBeenLastCalledWith(
      error,
      expect.objectContaining({
        surface: 'profile_onboarding',
        endpoint: 'profile_accounts',
      }),
    );
  });

  it('stays pending without requesting profile accounts when disabled', () => {
    const { result } = renderHook(
      () => useVerifiedSocialAccounts(ROWS, { enabled: false }),
      { wrapper: createWrapper() },
    );

    expect(mockGetProfileAccounts).not.toHaveBeenCalled();
    expect(result.current.isPending).toBe(true);
  });
});
