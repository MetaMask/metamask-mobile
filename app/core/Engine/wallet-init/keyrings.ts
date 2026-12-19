import { LegacyKeyringBuilder, RootMessenger } from '../types';
import { providerErrors } from '@metamask/rpc-errors';
import { encodeMnemonic } from '@metamask/keyring-sdk';
import {
  KeyringControllerOptions,
  KeyringV2Builder,
} from '@metamask/keyring-controller';
import { KeyringType } from '@metamask/keyring-api/v2';
import {
  QrKeyring,
  QrKeyringDeferredPromiseBridge,
} from '@metamask/eth-qr-keyring';
import { QrKeyring as QrKeyringV2 } from '@metamask/eth-qr-keyring/v2';
import {
  LedgerKeyring,
  LedgerDmkBridge,
  LedgerMobileBridge,
  LedgerTransportMiddleware,
} from '@metamask/eth-ledger-bridge-keyring';
import { LedgerKeyring as LedgerKeyringV2 } from '@metamask/eth-ledger-bridge-keyring/v2';
import { RNBleTransportFactory } from '@ledgerhq/device-transport-kit-react-native-ble';
import { HdKeyring } from '@metamask/eth-hd-keyring';
import { HdKeyring as HdKeyringV2 } from '@metamask/eth-hd-keyring/v2';
import { MoneyKeyring } from '@metamask/eth-money-keyring';
import { MoneyKeyring as MoneyKeyringV2 } from '@metamask/eth-money-keyring/v2';
import { getLegacySnapKeyringBuilderMessenger } from '../messengers/accounts/snap-keyring-builder-messenger';
import { getSnapKeyringV2BuilderMessenger } from '../messengers/accounts/snap-keyring-v2-builder-messenger';
import { store } from '../../../store';
import {
  scanCompleted,
  scanRequested,
} from '../../redux/slices/qrKeyringScanner';
import {
  snapKeyringV2AdaptedAsV1Builder,
  snapKeyringV2Builder,
} from '../../SnapKeyring/SnapKeyringV2';
import { legacySnapKeyringBuilder } from '../../SnapKeyring/SnapKeyring';
import {
  buildMpcMoneyKeyringBuilder,
  buildMpcMoneyKeyringV2Builder,
} from '../../MpcMoneyKeyring/mpc-money-keyring-builder';
import { isMpcMoneyKeyringBuildEnabled } from '../../../constants/featureFlags';
import { createMpcTwoFactorApproval } from '../../MpcMoneyKeyring/mpc-two-factor-approval';
import {
  MONEY_MPC_KEY_SHARE_OPERATION,
  MONEY_MPC_RESTORE_OPERATION,
  MONEY_MPC_SIGN_OPERATION,
} from '../../MpcMoneyKeyring/constants';
import { MfaFlowError } from '../../../util/identity/mfa/engine/errors';
import type { MfaReason } from '../../../util/identity/mfa/engine/types';
import { MONEY_MFA_METHODS } from '../../../lib/Money/mfa/constants';
// eslint-disable-next-line import-x/no-namespace
import type * as WatchOnlyKeyringBuilderModule from '../../WatchOnly/watch-only-keyring-builder';

/**
 * Dev-only watch-only keyring builders. The literal env checks (the same gate
 * as `isWatchOnlyAccountsBuildEnabled`) let Metro fold the condition, so
 * release bundles do not include `@metamask/watch-only-keyring`.
 */
const watchOnlyKeyringBuilders: typeof WatchOnlyKeyringBuilderModule | null =
  process.env.METAMASK_ENVIRONMENT === 'dev' &&
  process.env.MM_WATCH_ONLY_ACCOUNTS_ENABLED === 'true'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports, global-require -- intentional dead-code-eliminated lazy load; keeps the dev-only keyring out of prod bundles
      require('../../WatchOnly/watch-only-keyring-builder')
    : null;

