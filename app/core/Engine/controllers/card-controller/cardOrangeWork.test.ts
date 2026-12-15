import { SUBSCRIPTION_STATUSES } from '@metamask/subscription-controller';

import {
  CardOrangeWork,
  mayStartCardOrangeWork,
  type CardOrangeServerAdmission,
} from './cardOrangeWork';

const openServer: CardOrangeServerAdmission = {
  admitNewIntegrations: true,
  executeSwitches: true,
  acceptBoostOptIns: true,
};

describe('mayStartCardOrangeWork', () => {
  it('defers when card-api has not answered', () => {
    expect(
      mayStartCardOrangeWork({
        work: CardOrangeWork.NewLink,
        server: null,
      }),
    ).toBe(false);
  });

  it('starts a new link only when admission is open', () => {
    expect(
      mayStartCardOrangeWork({
        work: CardOrangeWork.NewLink,
        server: openServer,
      }),
    ).toBe(true);
    expect(
      mayStartCardOrangeWork({
        work: CardOrangeWork.Promotion,
        server: { ...openServer, admitNewIntegrations: false },
      }),
    ).toBe(false);
    expect(
      mayStartCardOrangeWork({
        work: CardOrangeWork.PhysicalOrder,
        server: { ...openServer, admitNewIntegrations: false },
      }),
    ).toBe(false);
  });

  it('approves an existing card only after a confirmed checkout', () => {
    expect(
      mayStartCardOrangeWork({
        work: CardOrangeWork.PremiumApproval,
        server: openServer,
        subscriptionStatus: SUBSCRIPTION_STATUSES.provisional,
      }),
    ).toBe(false);
    expect(
      mayStartCardOrangeWork({
        work: CardOrangeWork.PremiumApproval,
        server: openServer,
        subscriptionStatus: SUBSCRIPTION_STATUSES.active,
      }),
    ).toBe(true);
    expect(
      mayStartCardOrangeWork({
        work: CardOrangeWork.PremiumApproval,
        server: openServer,
        subscriptionStatus: SUBSCRIPTION_STATUSES.trialing,
      }),
    ).toBe(true);
  });

  it('closes boost opt-in without closing linking', () => {
    const server = { ...openServer, acceptBoostOptIns: false };

    expect(
      mayStartCardOrangeWork({
        work: CardOrangeWork.BoostOptIn,
        server,
      }),
    ).toBe(false);
    expect(
      mayStartCardOrangeWork({
        work: CardOrangeWork.NewLink,
        server,
      }),
    ).toBe(true);
  });
});
