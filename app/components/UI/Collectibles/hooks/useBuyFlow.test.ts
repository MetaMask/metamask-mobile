import {
  buyFlowReducer,
  getFundsStatus,
  type BuyFlowEvent,
  type BuyFlowState,
} from './useBuyFlow';

describe('getFundsStatus', () => {
  it('accepts the exact pack total in base units', () => {
    expect(getFundsStatus(25000000n, 25000000n)).toEqual({
      status: 'sufficient',
    });
  });

  it('reports a one-base-unit shortfall', () => {
    expect(getFundsStatus(24999999n, 25000000n)).toEqual({
      status: 'short',
      shortfall: 1n,
    });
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
