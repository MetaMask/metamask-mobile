import { hasDestinationDelegation } from './autorampDelegation';

describe('hasDestinationDelegation', () => {
  it('covers mUSD on Monad', () => {
    expect(
      hasDestinationDelegation({ token: 'mUSD', blockchain: 'Monad' }),
    ).toBe(true);
  });

  it('matches the token case-insensitively', () => {
    expect(
      hasDestinationDelegation({ token: 'MUSD', blockchain: 'Monad' }),
    ).toBe(true);
  });

  it('does not cover USDC, the EUR destination', () => {
    expect(
      hasDestinationDelegation({ token: 'USDC', blockchain: 'Monad' }),
    ).toBe(false);
  });
});
