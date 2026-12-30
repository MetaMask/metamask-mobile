import type { SubscriptionStatus } from '@metamask/subscription-controller';

import Engine from '../../../../core/Engine';
import { CardOrangeWork } from '../../../../core/Engine/controllers/card-controller/cardOrangeWork';
import { CardLinkageInProgressError } from '../../../../core/Engine/controllers/card-controller/provider-types';
import { areBothMoneyAccountVaultsApproved } from '../../../../core/Engine/controllers/card-controller/utils/moneyAccountCardToken';
import ReduxService from '../../../../core/redux';
import type { RootState } from '../../../../reducers';
import {
  selectCardFundingTokens,
  selectIsCardAuthenticated,
  selectIsCardResidencyBlocked,
  selectIsMoneyAccountDelegatedForCard,
  selectMoneyAccountPremiumTokenConfig,
  selectMoneyAccountVedaTokenConfig,
  selectPremiumFirstReorderPending,
} from '../../../../selectors/cardController';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import Logger from '../../../../util/Logger';
import { isConfirmedSubscriptionStatus } from '../../../../util/subscription/moneyAccountPlusStatus';
import { BAANX_MAX_LIMIT } from '../constants';
import { isPremiumVaultToken, isVedaToken } from './vedaToken';

const finishedApprovals = new Set<string>();
const inFlightApprovals = new Set<string>();

/**
 * True when both vaults are approved and the premium one is spent first.
 * Cards linked after the dual approval shipped are already in this state.
 */
const isPremiumVaultReady = (
  state: RootState,
  moneyAccountAddress: string,
): boolean => {
  const fundingTokens = selectCardFundingTokens(state);
  const vedaConfig = selectMoneyAccountVedaTokenConfig(state);
  const premiumConfig = selectMoneyAccountPremiumTokenConfig(state);
  if (
    selectPremiumFirstReorderPending(state).some(
      (address) => address.toLowerCase() === moneyAccountAddress.toLowerCase(),
    )
  ) {
    return false;
  }
  if (
    !areBothMoneyAccountVaultsApproved({
      fundingTokens,
      moneyAccountAddress,
      vedaConfig,
      premiumConfig,
    })
  ) {
    return false;
  }
  const premium = fundingTokens.find((token) =>
    isPremiumVaultToken(token, premiumConfig),
  );
  const standard = fundingTokens.find((token) =>
    isVedaToken(token, vedaConfig),
  );
  return (
    (premium?.priority ?? Number.POSITIVE_INFINITY) <=
    (standard?.priority ?? Number.POSITIVE_INFINITY)
  );
};

/** The Money Account whose linked card still needs the premium approval. */
const getLinkedAccountToApprove = (): string | undefined => {
  const state = ReduxService.store.getState();
  const address = selectPrimaryMoneyAccount(state)?.address;
  if (
    !address ||
    !selectIsCardAuthenticated(state) ||
    selectIsCardResidencyBlocked(state) ||
    !selectIsMoneyAccountDelegatedForCard(state) ||
    isPremiumVaultReady(state, address)
  ) {
    return undefined;
  }
  return address;
};

/**
 * Gives a card that was linked before Orange the premium vault approval, once
 * its owner has a confirmed plan. Runs in the background with no prompt or
 * toast, and checkout does not wait for it.
 *
 * A refusal or a failure is not remembered, so the next cold start, card login
 * or confirmed status tries again. A finished approval is remembered for this
 * session so the immediate and delayed paths do not both start it.
 */
export function requestCardOrangePremiumApproval(params: {
  subscriptionId: string | undefined;
  status: SubscriptionStatus | undefined;
}): void {
  if (!isConfirmedSubscriptionStatus(params.status)) {
    return;
  }
  const subscriptionId = params.subscriptionId;
  if (!subscriptionId) {
    return;
  }
  if (
    finishedApprovals.has(subscriptionId) ||
    inFlightApprovals.has(subscriptionId)
  ) {
    return;
  }
  const controller = Engine.context.CardController;
  if (typeof controller?.resolveCardOrangeWork !== 'function') {
    return;
  }
  const moneyAccountAddress = getLinkedAccountToApprove();
  if (!moneyAccountAddress) {
    return;
  }

  inFlightApprovals.add(subscriptionId);
  const approval = controller.resolveCardOrangeWork({
    work: CardOrangeWork.PremiumApproval,
    subscriptionStatus: params.status,
  });
  approval
    .then(async (allowed) => {
      if (!allowed) {
        return;
      }
      await controller.linkMoneyAccountCard({
        moneyAccountAddress,
        delegationAmountHuman: BAANX_MAX_LIMIT,
        approveBothVaults: true,
        fundedVault: 'premium',
        linkedCard: true,
      });
      finishedApprovals.add(subscriptionId);
    })
    .catch((error: unknown) => {
      if (error instanceof CardLinkageInProgressError) {
        return;
      }
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        'requestCardOrangePremiumApproval: premium vault approval failed',
      );
    })
    .finally(() => {
      inFlightApprovals.delete(subscriptionId);
    });
}

/** Clears the session dedupe. Tests only. */
export function resetCardOrangePremiumApprovalRequestsForTests(): void {
  finishedApprovals.clear();
  inFlightApprovals.clear();
}
