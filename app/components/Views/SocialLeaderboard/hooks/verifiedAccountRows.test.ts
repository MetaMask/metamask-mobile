import type { VerifiableRow } from '#app/core/Social';
import { createProfileAccount } from '#app/core/Social/testUtils';
import {
  deriveVerifiedRows,
  toVerifiedAccountsSource,
  type VerifiedAccountsSource,
} from './verifiedAccountRows';

const EVM = '0xAbC0000000000000000000000000000000000001';
const SOL = '8vQAcaseSensitiveSolanaAddress';

describe('toVerifiedAccountsSource', () => {
  const accounts = [createProfileAccount(EVM, ['eip155:0'])];

  it.each<
    [
      string,
      Parameters<typeof toVerifiedAccountsSource>[0],
      VerifiedAccountsSource,
    ]
  >([
    [
      'loading while the profile id resolves',
      {
        isProfileIdLoading: true,
        profileId: undefined,
        isError: false,
        accounts: undefined,
      },
      { status: 'loading' },
    ],
    [
      'unavailable when signed out',
      {
        isProfileIdLoading: false,
        profileId: undefined,
        isError: false,
        accounts: undefined,
      },
      { status: 'unavailable' },
    ],
    [
      'unavailable when the request failed',
      {
        isProfileIdLoading: false,
        profileId: 'p1',
        isError: true,
        accounts: undefined,
      },
      { status: 'unavailable' },
    ],
    [
      'ready with the last list when a refetch failed',
      { isProfileIdLoading: false, profileId: 'p1', isError: true, accounts },
      { status: 'ready', accounts },
    ],
    [
      'loading while the request is pending',
      {
        isProfileIdLoading: false,
        profileId: 'p1',
        isError: false,
        accounts: undefined,
      },
      { status: 'loading' },
    ],
    [
      'ready once the request returned',
      { isProfileIdLoading: false, profileId: 'p1', isError: false, accounts },
      { status: 'ready', accounts },
    ],
  ])('%s', (_name, input, expected) => {
    expect(toVerifiedAccountsSource(input)).toEqual(expected);
  });
});

describe('deriveVerifiedRows', () => {
  const rows: VerifiableRow[] = [
    { linkedAddresses: [`eip155:1:${EVM}`, `solana:5eykt:${SOL}`] },
    {
      linkedAddresses: ['eip155:1:0xOther', 'solana:5eykt:OtherSolanaAddress'],
    },
  ];
  const bothVerified = [
    createProfileAccount(EVM, ['eip155:0']),
    createProfileAccount(SOL, ['solana']),
  ];

  it('offers no rows and lists none as unsupported while loading', () => {
    expect(deriveVerifiedRows(rows, { status: 'loading' })).toEqual({
      accounts: [],
      unsupportedAccounts: [],
      isLoading: true,
    });
  });

  it('offers every row while loading when asked to show them', () => {
    expect(
      deriveVerifiedRows(
        rows,
        { status: 'loading' },
        { showWhileLoading: true },
      ),
    ).toEqual({ accounts: rows, unsupportedAccounts: [], isLoading: true });
  });

  it('offers every row, none unsupported, when Auth is unavailable', () => {
    expect(deriveVerifiedRows(rows, { status: 'unavailable' })).toEqual({
      accounts: rows,
      unsupportedAccounts: [],
      isLoading: false,
    });
  });

  it('splits verified from unsupported rows when ready', () => {
    expect(
      deriveVerifiedRows(rows, {
        status: 'ready',
        accounts: bothVerified,
      }),
    ).toEqual({
      accounts: [rows[0]],
      unsupportedAccounts: [rows[1]],
      isLoading: false,
    });
  });

  it('keeps the rows `keep` selects verified when ready, in their original order', () => {
    expect(
      deriveVerifiedRows(
        rows,
        { status: 'ready', accounts: bothVerified },
        { keep: (row) => row === rows[1] },
      ),
    ).toEqual({
      accounts: [rows[0], rows[1]],
      unsupportedAccounts: [],
      isLoading: false,
    });
  });

  it('lists every row as unsupported when nothing is verified', () => {
    expect(deriveVerifiedRows(rows, { status: 'ready', accounts: [] })).toEqual(
      { accounts: [], unsupportedAccounts: rows, isLoading: false },
    );
  });
});
