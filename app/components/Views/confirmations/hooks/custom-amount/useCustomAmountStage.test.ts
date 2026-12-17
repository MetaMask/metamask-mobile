import { act } from 'react';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import {
  CustomAmountStage,
  useCustomAmountStage,
} from './useCustomAmountStage';
import { merge } from 'lodash';
import {
  useIsTransactionPayQuoteLoading,
  useTransactionPayPrimaryRequiredToken,
  useTransactionPayQuoteError,
  useTransactionPayQuotesLastUpdated,
  useTransactionPayQuotesRaw,
} from '../pay/useTransactionPayData';
import { simpleSendTransactionControllerMock } from '../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';

jest.mock('../pay/useTransactionPayData');

const useIsTransactionPayQuoteLoadingMock = jest.mocked(
  useIsTransactionPayQuoteLoading,
);
const useTransactionPayQuotesRawMock = jest.mocked(useTransactionPayQuotesRaw);
const useTransactionPayQuotesLastUpdatedMock = jest.mocked(
  useTransactionPayQuotesLastUpdated,
);
const useTransactionPayPrimaryRequiredTokenMock = jest.mocked(
  useTransactionPayPrimaryRequiredToken,
);
const useTransactionPayQuoteErrorMock = jest.mocked(
  useTransactionPayQuoteError,
);

interface StateOptions {
  isQuotesLoading?: boolean;
  quotes?: unknown[];
  quotesLastUpdated?: number | undefined;
  amountRaw?: string | undefined;
  quoteError?: { message: string };
}

function setupState({
  isQuotesLoading = false,
  quotes = [],
  quotesLastUpdated = undefined,
  amountRaw = '1000',
  quoteError,
}: StateOptions = {}) {
  useIsTransactionPayQuoteLoadingMock.mockReturnValue(isQuotesLoading);
  useTransactionPayQuotesRawMock.mockReturnValue(
    quotes as ReturnType<typeof useTransactionPayQuotesRaw>,
  );
  useTransactionPayQuotesLastUpdatedMock.mockReturnValue(quotesLastUpdated);
  useTransactionPayPrimaryRequiredTokenMock.mockReturnValue({
    amountRaw,
  } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);
  useTransactionPayQuoteErrorMock.mockReturnValue(
    quoteError as ReturnType<typeof useTransactionPayQuoteError>,
  );
}

type HookOptions = Parameters<typeof useCustomAmountStage>[0];

const DEFAULT_OPTIONS: HookOptions = {
  amountHuman: '10',
  disablePay: false,
  isFullBalanceMoneyDeposit: false,
  isDepositPrefillEnabled: false,
  isDepositPrefillLoading: false,
  skipDepositPrefill: false,
  hasAccountNoFunds: false,
};

// `renderHookWithProvider` does not thread `initialProps`/`rerender` props, so
// the hook reads its options from a mutable holder. `setOptions` updates the
// holder and re-renders so option changes can be exercised.
function runHook(
  options: Partial<HookOptions> = {},
  state: Record<string, unknown> = {},
) {
  const props: { current: HookOptions } = {
    current: { ...DEFAULT_OPTIONS, ...options },
  };

  const view = renderHookWithProvider(
    () => useCustomAmountStage(props.current),
    { state },
  );

  const setOptions = (next: Partial<HookOptions>) => {
    props.current = { ...props.current, ...next };
    view.rerender(undefined);
  };

  return { ...view, setOptions };
}

type HookResult = ReturnType<typeof runHook>['result'];

const failingCommit = async (): Promise<boolean> => {
  throw new Error('commit failed');
};

// What `handleDone` does: enter Loading, then run the commit.
async function commit(
  result: HookResult,
  amount: string,
  commitFn: () => Promise<boolean> = async () => true,
): Promise<void> {
  await act(async () => {
    result.current.setStage(CustomAmountStage.Loading);
    await result.current.runCommit(amount, commitFn).catch(() => undefined);
  });
}

