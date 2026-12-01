import {
  SecretType,
  type SecretMetadata,
} from '@metamask/seedless-onboarding-controller';
import AUTHENTICATION_TYPE from '../../../constants/userProperties';
import type { AuthData } from '../../../core/Authentication/Authentication';
import {
  generateLockedRecoveryPassword,
  runLockedRecoveryAfterMfa,
  type LockedRecoveryDeps,
  type LockedRecoveryOutcome,
} from './lockedRecoveryAfterMfa';

jest.mock('../../../util/Logger');

const VERIFICATION_TOKEN = 'verification-token';
const GENERATED = 'generated-password';
const RECOVERED_SECRETS = [
  {
    type: SecretType.Mnemonic,
    data: new Uint8Array([1]),
    timestamp: 1,
    version: 'v1',
  },
] as unknown as SecretMetadata[];
const biometricPreference: AuthData = {
  // oxlint-disable-next-line typescript/no-deprecated -- stored legacy auth type, still read from keychain
  currentAuthType: AUTHENTICATION_TYPE.BIOMETRIC,
  oauth2Login: true,
};

function createDeps(
  overrides: Partial<LockedRecoveryDeps> = {},
): LockedRecoveryDeps {
  return {
    recoverLockedVault: jest.fn().mockResolvedValue(RECOVERED_SECRETS),
    storePassword: jest.fn().mockResolvedValue(undefined),
    resetPassword: jest.fn().mockResolvedValue(undefined),
    unlock: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

const run = async (
  deps: LockedRecoveryDeps,
  {
    authPreference = biometricPreference,
    verificationAccessToken = VERIFICATION_TOKEN,
  }: {
    authPreference?: AuthData;
    verificationAccessToken?: string | null;
  } = {},
): Promise<LockedRecoveryOutcome> =>
  runLockedRecoveryAfterMfa(deps, {
    authPreference,
    verificationAccessToken,
    generatePassword: (): string => GENERATED,
  });

describe('runLockedRecoveryAfterMfa', () => {
  it('stores the generated password, recovers, then unlocks with biometrics', async () => {
    const deps = createDeps();

    await expect(run(deps)).resolves.toBe('unlocked');

    expect(deps.storePassword).toHaveBeenCalledWith(GENERATED);
    expect(deps.recoverLockedVault).toHaveBeenCalledWith({
      password: GENERATED,
      verificationAccessToken: VERIFICATION_TOKEN,
    });
    expect(deps.unlock).toHaveBeenCalledWith({
      password: GENERATED,
      authPreference: biometricPreference,
      recoveredSecrets: RECOVERED_SECRETS,
    });
    expect(deps.resetPassword).not.toHaveBeenCalled();
    const storeOrder = jest.mocked(deps.storePassword).mock
      .invocationCallOrder[0];
    const recoverOrder = jest.mocked(deps.recoverLockedVault).mock
      .invocationCallOrder[0];
    const unlockOrder = jest.mocked(deps.unlock).mock.invocationCallOrder[0];
    expect(storeOrder).toBeLessThan(recoverOrder);
    expect(recoverOrder).toBeLessThan(unlockOrder);
  });

  it('treats device-passcode-backed authentication as biometric for recovery', async () => {
    const deps = createDeps();

    await expect(
      run(deps, {
        authPreference: {
          currentAuthType: AUTHENTICATION_TYPE.DEVICE_AUTHENTICATION,
          oauth2Login: true,
        },
      }),
    ).resolves.toBe('unlocked');

    expect(deps.recoverLockedVault).toHaveBeenCalledTimes(1);
  });

  it('skips recovery entirely when biometrics were declined', async () => {
    const deps = createDeps();

    await expect(
      run(deps, {
        authPreference: {
          currentAuthType: AUTHENTICATION_TYPE.PASSWORD,
          oauth2Login: true,
        },
      }),
    ).resolves.toBe('skipped');

    expect(deps.storePassword).not.toHaveBeenCalled();
    expect(deps.recoverLockedVault).not.toHaveBeenCalled();
    expect(deps.unlock).not.toHaveBeenCalled();
    expect(deps.resetPassword).not.toHaveBeenCalled();
  });

  it('skips recovery without touching the keychain when there is no verification token', async () => {
    const deps = createDeps();

    await expect(run(deps, { verificationAccessToken: null })).resolves.toBe(
      'skipped',
    );

    expect(deps.storePassword).not.toHaveBeenCalled();
    expect(deps.recoverLockedVault).not.toHaveBeenCalled();
    expect(deps.resetPassword).not.toHaveBeenCalled();
  });

  it('clears the stored password and fails when no cached session applies', async () => {
    const deps = createDeps({
      recoverLockedVault: jest.fn().mockResolvedValue(null),
    });

    await expect(run(deps)).resolves.toBe('failed');

    expect(deps.storePassword).toHaveBeenCalledWith(GENERATED);
    expect(deps.unlock).not.toHaveBeenCalled();
    expect(deps.resetPassword).toHaveBeenCalledTimes(1);
  });

  it('clears the stored password and fails when recovery throws', async () => {
    const deps = createDeps({
      recoverLockedVault: jest
        .fn()
        .mockRejectedValue(new Error('aal2_required')),
    });

    await expect(run(deps)).resolves.toBe('failed');

    expect(deps.unlock).not.toHaveBeenCalled();
    expect(deps.resetPassword).toHaveBeenCalledTimes(1);
  });

  it('clears the stored password and fails when the keychain write throws', async () => {
    const deps = createDeps({
      storePassword: jest.fn().mockRejectedValue(new Error('keychain full')),
    });

    await expect(run(deps)).resolves.toBe('failed');

    expect(deps.recoverLockedVault).not.toHaveBeenCalled();
    expect(deps.resetPassword).toHaveBeenCalledTimes(1);
  });

  it('clears the stored password and fails when unlock throws after recovery', async () => {
    const deps = createDeps({
      unlock: jest.fn().mockRejectedValue(new Error('unlock failed')),
    });

    await expect(run(deps)).resolves.toBe('failed');

    expect(deps.resetPassword).toHaveBeenCalledTimes(1);
  });

  it('still fails without throwing when clearing the keychain also throws', async () => {
    const deps = createDeps({
      recoverLockedVault: jest.fn().mockResolvedValue(null),
      resetPassword: jest.fn().mockRejectedValue(new Error('reset failed')),
    });

    await expect(run(deps)).resolves.toBe('failed');
  });

  it('generates the password with the default source when none is injected', async () => {
    const deps = createDeps();

    await runLockedRecoveryAfterMfa(deps, {
      authPreference: biometricPreference,
      verificationAccessToken: VERIFICATION_TOKEN,
    });

    const [{ password }] = jest.mocked(deps.recoverLockedVault).mock.calls[0];
    expect(password).toMatch(/^[0-9a-f]{64}$/u);
  });
});

describe('generateLockedRecoveryPassword', () => {
  it('returns a 64-character hex password that differs between calls', () => {
    const first = generateLockedRecoveryPassword();
    const second = generateLockedRecoveryPassword();

    expect(first).toMatch(/^[0-9a-f]{64}$/u);
    expect(second).toMatch(/^[0-9a-f]{64}$/u);
    expect(first).not.toBe(second);
  });
});
