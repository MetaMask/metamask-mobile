import '../../../../../../tests/component-view/mocks';
import React, { useEffect } from 'react';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createDeferredPromise } from '@metamask/utils';
import { strings } from '../../../../../../locales/i18n';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { renderCollectiblesView } from '../../../../../../tests/component-view/renderers/collectibles';
import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';
import { collectiblesQueryPolicies } from '../../services/data-services/collectiblesQueryPolicies';
import {
  collectiblesReads,
  createCard,
  createPack,
  readPackCatalogue,
  createPackCatalogue,
  MOCK_ACCOUNT,
} from '../testUtils';
import {
  CollectiblesPacksTestIds,
  CollectiblesPackCardTestIds,
} from '../../Collectibles.testIds';
import CollectiblesSearch from './CollectiblesSearch';

let queryClient: QueryClient;

function SearchWithCache() {
  const client = useQueryClient();
  useEffect(() => {
    queryClient = client;
  }, [client]);
  return <CollectiblesSearch />;
}

const inventoryKey = (environment = COLLECTIBLES_API_SCOPE) =>
  collectiblesQueryPolicies.getPackTypeCards(environment, 'visited').queryKey;
const card = createCard({ cardId: 'public-inventory-card', set: 'First set' });
const inventory = (cards = [card]) => ({
  pages: [{ items: cards, nextCursor: null }],
  pageParams: [null],
});

const renderSearch = () =>
  renderCollectiblesView({
    entry: { Component: SearchWithCache, name: Routes.COLLECTIBLES.SEARCH },
    params: { scope: 'cards' },
  });

describeForPlatforms('Collectibles local inventory search', () => {
  beforeEach(() => {
    Object.assign(Engine.context, { CollectiblesController: {} });
  });

  it('sends the selected category and trimmed pack name together to the catalogue', async () => {
    renderCollectiblesView({
      entry: {
        Component: CollectiblesSearch,
        name: Routes.COLLECTIBLES.SEARCH,
      },
      params: { scope: 'packs', category: 'pokemon' },
    });

    fireEvent.changeText(
      await screen.findByPlaceholderText(
        strings('collectibles_discovery.search_packs_cards'),
      ),
      '  Charged  ',
    );

    await waitFor(() =>
      expect(readPackCatalogue).toHaveBeenLastCalledWith(
        expect.objectContaining({
          text: 'Charged',
          category: 'pokemon',
        }),
      ),
    );
  });

  it('shows pack tile skeletons until the searched catalogue arrives', async () => {
    const pack = createPack();
    const pending = createDeferredPromise<(typeof pack)[]>();
    readPackCatalogue.mockImplementation(async () =>
      pending.promise.then((packs) => createPackCatalogue(packs)),
    );

    renderCollectiblesView({
      entry: {
        Component: CollectiblesSearch,
        name: Routes.COLLECTIBLES.SEARCH,
      },
      params: { scope: 'packs' },
    });

    expect(
      await screen.findByTestId(CollectiblesPacksTestIds.SKELETON),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(CollectiblesPackCardTestIds.CARD(pack.external_id)),
    ).not.toBeOnTheScreen();
    await act(async () => pending.resolve([pack]));
    expect(
      await screen.findByTestId(
        CollectiblesPackCardTestIds.CARD(pack.external_id),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(CollectiblesPacksTestIds.SKELETON),
    ).not.toBeOnTheScreen();
  });

  it('updates visible cards when a visited inventory changes without new input', async () => {
    renderSearch();
    await waitFor(() => expect(readPackCatalogue).toHaveBeenCalled());

    act(() => {
      queryClient.setQueryData(inventoryKey(), inventory());
    });
    const tileId = `collectibles-discovery-card-${card.cardId}`;
    expect(
      within(await screen.findByTestId(tileId)).getByText('First set'),
    ).toBeOnTheScreen();
    act(() => {
      queryClient.setQueryData(
        inventoryKey(),
        inventory([{ ...card, set: 'Updated set' }]),
      );
    });

    await waitFor(() =>
      expect(
        within(screen.getByTestId(tileId)).getByText('Updated set'),
      ).toBeOnTheScreen(),
    );
    expect(collectiblesReads.getPackTypeCards).not.toHaveBeenCalled();
  });

  it('removes cached public cards from search when an inventory is evicted', async () => {
    renderSearch();
    await waitFor(() => expect(readPackCatalogue).toHaveBeenCalled());
    act(() => {
      queryClient.setQueryData(inventoryKey(), inventory());
    });
    const tileId = `collectibles-discovery-card-${card.cardId}`;
    await screen.findByTestId(tileId);

    act(() => queryClient.removeQueries({ queryKey: inventoryKey() }));

    await waitFor(() =>
      expect(screen.queryByTestId(tileId)).not.toBeOnTheScreen(),
    );
    expect(collectiblesReads.getPackTypeCards).not.toHaveBeenCalled();
  });

  it('excludes another network and does not infer ownership from another account', async () => {
    renderSearch();
    await waitFor(() =>
      expect(collectiblesReads.getOwnedCards).toHaveBeenCalledWith(
        MOCK_ACCOUNT.address,
      ),
    );
    const otherEnvironment = 'another-server';
    const otherNetworkCard = createCard({ cardId: 'other-network' });
    const otherWalletCard = createCard({ cardId: 'other-wallet' });

    act(() => {
      queryClient.setQueryData(inventoryKey(), inventory());
      queryClient.setQueryData(
        inventoryKey(otherEnvironment),
        inventory([otherNetworkCard]),
      );
      queryClient.setQueryData(
        collectiblesQueryPolicies.getWalletCards(
          COLLECTIBLES_API_SCOPE,
          'another-account',
        ).queryKey,
        [card, otherWalletCard],
      );
    });

    const tile = await screen.findByTestId(
      `collectibles-discovery-card-${card.cardId}`,
    );
    expect(
      within(tile).queryByText(strings('collectibles_discovery.owned')),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        `collectibles-discovery-card-${otherNetworkCard.cardId}`,
      ),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        `collectibles-discovery-card-${otherWalletCard.cardId}`,
      ),
    ).not.toBeOnTheScreen();
    expect(collectiblesReads.getPackTypeCards).not.toHaveBeenCalled();
  });
});
