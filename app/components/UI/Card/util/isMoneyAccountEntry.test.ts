import type { CaipChainId } from '@metamask/utils';
import {
  isMoneyAccountEntry,
  isMoneyAccountFundingToken,
} from './isMoneyAccountEntry';
import type { VedaTokenConfig } from './vedaToken';

const MONAD_CAIP: CaipChainId = 'eip155:143';
const VEDA_ADDRESS = '0xb4563bcD3B7764CCBf497f515585f70B6C3EA5Ae';

const makeVedaConfig = (
  overrides: Partial<VedaTokenConfig> = {},
): VedaTokenConfig => ({
  caipChainId: MONAD_CAIP,
  address: VEDA_ADDRESS,
  decimals: 6,
  delegationContract: '0xC7f1b2228fbf28451c7bf791C4f610111f0f32cb',
  ...overrides,
});

describe('isMoneyAccountEntry', () => {
  it('returns false when vedaConfig is null', () => {
    expect(
      isMoneyAccountEntry(
        { address: VEDA_ADDRESS, caipChainId: MONAD_CAIP },
        null,
      ),
    ).toBe(false);
  });

  it('returns false when token has no address', () => {
    expect(
      isMoneyAccountEntry({ caipChainId: MONAD_CAIP }, makeVedaConfig()),
    ).toBe(false);
  });

  it('returns false when token has no caipChainId', () => {
    expect(
      isMoneyAccountEntry({ address: VEDA_ADDRESS }, makeVedaConfig()),
    ).toBe(false);
  });

  it('returns true on exact address + chain match', () => {
    expect(
      isMoneyAccountEntry(
        { address: VEDA_ADDRESS, caipChainId: MONAD_CAIP },
        makeVedaConfig(),
      ),
    ).toBe(true);
  });

  it('matches case-insensitively on address', () => {
    expect(
      isMoneyAccountEntry(
        {
          address: VEDA_ADDRESS.toLowerCase(),
          caipChainId: MONAD_CAIP,
        },
        makeVedaConfig({ address: VEDA_ADDRESS.toUpperCase() }),
      ),
    ).toBe(true);
  });

  it('returns false when address matches but chain does not', () => {
    expect(
      isMoneyAccountEntry(
        { address: VEDA_ADDRESS, caipChainId: 'eip155:1' },
        makeVedaConfig(),
      ),
    ).toBe(false);
  });

  it('returns false when chain matches but address does not', () => {
    expect(
      isMoneyAccountEntry(
        {
          address: '0x0000000000000000000000000000000000000001',
          caipChainId: MONAD_CAIP,
        },
        makeVedaConfig(),
      ),
    ).toBe(false);
  });
});

describe('isMoneyAccountEntry with the premium vault token', () => {
  // Production and test pvmUSD addresses on Monad.
  it.each([
    '0x8b5bA7A24c30106F712217285Fc9702d6A0e0D1C',
    '0xBFeC8c2b1ccea3931a1363E4CaC27352c1C908B7',
  ])('matches the configured address %s', (address) => {
    expect(
      isMoneyAccountEntry(
        { address: address.toLowerCase(), caipChainId: MONAD_CAIP },
        makeVedaConfig(),
        { address, caipChainId: MONAD_CAIP },
      ),
    ).toBe(true);
  });

  it('matches the symbol when the provider sends no address', () => {
    expect(
      isMoneyAccountEntry(
        { address: '', caipChainId: MONAD_CAIP, symbol: 'PVMUSD' },
        makeVedaConfig(),
      ),
    ).toBe(true);
  });

  it('does not match the symbol on another chain', () => {
    expect(
      isMoneyAccountEntry(
        { address: '', caipChainId: 'eip155:1', symbol: 'pvmUSD' },
        makeVedaConfig(),
      ),
    ).toBe(false);
  });
});

describe('isMoneyAccountFundingToken', () => {
  it('returns true when the token is flagged as a Money Account entry', () => {
    expect(
      isMoneyAccountFundingToken(
        {
          address: '0x0000000000000000000000000000000000000001',
          caipChainId: 'eip155:1',
          isMoneyAccountEntry: true,
        },
        null,
      ),
    ).toBe(true);
  });

  it('returns true when the token matches the VEDA config without the flag', () => {
    expect(
      isMoneyAccountFundingToken(
        { address: VEDA_ADDRESS, caipChainId: MONAD_CAIP, symbol: 'USDC' },
        makeVedaConfig(),
      ),
    ).toBe(true);
  });

  it('returns true when the symbol is veda on the VEDA chain', () => {
    expect(
      isMoneyAccountFundingToken(
        {
          address: '0x0000000000000000000000000000000000000001',
          caipChainId: MONAD_CAIP,
          symbol: 'VEDA',
        },
        makeVedaConfig(),
      ),
    ).toBe(true);
  });

  it('returns false for an unrelated token', () => {
    expect(
      isMoneyAccountFundingToken(
        {
          address: '0x0000000000000000000000000000000000000001',
          caipChainId: 'eip155:59144',
          symbol: 'USDC',
        },
        makeVedaConfig(),
      ),
    ).toBe(false);
  });

  it('recognizes a premium token by its configured address when the symbol does not match', () => {
    const premiumAddress = '0x8b5bA7A24c30106F712217285Fc9702d6A0e0D1C';

    const token = {
      address: premiumAddress,
      caipChainId: MONAD_CAIP,
      symbol: 'mUSD',
    };
    const premiumConfig = { address: premiumAddress, caipChainId: MONAD_CAIP };

    expect(
      isMoneyAccountFundingToken(token, makeVedaConfig(), premiumConfig),
    ).toBe(true);
  });
});
