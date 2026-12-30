import { MpcMoneyKeyring as RealMpcMoneyKeyring } from '@metamask/eth-money-mpc-keyring';
import { buildMpcMoneyKeyringBuilder } from './mpc-money-keyring-builder';

jest.mock('@metamask/eth-money-mpc-keyring', () => ({
  MpcMoneyKeyring: Object.assign(
    jest.fn().mockImplementation((options) => ({ options })),
    { type: 'MPC Money Keyring' },
  ),
}));

jest.mock('@metamask/mpc-react-native', () => ({
  cl24Lib: { name: 'cl24' },
  dkls23Lib: { name: 'dkls23' },
}));

const TOKEN = 'profile-token';

const buildKeyring = (
  build = buildMpcMoneyKeyringBuilder,
  getTwoFactorApproval?: (hash: Uint8Array) => Promise<string>,
  getTwoFactorToken?: () => Promise<string>,
): {
  options: ConstructorParameters<typeof RealMpcMoneyKeyring>[0];
  getBearerToken: jest.Mock<Promise<string>>;
  getPrimaryMnemonic: jest.Mock<Promise<number[]>>;
} => {
  const getBearerToken = jest.fn().mockResolvedValue(TOKEN);
  const getPrimaryMnemonic = jest.fn().mockResolvedValue([109, 110, 101]);
  const keyring = build({
    getBearerToken,
    getPrimaryMnemonic,
    getTwoFactorApproval,
    getTwoFactorToken,
  })() as unknown as {
    options: ConstructorParameters<typeof RealMpcMoneyKeyring>[0];
  };
  return { options: keyring.options, getBearerToken, getPrimaryMnemonic };
};

