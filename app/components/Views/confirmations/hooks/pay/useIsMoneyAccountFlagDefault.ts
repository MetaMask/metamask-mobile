import { useSelector } from 'react-redux';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { selectMetaMaskPayFlags } from '../../../../../selectors/featureFlagController/confirmations';
import { useParams } from '../../../../../util/navigation/navUtils';
import { ConfirmationParams } from '../../components/confirm/confirm-component';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import {
  PERPS_DEPOSIT_AND_ORDER_TYPES,
  PERPS_DEPOSIT_TYPES,
  PERPS_WITHDRAW_TYPES,
} from '../../constants/confirmations';
import { getTransactionType } from '../../utils/transaction';
import { usePayMoneyAccountAvailable } from './usePayMoneyAccountAvailable';

const PERPS_PREDICT_TRANSACTION_TYPES: TransactionType[] = [
  ...PERPS_DEPOSIT_TYPES,
  ...PERPS_DEPOSIT_AND_ORDER_TYPES,
  ...PERPS_WITHDRAW_TYPES,
  TransactionType.predictDeposit,
  TransactionType.predictDepositAndOrder,
  TransactionType.predictWithdraw,
];

/**
 * Returns `true` when the `defaultPaySelectedSection` feature flag is
 * `"money-account"` and the Money Account is available as a payment source,
 * while no explicit `payWithOption` nav-param overrides the selection.
 *
 * Only applies to perps / predict transaction types so that the flag
 * does not accidentally default money-account for unrelated flows.
 *
 * Account existence and balance are both delegated to
 * `usePayMoneyAccountAvailable`. Deposit types are in scope here, so the flag
 * alone could otherwise default an *unfunded* Money Account and seed a quote
 * that reverts on simulation.
 *
 * This value is derived synchronously at render time so consumers can
 * use it on the very first render — no effect delay, no flash.
 */
export function useIsMoneyAccountFlagDefault(): boolean {
  const { payWithOption } = useParams<ConfirmationParams>({});
  const { defaultPaySelectedSection } = useSelector(selectMetaMaskPayFlags);
  const transactionMeta = useTransactionMetadataRequest();
  const { isAvailable: isMoneyAccountAvailable } =
    usePayMoneyAccountAvailable();

  const isPerpsOrPredict = hasTransactionType(
    transactionMeta,
    PERPS_PREDICT_TRANSACTION_TYPES,
  );

  const effectiveType = getTransactionType(transactionMeta);
  const sectionForType = effectiveType
    ? defaultPaySelectedSection?.[effectiveType]
    : undefined;

  return (
    !payWithOption &&
    sectionForType === 'money-account' &&
    isPerpsOrPredict &&
    isMoneyAccountAvailable
  );
}
