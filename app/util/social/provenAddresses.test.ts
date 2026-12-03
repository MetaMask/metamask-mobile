import type { ProfileAccount } from '@metamask/profile-metrics-controller';
import type { CaipAccountId } from '@metamask/utils';
import { buildProvenAddressMatcher, filterProvenRows } from './provenAddresses';

const EVM = '0xAbC0000000000000000000000000000000000001';
const SOL = '8vQAcaseSensitiveSolanaAddress';
const id = (value: string): CaipAccountId => value as CaipAccountId;

const record = (
  account: string,
  scopes: string[],
  verified = true,
): ProfileAccount => ({ account, scopes, verified });

describe('buildProvenAddressMatcher', () => {
  it.each([
    ['exact scope', ['eip155:1'], `eip155:1:${EVM}`, true],
    ['exact scope, other chain', ['eip155:1'], `eip155:137:${EVM}`, false],
    ['eip155:0 wildcard', ['eip155:0'], `eip155:1:${EVM}`, true],
    ['eip155:0 wildcard, any chain', ['eip155:0'], `eip155:8453:${EVM}`, true],
    ['bare namespace', ['eip155'], `eip155:10:${EVM}`, true],
  ])('%s', (_name, scopes, candidate, expected) => {
    const isProven = buildProvenAddressMatcher([record(EVM, scopes)]);
    expect(isProven(id(candidate))).toBe(expected);
  });

  it('compares EVM addresses case-insensitively', () => {
    const isProven = buildProvenAddressMatcher([
      record(EVM.toLowerCase(), ['eip155:0']),
    ]);
    expect(isProven(id(`eip155:1:${EVM}`))).toBe(true);
  });

  it('compares Solana addresses case-sensitively', () => {
    const isProven = buildProvenAddressMatcher([record(SOL, ['solana'])]);
    expect(isProven(id(`solana:5eykt:${SOL}`))).toBe(true);
    expect(isProven(id(`solana:5eykt:${SOL.toLowerCase()}`))).toBe(false);
  });

  it('does not let eip155:0 match other namespaces', () => {
    const isProven = buildProvenAddressMatcher([record(SOL, ['eip155:0'])]);
    expect(isProven(id(`solana:5eykt:${SOL}`))).toBe(false);
  });

  it('ignores unverified and missing records', () => {
    const isProven = buildProvenAddressMatcher([
      record(EVM, ['eip155:0'], false),
    ]);
    expect(isProven(id(`eip155:1:${EVM}`))).toBe(false);
    expect(isProven(id('eip155:1:0xother'))).toBe(false);
  });

  it('rejects ids that are not CAIP-10 shaped', () => {
    const isProven = buildProvenAddressMatcher([record(EVM, ['eip155:0'])]);
    expect(isProven(id(EVM))).toBe(false);
  });
});

describe('filterProvenRows', () => {
  const evmId = id(`eip155:1:${EVM}`);
  const solId = id(`solana:5eykt:${SOL}`);

  it('drops rows whose EVM id is unproven', () => {
    expect(
      filterProvenRows([{ linkedAddresses: [evmId] }], () => false),
    ).toEqual([]);
  });

  it('drops unproven non-EVM ids but keeps the row', () => {
    const rows = [{ linkedAddresses: [evmId, solId] }];
    expect(filterProvenRows(rows, (value) => value === evmId)).toEqual([
      { linkedAddresses: [evmId] },
    ]);
  });

  it('returns untouched rows by reference', () => {
    const row = { linkedAddresses: [evmId, solId] };
    expect(filterProvenRows([row], () => true)[0]).toBe(row);
  });

  it('drops rows with no linked addresses', () => {
    expect(filterProvenRows([{ linkedAddresses: [] }], () => true)).toEqual([]);
  });
});
