import { captureException } from '@sentry/react-native';
import migrate, { migrationVersion } from './166';
import { ensureValidState } from './util';

jest.mock('@sentry/react-native', () => ({
  captureException: jest.fn(),
}));

jest.mock('./util', () => ({
  ensureValidState: jest.fn(),
}));

const mockedCaptureException = jest.mocked(captureException);
const mockedEnsureValidState = jest.mocked(ensureValidState);

const createState = (user: Record<string, unknown> | undefined) => ({
  engine: {
    backgroundState: {
      OtherController: { preserved: true },
    },
  },
  ...(user ? { user } : {}),
  settings: { preserved: true },
});

describe(`Migration ${migrationVersion}: reset vbaSplashSeen`, () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedEnsureValidState.mockReturnValue(true);
  });

  it('reports migration version 166', () => {
    expect(migrationVersion).toBe(166);
  });

  it('returns state unchanged when ensureValidState fails', () => {
    mockedEnsureValidState.mockReturnValue(false);
    const state = { some: 'state' };

    expect(migrate(state)).toBe(state);
    expect(mockedEnsureValidState).toHaveBeenCalledWith(state, 166);
  });

  it('returns state unchanged when user is missing', () => {
    const state = createState(undefined);

    expect(migrate(state)).toBe(state);
  });

  it('returns state unchanged when user is not an object', () => {
    const state = { ...createState(undefined), user: 'not-an-object' };

    expect(migrate(state)).toBe(state);
  });

  it('returns state unchanged when vbaSplashSeen is missing', () => {
    const state = createState({ moneySplashSeen: true });

    expect(migrate(state)).toBe(state);
  });

  it('returns state unchanged when vbaSplashSeen is already false', () => {
    const state = createState({ vbaSplashSeen: false });

    expect(migrate(state)).toBe(state);
  });

  it('resets vbaSplashSeen and keeps the rest of the state', () => {
    const state = createState({ vbaSplashSeen: true, moneySplashSeen: true });

    const result = migrate(state) as typeof state;

    expect(result.user).toStrictEqual({
      vbaSplashSeen: false,
      moneySplashSeen: true,
    });
    expect(result.settings).toStrictEqual({ preserved: true });
    expect(result.engine).toBe(state.engine);
  });

  it('does not mutate the input state', () => {
    const state = createState({ vbaSplashSeen: true });
    const before = JSON.parse(JSON.stringify(state));

    migrate(state);

    expect(state).toStrictEqual(before);
  });

  it('reports the error and returns state unchanged when the state is malformed', () => {
    const state = createState({});
    Object.defineProperty(state.user, 'vbaSplashSeen', {
      enumerable: true,
      get: () => {
        throw new Error('boom');
      },
    });

    expect(migrate(state)).toBe(state);
    expect(mockedCaptureException).toHaveBeenCalledTimes(1);
  });
});
