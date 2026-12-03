import type { ProfileAccount } from '@metamask/profile-metrics-controller';
import type { CaipAccountId } from '@metamask/utils';
import {
  buildVerifiedAddressMatcher,
  deriveVerifiedRows,
  filterVerifiedRows,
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

describe('filterVerifiedRows', () => {
  const evmId = id(`eip155:1:${EVM}`);
  const solId = id(`solana:5eykt:${SOL}`);

  it('drops rows whose EVM id is unverified', () => {
    expect(
      filterVerifiedRows([{ linkedAddresses: [evmId] }], () => false),
    ).toEqual([]);
  });

  it('drops unverified non-EVM ids but keeps the row', () => {
    const rows = [{ linkedAddresses: [evmId, solId] }];
    expect(filterVerifiedRows(rows, (value) => value === evmId)).toEqual([
      { linkedAddresses: [evmId] },
    ]);
  });

  it('finds the EVM id wherever it sits and keeps the order', () => {
    const otherSolId = id('solana:5eykt:OtherSolanaAddress');
    const rows = [{ linkedAddresses: [solId, evmId, otherSolId] }];
    expect(filterVerifiedRows(rows, (value) => value !== solId)).toEqual([
      { linkedAddresses: [evmId, otherSolId] },
    ]);
  });

  it('drops a row that has no EVM id even when its other ids are verified', () => {
    expect(
      filterVerifiedRows([{ linkedAddresses: [solId] }], () => true),
    ).toEqual([]);
  });

  it('returns untouched rows by reference', () => {
    const row = { linkedAddresses: [evmId, solId] };
    expect(filterVerifiedRows([row], () => true)[0]).toBe(row);
  });

  it('drops rows with no linked addresses', () => {
    expect(filterVerifiedRows([{ linkedAddresses: [] }], () => true)).toEqual(
      [],
    );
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
    { linkedAddresses: [id(`eip155:1:${EVM}`)] },
    { linkedAddresses: [id('eip155:1:0xOther')] },
  ];

  it('returns no rows while loading', () => {
    expect(deriveVerifiedRows(rows, { status: 'loading' })).toEqual({
      accounts: [],
      isLoading: true,
    });
  });

  it('returns every row when Auth is unavailable', () => {
    expect(deriveVerifiedRows(rows, { status: 'unavailable' })).toEqual({
      accounts: rows,
      isLoading: false,
    });
  });

  it('keeps only verified rows when ready', () => {
    expect(
      deriveVerifiedRows(rows, {
        status: 'ready',
        accounts: [record(EVM, ['eip155:0'])],
      }),
    ).toEqual({ accounts: [rows[0]], isLoading: false });
  });

  it('returns no rows when nothing is verified', () => {
    expect(deriveVerifiedRows(rows, { status: 'ready', accounts: [] })).toEqual(
      { accounts: [], isLoading: false },
    );
  });
});