// Starts a commit that runs until `resolve` is called.
function startCommit(
  result: HookResult,
  amount: string,
): { resolve: () => void } {
  let resolve: () => void = () => undefined;
  const commitFn = async (): Promise<boolean> => {
    await new Promise<void>((done) => {
      resolve = done;
    });
    return true;
  };
  act(() => {
    result.current.setStage(CustomAmountStage.Loading);
    result.current.runCommit(amount, commitFn).catch(() => undefined);
  });
  return { resolve: () => resolve() };
}

describe('useCustomAmountStage', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    setupState();
  });

  describe('initial stage', () => {
    it('starts in AmountInput for a plain flow (no prefill, not add-mUSD)', () => {
      const { result } = runHook();

      expect(result.current.stage).toBe(CustomAmountStage.AmountInput);
      expect(result.current.isAmountUpdating).toBe(false);
    });

    it('starts in Loading for an add-mUSD intent', () => {
      const { result } = runHook({ isFullBalanceMoneyDeposit: true });

      expect(result.current.stage).toBe(CustomAmountStage.Loading);
      expect(result.current.isAmountUpdating).toBe(true);
    });

    it('starts in Loading when deposit prefill is enabled', () => {
      const { result } = runHook({ isDepositPrefillEnabled: true });

      expect(result.current.stage).toBe(CustomAmountStage.Loading);
    });

    it('starts in AmountInput when prefill is enabled but skipped', () => {
      const { result } = runHook({
        isDepositPrefillEnabled: true,
        skipDepositPrefill: true,
      });

      expect(result.current.stage).toBe(CustomAmountStage.AmountInput);
    });
  });

  describe('derivation (no override)', () => {
    // The plain flow starts with an AmountInput override, so clear it first to
    // exercise the derive path.
    function runDerived(options: Partial<HookOptions> = {}) {
      const view = runHook(options);
      act(() => {
        view.result.current.setStage(null);
      });
      return view;
    }

    it('derives Loading while quotes are fetching', () => {
      setupState({ isQuotesLoading: true });

      const { result } = runDerived();

      expect(result.current.stage).toBe(CustomAmountStage.Loading);
      expect(result.current.isAmountUpdating).toBe(false);
    });

    it('derives ShowTotals once quotes are present', () => {
      setupState({ quotes: [{}], quotesLastUpdated: 1 });

      const { result } = runDerived();

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it('keeps showing prefetched totals during a background quote refresh', () => {
      setupState({
        isQuotesLoading: true,
        quotes: [{}],
        quotesLastUpdated: 1,
      });

      const { result } = runDerived({ hasPrefetchedQuote: true });

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it('derives NoQuote when the fetch settled with no quotes', () => {
      setupState({ isQuotesLoading: false, quotes: [] });

      const { result } = runDerived();

      expect(result.current.stage).toBe(CustomAmountStage.NoQuote);
    });

    it('derives ShowTotals for a no-op route (raw no-op quote present)', () => {
      // Direct / no-op routes settle with a raw `strategy: None` quote that the
      // filtered selector strips. Reading raw quotes keeps the stage out of an
      // infinite loader.
      setupState({
        isQuotesLoading: false,
        quotes: [{ strategy: 'None' }],
        quotesLastUpdated: 1,
      });

      const { result } = runDerived();

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it('derives Loading while a prefill result is awaited', () => {
      const { result } = runDerived({
        isDepositPrefillEnabled: true,
        isDepositPrefillLoading: true,
      });

      expect(result.current.stage).toBe(CustomAmountStage.Loading);
      expect(result.current.isAmountUpdating).toBe(true);
    });
  });

  describe('add-mUSD loader', () => {
    it('holds Loading during the add-mUSD preload (initial override)', () => {
      // The add-mUSD initial override is Loading; it bridges the preload before
      // any fetch signal is reflected reactively.
      setupState({ isQuotesLoading: false, quotes: [] });

      const { result } = runHook({ isFullBalanceMoneyDeposit: true });

      expect(result.current.stage).toBe(CustomAmountStage.Loading);
    });

    it('derives NoQuote when the fetch settles with no quotes', () => {
      setupState({ isQuotesLoading: false, quotes: [] });

      const view = runHook({ isFullBalanceMoneyDeposit: true });
      act(() => {
        view.result.current.setStage(null);
      });

      // Regression: add-mUSD must not force an infinite loader once the fetch
      // has settled with no quotes.
      expect(view.result.current.stage).toBe(CustomAmountStage.NoQuote);
    });

    it('shows totals once a quote arrives', () => {
      setupState({ quotes: [{}], quotesLastUpdated: 1 });

      const view = runHook({ isFullBalanceMoneyDeposit: true });
      act(() => {
        view.result.current.setStage(null);
      });

      expect(view.result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });
  });

  describe('override behaviour', () => {
    it('honours a Loading override over the derived stage', () => {
      setupState({ quotes: [{}], quotesLastUpdated: 1 });

      const { result } = runHook();

      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });

      expect(result.current.stage).toBe(CustomAmountStage.Loading);
      expect(result.current.isAmountUpdating).toBe(true);
    });

    it('reports quote fetching rather than an amount update when quotes are already loading', () => {
      setupState({ isQuotesLoading: true });
      const { result } = runHook();

      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });

      expect(result.current.stage).toBe(CustomAmountStage.Loading);
      expect(result.current.isAmountUpdating).toBe(false);
    });

    it('clears a Loading commit immediately when the current amount was prefetched', () => {
      setupState({
        isQuotesLoading: true,
        quotes: [{}],
        quotesLastUpdated: 1,
      });

      const { result } = runHook({ hasPrefetchedQuote: true });

      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it('clears a no-op Loading re-commit immediately (amount unchanged)', async () => {
      // Fetch has settled with quotes present, so once the override clears the
      // derived stage is ShowTotals.
      setupState({ quotes: [{}], quotesLastUpdated: 1 });

      const { result } = runHook();

      // First commit at '10' succeeds and records the amount.
      await commit(result, '10');
      act(() => {
        result.current.setStage(null);
      });

      // Re-commit the same amount: the override is dropped straight away.
      await commit(result, '10');

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it.each(['10.', '10.00', '10.0'])(
      'treats %s as a no-op re-commit of 10',
      async (amount) => {
        setupState({ quotes: [{}], quotesLastUpdated: 1 });
        const { result } = runHook();

        await commit(result, '10');
        act(() => {
          result.current.setStage(null);
        });
        await commit(result, amount);

        expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
      },
    );

    it('settles a no-op re-commit on the arm frame while the commit runs, without the hold', async () => {
      setupState({ quotes: [{}], quotesLastUpdated: 1 });
      const { result } = runHook();

      await commit(result, '10');
      act(() => {
        result.current.setStage(null);
      });
      const pending = startCommit(result, '10');

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);

      await act(async () => {
        pending.resolve();
      });
    });

    it('returns to the last successful amount after a failed commit without waiting for a quote', async () => {
      // $10 → $0.50 (fails the minimum, writes nothing) → $10: nothing is
      // fetched again, so Loading must clear on its own.
      setupState({ quotes: [{}], quotesLastUpdated: 1 });
      const { result } = runHook();

      await commit(result, '10');
      act(() => {
        result.current.setStage(CustomAmountStage.AmountInput);
      });
      await commit(result, '0.5', failingCommit);
      act(() => {
        result.current.setStage(CustomAmountStage.AmountInput);
      });
      await commit(result, '10');

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it.each([
      ['a different amount', '30'],
      ['the failed amount again', '20'],
    ])(
      'waits for a fresh quote when retrying %s after a failed commit',
      async (_label, retryAmount) => {
        setupState({ quotes: [{}], quotesLastUpdated: 1 });
        const { result, setOptions } = runHook();

        await commit(result, '10');
        act(() => {
          result.current.setStage(CustomAmountStage.AmountInput);
        });
        await commit(result, '20', failingCommit);
        act(() => {
          result.current.setStage(CustomAmountStage.AmountInput);
        });
        await commit(result, retryAmount);

        expect(result.current.stage).toBe(CustomAmountStage.Loading);

        act(() => {
          setupState({ quotes: [{}], quotesLastUpdated: 2 });
          setOptions({});
        });

        expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
      },
    );

    it('does not record a commit that reports it was superseded', async () => {
      setupState({ quotes: [{}], quotesLastUpdated: 1 });
      const { result } = runHook();

      await commit(result, '10', async () => false);
      act(() => {
        result.current.setStage(CustomAmountStage.AmountInput);
      });
      await commit(result, '10');

      expect(result.current.stage).toBe(CustomAmountStage.Loading);
    });

    it('records a commit that resolves true', async () => {
      setupState({ quotes: [{}], quotesLastUpdated: 1 });
      const { result } = runHook();

      await commit(result, '10', async () => true);
      act(() => {
        result.current.setStage(CustomAmountStage.AmountInput);
      });
      await commit(result, '10');

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it('rethrows a failed commit', async () => {
      const { result } = runHook();

      await expect(
        act(async () => {
          await result.current.runCommit('10', failingCommit);
        }),
      ).rejects.toThrow('commit failed');
    });

    it('treats Max as a no-op when Loading starts before its commit for the committed amount', async () => {
      setupState({ quotes: [{}], quotesLastUpdated: 1 });
      const { result, setOptions } = runHook();

      await commit(result, '10');
      act(() => {
        result.current.setStage(CustomAmountStage.AmountInput);
      });
      // Max sets the amount and enters Loading; its commit starts later.
      act(() => {
        setOptions({ amountHuman: '10' });
        result.current.setStage(CustomAmountStage.Loading);
      });

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    describe('with holdLoadingDuringCommit', () => {
      it('holds a no-op Loading re-commit while the commit is pending', async () => {
        setupState({ quotes: [{}], quotesLastUpdated: 1 });

        const { result } = runHook({ holdLoadingDuringCommit: true });

        await commit(result, '10');
        act(() => {
          result.current.setStage(null);
        });

        // Re-commit the same amount while the commit still runs.
        const pending = startCommit(result, '10');

        expect(result.current.stage).toBe(CustomAmountStage.Loading);

        await act(async () => {
          pending.resolve();
        });

        expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
      });

      it('waits for a fresh quote after a changed commit, even once it is no longer pending', async () => {
        setupState({ quotes: [{}], quotesLastUpdated: 1 });

        const { result, setOptions } = runHook({
          holdLoadingDuringCommit: true,
        });

        await commit(result, '10');

        expect(result.current.stage).toBe(CustomAmountStage.Loading);

        act(() => {
          setupState({ quotes: [{}], quotesLastUpdated: 2 });
          setOptions({});
        });

        expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
      });

      it('stays in Loading when a held no-op re-commit ends as its quote fetch starts', async () => {
        setupState();

        const { result, setOptions } = runHook({
          holdLoadingDuringCommit: true,
        });

        await commit(result, '10');
        act(() => {
          result.current.setStage(CustomAmountStage.AmountInput);
        });

        const pending = startCommit(result, '10');
        await act(async () => {
          setupState({ isQuotesLoading: true });
          setOptions({});
          pending.resolve();
        });

        expect(result.current.stage).toBe(CustomAmountStage.Loading);
      });

      it('ignores a quote refresh for the previous amount while a changed commit is pending', async () => {
        setupState({ quotes: [{}], quotesLastUpdated: 1 });

        const { result, setOptions } = runHook({
          holdLoadingDuringCommit: true,
        });

        const pending = startCommit(result, '10');
        act(() => {
          setupState({
            isQuotesLoading: true,
            quotes: [{}],
            quotesLastUpdated: 1,
          });
          setOptions({});
        });

        expect(result.current.stage).toBe(CustomAmountStage.Loading);
        expect(result.current.isAmountUpdating).toBe(false);

        act(() => {
          setupState({ quotes: [{}], quotesLastUpdated: 2 });
          setOptions({});
        });

        expect(result.current.stage).toBe(CustomAmountStage.Loading);

        await act(async () => {
          setupState({
            isQuotesLoading: true,
            quotes: [{}],
            quotesLastUpdated: 2,
          });
          setOptions({});
          pending.resolve();
        });

        expect(result.current.stage).toBe(CustomAmountStage.Loading);

        act(() => {
          setupState({ quotes: [{}], quotesLastUpdated: 3 });
          setOptions({});
        });

        expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
      });

      it('ignores a quote error while a changed commit is pending', async () => {
        setupState({ quotes: [{}], quotesLastUpdated: 1 });

        const { result, setOptions } = runHook({
          holdLoadingDuringCommit: true,
        });

        const pending = startCommit(result, '10');
        act(() => {
          setupState({ quoteError: { message: 'refresh failed' } });
          setOptions({});
        });

        expect(result.current.stage).toBe(CustomAmountStage.Loading);

        await act(async () => {
          pending.resolve();
        });
      });

      it('settles a changed commit once it ends when a fresh quote landed while it ran', async () => {
        setupState({ quotes: [{}], quotesLastUpdated: 1 });

        const { result, setOptions } = runHook({
          holdLoadingDuringCommit: true,
        });

        const pending = startCommit(result, '10');
        act(() => {
          setupState({ quotes: [{}], quotesLastUpdated: 2 });
          setOptions({});
        });

        expect(result.current.stage).toBe(CustomAmountStage.Loading);

        await act(async () => {
          pending.resolve();
        });

        expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
      });
    });

    it('holds the Loading override until the required token has an amount', () => {
      // Prefill flow: the override must not clear on an early loading pulse
      // before a real amount lands, otherwise the derive path flashes totals
      // from a stale quote.
      setupState({
        isQuotesLoading: true,
        quotes: [{}],
        quotesLastUpdated: 1,
        amountRaw: '0',
      });

      const { result, setOptions } = runHook({
        isDepositPrefillEnabled: true,
      });

      // Still Loading: hasAmount is false, so the override is retained.
      expect(result.current.stage).toBe(CustomAmountStage.Loading);

      // A real amount arrives with a fresh quote: the override may now clear.
      setupState({
        isQuotesLoading: false,
        quotes: [{}],
        quotesLastUpdated: 2,
        amountRaw: '1000',
      });
      act(() => {
        setOptions({});
      });

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it('leaves the Loading override when the quote fetch settles with an error', () => {
      // Regression (infinite loader): a failed fetch stores no quotes, so
      // `hasFreshQuote` can never fire. Holding the override also suppresses
      // the blocking quote-error alert, leaving skeletons and no way forward.
      const { result, setOptions } = runHook({ isDepositPrefillEnabled: true });

      expect(result.current.stage).toBe(CustomAmountStage.Loading);

      setupState({
        quoteError: { message: '400 - Amount must be greater than 0' },
      });
      act(() => {
        setOptions({});
      });

      expect(result.current.stage).toBe(CustomAmountStage.NoQuote);
    });

    it('holds the Loading override when a previous quote error is still present', () => {
      // The override exists to cover the commit→fetch window. A leftover
      // quoteError from the prior amount is not proof this fetch settled.
      const previousError = { message: '400 - Amount must be greater than 0' };
      setupState({ quoteError: previousError });

      const { result, setOptions } = runHook();

      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });

      expect(result.current.stage).toBe(CustomAmountStage.Loading);

      setupState({ quoteError: previousError });
      act(() => {
        setOptions({});
      });

      expect(result.current.stage).toBe(CustomAmountStage.Loading);
    });

    it('leaves the Loading override when a new quote error replaces the previous one', () => {
      const previousError = { message: 'previous quote failed' };
      setupState({ quoteError: previousError });

      const { result, setOptions } = runHook();

      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });

      setupState({
        quoteError: { message: '400 - Amount must be greater than 0' },
      });
      act(() => {
        setOptions({});
      });

      expect(result.current.stage).toBe(CustomAmountStage.NoQuote);
    });

    it('leaves the Loading override once the quote fetch takes over', () => {
      const { result, setOptions } = runHook();

      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });

      // The real fetch starts with a real amount: derived Loading takes over,
      // so the override clears and the stage stays Loading via derivation.
      setupState({ isQuotesLoading: true, amountRaw: '1000' });
      act(() => {
        setOptions({});
      });

      expect(result.current.stage).toBe(CustomAmountStage.Loading);
      expect(result.current.isAmountUpdating).toBe(false);
    });

    it('leaves Loading when requiredToken is undefined (missing fiat rate) but requiredAssets has a non-zero amount', () => {
      const state = merge(
        {},
        simpleSendTransactionControllerMock,
        transactionApprovalControllerMock,
        {
          engine: {
            backgroundState: {
              TransactionController: {
                transactions: [
                  {
                    requiredAssets: [
                      {
                        address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                        amount: '0x989680',
                        standard: 'erc20',
                      },
                    ],
                  },
                ],
              },
            },
          },
        },
      );

      setupState({
        amountRaw: undefined,
        isQuotesLoading: false,
        quotes: [],
        quotesLastUpdated: undefined,
      });
      useTransactionPayPrimaryRequiredTokenMock.mockReset();

      const { result, setOptions } = runHook({}, state);

      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });

      setupState({
        amountRaw: undefined,
        isQuotesLoading: false,
        quotes: [{ strategy: 'None' }],
        quotesLastUpdated: 2,
      });
      useTransactionPayPrimaryRequiredTokenMock.mockReset();

      act(() => {
        setOptions({});
      });

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });
  });

  describe('disablePay (direct transfer, no quotes)', () => {
    it('derives ShowTotals with no quotes present', () => {
      // A direct withdraw has no pay token and never fetches a quote, so the
      // derive path must show totals rather than fall through to NoQuote.
      setupState({ isQuotesLoading: false, quotes: [] });

      const view = runHook({ disablePay: true });
      act(() => {
        view.result.current.setStage(null);
      });

      expect(view.result.current.stage).toBe(CustomAmountStage.ShowTotals);
      expect(view.result.current.isAmountUpdating).toBe(false);
    });

    it('never derives NoQuote even after a settled empty fetch', () => {
      setupState({
        isQuotesLoading: false,
        quotes: [],
        quotesLastUpdated: 1,
      });

      const view = runHook({ disablePay: true });
      act(() => {
        view.result.current.setStage(null);
      });

      expect(view.result.current.stage).not.toBe(CustomAmountStage.NoQuote);
      expect(view.result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it('settles the commit Loading override on the arm frame, with no quote and no resolved amount', () => {
      // Regression (device deadlock): a direct withdraw never fetches a quote
      // and its required-token amount may never resolve (missing fiat rate), so
      // `hasAmount` can stay false forever. The settle must happen on the arm
      // frame itself — the settle branch is never re-entered when no reactive
      // input changes. Reproduce that: no quote, no amount, no dep change.
      setupState({
        isQuotesLoading: false,
        quotes: [],
        quotesLastUpdated: undefined,
        amountRaw: undefined,
      });

      const { result } = runHook({ disablePay: true });

      // Commit the amount: handleDone sets the Loading override. Nothing else
      // changes afterwards (no quote, no amount), yet it must settle.
      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it('settles a changed re-commit without any quote', () => {
      setupState({
        isQuotesLoading: false,
        quotes: [],
        amountRaw: undefined,
      });

      const { result, setOptions } = runHook({
        amountHuman: '5',
        disablePay: true,
      });

      // First commit settles on the arm frame.
      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });
      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);

      // Edit the amount and re-commit: re-arms and settles again immediately.
      act(() => {
        setOptions({ amountHuman: '10' });
        result.current.setStage(CustomAmountStage.Loading);
      });

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });

    it('settles an identical re-commit without any quote', () => {
      setupState({ isQuotesLoading: false, quotes: [], amountRaw: undefined });

      const { result } = runHook({ amountHuman: '5', disablePay: true });

      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });
      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);

      // Re-commit the same amount: still settles (no-op re-commit OR disablePay).
      act(() => {
        result.current.setStage(CustomAmountStage.Loading);
      });

      expect(result.current.stage).toBe(CustomAmountStage.ShowTotals);
    });
  });

  describe('skip-prefill re-assert', () => {
    it('re-asserts AmountInput when prefill becomes enabled-but-skipped', () => {
      const { result, setOptions } = runHook({
        isDepositPrefillEnabled: true,
        skipDepositPrefill: false,
      });

      // Starts in Loading (prefill expected).
      expect(result.current.stage).toBe(CustomAmountStage.Loading);

      act(() => {
        setOptions({ skipDepositPrefill: true });
      });

      expect(result.current.stage).toBe(CustomAmountStage.AmountInput);
    });
  });
});
