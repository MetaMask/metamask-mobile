import { RouteProp, type NavigationProp } from '@react-navigation/native';

/**
 * Route params for ManualBackupStep1
 */
export interface ManualBackupStep1Params {
  backupFlow?: boolean;
  settingsBackup?: boolean;
  /**
   * Seed phrase words passed directly from previous screen.
   * Takes precedence over fetching from keyring.
   */
  seedPhrase?: string[];
  /**
   * True when backing up a newly generated wallet post-onboarding (reached from
   * the Add Wallet sheet). Completion returns to the wallet rather than the
   * onboarding success flow, and backup status is tracked per SRP via
   * `keyringId`.
   */
  isNewWallet?: boolean;
  /**
   * Keyring id (entropy source) of the SRP being backed up. Used both to export
   * the correct SRP from the keyring and to record per-SRP backup status.
   */
  keyringId?: string;
}

/**
 * Route params for ManualBackupStep2
 */
export interface ManualBackupStep2Params {
  words: string[];
  steps: string[];
  backupFlow: boolean;
  settingsBackup: boolean;
  /** See {@link ManualBackupStep1Params.isNewWallet}. */
  isNewWallet?: boolean;
  /** See {@link ManualBackupStep1Params.keyringId}. */
  keyringId?: string;
}

/**
 * Param list for backup flow navigation
 */
export interface BackupFlowParamList {
  [key: string]: object | undefined;
  ManualBackupStep1: ManualBackupStep1Params;
  ManualBackupStep2: ManualBackupStep2Params;
  RootModalFlow: { screen: string };
  OptinMetrics: { onContinue?: () => void; accountType?: string };
  OnboardingSuccessFlow: undefined;
}

/**
 * Navigation prop type with proper typing for navigate() calls
 */
export type ManualBackupStep1NavigationProp = NavigationProp<
  BackupFlowParamList,
  'ManualBackupStep1'
>;

/**
 * Route prop type
 */
export type ManualBackupStep1RouteProp = RouteProp<
  BackupFlowParamList,
  'ManualBackupStep1'
>;
