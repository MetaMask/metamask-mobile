import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';
import Engine from '../../../../../core/Engine';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../../hooks/useNetworkTier';
import { useWithdrawQuote } from './useWithdrawQuote';

jest.mock('../../../../../core/Engine', () => ({
  context: { NeoBankService: { getWithdrawalQuotePreview: jest.fn() } },
}));
jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));
jest.mock('../../../../../util/Logger', () => ({ error: jest.fn() }));

const getQuote = jest.mocked(
  Engine.context.NeoBankService.getWithdrawalQuotePreview,
);

const setNetwork = (tier: NetworkTier) =>
  jest.mocked(useNetworkTier).mockReturnValue(tier);

const requestedAmounts = () =>
  getQuote.mock.calls.map(([query]) => query.amountIn);

const wait = async (ms: number) =>
  await act(async () => await jest.advanceTimersByTimeAsync(ms));

const renderQuote = async (musd?: string) => {
  const client = new QueryClient();
  const view = renderHook(
    ({ amount }: { amount?: string }) =>
      useWithdrawQuote({
        currency: 'BRL',
        isThirdParty: true,
        musd: amount ? new BigNumber(amount) : undefined,
      }),
    {
      initialProps: { amount: musd },
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await wait(0);
  return view;
};

describe('useWithdrawQuote', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    setNetwork('WIFI');
    getQuote.mockReset().mockImplementation(async ({ amountIn }) => ({
      amount_in: { amount: amountIn as string },
      amount_out: { amount: '1' },
      rate: '5.67775',
    }));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('reads the rate before an amount is typed', async () => {
    const { result } = await renderQuote();

    expect(result.current).toMatchObject({
      rate: '5.67775',
      check: undefined,
      hasFailed: false,
    });
    expect(getQuote).toHaveBeenCalledTimes(1);
    expect(getQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        destinationCurrency: 'BRL',
        isThirdParty: true,
      }),
    );
  });

  it('checks only the amount the user stops at', async () => {
    const { result, rerender } = await renderQuote();
    getQuote.mockClear();

    rerender({ amount: '2' });
    await wait(100);
    rerender({ amount: '25' });
    await wait(100);
    expect(result.current.check).toBeUndefined();
    await wait(1000);
    await wait(0);

    expect(requestedAmounts()).toEqual(['25']);
    expect(result.current.check).toBe('ok');
  });

  it('drops the answer for the previous amount', async () => {
    const { result, rerender } = await renderQuote('25');
    await wait(1000);
    expect(result.current.check).toBe('ok');

    rerender({ amount: '0.5' });

    expect(result.current.check).toBeUndefined();
  });

  it('reads an amount under the minimum', async () => {
    getQuote.mockImplementation(async ({ amountIn }) => {
      if (amountIn === '0.5') {
        throw new Error('failed with status 400 - {"code":"AMOUNT_TOO_LOW"}');
      }
      return {
        amount_in: { amount: '1' },
        amount_out: { amount: '1' },
        rate: '1',
      };
    });
    const { result } = await renderQuote('0.5');
    await wait(1000);

    expect(result.current).toMatchObject({
      check: 'too_low',
      hasFailed: false,
    });
  });

  it('reports any other failure, and asks again on retry', async () => {
    getQuote.mockRejectedValueOnce(new Error('failed with status 503'));
    const { result } = await renderQuote();
    expect(result.current).toMatchObject({ rate: undefined, hasFailed: true });

    act(() => result.current.retry());
    await wait(0);

    expect(result.current).toMatchObject({ rate: '5.67775', hasFailed: false });
  });

  it('asks for nothing while offline, and loads once back online', async () => {
    setNetwork('NONE');
    const { result, rerender } = await renderQuote();
    expect(getQuote).not.toHaveBeenCalled();
    expect(result.current.hasFailed).toBe(true);

    setNetwork('WIFI');
    rerender({ amount: undefined });
    await wait(0);

    expect(result.current).toMatchObject({ rate: '5.67775', hasFailed: false });
  });

  it('waits longer between requests on slow mobile data', async () => {
    setNetwork('SLOW_CELLULAR');
    const { rerender } = await renderQuote();
    getQuote.mockClear();

    rerender({ amount: '25' });
    await wait(500);
    expect(getQuote).not.toHaveBeenCalled();
    await wait(1000);

    expect(requestedAmounts()).toEqual(['25']);
  });
});
