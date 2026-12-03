import React, { useSyncExternalStore } from 'react';
import { strings } from '../../../../locales/i18n';
import {
  getRecoverySyncProgress,
  subscribeToRecoverySyncProgress,
} from '../../../core/MfaRecovery/recoverySync';
import RecoverySetupProgressBottomSheet from './RecoverySetupProgressBottomSheet';

/**
 * Shows the recovery progress sheet over any screen while a recovery sync
 * that follows an MFA change runs. Mount once.
 */
const MfaRecoverySyncHost = (): React.JSX.Element | null => {
  const { phase, copy } = useSyncExternalStore(
    subscribeToRecoverySyncProgress,
    getRecoverySyncProgress,
  );
  if (phase !== 'running') {
    return null;
  }
  return (
    <RecoverySetupProgressBottomSheet
      title={
        copy === 'update'
          ? strings('mfa.settings.recovery_update_in_progress_title')
          : undefined
      }
    />
  );
};

export default MfaRecoverySyncHost;
