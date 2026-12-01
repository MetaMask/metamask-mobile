import type {
  KeyringBuilder,
  KeyringV2Builder,
} from '@metamask/keyring-controller';
import {
  MpcMoneyKeyring as MpcMoneyKeyringV2,
  type MpcMoneyKeyringOptions,
} from '@metamask/eth-money-mpc-keyring/v2';
import { MpcMoneyKeyring as RealMpcMoneyKeyring } from '@metamask/eth-money-mpc-keyring';
import { MpcMoneyKeyring } from './MpcMoneyKeyring';
import { importLegacyBackup } from './legacy-backup-import';

// Only dev is deployed so far.
export const MPC_CLOUD_URL =
  // Empty env overrides must fall back to the dev endpoint.
  // oxlint-disable-next-line typescript/prefer-nullish-coalescing
  process.env.MM_MONEY_MPC_CLOUD_URL ||
  'https://mpc-service.dev-api.cx.metamask.io/v1';
const MPC_RELAYER_URL =
  // Empty env overrides must fall back to the dev endpoint.
  // oxlint-disable-next-line typescript/prefer-nullish-coalescing
  process.env.MM_MONEY_MPC_RELAYER_URL ||
  'wss://mfa-relayer.dev-api.cx.metamask.io/connection/websocket';

/**
 * Build the V1 keyring builder for the Money MPC keyring stub.
 *
 * The real V1 `MpcMoneyKeyring` from `@metamask/eth-money-mpc-keyring` requires
 * the DKLS23/CL24 WebAssembly libraries and live MPC service endpoints, which
 * mobile is not ready to adopt; the local stub stands in with the same keyring
 * type. When mobile adopts the real V1 keyring this builder will construct it
 * instead.
 *
 * Registration is fenced behind the `MM_MONEY_MPC_KEYRING_ENABLED`
 * compile-time gate rather than unconditional like the Money builder. That is
 * safe only while no released build can hold a Money MPC keyring in its vault,
 * because the controller needs the builder to recognize the type while
 * deserializing the vault. Once any released build can hold one, the fence
 * must be removed.
 *
 * @returns The Money MPC keyring builder.
 */
export function buildMpcMoneyKeyringBuilder(): KeyringBuilder {
  const builder: KeyringBuilder = () => new MpcMoneyKeyring();

  builder.type = MpcMoneyKeyring.type;

  return builder;
}

/**
 * Build the V2 keyring builder for the Money MPC keyring.
 *
 * The V2 adapter comes from `@metamask/eth-money-mpc-keyring/v2` and wraps the
 * legacy keyring passed by the controller (no `entropySource`: the Money MPC
 * keyring has no entropy source of its own). The controller dispatches V2
 * builders by matching against the inner keyring's `type`, so `builder.type`
 * must equal `MpcMoneyKeyring.type`.
 *
 * @returns The Money MPC keyring V2 builder.
 */
export function buildMpcMoneyKeyringV2Builder(): KeyringV2Builder {
  const builder: KeyringV2Builder = Object.assign(
    (keyring: unknown) =>
      new MpcMoneyKeyringV2({
        legacyKeyring: keyring as MpcMoneyKeyringOptions['legacyKeyring'],
      }),
    { type: MpcMoneyKeyring.type },
  );

  return builder;
}

export interface RealMpcMoneyKeyringBuilderOptions {
  getBearerToken: () => Promise<string>;
  getPrimaryMnemonic: () => Promise<number[]>;
  /** Returns a one-time 2FA approval for a signature hash. */
  getTwoFactorApproval?: (hash: Uint8Array) => Promise<string>;
  /** Returns a 2FA-verified profile token, for 2FA calls without a hash. */
  getTwoFactorToken?: () => Promise<string>;
}

let twoFactorTokenProvider: (() => Promise<string>) | undefined;

export const setMpcTwoFactorTokenProvider = (
  provider: (() => Promise<string>) | undefined,
) => {
  twoFactorTokenProvider = provider;
};

// Without a 2FA token provider, 2FA calls use the bearer token; the dev MPC service accepts it.
/**
 * Build the V1 keyring builder for the real Money MPC keyring, backed by the
 * DKLS23/CL24 libraries from `@metamask/mpc-react-native` and the MPC service.
 *
 * Calls that need 2FA use `getTwoFactorApproval` (with a signature hash) or
 * `getTwoFactorToken` (without one); otherwise they use the bearer token.
 *
 * @param options - Builder options.
 * @param options.getBearerToken - Returns the profile access token.
 * @param options.getPrimaryMnemonic - Returns the primary mnemonic as UTF-8 bytes.
 * @param options.getTwoFactorApproval - Returns a 2FA approval for a hash.
 * @param options.getTwoFactorToken - Returns a 2FA-verified profile token.
 * @returns The real Money MPC keyring builder.
 */
export function buildRealMpcMoneyKeyringBuilder({
  getBearerToken,
  getPrimaryMnemonic,
  getTwoFactorApproval,
  getTwoFactorToken,
}: RealMpcMoneyKeyringBuilderOptions): KeyringBuilder {
  const builder: KeyringBuilder = () => {
    // Lazy so builds without the real keyring never load the native module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { cl24Lib, dkls23Lib } = require('@metamask/mpc-react-native');
    const getProfileToken = async (options?: {
      twoFactor?: boolean;
      challenge?: Uint8Array;
    }) => {
      if (options?.twoFactor && twoFactorTokenProvider) {
        return twoFactorTokenProvider();
      }
      if (options?.twoFactor && options.challenge && getTwoFactorApproval) {
        return getTwoFactorApproval(options.challenge);
      }
      if (options?.twoFactor && !options.challenge && getTwoFactorToken) {
        return getTwoFactorToken();
      }
      return getBearerToken();
    };

    // Temporary: falls back to backups made with the old dev key. Remove with importLegacyBackup.
    class LegacyBackupMpcMoneyKeyring extends RealMpcMoneyKeyring {
      async setup() {
        try {
          await super.setup();
        } catch (error) {
          try {
            await importLegacyBackup({
              keyring: this,
              cloudURL: MPC_CLOUD_URL,
              getTwoFactorProfileToken: async () =>
                getProfileToken({ twoFactor: true }),
              getBearerToken,
            });
          } catch {
            throw error;
          }
        }
      }
    }

    return new LegacyBackupMpcMoneyKeyring({
      cl24Lib,
      dkls23Lib,
      cloudURL: MPC_CLOUD_URL,
      relayerURL: MPC_RELAYER_URL,
      getProfileToken,
      getPrimaryMnemonic,
      webSocket: WebSocket,
    });
  };

  builder.type = RealMpcMoneyKeyring.type;

  return builder;
}
