import {
  useTradeScrollOffset,
  setTradeScrollOffset,
  resetTradeScrollOffset,
} from './tradeScrollOffset';

describe('tradeScrollOffset', () => {
  it('starts at 0', () => {
    expect(useTradeScrollOffset().value).toBe(0);
  });

  it('writes and resets the shared offset', () => {
    setTradeScrollOffset(123);
    expect(useTradeScrollOffset().value).toBe(123);

    resetTradeScrollOffset();
    expect(useTradeScrollOffset().value).toBe(0);
  });
});
