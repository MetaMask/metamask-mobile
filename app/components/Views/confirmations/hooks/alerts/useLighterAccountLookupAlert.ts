import { useMemo } from 'react';
import { PERPS_ERROR_CODES } from '@metamask/perps-controller';

import { strings } from '../../../../../../locales/i18n';
import { isPerpsErrorCode } from '../../../../UI/Perps/utils/translatePerpsError';
import { AlertKeys } from '../../constants/alerts';
import { Alert, NO_ALERTS, Severity } from '../../types/alerts';
import { useLighterAccountLookupState } from '../transactions/useSyncPerpsLighterTransactionType';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';

/**
 * Alert that blocks confirmation while looking up the Lighter account or if
 * the lookup fails.
 *
 * @returns Alert array.
 */
export function useLighterAccountLookupAlert(): Alert[] {
  const transactionMeta = useTransactionMetadataRequest();
  const { error, isPending } = useLighterAccountLookupState(
    transactionMeta?.id,
  );

  return useMemo(() => {
    if (isPending) {
      return [
        {
          isBlocking: true,
          key: AlertKeys.LighterAccountLookupPending,
          message: strings(
            'alert_system.lighter_account_lookup_pending.message',
          ),
          severity: Severity.Info,
        },
      ];
    }

    if (error) {
      const message = isPerpsErrorCode(
        error,
        PERPS_ERROR_CODES.PROVIDER_NOT_FOUND,
      )
        ? strings('perps.errors.providerNotAvailable', {
            providerId: 'Lighter',
          })
        : strings('alert_system.lighter_account_lookup_failed.message');

      return [
        {
          isBlocking: true,
          key: AlertKeys.LighterAccountLookupFailed,
          message,
          severity: Severity.Danger,
        },
      ];
    }

    return NO_ALERTS;
  }, [error, isPending]);
}
