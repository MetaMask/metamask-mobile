import { Messenger } from '@metamask/messenger';
import {
  CollectiblesController,
  COLLECTIBLES_CONTROLLER_NAME,
  getDefaultCollectiblesControllerState,
  type CollectiblesControllerMessenger,
} from './CollectiblesController';
import {
  createCard,
  createPack,
  MOCK_ACCOUNT,
} from '../testUtils/packPartnerFixtures';

describe('CollectiblesController', () => {
  afterEach(() => jest.restoreAllMocks());

  it('resets completed onboarding without requiring a configured provider', () => {
    const messenger: CollectiblesControllerMessenger = new Messenger({
      namespace: COLLECTIBLES_CONTROLLER_NAME,
    });
    const controller = new CollectiblesController({
      messenger,
      state: { hasCompletedOnboarding: true },
    });

    controller.resetOnboarding();

    expect(controller.state).toEqual({ hasCompletedOnboarding: false });
  });

  describe('Engine registration', () => {
    it('refuses purchases before Engine supplies the workflow dependencies', async () => {
      const messenger: CollectiblesControllerMessenger = new Messenger({
        namespace: COLLECTIBLES_CONTROLLER_NAME,
      });
      const controller = new CollectiblesController({ messenger });
      const fetchPartner = jest.spyOn(globalThis, 'fetch');

      const purchase = controller.generatePack({
        account: MOCK_ACCOUNT,
        pack: createPack(),
      });

      await expect(purchase).rejects.toMatchObject({
        code: 'CONFIGURATION_ERROR',
      });
      expect(fetchPartner).not.toHaveBeenCalled();
      expect(controller.state).toStrictEqual(
        getDefaultCollectiblesControllerState(),
      );
    });

    it('refuses buybacks before Engine supplies the workflow dependencies', async () => {
      const messenger: CollectiblesControllerMessenger = new Messenger({
        namespace: COLLECTIBLES_CONTROLLER_NAME,
      });
      const controller = new CollectiblesController({ messenger });
      const fetchPartner = jest.spyOn(globalThis, 'fetch');

      const sale = controller.sellCard({
        account: MOCK_ACCOUNT,
        cardId: createCard().cardId,
        expectedAmount: '1000000',
      });

      await expect(sale).rejects.toMatchObject({ code: 'CONFIGURATION_ERROR' });
      expect(fetchPartner).not.toHaveBeenCalled();
    });
  });
});
