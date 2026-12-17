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
    const allowed = mayStartCardOrangeWork({
      work: CardOrangeWork.NewLink,
      server: null,
    });

    expect(allowed).toBe(false);
  });

  it.each([
    CardOrangeWork.NewLink,
    CardOrangeWork.Promotion,
    CardOrangeWork.PhysicalOrder,
  ])('blocks %s when new integrations are closed', (work) => {
    const server = { ...openServer, admitNewIntegrations: false };

    const allowed = mayStartCardOrangeWork({ work, server });

    expect(allowed).toBe(false);
  });

  it.each([
    { subscriptionStatus: SUBSCRIPTION_STATUSES.provisional, expected: false },
    { subscriptionStatus: SUBSCRIPTION_STATUSES.active, expected: true },
    { subscriptionStatus: SUBSCRIPTION_STATUSES.trialing, expected: true },
  ])(
    'returns $expected for premium approval on a $subscriptionStatus checkout',
    ({ subscriptionStatus, expected }) => {
      const allowed = mayStartCardOrangeWork({
        work: CardOrangeWork.PremiumApproval,
        server: openServer,
        subscriptionStatus,
      });

      expect(allowed).toBe(expected);
    },
  );

  it('blocks premium approval when the checkout status is missing', () => {
    const allowed = mayStartCardOrangeWork({
      work: CardOrangeWork.PremiumApproval,
      server: openServer,
    });

    expect(allowed).toBe(false);
  });

  it.each([SUBSCRIPTION_STATUSES.active, SUBSCRIPTION_STATUSES.trialing])(
    'blocks premium approval on a %s checkout when new integrations are closed',
    (subscriptionStatus) => {
      const allowed = mayStartCardOrangeWork({
        work: CardOrangeWork.PremiumApproval,
        server: { ...openServer, admitNewIntegrations: false },
        subscriptionStatus,
      });

      expect(allowed).toBe(false);
    },
  );

  it.each([
    CardOrangeWork.NewLink,
    CardOrangeWork.Promotion,
    CardOrangeWork.PhysicalOrder,
  ])('allows %s when new integrations are open', (work) => {
    const allowed = mayStartCardOrangeWork({ work, server: openServer });

    expect(allowed).toBe(true);
  });

  it('blocks boost opt-in when only boost is closed', () => {
    const server = { ...openServer, acceptBoostOptIns: false };

    const allowed = mayStartCardOrangeWork({
      work: CardOrangeWork.BoostOptIn,
      server,
    });

    expect(allowed).toBe(false);
  });

  it('allows new links when only boost is closed', () => {
    const server = { ...openServer, acceptBoostOptIns: false };

    const allowed = mayStartCardOrangeWork({
      work: CardOrangeWork.NewLink,
      server,
    });

    expect(allowed).toBe(true);
  });

  it('allows boost opt-in when new integrations are closed', () => {
    const server = { ...openServer, admitNewIntegrations: false };

    const allowed = mayStartCardOrangeWork({
      work: CardOrangeWork.BoostOptIn,
      server,
    });

    expect(allowed).toBe(true);
  });
});
