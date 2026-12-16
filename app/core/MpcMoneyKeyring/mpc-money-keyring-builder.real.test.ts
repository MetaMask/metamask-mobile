import { MpcMoneyKeyring as RealMpcMoneyKeyring } from '@metamask/eth-money-mpc-keyring';
import {
  buildMpcMoneyKeyringBuilder,
  type MpcMoneyKeyringBuilderOptions,
} from './mpc-money-keyring-builder';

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
  getTwoFactorApproval?: MpcMoneyKeyringBuilderOptions['getTwoFactorApproval'],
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
      isMfaAvailable: false,
      cl24Lib: { name: 'cl24' },
      dkls23Lib: { name: 'dkls23' },
      cloudURL: 'https://mpc-service.dev-api.cx.metamask.io/v1',
      relayerURL:
        'wss://mfa-relayer.dev-api.cx.metamask.io/connection/websocket',
    });
  });

  it('enables MFA when a scoped approval provider is configured', () => {
    const getTwoFactorApproval = jest.fn();

    const { options } = buildKeyring(undefined, getTwoFactorApproval);

    expect(options.isMfaAvailable).toBe(true);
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

  it.each([
    'sign',
    'import-key-share',
    'sync-key-share',
    'rotate-key-shares',
  ] as const)(
    'forwards the scoped challenge and operation for %s',
    async (operation) => {
      const getTwoFactorApproval = jest.fn().mockResolvedValue('approval');
      const { options } = buildKeyring(undefined, getTwoFactorApproval);
      const challenge = new Uint8Array(32).fill(1);

      const token = await options.getProfileToken({
        twoFactor: true,
        challenge,
        operation,
      });

      expect(token).toBe('approval');
      expect(getTwoFactorApproval).toHaveBeenCalledWith(challenge, operation);
    },
  );

  it('throws instead of using the bearer token when a 2FA call has no approval provider', async () => {
    const { options, getBearerToken } = buildKeyring();

    await expect(
      options.getProfileToken({
        twoFactor: true,
        challenge: new Uint8Array(32),
        operation: 'sign',
      }),
    ).rejects.toThrow('MPC Money keyring: scoped 2-step approval unavailable');
    expect(getBearerToken).not.toHaveBeenCalled();
  });

  it.each([
    ['challenge', { operation: 'sign' }],
    ['operation', { challenge: new Uint8Array(32) }],
  ] as const)(
    'rejects a 2FA request without the %s',
    async (_missing, request) => {
      const getTwoFactorApproval = jest.fn();
      const { options, getBearerToken } = buildKeyring(
        undefined,
        getTwoFactorApproval,
      );

      await expect(
        options.getProfileToken({ twoFactor: true, ...request }),
      ).rejects.toThrow(
        'MPC Money keyring: scoped 2-step approval unavailable',
      );
      expect(getTwoFactorApproval).not.toHaveBeenCalled();
      expect(getBearerToken).not.toHaveBeenCalled();
    },
  );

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
