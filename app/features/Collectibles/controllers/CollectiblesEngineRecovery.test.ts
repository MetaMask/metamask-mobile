import { Messenger } from '@metamask/messenger';
import { deriveStateFromMetadata } from '@metamask/base-controller';
import {
  CollectiblesController,
  COLLECTIBLES_CONTROLLER_NAME,
  type CollectiblesControllerMessenger,
} from './CollectiblesController';
import { createCollectiblesApiClient } from '../services/clients/createCollectiblesApiClient';

it('restores onboarding without publishing a previous session’s operations', () => {
  const messenger: CollectiblesControllerMessenger = new Messenger({
    namespace: COLLECTIBLES_CONTROLLER_NAME,
  });
  const controller = new CollectiblesController({
    messenger,
    state: {
      hasCompletedOnboarding: true,
      packPartner: { operations: { obsolete: {} }, sales: {} },
    },
    packPartner: {
      api: createCollectiblesApiClient(undefined, async () => ''),
    },
  });

  const persisted = deriveStateFromMetadata(
    controller.state,
    controller.metadata,
    'persist',
  );

  expect(persisted).toEqual({ hasCompletedOnboarding: true });
  expect(controller.state.packPartner).toEqual({ operations: {}, sales: {} });
});
