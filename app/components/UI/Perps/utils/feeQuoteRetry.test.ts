import { waitForRetry } from './feeQuoteRetry';

describe('waitForRetry', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('resolves after the requested interval', async () => {
    let settled = false;
    const wait = waitForRetry(2000).then(() => {
      settled = true;
    });

    expect(settled).toBe(false);
    jest.advanceTimersByTime(1999);
    await Promise.resolve();
    expect(settled).toBe(false);
    jest.advanceTimersByTime(1);
    await wait;
    expect(settled).toBe(true);
  });
});
