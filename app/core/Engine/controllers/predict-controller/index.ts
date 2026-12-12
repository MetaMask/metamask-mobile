import { checkDepositQuote } from '../../../../components/UI/PredictNext/funding/deposit/checkDepositQuote';
import { checkDepositBeforeSign } from '../../../../components/UI/PredictNext/funding/deposit/checkDepositBeforeSign';
import { createDepositPlanVerification } from '../../../../components/UI/PredictNext/funding/deposit/depositPlanVerification';
import { selectInternalAccounts } from '../../../../selectors/accountsController';
import type { PredictControllerInitMessenger } from '../../messengers/predict-controller-messenger';
import type { MessengerClientInitFunction } from '../../types';
import {
  PredictController,
  PredictControllerMessenger,
  getDefaultPredictControllerState,
} from '../../../../components/UI/Predict/controllers/PredictController';

/**
 * Initialize the PredictController.
 *
 * @param request - The request object.
 * @returns The PredictController.
 */
export const predictControllerInit: MessengerClientInitFunction<
  PredictController,
  PredictControllerMessenger,
  PredictControllerInitMessenger
> = (request) => {
  const { controllerMessenger, initMessenger, getState, persistedState } =
    request;

  const predictControllerState =
    persistedState.PredictController ?? getDefaultPredictControllerState();

  const controller = new PredictController({
    messenger: controllerMessenger,
    state: predictControllerState,
    checkFundingQuote: checkDepositQuote,
    checkFundingTransfer: async (transaction, phase) =>
      checkDepositBeforeSign(transaction, {
        ...createDepositPlanVerification(getState, async () =>
          initMessenger.call('AuthenticationController:getSessionProfile'),
        ),
        now: Date.now,
        phase,
        getDeposit: async (venueId, operationId) =>
          initMessenger.call(
            'PredictFundingService:getDeposit',
            venueId,
            operationId,
          ),
        isCurrentDeposit: (deposit) =>
          initMessenger.call('PredictFundingService:isCurrentDeposit', deposit),
        getTransaction: (id) =>
          initMessenger
            .call('TransactionController:getState')
            .transactions.find((tx) => tx.id === id),
        getWalletAddresses: () =>
          selectInternalAccounts(getState()).map(({ address }) => address),
      }),
  });

  return { controller };
};
