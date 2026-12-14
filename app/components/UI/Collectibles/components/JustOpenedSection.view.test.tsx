import '../../../../../tests/component-view/mocks';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../__mocks__/@react-native-community/netinfo';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { createDeferredPromise } from '@metamask/utils';
import Engine from '../../../../core/Engine';
import { describeForPlatforms } from '../../../../../tests/component-view/platform';
import { initialStateCollectibles } from '../../../../../tests/component-view/presets/collectibles';
import {
  createComponentViewQueryClient,
  createRouteNameAndParamsProbe,
  getRouteParamsProbeTestId,
  renderScreenWithRoutes,
} from '../../../../../tests/component-view/render';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { collectiblesRoutes } from '../routeNames';
import { createOpening } from '../testUtils/packPartnerFixtures';
import type { OpenedPack } from '../services/clients/CollectiblesApi.types';
import { JustOpenedSection } from './JustOpenedSection';

const renderJustOpenedWithRoutes = (
  queryClient?: ReturnType<typeof createComponentViewQueryClient>,
): ReturnType<typeof renderScreenWithRoutes> =>
  renderScreenWithRoutes(
    JustOpenedSection,
    { name: collectiblesRoutes.home },
    [
      {
        name: collectiblesRoutes.card,
        Component: createRouteNameAndParamsProbe(collectiblesRoutes.card),
      },
    ],
    {
      state: initialStateCollectibles()
        .withOverrides({
          engine: {
            backgroundState: { KeyringController: { isUnlocked: true } },
          },
        })
        .build(),
    },
    undefined,
    queryClient,
  );

const opening = createOpening();
const card = {
  ...opening.card,
  name: 'Pikachu',
  insuredValue: '25000000',
  grade: 'GEM-MT 10',
};
const displayedOpening = { ...opening, card };

describeForPlatforms('JustOpenedSection', () => {
  const netInfo = NetInfo as unknown as typeof NetInfoMock;
  beforeEach(() => {
    jest.mocked(Engine.controllerMessenger.call).mockClear();
    netInfo.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    netInfo.__resetMockNetInfo();
  });

  it('replaces loading skeletons with card details and opens the selected card', async () => {
    const response = createDeferredPromise<{
      items: OpenedPack[];
      nextCursor: null;
    }>();
    const read = jest
      .spyOn(Engine.controllerMessenger, 'call')
      .mockImplementation(async () => response.promise);
    renderJustOpenedWithRoutes();
    await waitFor(() =>
      expect(read).toHaveBeenCalledWith(
        'CollectiblesApiDataService:getPacks',
        expect.any(String),
        { limit: 20, sort: 'openedAt', order: 'desc' },
      ),
    );
    expect(
      screen.getByTestId(collectiblesTestIds.justOpenedSkeleton),
    ).toBeOnTheScreen();

    await act(async () =>
      response.resolve({ items: [displayedOpening], nextCursor: null }),
    );
    await waitFor(() => expect(screen.getByText(card.name)).toBeOnTheScreen());

    const tile = within(
      screen.getByTestId(collectiblesTestIds.openingTile(opening.packId)),
    );
    expect(tile.getByText('$25.00 · GEM-MT 10')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(collectiblesTestIds.justOpenedSkeleton),
    ).not.toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(collectiblesTestIds.collectionTile(card.cardId)),
    );

    await waitFor(() =>
      expect(
        screen.getByTestId(getRouteParamsProbeTestId(collectiblesRoutes.card)),
      ).toHaveTextContent(JSON.stringify({ cardId: card.cardId })),
    );
  });

  it('shows neutral fallbacks for missing image and value after loading', async () => {
    const missing = {
      ...displayedOpening,
      card: {
        ...card,
        imageUrl: null,
        thumbnailUrl: null,
        insuredValue: null,
        grade: null,
      },
    };
    jest
      .spyOn(Engine.controllerMessenger, 'call')
      .mockResolvedValue({ items: [missing], nextCursor: null });
    renderJustOpenedWithRoutes();

    await waitFor(() => expect(screen.getByText(card.name)).toBeOnTheScreen());

    expect(
      screen.getByText(strings('collectibles.collection.no_value')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        collectiblesTestIds.collectionTileArtFallback(card.cardId),
      ),
    ).toBeOnTheScreen();
  });

  it.each(['empty', 'error'] as const)(
    'keeps skeletons after an initial %s response',
    async (outcome) => {
      const response = createDeferredPromise<{
        items: OpenedPack[];
        nextCursor: null;
      }>();
      const read = jest
        .spyOn(Engine.controllerMessenger, 'call')
        .mockImplementation(async () => response.promise);
      const client = createComponentViewQueryClient();
      const view = renderJustOpenedWithRoutes(client);
      try {
        await waitFor(() => expect(read).toHaveBeenCalled());

        await act(async () => {
          if (outcome === 'empty')
            response.resolve({ items: [], nextCursor: null });
          else response.reject(new Error('Network unavailable'));
        });
        await waitFor(() =>
          expect(client.getQueryCache().getAll()[0].state.status).toBe(
            outcome === 'empty' ? 'success' : 'error',
          ),
        );

        expect(
          screen.getByTestId(collectiblesTestIds.justOpenedSkeleton),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(collectiblesTestIds.justOpenedList),
        ).not.toBeOnTheScreen();
      } finally {
        view.unmount();
        client.clear();
      }
    },
  );
});