describe('buildMpcMoneyKeyringBuilder', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is keyed by the MPC money keyring type', () => {
    const builder = buildMpcMoneyKeyringBuilder({
      getBearerToken: jest.fn(),
      getPrimaryMnemonic: jest.fn(),
    });

    expect(builder.type).toBe('MPC Money Keyring');
  });

  it('builds the real keyring with the native TSS libraries and dev MPC service', () => {
    const { options } = buildKeyring();

    expect(options).toMatchObject({
      cl24Lib: { name: 'cl24' },
      dkls23Lib: { name: 'dkls23' },
      cloudURL: 'https://mpc-service.dev-api.cx.metamask.io/v1',
      relayerURL:
        'wss://mfa-relayer.dev-api.cx.metamask.io/connection/websocket',
      isMfaAvailable: true,
    });
  });

  it.each([
    [
      'unset',
      undefined,
      undefined,
      'https://mpc-service.dev-api.cx.metamask.io/v1',
      'wss://mfa-relayer.dev-api.cx.metamask.io/connection/websocket',
    ],
    [
      'empty',
      '',
      '',
      'https://mpc-service.dev-api.cx.metamask.io/v1',
      'wss://mfa-relayer.dev-api.cx.metamask.io/connection/websocket',
    ],
    [
      'custom',
      'https://mpc.example/v2',
      'wss://relay.example/websocket',
      'https://mpc.example/v2',
      'wss://relay.example/websocket',
    ],
  ])(
    'uses the expected endpoints for %s URL overrides',
    (_label, cloudURL, relayerURL, expectedCloudURL, expectedRelayerURL) => {
      const env = { ...process.env };
      if (cloudURL === undefined) {
        delete env.MM_MONEY_MPC_CLOUD_URL;
      } else {
        env.MM_MONEY_MPC_CLOUD_URL = cloudURL;
      }
      if (relayerURL === undefined) {
        delete env.MM_MONEY_MPC_RELAYER_URL;
      } else {
        env.MM_MONEY_MPC_RELAYER_URL = relayerURL;
      }
      jest.replaceProperty(process, 'env', env);

      jest.isolateModules(() => {
        const { buildMpcMoneyKeyringBuilder: build } = jest.requireActual<
          typeof import('./mpc-money-keyring-builder')
        >('./mpc-money-keyring-builder');

        const { options } = buildKeyring(build);

        expect(options.cloudURL).toBe(expectedCloudURL);
        expect(options.relayerURL).toBe(expectedRelayerURL);
      });
    },
  );

  it('uses the bearer token as the profile token', async () => {
    const { options, getBearerToken } = buildKeyring();

    expect(await options.getProfileToken()).toBe(TOKEN);
    expect(getBearerToken).toHaveBeenCalled();
  });

  it('uses a 2FA approval for the signature hash when the call needs 2FA', async () => {
    const getTwoFactorApproval = jest.fn().mockResolvedValue('approval');
    const { options, getBearerToken } = buildKeyring(
      undefined,
      getTwoFactorApproval,
    );
    const challenge = new Uint8Array(32).fill(1);

    expect(await options.getProfileToken({ twoFactor: true, challenge })).toBe(
      'approval',
    );
    expect(getTwoFactorApproval).toHaveBeenCalledWith(challenge);
    expect(await options.getProfileToken()).toBe(TOKEN);
    expect(getBearerToken).toHaveBeenCalledTimes(1);
  });

  it('uses a 2FA-verified profile token when the call needs 2FA without a hash', async () => {
    const getTwoFactorApproval = jest.fn();
    const getTwoFactorToken = jest.fn().mockResolvedValue('aal2-token');
    const { options, getBearerToken } = buildKeyring(
      undefined,
      getTwoFactorApproval,
      getTwoFactorToken,
    );

    expect(await options.getProfileToken({ twoFactor: true })).toBe(
      'aal2-token',
    );
    expect(getTwoFactorApproval).not.toHaveBeenCalled();
    expect(getBearerToken).not.toHaveBeenCalled();
  });

  it('uses the approval, not the 2FA-verified token, when the call has a hash', async () => {
    const getTwoFactorApproval = jest.fn().mockResolvedValue('approval');
    const getTwoFactorToken = jest.fn();
    const { options } = buildKeyring(
      undefined,
      getTwoFactorApproval,
      getTwoFactorToken,
    );

    expect(
      await options.getProfileToken({
        twoFactor: true,
        challenge: new Uint8Array(32),
      }),
    ).toBe('approval');
    expect(getTwoFactorToken).not.toHaveBeenCalled();
  });

  it('throws instead of using the bearer token when a 2FA call with a hash has no approval provider', async () => {
    const { options, getBearerToken } = buildKeyring();

    await expect(
      options.getProfileToken({
        twoFactor: true,
        challenge: new Uint8Array(32),
      }),
    ).rejects.toThrow(
      'MPC Money keyring: 2-step verification provider not configured',
    );
    expect(getBearerToken).not.toHaveBeenCalled();
  });

  it('throws instead of using the bearer token when a 2FA call without a hash has no token provider', async () => {
    const getTwoFactorApproval = jest.fn();
    const { options, getBearerToken } = buildKeyring(
      undefined,
      getTwoFactorApproval,
    );

    await expect(options.getProfileToken({ twoFactor: true })).rejects.toThrow(
      'MPC Money keyring: 2-step verification provider not configured',
    );
    expect(getTwoFactorApproval).not.toHaveBeenCalled();
    expect(getBearerToken).not.toHaveBeenCalled();
  });

  it('leaves MFA decisions to the backend', () => {
    const { options } = buildKeyring();

    expect(options).not.toHaveProperty('getMfaWhitelistConfig');
  });

  it('passes the primary mnemonic callback without deriving a backup key', async () => {
    const { options, getPrimaryMnemonic, getBearerToken } = buildKeyring();

    const mnemonic = await options.getPrimaryMnemonic();

    expect(options.getPrimaryMnemonic).toBe(getPrimaryMnemonic);
    expect(mnemonic).toStrictEqual([109, 110, 101]);
    expect(getPrimaryMnemonic).toHaveBeenCalledWith();
    expect(getBearerToken).not.toHaveBeenCalled();
    expect(options).not.toHaveProperty('getBackupEncryptionKey');
  });
});
