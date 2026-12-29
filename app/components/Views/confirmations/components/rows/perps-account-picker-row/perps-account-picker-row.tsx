import React, { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { providerErrors } from '@metamask/rpc-errors';

import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';

import Engine from '../../../../../../core/Engine';
import { updateConfirmationMetric } from '../../../../../../core/redux/slices/confirmationMetrics';
import type { RootState } from '../../../../../../reducers';
import Logger from '../../../../../../util/Logger';
import { useParams } from '../../../../../../util/navigation/navUtils';
import { addTransaction } from '../../../../../../util/transaction-controller';
import { strings } from '../../../../../../../locales/i18n';
import useFiatFormatter from '../../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import { PerpsAccountPickerSelectorsIDs } from '../../../ConfirmationView.testIds';
import {
  usePerpsSubAccounts,
  type SubAccountInfo,
} from '../../../hooks/transactions/usePerpsSubAccounts';
import {
  ConfirmationParams,
  PayWithOption,
} from '../../confirm/confirm-component';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { AccountPickerRowContent } from '../account-picker-row';
import { toPerpsFiatAmount } from '../usePerpsProviderBalance';

const PerpsAccountPickerRowContent: React.FC = () => {
  const dispatch = useDispatch();
  const transactionMeta = useTransactionMetadataRequest();
  const { subAccounts, selectedSubAccount } = usePerpsSubAccounts();
  const formatFiat = useFiatFormatter({ currency: 'usd' });
  const formatBalance = (account: SubAccountInfo): string =>
    formatFiat(toPerpsFiatAmount(account.totalBalance));
  const storedRecipientSwitchCount = useSelector((state: RootState) => {
    const count = transactionMeta?.id
      ? state?.confirmationMetrics?.metricsById?.[transactionMeta.id]
          ?.properties?.mm_pay_recipient_mm_account_switch_count
      : undefined;
    return typeof count === 'number' ? count : 0;
  });

  const handleSelect = useCallback(
    (id: string) => {
      const transactionId = transactionMeta?.id;
      const networkClientId = transactionMeta?.networkClientId;

      if (
        !transactionId ||
        !networkClientId ||
        transactionMeta.txParams?.from?.toLowerCase() === id.toLowerCase()
      ) {
        return;
      }

      // A new approval replaces the open one, so the confirmation stays on
      // this screen and follows the new transaction id.
      void addTransaction(
        {
          ...transactionMeta.txParams,
          from: id,
        },
        {
          nestedTransactions: transactionMeta.nestedTransactions,
          networkClientId,
          origin: transactionMeta.origin,
          requireApproval: true,
          type: transactionMeta.type,
        },
      )
        .then((result) => {
          const nextTransactionId = result?.transactionMeta?.id;
          if (nextTransactionId) {
            dispatch(
              updateConfirmationMetric({
                id: nextTransactionId,
                params: {
                  properties: {
                    mm_pay_recipient_mm_account_switch_count:
                      storedRecipientSwitchCount + 1,
                  },
                },
              }),
            );
          }

          Engine.context.ApprovalController.rejectRequest(
            transactionId,
            providerErrors.userRejectedRequest(),
          );
        })
        .catch((error: unknown) => {
          Logger.error(
            error as Error,
            'Failed to recreate the Perps deposit for the selected account',
          );
        });
    },
    [dispatch, storedRecipientSwitchCount, transactionMeta],
  );

  return (
    <AccountPickerRowContent<SubAccountInfo>
      subAccounts={subAccounts}
      selectedSubAccount={selectedSubAccount}
      onSelect={handleSelect}
      formatBalance={formatBalance}
      title={strings('perps.select_perps_account')}
      searchPlaceholder={strings('perps.search_account')}
      testIDs={PerpsAccountPickerSelectorsIDs}
    />
  );
};

export const PerpsAccountPickerRow: React.FC = () => {
  const transactionMeta = useTransactionMetadataRequest();
  const { payWithOption } = useParams<ConfirmationParams>({});

  const isPerpsDeposit =
    payWithOption === PayWithOption.MoneyAccount &&
    hasTransactionType(transactionMeta, [
      TransactionType.perpsDeposit,
      TransactionType.perpsLighterDeposit,
    ]);

  if (!isPerpsDeposit) {
    return null;
  }

  return <PerpsAccountPickerRowContent />;
};
