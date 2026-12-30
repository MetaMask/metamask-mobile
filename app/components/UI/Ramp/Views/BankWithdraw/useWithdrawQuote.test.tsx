import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Json } from '@metamask/utils';
import BigNumber from 'bignumber.js';
import Engine from '../../../../../core/Engine';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { useWithdrawEstimate, useWithdrawQuote } from './useWithdrawQuote';

jest.mock('../../../../../core/Engine', () => ({
  context: { NeoBankService: { getWithdrawalQuotePreview: jest.fn() } },
}));
jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));
jest.mock('../../../../../util/Logger', () => ({ error: jest.fn() }));
jest.mock('../../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));
const mockUseIsFocused = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockUseIsFocused(),
}));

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
      customer_fees: { total: { amount: '0.2' } },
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
        customer_fees: { total: { amount: '0' } },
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

describe('useWithdrawEstimate', () => {
  const quote = (rate: string, received: string) => ({
    amount_in: { amount: '100' },
    amount_out: { amount: received },
    rate,
    customer_fees: { total: { amount: '0.20007325' } },
  });

  const renderEstimate = async () => {
    const client = new QueryClient();
    const view = renderHook(
      () =>
        useWithdrawEstimate({
          currency: 'BRL',
          isThirdParty: true,
          musdAmount: '100',
        }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    await wait(0);
    return view;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    setNetwork('WIFI');
    jest.mocked(getHardwareTier).mockReturnValue('HIGH');
    mockUseIsFocused.mockReturnValue(true);
    getQuote.mockReset().mockResolvedValue(quote('5.6911', '567.97'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('reads the rate, the fee and what arrives', async () => {
    const { result } = await renderEstimate();

    expect(result.current).toMatchObject({
      estimate: { rate: '5.6911', fee: '0.20007325', received: '567.97' },
      isStale: false,
      hasFailed: false,
    });
    expect(getQuote).toHaveBeenCalledWith({
      destinationCurrency: 'BRL',
      isThirdParty: true,
      amountIn: '100',
    });
  });

  it('refreshes every 30 seconds', async () => {
    const { result } = await renderEstimate();
    getQuote.mockResolvedValue(quote('5.7', '568.86'));

    await wait(29_000);
    expect(getQuote).toHaveBeenCalledTimes(1);
    await wait(1_001);

    expect(result.current.estimate?.received).toBe('568.86');
  });

  it.each([
    ['slow mobile data', 'SLOW_CELLULAR', 'HIGH'],
    ['a low-end phone', 'WIFI', 'LOW'],
  ] as const)('refreshes every minute on %s', async (_, network, hardware) => {
    setNetwork(network);
    jest.mocked(getHardwareTier).mockReturnValue(hardware);
    await renderEstimate();

    await wait(59_000);
    expect(getQuote).toHaveBeenCalledTimes(1);
    await wait(1_001);

    expect(getQuote).toHaveBeenCalledTimes(2);
  });

  it('stops while the screen is covered', async () => {
    const { rerender } = await renderEstimate();
    mockUseIsFocused.mockReturnValue(false);
    rerender({});

    await wait(120_000);

    expect(getQuote).toHaveBeenCalledTimes(1);
  });

  it('keeps the last estimate as stale until a refresh works', async () => {
    const { result } = await renderEstimate();
    getQuote.mockRejectedValueOnce(new Error('failed with status 503'));

    await wait(30_001);
    expect(result.current).toMatchObject({
      estimate: { received: '567.97' },
      isStale: true,
      hasFailed: false,
    });

    await wait(30_001);
    expect(result.current.isStale).toBe(false);
  });

  it('keeps the last estimate as stale while offline', async () => {
    const { result, rerender } = await renderEstimate();
    setNetwork('NONE');
    rerender({});

    await wait(60_000);

    expect(result.current).toMatchObject({
      estimate: { received: '567.97' },
      isStale: true,
    });
    expect(getQuote).toHaveBeenCalledTimes(1);
  });

  it.each<Json | undefined>([
    undefined,
    { total: {} },
    { total: { amount: 'free' } },
  ])(
    'fails rather than hide a fee it cannot read (%j)',
    async (customer_fees) => {
      getQuote.mockResolvedValue({ ...quote('1', '100'), customer_fees });
      const { result } = await renderEstimate();

      expect(result.current).toMatchObject({
        estimate: undefined,
        hasFailed: true,
      });

      getQuote.mockResolvedValue(quote('1', '99.8'));
      act(() => result.current.retry());
      await wait(0);
      expect(result.current.estimate?.received).toBe('99.8');
    },
  );

  it('stays stale after a short disconnection until a new estimate arrives', async () => {
    const { result, rerender } = await renderEstimate();
    await wait(5_000);
    setNetwork('NONE');
    rerender({});
    let answer: (value: ReturnType<typeof quote>) => void = () => undefined;
    getQuote.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );

    setNetwork('WIFI');
    rerender({});
    await wait(0);

    expect(getQuote).toHaveBeenCalledTimes(2);
    expect(result.current.isStale).toBe(true);

    answer(quote('5.7', '568.86'));
    await wait(0);

    expect(result.current).toMatchObject({
      estimate: { received: '568.86' },
      isStale: false,
    });
  });

  it('does not ask again on retry while offline', async () => {
    setNetwork('NONE');
    const { result } = await renderEstimate();
    expect(result.current.hasFailed).toBe(true);

    act(() => result.current.retry());
    await wait(0);

    expect(getQuote).not.toHaveBeenCalled();
  });

  it('loads instead of failing once back online without an estimate', async () => {
    setNetwork('NONE');
    const { result, rerender } = await renderEstimate();
    getQuote.mockReturnValueOnce(new Promise(() => undefined));

    setNetwork('WIFI');
    rerender({});
    await wait(0);

    expect(getQuote).toHaveBeenCalledTimes(1);
    expect(result.current.hasFailed).toBe(false);
  });

  it('says when MoonPay no longer accepts the amount', async () => {
    getQuote.mockRejectedValue(
      new Error('failed with status 400 - {"code":"AMOUNT_TOO_LOW"}'),
    );
    const { result } = await renderEstimate();

    expect(result.current).toMatchObject({
      estimate: undefined,
      isTooLow: true,
      hasFailed: false,
    });
  });
});
