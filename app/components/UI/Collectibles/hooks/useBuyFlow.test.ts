import {
  buyFlowReducer,
  usePackPayBalanceUsd,
  type BuyFlowEvent,
  type BuyFlowState,
} from './useBuyFlow';
import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';

describe('usePackPayBalanceUsd', () => {
  it('values the selected holding with its USD rate', () => {
    const token = {
      address: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
      caipAssetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      balance: '2',
    } as const;

    const { result } = renderHookWithProvider(
      () => usePackPayBalanceUsd(token),
      {
        state: {
          engine: {
            backgroundState: {
              AssetsController: {
                selectedCurrency: 'cad',
                assetsPrice: {
                  [token.caipAssetId]: {
                    assetPriceType: 'fungible',
                    price: 14,
                    usdPrice: 10,
                    lastUpdated: 1717334400000,
                  },
                },
              },
            },
          },
        },
      },
    );

    expect(result.current).toBe(20);
  });
});

describe('useBuyFlow', () => {
  it('returns to idle after adding funds settles', () => {
    const events: BuyFlowEvent[] = [
      { type: 'addFundsStarted' },
      { type: 'addFundsSettled' },
    ];

    const result = events.reduce<BuyFlowState>(buyFlowReducer, {
      status: 'idle',
    });

    expect(result).toEqual({ status: 'idle' });
  });

  it('allows a failed purchase to be retried and completed', () => {
    const events: BuyFlowEvent[] = [
      { type: 'buyStarted' },
      { type: 'buyFailed' },
      { type: 'buyStarted' },
      { type: 'buySucceeded' },
    ];

    const result = events.reduce<BuyFlowState>(buyFlowReducer, {
      status: 'idle',
    });

    expect(result).toEqual({ status: 'purchased' });
  });

  it('ignores a purchase event while adding funds', () => {
    const context = { status: 'addingFunds' } as const;

    const result = buyFlowReducer(context, { type: 'buyStarted' });

    expect(result).toBe(context);
  });

  it('ignores events after a purchase', () => {
    const context = { status: 'purchased' } as const;

    const result = buyFlowReducer(context, { type: 'addFundsStarted' });

    expect(result).toBe(context);
  });
});
