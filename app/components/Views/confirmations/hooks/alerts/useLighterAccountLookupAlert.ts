import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  InitializationState,
  PERPS_ERROR_CODES,
} from '@metamask/perps-controller';
import { isAddress } from 'viem';

import { strings } from '../../../../../../locales/i18n';
import { selectSelectedInternalAccountAddress } from '../../../../../selectors/accountsController';
import {
  selectPerpsExchangeAccountStatuses,
  selectPerpsInitializationState,
} from '../../../../UI/Perps/selectors/perpsController';
import {
  isPerpsErrorCode,
  translatePerpsError,
} from '../../../../UI/Perps/utils/translatePerpsError';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { useConfirmationContext } from '../../context/confirmation-context';
import { Alert, NO_ALERTS, Severity } from '../../types/alerts';
import {
  getPerpsWithdrawType,
  isLighterPerpsDeposit,
} from '../../utils/perps-lighter-transaction-type';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';

function buildLookupFailedAlert(error?: unknown): Alert {
  const message =
    isPerpsErrorCode(error, PERPS_ERROR_CODES.PROVIDER_NOT_FOUND) ||
    isPerpsErrorCode(error, PERPS_ERROR_CODES.PROVIDER_NOT_AVAILABLE)
      ? strings('perps.errors.providerNotAvailable', {
          providerId: 'Lighter',
        })
      : strings('alert_system.lighter_account_lookup_failed.message');

  return {
    isBlocking: true,
    key: AlertKeys.LighterAccountLookupFailed,
    message,
    severity: Severity.Danger,
  };
}

const PENDING_LOOKUP_ALERT: Alert = {
  isBlocking: true,
  key: AlertKeys.LighterAccountLookupPending,
  message: strings('alert_system.lighter_account_lookup_pending.message'),
  severity: Severity.Info,
};

/**
 * Alert that blocks confirmation while switching to Lighter, if the Lighter
 * account lookup fails, or if updating a Lighter deposit amount returned a
 * validation error code.
 *
 * @returns Alert array.
 */
export function useLighterAccountLookupAlert(): Alert[] {
  const transactionMeta = useTransactionMetadataRequest();
  const { lighterDepositError, lighterProviderSync } = useConfirmationContext();
  const exchangeAccountStatuses = useSelector(
    selectPerpsExchangeAccountStatuses,
  );
  const initializationState = useSelector(selectPerpsInitializationState);
  const selectedAddress = useSelector(selectSelectedInternalAccountAddress);

  const transactionId = transactionMeta?.id;
  const transactionType = transactionMeta?.type;
  const isWithdraw = Boolean(getPerpsWithdrawType(transactionMeta));
  const from = transactionMeta?.txParams?.from;
  const lighterStatus = exchangeAccountStatuses.lighter;

  return useMemo(() => {
    if (
      lighterDepositError &&
      lighterDepositError.transactionId === transactionId &&
      isLighterPerpsDeposit(transactionType)
    ) {
      return [
        {
          field: RowAlertKey.Amount,
          isBlocking: true,
          key: AlertKeys.PerpsDepositMinimum,
          message: translatePerpsError(lighterDepositError.errorCode),
          severity: Severity.Danger,
        },
      ];
    }

    if (
      !lighterProviderSync?.isSwitchingToLighter ||
      lighterProviderSync.transactionId !== transactionId
    ) {
      return NO_ALERTS;
    }

    if (lighterProviderSync.error) {
      return [buildLookupFailedAlert(lighterProviderSync.error)];
    }

    if (isWithdraw) {
      if (initializationState === InitializationState.Failed) {
        return [buildLookupFailedAlert()];
      }

      return [PENDING_LOOKUP_ALERT];
    }

    if (!from || !isAddress(from)) {
      return [PENDING_LOOKUP_ALERT];
    }

    if (
      selectedAddress &&
      from.toLowerCase() !== selectedAddress.toLowerCase()
    ) {
      return [buildLookupFailedAlert()];
    }

    if (initializationState === InitializationState.Failed) {
      return [buildLookupFailedAlert()];
    }

    if (initializationState !== InitializationState.Initialized) {
      return [PENDING_LOOKUP_ALERT];
    }

    if (
      !lighterStatus ||
      lighterStatus.accountAddress.toLowerCase() !== from.toLowerCase() ||
      lighterStatus.status === 'loading'
    ) {
      return [PENDING_LOOKUP_ALERT];
    }

    if (lighterStatus.status === 'error') {
      return [buildLookupFailedAlert(lighterStatus.error)];
    }

    return [PENDING_LOOKUP_ALERT];
  }, [
    from,
    initializationState,
    isWithdraw,
    lighterDepositError,
    lighterProviderSync,
    lighterStatus,
    selectedAddress,
    transactionId,
    transactionType,
  ]);
}
