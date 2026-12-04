import type { ProfileAccount } from '@metamask/profile-metrics-controller';
import type { CaipAccountId } from '@metamask/utils';
import {
  buildVerifiedAddressMatcher,
  deriveVerifiedRows,
  partitionVerifiedRows,
  toVerifiedAccountsSource,
  type VerifiedAccountsSource,
} from './verifiedAddresses';

const EVM = '0xAbC0000000000000000000000000000000000001';
const SOL = '8vQAcaseSensitiveSolanaAddress';
const id = (value: string): CaipAccountId => value as CaipAccountId;

const record = (
  account: string,
  scopes: string[],
  verified = true,
): ProfileAccount => ({ account, scopes, verified });

describe('buildVerifiedAddressMatcher', () => {
  it.each([
    ['exact scope', ['eip155:1'], `eip155:1:${EVM}`, true],
    ['exact scope, other chain', ['eip155:1'], `eip155:137:${EVM}`, false],
    ['eip155:0 wildcard', ['eip155:0'], `eip155:1:${EVM}`, true],
    ['eip155:0 wildcard, any chain', ['eip155:0'], `eip155:8453:${EVM}`, true],
    ['bare namespace', ['eip155'], `eip155:10:${EVM}`, true],
  ])('%s', (_name, scopes, candidate, expected) => {
    const isVerified = buildVerifiedAddressMatcher([record(EVM, scopes)]);
    expect(isVerified(id(candidate))).toBe(expected);
  });

  it('compares EVM addresses case-insensitively', () => {
    const isVerified = buildVerifiedAddressMatcher([
      record(EVM.toLowerCase(), ['eip155:0']),
    ]);
    expect(isVerified(id(`eip155:1:${EVM}`))).toBe(true);
  });

  it('compares Solana addresses case-sensitively', () => {
    const isVerified = buildVerifiedAddressMatcher([record(SOL, ['solana'])]);
    expect(isVerified(id(`solana:5eykt:${SOL}`))).toBe(true);
    expect(isVerified(id(`solana:5eykt:${SOL.toLowerCase()}`))).toBe(false);
  });

  it('does not let eip155:0 match other namespaces', () => {
    const isVerified = buildVerifiedAddressMatcher([record(SOL, ['eip155:0'])]);
    expect(isVerified(id(`solana:5eykt:${SOL}`))).toBe(false);
  });

  it('ignores unverified and missing records', () => {
    const isVerified = buildVerifiedAddressMatcher([
      record(EVM, ['eip155:0'], false),
    ]);
    expect(isVerified(id(`eip155:1:${EVM}`))).toBe(false);
    expect(isVerified(id('eip155:1:0xother'))).toBe(false);
  });

  it('rejects ids that are not CAIP-10 shaped', () => {
    const isVerified = buildVerifiedAddressMatcher([record(EVM, ['eip155:0'])]);
    expect(isVerified(id(EVM))).toBe(false);
  });
});

describe('partitionVerifiedRows', () => {
  const evmId = id(`eip155:1:${EVM}`);
  const solId = id(`solana:5eykt:${SOL}`);
  const btcId = id('bip122:000000000019d6689c085ae165831e93:bc1qexample');

  it('lists a row unverified when its EVM id is unverified', () => {
    const row = { linkedAddresses: [evmId] };
    expect(partitionVerifiedRows([row], () => false)).toEqual({
      verified: [],
      unverified: [row],
    });
  });

  it('lists a row unverified when its Solana id is unverified', () => {
    const row = { linkedAddresses: [evmId, solId] };
    expect(partitionVerifiedRows([row], (value) => value === evmId)).toEqual({
      verified: [],
      unverified: [row],
    });
  });

  it('lists a row verified when its EVM and Solana ids are verified', () => {
    const row = { linkedAddresses: [evmId, solId] };
    expect(partitionVerifiedRows([row], () => true)).toEqual({
      verified: [row],
      unverified: [],
    });
  });

  it('lists a row with no Solana id unverified even when its EVM id is verified', () => {
    const row = { linkedAddresses: [evmId] };
    expect(partitionVerifiedRows([row], (value) => value === evmId)).toEqual({
      verified: [],
      unverified: [row],
    });
  });

  it('ignores addresses on other namespaces and leaves them in the row', () => {
    const row = { linkedAddresses: [evmId, solId, btcId] };
    const result = partitionVerifiedRows(
      [row],
      (value) => value === evmId || value === solId,
    );
    expect(result.verified).toEqual([row]);
    expect(result.verified[0]).toBe(row);
  });

  it('lists a row with no EVM id unverified even when its Solana id is verified', () => {
    const row = { linkedAddresses: [solId] };
    expect(partitionVerifiedRows([row], () => true)).toEqual({
      verified: [],
      unverified: [row],
    });
  });

  it('lists a row with only other namespaces unverified', () => {
    const row = { linkedAddresses: [btcId] };
    expect(partitionVerifiedRows([row], () => true)).toEqual({
      verified: [],
      unverified: [row],
    });
  });

  it('keeps the order of both lists', () => {
    const pair = (n: string) => [
      id(`eip155:1:0x${n}`),
      id(`solana:5eykt:Sol${n}`),
    ];
    const rows = [
      { linkedAddresses: pair('a') },
      { linkedAddresses: pair('b') },
      { linkedAddresses: pair('c') },
      { linkedAddresses: pair('d') },
    ];
    const verifiedIds = new Set([...pair('b'), ...pair('d')]);
    expect(
      partitionVerifiedRows(rows, (value) => verifiedIds.has(value)),
    ).toEqual({
      verified: [rows[1], rows[3]],
      unverified: [rows[0], rows[2]],
    });
  });

  it('keeps an unverified row that `keep` selects as verified, unchanged', () => {
    const current = { linkedAddresses: [evmId, solId] };
    const other = { linkedAddresses: [id('eip155:1:0xOther')] };
    const result = partitionVerifiedRows(
      [current, other],
      () => false,
      (row) => row === current,
    );
    expect(result).toEqual({ verified: [current], unverified: [other] });
    expect(result.verified[0]).toBe(current);
  });

  it('puts a row with no linked addresses in unverified', () => {
    const row = { linkedAddresses: [] };
    expect(partitionVerifiedRows([row], () => true)).toEqual({
      verified: [],
      unverified: [row],
    });
  });
});

describe('toVerifiedAccountsSource', () => {
  const accounts = [record(EVM, ['eip155:0'])];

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
  const rows = [
    { linkedAddresses: [id(`eip155:1:${EVM}`), id(`solana:5eykt:${SOL}`)] },
    {
      linkedAddresses: [
        id('eip155:1:0xOther'),
        id('solana:5eykt:OtherSolanaAddress'),
      ],
    },
  ];
  const bothVerified = [record(EVM, ['eip155:0']), record(SOL, ['solana'])];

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
