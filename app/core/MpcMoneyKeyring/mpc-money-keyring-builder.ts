import type { KeyringV2Builder } from '@metamask/keyring-controller';
import type { LegacyKeyringBuilder } from '../Engine/types';
import {
  MpcMoneyKeyring as MpcMoneyKeyringV2,
  type MpcMoneyKeyringOptions,
} from '@metamask/eth-money-mpc-keyring/v2';
import {
  MpcMoneyKeyring,
  type MpcApprovalOperation,
  type ProfileTokenOpts,
} from '@metamask/eth-money-mpc-keyring';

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

export interface MpcMoneyKeyringBuilderOptions {
  /** Returns the profile access token used for the MPC service. */
  getBearerToken: () => Promise<string>;
  /** Returns the wallet's primary mnemonic as UTF-8 byte values. */
  getPrimaryMnemonic: () => Promise<number[]>;
  /** Returns a 2FA approval bound to the supplied challenge. */
  getTwoFactorApproval?: (
    hash: Uint8Array,
    operation: MpcApprovalOperation,
  ) => Promise<string>;
}

/**
 * Build the V1 keyring builder for the Money MPC keyring, backed by the
 * DKLS23/CL24 libraries from `@metamask/mpc-react-native` and the MPC service.
 *
 * Calls that need 2FA use `getTwoFactorApproval`; others use the bearer token.
 *
 * @param options - Builder options.
 * @param options.getBearerToken - Returns the profile access token.
 * @param options.getPrimaryMnemonic - Returns the primary mnemonic as UTF-8 bytes.
 * @param options.getTwoFactorApproval - Returns a 2FA approval for a scoped challenge.
 * @returns The Money MPC keyring builder.
 */
export function buildMpcMoneyKeyringBuilder({
  getBearerToken,
  getPrimaryMnemonic,
  getTwoFactorApproval,
}: MpcMoneyKeyringBuilderOptions): LegacyKeyringBuilder {
  const builder: LegacyKeyringBuilder = () => {
    // Loaded lazily so builds without the MPC keyring never load the native
    // module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { cl24Lib, dkls23Lib } = require('@metamask/mpc-react-native');
    const getProfileToken = async (
      options?: ProfileTokenOpts,
    ): Promise<string> => {
      if (!options?.twoFactor) {
        return getBearerToken();
      }
      if (options.challenge && options.operation && getTwoFactorApproval) {
        return getTwoFactorApproval(options.challenge, options.operation);
      }
      throw new Error('MPC Money keyring: scoped 2-step approval unavailable');
    };

    return new MpcMoneyKeyring({
      isMfaAvailable: getTwoFactorApproval !== undefined,
      cl24Lib,
      dkls23Lib,
      cloudURL: MPC_CLOUD_URL,
      relayerURL: MPC_RELAYER_URL,
      getProfileToken,
      getPrimaryMnemonic,
      webSocket: WebSocket,
    });
  };

  builder.type = MpcMoneyKeyring.type;

  return builder;
}
