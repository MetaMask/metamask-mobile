import { SUBSCRIPTION_STATUSES } from '@metamask/subscription-controller';

import Engine from '../../../../core/Engine';
import { CardOrangeWork } from '../../../../core/Engine/controllers/card-controller/cardOrangeWork';
import {
  requestCardOrangePremiumApproval,
  resetCardOrangePremiumApprovalRequestsForTests,
} from './requestCardOrangePremiumApproval';

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      CardController: {
        resolveCardOrangeWork: jest.fn(),
      },
    },
  },
}));

const resolveCardOrangeWork = Engine.context.CardController
  .resolveCardOrangeWork as jest.Mock;

const flushApproval = async (): Promise<void> => {
  await resolveCardOrangeWork.mock.results[0]?.value;
  await Promise.resolve();
  await Promise.resolve();
};

describe('requestCardOrangePremiumApproval', () => {
  beforeEach(() => {
    resolveCardOrangeWork.mockReset();
    resolveCardOrangeWork.mockResolvedValue(false);
    resetCardOrangePremiumApprovalRequestsForTests();
  });

  it('does not ask Card before the checkout is confirmed', () => {
    requestCardOrangePremiumApproval({
      subscriptionId: 'sub-1',
      status: SUBSCRIPTION_STATUSES.provisional,
    });

    expect(resolveCardOrangeWork).not.toHaveBeenCalled();
  });

  it('asks once for a confirmed checkout and can retry a refusal', async () => {
    requestCardOrangePremiumApproval({
      subscriptionId: 'sub-1',
      status: SUBSCRIPTION_STATUSES.active,
    });
    requestCardOrangePremiumApproval({
      subscriptionId: 'sub-1',
      status: SUBSCRIPTION_STATUSES.active,
    });

    expect(resolveCardOrangeWork).toHaveBeenCalledTimes(1);
    expect(resolveCardOrangeWork).toHaveBeenCalledWith({
      work: CardOrangeWork.PremiumApproval,
      subscriptionStatus: SUBSCRIPTION_STATUSES.active,
    });

    await flushApproval();
    requestCardOrangePremiumApproval({
      subscriptionId: 'sub-1',
      status: SUBSCRIPTION_STATUSES.trialing,
    });

    expect(resolveCardOrangeWork).toHaveBeenCalledTimes(2);
  });

  it('does not ask again after Card admits the approval', async () => {
    resolveCardOrangeWork.mockResolvedValue(true);

    requestCardOrangePremiumApproval({
      subscriptionId: 'sub-1',
      status: SUBSCRIPTION_STATUSES.active,
    });
    await flushApproval();

    requestCardOrangePremiumApproval({
      subscriptionId: 'sub-1',
      status: SUBSCRIPTION_STATUSES.active,
    });

    expect(resolveCardOrangeWork).toHaveBeenCalledTimes(1);
  });
});