// This is initialized globally as it is used in lots of UI contexts.
export const qrKeyringBridge = new QrKeyringDeferredPromiseBridge({
  onScanRequested: (request) => {
    store.dispatch(scanRequested(request));
  },
  onScanResolved: () => {
    store.dispatch(scanCompleted());
  },
  onScanRejected: () => {
    store.dispatch(scanCompleted());
  },
});

// Restore and setup follow a fresh verification, so they reuse one this recent.
const MONEY_MPC_RESTORE_MAX_SESSION_AGE_MS = 2 * 60_000;

/**
 * Prompts for 2-step verification before a Money MPC call that needs it.
 *
 * @param operation - The operation shown in the verification reason.
 * @param maxSessionAgeMs - How old a reused verification may be; 0 always prompts.
 * @returns The 2FA-verified profile token.
 */
async function verifyMoneyMpc(
  operation: MfaReason['operation'],
  maxSessionAgeMs: number,
): Promise<string> {
  // Loaded lazily: the MFA flow pulls in UI and store modules that import the Engine.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { verifyMoneyMfa } = require('../../../lib/Money/mfa/verifyMoneyMfa');
  const { selectEnrolledCredentials } = require('../../../selectors/identity');
  /* eslint-enable @typescript-eslint/no-require-imports */
  let token: { accessToken: string } | undefined;
  try {
    ({ token } = await verifyMoneyMfa(
      { methods: MONEY_MFA_METHODS, maxSessionAgeMs, reason: { operation } },
      selectEnrolledCredentials(store.getState()),
    ));
  } catch (error) {
    // Closing the prompt declines the request, like rejecting a confirmation.
    if (error instanceof MfaFlowError && error.mfaCode === 'flow_cancelled') {
      throw providerErrors.userRejectedRequest();
    }
    throw error;
  }
  if (!token) {
    throw new Error('Money MPC needs 2-step verification');
  }
  return token.accessToken;
}

/**
 * Build the Money MPC keyring builder, wired to the messenger for tokens, the
 * primary mnemonic and 2-step verification.
 *
 * @param messenger - The root messenger.
 * @returns The Money MPC keyring builder.
 */
function getMpcMoneyKeyringBuilder(
  messenger: RootMessenger,
): LegacyKeyringBuilder {
  const getPrimaryMnemonic = async () =>
    (await messenger.call(
      'KeyringController:withKeyringV2Unsafe',
      { type: KeyringType.Hd, index: 0 },
      async ({
        keyring,
      }) /* NOSONAR: this messenger action requires async */ => {
        const hdKeyring = keyring as HdKeyringV2;
        if (!hdKeyring.mnemonic) {
          throw new Error(
            'Primary keyring mnemonic unavailable for MPC backups.',
          );
        }
        return encodeMnemonic(hdKeyring.mnemonic);
      },
    )) as number[];

  return buildMpcMoneyKeyringBuilder({
    getBearerToken: async () =>
      await messenger.call('AuthenticationController:getBearerToken'),
    getPrimaryMnemonic,
    getTwoFactorApproval: createMpcTwoFactorApproval({
      requestMfaApproval: async (request) =>
        messenger.call('AuthenticationController:requestMfaApproval', request),
      verify: async () => {
        // Every transfer needs its own verification.
        await verifyMoneyMpc(MONEY_MPC_SIGN_OPERATION, 0);
      },
    }),
    getTwoFactorToken: async () => {
      // Loaded lazily: the restore module imports the Engine.
      /* eslint-disable @typescript-eslint/no-require-imports */
      const {
        moneyAccountRestore,
      } = require('../../../lib/Money/mfa/moneyAccountRestore');
      const {
        moneyAccountMigration,
      } = require('../../../lib/Money/mfa/moneyAccountMigration');
      /* eslint-enable @typescript-eslint/no-require-imports */
      if (
        moneyAccountRestore.getStatus() === 'restoring' ||
        moneyAccountMigration.getStatus() === 'migrating'
      ) {
        return verifyMoneyMpc(
          MONEY_MPC_RESTORE_OPERATION,
          MONEY_MPC_RESTORE_MAX_SESSION_AGE_MS,
        );
      }
      return verifyMoneyMpc(MONEY_MPC_KEY_SHARE_OPERATION, 0);
    },
  });
}

