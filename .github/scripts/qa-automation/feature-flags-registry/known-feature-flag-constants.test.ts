import { buildKnownFlagConstants } from './known-feature-flag-constants';

describe('buildKnownFlagConstants', () => {
  it.each([
    ['MONEY_MOVEMENT_NEOBANK_FLAG_KEY', 'moneyMovementNeobank'],
    [
      'SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY',
      'subscriptionMoneyAccountOrangeEnabled',
    ],
    ['CARD_ORANGE_ENABLED_FLAG_KEY', 'cardOrangeEnabled'],
  ])('resolves %s from its declaration', (key, expected) => {
    const constants = buildKnownFlagConstants();

    expect(constants[key]).toBe(expected);
  });
});
