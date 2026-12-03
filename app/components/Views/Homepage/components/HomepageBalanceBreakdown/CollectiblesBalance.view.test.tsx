import '../../../../../../tests/component-view/mocks';
import React from 'react';
import { Button, Text } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { createDeferredPromise } from '@metamask/utils';
import { useQueryClient } from '@tanstack/react-query';
import { renderCollectiblesView } from '../../../../../../tests/component-view/renderers/collectibles';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import Routes from '../../../../../constants/navigation/Routes';
import { useRefreshOwnedCollectiblesCards } from '../../../../UI/Collectibles/hooks/presentation/useRefreshOwnedCollectiblesCards';
import {
  createCard,
  collectiblesReads,
  MOCK_ACCOUNT,
} from '../../../../UI/Collectibles/views/testUtils';
import { COLLECTIBLES_API_SCOPE } from '../../../../UI/Collectibles/services/clients/collectiblesApiScope';
import { useCollectiblesSlice } from '../../BalanceBreakdown/hooks/slices/useCollectiblesSlice';
import { useFiatNormalizer } from '../../BalanceBreakdown/hooks/useFiatNormalizer';
import HomepageBalanceBreakdownRow from './HomepageBalanceBreakdownRow';
import { HomepageBalanceBreakdownTestIds as ids } from './HomepageBalanceBreakdown.testIds';

/** Real slice, Redux currency, row and refresh; only the service boundary is a fixture. */
const CollectiblesBalance = (): React.JSX.Element => {
  const { toUserCurrency, userCurrency } = useFiatNormalizer();
  const slice = useCollectiblesSlice(toUserCurrency);
  const refresh = useRefreshOwnedCollectiblesCards();
  const queryClient = useQueryClient();
  const [completedRefreshes, setCompletedRefreshes] = React.useState(0);
  return (
    <>
      <Text testID="completed-refreshes">{completedRefreshes}</Text>
      <Text testID="collectibles-balance-status">{slice.status}</Text>
      {slice.isVisible && (
        <HomepageBalanceBreakdownRow
          slice={{ ...slice, percentOfTotal: 0 }}
          userCurrency={userCurrency}
          onPress={() => undefined}
        />
      )}
      <Button
        testID="refresh-collection"
        title="Refresh"
        onPress={() => {
          void refresh().then(() =>
            setCompletedRefreshes((count) => count + 1),
          );
        }}
      />
      <Button
        testID="invalidate-balance"
        title="Invalidate"
        onPress={() =>
          void queryClient.invalidateQueries({
            queryKey: [
              'CollectiblesApiDataService:getWalletCardsBalance',
              COLLECTIBLES_API_SCOPE,
              MOCK_ACCOUNT.address,
            ],
          })
        }
      />
    </>
  );
};
const renderBalance = (
  options: Parameters<typeof renderCollectiblesView>[0] = {},
) =>
  renderCollectiblesView({
    entry: { Component: CollectiblesBalance, name: Routes.WALLET_VIEW },
    ...options,
    overrides: {
      ...options.overrides,
      engine: {
        ...options.overrides?.engine,
        backgroundState: {
          PreferencesController: backgroundState.PreferencesController,
          ...options.overrides?.engine?.backgroundState,
        },
      },
    },
  });
const expectValue = async (value: string): Promise<void> =>
  waitFor(() =>
    expect(screen.getByTestId(ids.VALUE('collectibles'))).toHaveTextContent(
      value,
    ),
  );

describeForPlatforms('Collectibles balance slice', () => {
  beforeEach(() => {
    Object.values(collectiblesReads).forEach((read) => read.mockReset());
  });

  it('converts the API total into the selected currency without fetching holdings', async () => {
    collectiblesReads.getBalance.mockResolvedValue('200000000');
    renderBalance({
      ownedCards: Array.from({ length: 8 }, (_, index) =>
        createCard({
          cardId: `cardId-${index}`,
          insuredValue: '25000000',
          listedPrice: '999000000',
        }),
      ),
      usdcAmount: '1000',
      overrides: {
        engine: {
          backgroundState: {
            AssetsController: {
              selectedCurrency: 'eur',
              assetsInfo: {
                'eip155:1/slip44:60': {
                  type: 'native',
                  symbol: 'ETH',
                  name: 'Ether',
                  decimals: 18,
                },
              },
              assetsPrice: {
                'eip155:1/slip44:60': {
                  assetPriceType: 'fungible',
                  price: 1600,
                  usdPrice: 2000,
                  lastUpdated: 1,
                },
              },
            },
          },
        },
      },
    });
    await expectValue('€160.00');
    expect(collectiblesReads.getBalance).toHaveBeenCalledTimes(1);
    expect(collectiblesReads.getOwnedCards).not.toHaveBeenCalled();
    expect(collectiblesReads.getBuybackOffer).not.toHaveBeenCalled();
  });

  it('shows loading until the API balance arrives', async () => {
    const pending = createDeferredPromise<string>();
    collectiblesReads.getBalance.mockReturnValue(pending.promise);
    renderBalance();
    expect(
      await screen.findByTestId(ids.SKELETON('collectibles')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(ids.VALUE('collectibles')),
    ).not.toBeOnTheScreen();

    await act(async () => pending.resolve('13000000'));

    await expectValue('$13.00');
  });

  it('reports an initial read error instead of a zero balance', async () => {
    collectiblesReads.getBalance.mockRejectedValue(new Error('Unavailable'));
    renderBalance();
    await waitFor(() =>
      expect(
        screen.getByTestId('collectibles-balance-status'),
      ).toHaveTextContent('error'),
    );
    await expectValue('—');
  });

  it('keeps the previous insured value until a forced refresh completes', async () => {
    collectiblesReads.getBalance.mockResolvedValue('13000000');
    renderBalance();
    await expectValue('$13.00');
    const updated = createDeferredPromise<string>();
    collectiblesReads.getBalance.mockReturnValue(updated.promise);
    fireEvent.press(screen.getByTestId('refresh-collection'));
    await waitFor(() =>
      expect(collectiblesReads.getBalance).toHaveBeenCalledTimes(2),
    );
    await expectValue('$13.00');
    await act(async () => updated.resolve('49000000'));
    await expectValue('$49.00');
  });

  it('updates to zero when the shared balance query is invalidated after a sale', async () => {
    collectiblesReads.getBalance.mockResolvedValue('49000000');
    renderBalance();
    await expectValue('$49.00');
    collectiblesReads.getBalance.mockResolvedValue('0');
    fireEvent.press(screen.getByTestId('invalidate-balance'));
    await expectValue('$0.00');
  });

  it('keeps a loaded empty collection ready after a refresh error', async () => {
    renderBalance({ ownedCards: [] });
    await expectValue('$0.00');
    collectiblesReads.getBalance.mockRejectedValue(new Error('Unavailable'));
    fireEvent.press(screen.getByTestId('refresh-collection'));
    await waitFor(() =>
      expect(screen.getByTestId('completed-refreshes')).toHaveTextContent('1'),
    );
    await expectValue('$0.00');
    expect(screen.getByTestId('collectibles-balance-status')).toHaveTextContent(
      'ready',
    );
  });

  it.each([{ isEnabled: false }, { hasSolanaAccount: false }])(
    'does not fetch an ineligible collection: %j',
    async (options) => {
      renderBalance(options);
      await waitFor(() =>
        expect(
          screen.getByTestId('collectibles-balance-status'),
        ).toHaveTextContent('ineligible'),
      );
      expect(collectiblesReads.getBalance).not.toHaveBeenCalled();
    },
  );
});
