/*
 * Card Money Account link harness.
 *
 * REAL:
 *   - CardController.linkMoneyAccountCard
 *   - ImmersveProvider prepare, allowance read, funding-source selection,
 *     and complete
 * MOCKED:
 *   - Immersve HTTP service
 *   - TransactionController messenger (batch submit and confirmation)
 *   - ERC-20 allowance RPC
 *   - Card token store, Redux store, and gas-sponsorship selector
 */

import { CardController } from '../../../../app/core/Engine/controllers/card-controller/CardController';
import { ImmersveProvider } from '../../../../app/core/Engine/controllers/card-controller/providers/ImmersveProvider';
import { CardProviderIds } from '../../../../app/core/Engine/controllers/card-controller/provider-types';
import type { CardControllerMessenger } from '../../../../app/core/Engine/controllers/card-controller/types';
import type { CardService } from '../../../../app/core/Engine/controllers/card-controller/services/CardService';
import type { ImmersveFundingChannel } from '../../../../app/selectors/featureFlagController/card/types';
import type { ImmersveService } from '../../../../app/core/Engine/controllers/card-controller/services/ImmersveService';

export interface CardMoneyLinkHttp {
  get: jest.Mock;
  post: jest.Mock;
}

export const buildCardMoneyLinkHarness = ({
  messenger,
  service,
  channels,
}: {
  messenger: CardControllerMessenger;
  service: CardMoneyLinkHttp;
  channels: {
    standard: ImmersveFundingChannel;
    premium: ImmersveFundingChannel;
  };
}) => {
  const provider = new ImmersveProvider({
    service: service as unknown as ImmersveService,
    config: {
      apiKey: 'test-key',
      baseUrl: 'https://example.test',
      secureBaseUrl: 'https://example.test',
      clientApplicationId: 'client',
      appUrl: 'https://example.test',
    },
    getFundingChannel: () => channels.standard,
    getMoneyAccountVaultChannels: () => channels,
  });
  const controller = new CardController({
    messenger,
    providers: { [CardProviderIds.Immersve]: provider },
    cardService: {} as CardService,
    sha256: async () => new Uint8Array(32),
    isBasicFunctionalityEnabled: () => true,
    state: {
      activeProviderId: CardProviderIds.Immersve,
      isAuthenticated: true,
    },
  });
  return { controller, provider };
};
