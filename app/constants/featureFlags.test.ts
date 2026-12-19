import { isMpcMoneyKeyringBuildEnabled } from './featureFlags';

describe('isMpcMoneyKeyringBuildEnabled', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['true', true],
    ['false', false],
    ['', false],
    [undefined, false],
  ])('reads MM_MONEY_MPC_KEYRING_ENABLED=%s as %s', (flag, expected) => {
    const env = { ...process.env };
    if (flag === undefined) {
      delete env.MM_MONEY_MPC_KEYRING_ENABLED;
    } else {
      env.MM_MONEY_MPC_KEYRING_ENABLED = flag;
    }
    jest.replaceProperty(process, 'env', env);

    expect(isMpcMoneyKeyringBuildEnabled()).toBe(expected);
  });
});
