import {
  SeedlessOnboardingControllerErrorMessage,
  InvalidPrimarySecretDataTypeError,
} from '@metamask/seedless-onboarding-controller';
import { selectAnalyticsId } from '../../selectors/analyticsController';
import { selectSeedlessOnboardingLoginFlow } from '../../selectors/seedlessOnboardingController';
import { containsErrorMessage } from '../../util/errorHandling';
import { captureExceptionForced } from '../../util/sentry/utils';
import Engine from '../Engine';
import ReduxService from '../redux';

export type Incident1745IdentifySource =
  | 'rehydrateSeedPhrase'
  | 'syncSeedPhrases'
  | 'unlockIdentify'
  | 'recoverLockedVault';

type Incident1745Shape =
  | 'no_secrets'
  | 'invalid_primary_secret'
  | 'primary_mismatch';

function areUint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every((byte, index) => byte === b[index]);
}

function reportIncident1745AffectedUser({
  source,
  shape,
  cause_message,
  remote_data_type,
}: {
  source: Incident1745IdentifySource;
  shape: Incident1745Shape;
  cause_message?: string;
  remote_data_type?: string;
}): void {
  const profileId = selectAnalyticsId(ReduxService.store.getState());
  captureExceptionForced(
    new Error(`incident_1745: corrupted seedless backup detected in ${source}`),
    {
      incident: 'incident_1745',
      shape,
      profile_id: profileId ?? 'unknown',
      ...(cause_message ? { cause_message } : {}),
      ...(remote_data_type ? { remote_data_type } : {}),
    },
  ).catch(() => undefined);
}

/**
 * Force-report incident 1745 Shape A when seedless metadata has no usable primary SRP.
 *
 * On `@metamask/seedless-onboarding-controller` >= 11, `fetchAllSecretData` throws
 * `NoSecretDataFound` / `InvalidPrimarySecretDataTypeError` before returning secrets
 * (new `EncAccountDataType` schema + legacy type fallback). Post-fetch `[0].type`
 * checks alone are not enough to identify affected users.
 *
 * Shapes B/C (mislabeled primary that still fetches successfully) are covered by
 * {@link identifyIncident1745AffectedUser}.
 */
export function reportIncident1745Shape1IfNeeded(
  error: unknown,
  source: Incident1745IdentifySource,
): void {
  const err = error instanceof Error ? error : new Error(String(error));
  const isNoSecrets = containsErrorMessage(
    err,
    SeedlessOnboardingControllerErrorMessage.NoSecretDataFound,
  );
  const isInvalidPrimary =
    error instanceof InvalidPrimarySecretDataTypeError ||
    containsErrorMessage(
      err,
      SeedlessOnboardingControllerErrorMessage.InvalidPrimarySecretDataType,
    );

  if (!isNoSecrets && !isInvalidPrimary) {
    return;
  }

  reportIncident1745AffectedUser({
    source,
    shape: isNoSecrets ? 'no_secrets' : 'invalid_primary_secret',
    cause_message: err.message,
  });
}

/**
 * Full incident 1745 identification (Shapes A/B/C) for seedless users.
 *
 * Per core#10219 identify-users guidance: on unlock, fetch remote secrets, resolve
 * the remote primary (controller V1 earliest-mnemonic / V2 `PrimarySrp` sort), and
 * compare it to the local primary HD keyring mnemonic.
 *
 * - Shape A: fetch throws `NoSecretDataFound` / `InvalidPrimarySecretDataType`
 * - Shape B/C: fetch succeeds but remote "primary" bytes ≠ local primary HD
 *
 * @param password - Wallet password (required by KeyringController.exportSeedPhrase).
 */
export async function identifyIncident1745AffectedUser(
  password: string,
): Promise<void> {
  try {
    if (!selectSeedlessOnboardingLoginFlow(ReduxService.store.getState())) {
      return;
    }

    const { SeedlessOnboardingController, KeyringController } = Engine.context;

    let remoteSecrets: Awaited<
      ReturnType<typeof SeedlessOnboardingController.fetchAllSecretData>
    >;
    try {
      remoteSecrets = await SeedlessOnboardingController.fetchAllSecretData();
    } catch (error) {
      // Shape A only when controller signals missing/invalid primary.
      // Other failures (network, auth, crypto) are intentionally ignored.
      reportIncident1745Shape1IfNeeded(error, 'unlockIdentify');
      return;
    }

    // Controller guarantees a mnemonic primary at [0] when fetch resolves.
    const remotePrimary = remoteSecrets[0];

    let localPrimarySeed: Uint8Array;
    try {
      // Omit keyringId → primary HD keyring (KeyringController default).
      localPrimarySeed = await KeyringController.exportSeedPhrase({
        password,
      });
    } catch {
      // Cannot compare without local primary — do not classify.
      return;
    }

    if (!areUint8ArraysEqual(localPrimarySeed, remotePrimary.data)) {
      // Shape B (V1 earliest-imported) / C (V2 mislabeled PrimarySrp).
      reportIncident1745AffectedUser({
        source: 'unlockIdentify',
        shape: 'primary_mismatch',
        remote_data_type: String(remotePrimary.dataType ?? remotePrimary.type),
      });
    }
  } catch {
    // Identification must never surface to unlock UX.
  }
}
