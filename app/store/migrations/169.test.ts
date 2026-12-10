import migrate, { migrationVersion } from './169';
import { ensureValidState } from './util';

jest.mock('./util', () => ({
  ensureValidState: jest.fn(),
}));

const mockedEnsureValidState = jest.mocked(ensureValidState);

describe(`Migration ${migrationVersion}: remove runtime-only KeyringController state`, () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedEnsureValidState.mockReturnValue(true);
  });

  it('reports migration version 169', () => {
    expect(migrationVersion).toBe(169);
  });

  it('returns state unchanged when ensureValidState fails', () => {
    mockedEnsureValidState.mockReturnValue(false);
    const state = { some: 'state' };

    expect(migrate(state)).toBe(state);
    expect(mockedEnsureValidState).toHaveBeenCalledWith(state, 169);
  });

  it('removes runtime-only fields and keeps the vault', () => {
    const state = {
      engine: {
        backgroundState: {
          KeyringController: {
            vault: 'encrypted-vault',
            isUnlocked: true,
            keyrings: [{ type: 'HD Key Tree', accounts: ['0xabc'] }],
            encryptionKey: 'vault-encryption-key',
            encryptionSalt: 'vault-encryption-salt',
          },
          AuthenticationController: { isSignedIn: true },
        },
      },
      user: { existingUser: true },
    };

    expect(migrate(state)).toStrictEqual({
      engine: {
        backgroundState: {
          KeyringController: { vault: 'encrypted-vault' },
          AuthenticationController: { isSignedIn: true },
        },
      },
      user: { existingUser: true },
    });
  });

  it('does not mutate the input state', () => {
    const keyringControllerState = {
      vault: 'encrypted-vault',
      isUnlocked: true,
    };
    const state = {
      engine: {
        backgroundState: { KeyringController: keyringControllerState },
      },
    };

    migrate(state);

    expect(keyringControllerState).toStrictEqual({
      vault: 'encrypted-vault',
      isUnlocked: true,
    });
  });

  it('returns state unchanged when only the vault is persisted', () => {
    const state = {
      engine: {
        backgroundState: {
          KeyringController: { vault: 'encrypted-vault' },
        },
      },
    };

    expect(migrate(state)).toBe(state);
  });

  it.each([
    ['missing', undefined],
    ['not an object', 'invalid'],
  ])(
    'returns state unchanged when KeyringController state is %s',
    (_description, keyringControllerState) => {
      const state = {
        engine: {
          backgroundState: { KeyringController: keyringControllerState },
        },
      };

      expect(migrate(state)).toBe(state);
    },
  );
});
