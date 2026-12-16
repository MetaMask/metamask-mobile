import {
  buyFlowReducer,
  type BuyFlowEvent,
  type BuyFlowState,
} from './useBuyFlow';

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
