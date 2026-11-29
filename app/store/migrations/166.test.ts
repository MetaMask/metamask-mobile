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

describe(`Migration ${migrationVersion}: seed user.srpBackupState`, () => {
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

  it('returns state unchanged when the user slice is missing', () => {
    const state = { engine: { backgroundState: {} } };

    expect(migrate(state)).toBe(state);
  });

  it('returns state unchanged when the user slice is not an object', () => {
    const state = { user: 'not-an-object' };

    expect(migrate(state)).toBe(state);
  });

  it('seeds an empty srpBackupState map when absent', () => {
    const state = {
      user: { seedphraseBackedUp: true, existingUser: true },
    };

    const result = migrate(state) as typeof state & {
      user: { srpBackupState: Record<string, boolean> };
    };

    expect(result.user.srpBackupState).toStrictEqual({});
    // Preserves existing user fields.
    expect(result.user.seedphraseBackedUp).toBe(true);
    expect(result.user.existingUser).toBe(true);
  });

  it('leaves an existing srpBackupState map untouched', () => {
    const state = {
      user: { srpBackupState: { 'keyring-1': true } },
    };

    expect(migrate(state)).toBe(state);
  });

  it('does not mutate the input state', () => {
    const state = { user: { seedphraseBackedUp: false } };
    const before = JSON.parse(JSON.stringify(state));

    migrate(state);

    expect(state).toStrictEqual(before);
  });

  it('reports the error and returns state unchanged when the state is malformed', () => {
    const state = { user: {} };
    Object.defineProperty(state, 'user', {
      get: () => {
        throw new Error('boom');
      },
    });

    expect(migrate(state)).toBe(state);
    expect(mockedCaptureException).toHaveBeenCalledTimes(1);
  });
});