/**
 * Build the list of keyring builders.
 *
 * @param messenger - Needed by some builders that interact with the shared bus.
 * TODO: Remove this parameter when we remove the DMK feature flag.
 * @param useDmk - Whether to use the DMK Ledger bridge for Ledger keyrings.
 * Seeded in `initializeWallet`; adapter creation reads the same value via
 * `getLedgerDmkMode`.
 * @returns The keyring builders to register with the `KeyringController`.
 */
export function getKeyringBuilders(
  messenger: RootMessenger,
  useDmk: boolean,
): LegacyKeyringBuilder[] {
  const keyrings: LegacyKeyringBuilder[] = [];

  const qrKeyringBuilder = () => {
    const keyring = new QrKeyring({ bridge: qrKeyringBridge });
    // To fix the bug in #9560, forgetDevice will reset all keyring properties
    // to default.
    void keyring.forgetDevice();
    return keyring;
  };

  qrKeyringBuilder.type = QrKeyring.type;

  keyrings.push(qrKeyringBuilder);

  // Bridge type is fixed at Engine init; adapter creation reads the same
  // seeded value (`getLedgerDmkMode`) so discovery/connect share one DMK
  // instance.
  const ledgerBridge = useDmk
    ? new LedgerDmkBridge({ transportFactory: RNBleTransportFactory })
    : new LedgerMobileBridge(new LedgerTransportMiddleware());
  const ledgerKeyringBuilder = () =>
    new LedgerKeyring({ bridge: ledgerBridge });
  ledgerKeyringBuilder.type = LedgerKeyring.type;

  keyrings.push(ledgerKeyringBuilder);

  const hdKeyringBuilder = () => new HdKeyring();
  hdKeyringBuilder.type = HdKeyring.type;
  keyrings.push(hdKeyringBuilder);

  // The builder is always registered so the KeyringController can recognise the
  // MoneyKeyring type during vault deserialization (even if the feature flag is
  // disabled at that time).
  const moneyKeyringBuilder = () =>
    new MoneyKeyring({
      getMnemonic: async (entropySource: string) =>
        messenger.call(
          'KeyringController:withKeyringV2Unsafe',
          {
            filter: (keyring, metadata) =>
              keyring.type === KeyringType.Hd && metadata.id === entropySource,
          },
          async ({ keyring }) => {
            const hdKeyring = keyring as unknown as HdKeyringV2;
            if (!hdKeyring?.mnemonic) {
              throw new Error(
                `Unable to get mnemonic to initialize MoneyKeyring`,
              );
            }

            return encodeMnemonic(hdKeyring.mnemonic);
          },
        ) as Promise<number[]>,
    });
  moneyKeyringBuilder.type = MoneyKeyring.type;
  keyrings.push(moneyKeyringBuilder);

  const snapKeyringMessenger = getLegacySnapKeyringBuilderMessenger(messenger);
  // @ts-expect-error: `addAccounts` is missing in `SnapKeyring` type.
  keyrings.push(legacySnapKeyringBuilder(snapKeyringMessenger));

  // The v2 Snap keyring is registered via `KeyringV1Adapter`, which owns the
  // inner `SnapKeyring` (v2) instance and exposes a v1-compatible facade for
  // KeyringController vault management. The same inner instance is retrieved
  // via `unwrap()` for the v2 builder, so both entries share the same
  // underlying object — enabling both `withKeyring` and `withKeyringV2`.
  keyrings.push(snapKeyringV2AdaptedAsV1Builder(snapKeyringMessenger));

  // The Money MPC keyring is fenced behind the `MM_MONEY_MPC_KEYRING_ENABLED`
  // compile-time gate while the feature is unreleased: no released build can
  // yet hold a Money MPC keyring in its vault, so a build without the flag
  // never needs to recognize the type.
  if (isMpcMoneyKeyringBuildEnabled()) {
    keyrings.push(getMpcMoneyKeyringBuilder(messenger));
  }

  // Dev-only; the controller keeps an unrecognised keyring in the vault as is.
  if (watchOnlyKeyringBuilders) {
    // @ts-expect-error: `addAccounts` is missing in `WatchOnlyKeyringV1Adapter`.
    keyrings.push(watchOnlyKeyringBuilders.buildWatchOnlyKeyringBuilder());
  }

  return keyrings;
}

