import { MfaRecoveryControllerError } from './errors';

/** SIWE domain accepted by the recovery escrow identifier policy. */
export const SIWE_DOMAIN = 'metamask.io';

/** SIWE chain ID accepted by the recovery escrow identifier policy. */
export const SIWE_CHAIN_ID = 1;

/** Length in bytes of the Recovery Secret held in escrow. */
export const RECOVERY_SECRET_LENGTH = 32;

export type MfaConfigKey = 'dev' | 'uat' | 'prod';

export interface MfaConfig {
  registrationUrl: string;
  /** Audience the TOPRF nodes accept on the aal2 token. */
  toprfAal2Audience: string;
  /** TOPRF recovery sub-verifier ID. */
  toprfRecoveryAuthConnectionId: string;
  /** TOPRF recovery aggregate verifier ID. */
  toprfRecoveryGroupedAuthConnectionId: string;
}

const EMPTY_MFA_CONFIG: MfaConfig = {
  registrationUrl: '',
  toprfAal2Audience: '',
  toprfRecoveryAuthConnectionId: '',
  toprfRecoveryGroupedAuthConnectionId: '',
};

/** Configuration sets used by the MFA recovery integration. */
export const MFA_CONFIG: Record<MfaConfigKey, MfaConfig> = {
  dev: {
    registrationUrl: 'https://recovery-registration.dev-api.cx.metamask.io',
    toprfAal2Audience: 'dev-node.web3auth.io',
    toprfRecoveryAuthConnectionId: 'mm-recovery-dev-aal2-common',
    toprfRecoveryGroupedAuthConnectionId: 'mm-recovery-aal2-dev',
  },
  uat: EMPTY_MFA_CONFIG,
  prod: EMPTY_MFA_CONFIG,
};

/**
 * Resolves the MFA configuration set from the MetaMask build environment.
 * Returns `undefined` for an unset or unrecognized environment, so an unknown
 * value never falls back to another environment's endpoints or keys.
 */
export function resolveMfaConfigKey(
  environment = process.env.METAMASK_ENVIRONMENT,
): MfaConfigKey | undefined {
  switch (environment) {
    case 'e2e':
    case 'exp':
      return 'uat';
    case 'production':
    case 'beta':
    case 'pre-release':
    case 'rc':
      return 'prod';
    case 'dev':
    case 'local':
    case 'test':
      return 'dev';
    default:
      return undefined;
  }
}

/**
 * Returns the MFA configuration set for the current MetaMask environment. An
 * unset or unrecognized environment gets the empty set, which disables recovery.
 */
export function getMfaConfig(environment?: string): MfaConfig {
  const key = resolveMfaConfigKey(environment);
  return key === undefined ? EMPTY_MFA_CONFIG : MFA_CONFIG[key];
}

export interface ToprfRecoveryConfig {
  aal2Audience: string;
  authConnectionId: string;
  groupedAuthConnectionId: string;
}

/** Returns the TOPRF verifier configuration of the aal2 recovery session. */
export function getToprfRecoveryConfig(
  mfaConfig: MfaConfig = getMfaConfig(),
): ToprfRecoveryConfig {
  return {
    aal2Audience: getRequiredMfaConfig(
      mfaConfig.toprfAal2Audience,
      'MFA_CONFIG.toprfAal2Audience',
    ),
    authConnectionId: getRequiredMfaConfig(
      mfaConfig.toprfRecoveryAuthConnectionId,
      'MFA_CONFIG.toprfRecoveryAuthConnectionId',
    ),
    groupedAuthConnectionId: getRequiredMfaConfig(
      mfaConfig.toprfRecoveryGroupedAuthConnectionId,
      'MFA_CONFIG.toprfRecoveryGroupedAuthConnectionId',
    ),
  };
}

/**
 * Returns the recovery registration service origin. Throws when it is not
 * configured, so a missing URL never falls back to another environment.
 */
export function getRegistrationUrl(
  mfaConfig: MfaConfig = getMfaConfig(),
): string {
  return getRequiredMfaConfig(
    mfaConfig.registrationUrl,
    'MFA_CONFIG.registrationUrl',
  );
}

/**
 * Returns the recovery registration service origin, or an empty string when it
 * is not configured. The empty value is never requested: recovery is disabled
 * whenever {@link isMfaRecoveryConfigured} is false.
 */
export function tryGetRegistrationUrl(
  mfaConfig: MfaConfig = getMfaConfig(),
): string {
  try {
    return getRegistrationUrl(mfaConfig);
  } catch {
    return '';
  }
}

/**
 * Returns whether a live recovery can run. Always `false` while no recovery
 * escrow is integrated: the placeholder escrow rejects every operation, so
 * recovery stays disabled everywhere.
 */
export function isMfaRecoveryConfigured(): boolean {
  return false;
}

function getRequiredMfaConfig(value: string, name: string): string {
  const trimmedValue = value.trim();
  if (!trimmedValue) {
    throw new MfaRecoveryControllerError(
      `${name} is not configured`,
      'missing_configuration',
    );
  }
  return trimmedValue;
}
