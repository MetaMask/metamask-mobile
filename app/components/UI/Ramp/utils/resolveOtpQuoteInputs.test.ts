import type { HeadlessSession } from '../headless/types';
import { resolveOtpQuoteInputs } from './resolveOtpQuoteInputs';

const ASSET_ID = 'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da';

const createSession = (
  params: Partial<HeadlessSession['params']> = {},
  status: HeadlessSession['status'] = 'continued',
): HeadlessSession =>
  ({
    id: 'headless-buy-abc',
    status,
    params: {
      amount: 25,
      assetId: ASSET_ID,
      currency: 'EUR',
      ...params,
    },
  }) as unknown as HeadlessSession;

describe('resolveOtpQuoteInputs', () => {
  it('uses the route params when all three are present', () => {
    const result = resolveOtpQuoteInputs({
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
      headlessSession: createSession(),
      regionCurrency: 'GBP',
    });

    expect(result).toEqual({
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
    });
  });

  it('uses the live headless session params when route params are incomplete', () => {
    const result = resolveOtpQuoteInputs({
      headlessSession: createSession(),
      regionCurrency: 'GBP',
    });

    expect(result).toEqual({
      amount: '25',
      currency: 'EUR',
      assetId: ASSET_ID,
    });
  });

  it('takes every value from the session instead of mixing it with partial route params', () => {
    const result = resolveOtpQuoteInputs({
      amount: '100',
      currency: 'USD',
      assetId: undefined,
      headlessSession: createSession(),
    });

    expect(result).toEqual({
      amount: '25',
      currency: 'EUR',
      assetId: ASSET_ID,
    });
  });

  it('falls back to the region currency only when the session has no currency', () => {
    const result = resolveOtpQuoteInputs({
      headlessSession: createSession({ currency: undefined }),
      regionCurrency: 'GBP',
    });

    expect(result).toEqual({
      amount: '25',
      currency: 'GBP',
      assetId: ASSET_ID,
    });
  });

  it('returns the complete route params when the flow is not headless', () => {
    const result = resolveOtpQuoteInputs({
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
    });

    expect(result).toEqual({
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
    });
  });

  it('returns null for a headless flow whose session is gone even with complete route params', () => {
    const result = resolveOtpQuoteInputs({
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
      headlessSessionId: 'headless-buy-abc',
      headlessSession: undefined,
      regionCurrency: 'GBP',
    });

    expect(result).toBeNull();
  });

  it.each(['completed', 'cancelled', 'failed'] as const)(
    'returns null for a headless flow with a %s session even with complete route params',
    (status) => {
      const result = resolveOtpQuoteInputs({
        amount: '100',
        currency: 'USD',
        assetId: 'eip155:1/erc20:0x123',
        headlessSessionId: 'headless-buy-abc',
        headlessSession: createSession({}, status),
      });

      expect(result).toBeNull();
    },
  );

  it('uses the complete route params for a headless flow with a live session', () => {
    const result = resolveOtpQuoteInputs({
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
      headlessSessionId: 'headless-buy-abc',
      headlessSession: createSession(),
    });

    expect(result).toEqual({
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
    });
  });

  it('returns null without a headless session when route params are incomplete', () => {
    const result = resolveOtpQuoteInputs({
      amount: '100',
      currency: undefined,
      assetId: 'eip155:1/erc20:0x123',
      regionCurrency: 'GBP',
    });

    expect(result).toBeNull();
  });

  it.each(['completed', 'cancelled', 'failed'] as const)(
    'returns null when the headless session is %s',
    (status) => {
      const result = resolveOtpQuoteInputs({
        headlessSession: createSession({}, status),
        regionCurrency: 'GBP',
      });

      expect(result).toBeNull();
    },
  );

  it('returns null when the session has no currency and the region has none', () => {
    const result = resolveOtpQuoteInputs({
      headlessSession: createSession({ currency: undefined }),
    });

    expect(result).toBeNull();
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY])(
    'returns null when the session amount is %s',
    (amount) => {
      const result = resolveOtpQuoteInputs({
        headlessSession: createSession({ amount }),
      });

      expect(result).toBeNull();
    },
  );

  it('returns null when the session has no assetId', () => {
    const result = resolveOtpQuoteInputs({
      headlessSession: createSession({ assetId: '' }),
    });

    expect(result).toBeNull();
  });
});