/**
 * Wrap a hardware-keyring V2 class as a `KeyringV2Builder` keyed by the
 * matching legacy keyring's `type` string. The controller dispatches V2
 * builders by matching against the inner keyring's `type`, so `legacyType`
 * must equal `LegacyKeyring.type`.
 *
 * @param WrapperCtor - The V2 wrapper class to instantiate.
 * @param legacyType - The legacy keyring's `type` string.
 * @returns A `KeyringV2Builder`.
 */
function buildHardwareKeyringV2Builder<Wrapper, Legacy>(
  WrapperCtor: new (options: {
    legacyKeyring: Legacy;
    entropySource: string;
  }) => Wrapper,
  legacyType: string,
): KeyringV2Builder {
  const builder = Object.assign(
    (keyring: unknown, metadata: { id: string }) =>
      new WrapperCtor({
        legacyKeyring: keyring as Legacy,
        entropySource: metadata.id,
      }),
    { type: legacyType },
  );
  return builder as unknown as KeyringV2Builder;
}

/**
 * Wrap the MoneyKeyring V2 class as a `KeyringV2Builder`. The MoneyKeyring V2
 * constructor differs from the hardware wrappers in that it takes the legacy
 * keyring directly rather than an options object.
 *
 * @param WrapperCtor - The V2 wrapper class to instantiate.
 * @param legacyType - The legacy keyring's `type` string.
 * @returns A `KeyringV2Builder`.
 */
function buildMoneyKeyringV2Builder<Wrapper, Legacy>(
  WrapperCtor: new (inner: Legacy) => Wrapper,
  legacyType: string,
): KeyringV2Builder {
  const builder = Object.assign(
    (keyring: unknown) => new WrapperCtor(keyring as Legacy),
    { type: legacyType },
  );
  return builder as unknown as KeyringV2Builder;
}

/**
 * Build the list of V2 keyring builders.
 *
 * Each builder wraps the legacy keyring (created by
 * `getKeyringBuilders`) in its V2 wrapper, keyed by the legacy keyring's
 * `type` so the controller can resolve it via `withKeyringV2`.
 *
 * @returns The V2 keyring builders to register with the `KeyringController`.
 */
export function getKeyringV2Builders(): KeyringControllerOptions['keyringV2Builders'] {
  const builders = [
    buildHardwareKeyringV2Builder(LedgerKeyringV2, LedgerKeyring.type),
    buildHardwareKeyringV2Builder(QrKeyringV2, QrKeyring.type),
    buildMoneyKeyringV2Builder(MoneyKeyringV2, MoneyKeyring.type),
    // The v2 Snap keyring is registered via `KeyringV1Adapter`, which owns the
    // inner `SnapKeyring` (v2) instance and exposes a v1-compatible facade for
    // KeyringController vault management. The same inner instance is retrieved
    // via `unwrap()` for the v2 builder, so both entries share the same
    // underlying object — enabling both `withKeyring` and `withKeyringV2`.
    snapKeyringV2Builder(),
  ];

  // The Money MPC keyring is fenced behind the `MM_MONEY_MPC_KEYRING_ENABLED`
  // compile-time gate while the feature is unreleased, for the same reason as
  // in `getKeyringBuilders` above.
  if (isMpcMoneyKeyringBuildEnabled()) {
    builders.push(buildMpcMoneyKeyringV2Builder());
  }

  if (watchOnlyKeyringBuilders) {
    builders.push(watchOnlyKeyringBuilders.buildWatchOnlyKeyringV2Builder());
  }

  return builders;
}
