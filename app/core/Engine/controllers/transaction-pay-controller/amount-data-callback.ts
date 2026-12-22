import { hasTransactionType } from '@metamask/transaction-controller';
import type {
  GetAmountDataRequest,
  GetAmountDataResponse,
} from '@metamask/transaction-pay-controller';
import { getMoneyAccountDepositAmountData } from '../../../../components/UI/Money/utils/moneyAccountDepositAmountData';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../../../components/Views/confirmations/constants/confirmations';
import { prefixError } from '../../../../util/transactions/error-prefix';

const UPDATE_AMOUNT_DATA_ERROR_PREFIX = 'Update Amount Data: ';

export async function getAmountData(
  request: GetAmountDataRequest,
): Promise<GetAmountDataResponse> {
  if (!hasTransactionType(request.transaction, MONEY_ACCOUNT_DEPOSIT_TYPES)) {
    return { updates: [] };
  }

  try {
    return await getMoneyAccountDepositAmountData(request);
  } catch (error) {
    throw prefixError(error, UPDATE_AMOUNT_DATA_ERROR_PREFIX);
  }
}
