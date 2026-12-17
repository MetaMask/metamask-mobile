import { captureException } from '@sentry/react-native';
import migrate, { migrationVersion } from './169';
import { ensureValidState } from './util';

jest.mock('@sentry/react-native', () => ({
  captureException: jest.fn(),
}));

jest.mock('./util', () => ({
  ensureValidState: jest.fn(),
}));

const mockedCaptureException = jest.mocked(captureException);
const mockedEnsureValidState = jest.mocked(ensureValidState);

const lifecycle = {
  type: 'mfa',
  identity: { currentAddress: '0xabc' },
};

const createState = (lifecycleControllerState: unknown) => ({
  engine: {
    backgroundState: {
      MoneyAccountLifecycleController: lifecycleControllerState,
      OtherController: { preserved: true },
    },
  },
  preserved: true,
});

describe(`Migration ${migrationVersion}: rename moneyAccounts to moneyAccountLifecycles`, () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedEnsureValidState.mockReturnValue(true);
  });

  it('returns the state unchanged when it is invalid', () => {
    mockedEnsureValidState.mockReturnValue(false);
    const state = { some: 'state' };

    const result = migrate(state);

    expect(result).toBe(state);
    expect(mockedCaptureException).not.toHaveBeenCalled();
  });

  it('moves moneyAccounts to moneyAccountLifecycles and removes the old key', () => {
    const state = createState({
      moneyAccounts: { '0xabc': lifecycle },
      addressRegistrations: { '0xabc': 'registered' },
      addressRetirements: {},
      bindingMigrations: null,
    });

    const result = migrate(state);

    expect(result).toStrictEqual(
      createState({
        moneyAccountLifecycles: { '0xabc': lifecycle },
        addressRegistrations: { '0xabc': 'registered' },
        addressRetirements: {},
        bindingMigrations: null,
      }),
    );
    expect(mockedCaptureException).not.toHaveBeenCalled();
  });

  it('keeps an existing moneyAccountLifecycles and removes moneyAccounts', () => {
    const state = createState({
      moneyAccounts: { '0xold': lifecycle },
      moneyAccountLifecycles: { '0xabc': lifecycle },
    });

    const result = migrate(state);

    expect(result).toStrictEqual(
      createState({ moneyAccountLifecycles: { '0xabc': lifecycle } }),
    );
  });

  it('sets moneyAccountLifecycles to an empty object when moneyAccounts is not an object', () => {
    const state = createState({ moneyAccounts: 'invalid' });

    const result = migrate(state);

    expect(result).toStrictEqual(createState({ moneyAccountLifecycles: {} }));
  });

  it('returns the state unchanged when moneyAccounts is absent', () => {
    const controllerState = { moneyAccountLifecycles: { '0xabc': lifecycle } };
    const state = createState(controllerState);

    const result = migrate(state);

    expect(result).toStrictEqual(createState(controllerState));
    expect(mockedCaptureException).not.toHaveBeenCalled();
  });

  it('returns the state unchanged when the controller state is missing', () => {
    const state = createState(undefined);

    const result = migrate(state);

    expect(result).toStrictEqual(createState(undefined));
    expect(mockedCaptureException).not.toHaveBeenCalled();
  });

  it('reports invalid controller state', () => {
    const state = createState('invalid');

    const result = migrate(state);

    expect(result).toStrictEqual(createState('invalid'));
    expect(mockedCaptureException).toHaveBeenCalledWith(
      expect.objectContaining({
        message: `Migration ${migrationVersion}: Invalid MoneyAccountLifecycleController state: 'string'`,
      }),
    );
  });
});
