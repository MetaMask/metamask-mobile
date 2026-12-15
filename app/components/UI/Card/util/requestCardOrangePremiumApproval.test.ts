import { SUBSCRIPTION_STATUSES } from '@metamask/subscription-controller';

import Engine from '../../../../core/Engine';
import { CardOrangeWork } from '../../../../core/Engine/controllers/card-controller/cardOrangeWork';
import { flushPromises } from '../../../../util/test/utils';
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

const resolveCardOrangeWork = jest.mocked(
  Engine.context.CardController.resolveCardOrangeWork,
);

describe('requestCardOrangePremiumApproval', () => {
  const checkout = {
    subscriptionId: 'sub-1',
    status: SUBSCRIPTION_STATUSES.active,
  };

  beforeEach(() => {
    resolveCardOrangeWork.mockReset();
    resolveCardOrangeWork.mockResolvedValue(false);
    resetCardOrangePremiumApprovalRequestsForTests();
  });

  it('does not ask Card before the checkout is confirmed', () => {
    requestCardOrangePremiumApproval({
      ...checkout,
      status: SUBSCRIPTION_STATUSES.provisional,
    });

    expect(resolveCardOrangeWork).not.toHaveBeenCalled();
  });

  it('ignores a duplicate checkout while approval is pending', async () => {
    requestCardOrangePremiumApproval(checkout);

    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(resolveCardOrangeWork).toHaveBeenCalledTimes(1);
    expect(resolveCardOrangeWork).toHaveBeenCalledWith({
      work: CardOrangeWork.PremiumApproval,
      subscriptionStatus: SUBSCRIPTION_STATUSES.active,
    });
  });

  it('retries a refused approval on a later confirmed status', async () => {
    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    requestCardOrangePremiumApproval({
      ...checkout,
      status: SUBSCRIPTION_STATUSES.trialing,
    });
    await flushPromises();

    expect(resolveCardOrangeWork).toHaveBeenCalledTimes(2);
  });

  it('does not ask again after Card admits the approval', async () => {
    resolveCardOrangeWork.mockResolvedValue(true);
    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    requestCardOrangePremiumApproval(checkout);

    expect(resolveCardOrangeWork).toHaveBeenCalledTimes(1);
  });
});
