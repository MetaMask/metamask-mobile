import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useRoute } from '@react-navigation/native';
import { Text } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import render from '#app/util/test/renderWithProvider';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { collectiblesRoutes } from '#app/components/UI/Collectibles/routeNames';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { mockHomePacks } from '#app/components/UI/Collectibles/mocks/homePacks';
import { PackTile } from '#app/components/UI/Collectibles/components/PackTile';

const Stack = createNativeStackNavigator();
const [pack] = mockHomePacks;

function PackDetailStub() {
  const { params } = useRoute();
  return <Text>{`pack detail: ${JSON.stringify(params)}`}</Text>;
}

describe('PackTile', () => {
  it.each([
    [1, '1 open'],
    [2, '2 opens'],
    [20_000, '20,000 opens, trending'],
  ])('labels a count of %d as "%s"', (openedCount, label) => {
    render(<PackTile pack={{ ...pack, openedCount }} />);
    expect(
      screen.getByLabelText(
        strings('collectibles.packs.tile_label', {
          name: pack.name,
          opens: label,
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('labels the art with the badge label when one is passed', () => {
    render(<PackTile pack={pack} badgeLabel="Lorem badge" />);
    expect(
      screen.getByLabelText(
        strings('collectibles.packs.tile_label', {
          name: pack.name,
          opens: 'Lorem badge',
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('does not render a badge when none is supplied', () => {
    render(<PackTile pack={{ ...pack, openedCount: 1234 }} />);

    expect(screen.queryByText('1,234')).not.toBeOnTheScreen();
  });

  it('calls the buy handler when the price button is pressed', () => {
    const onBuyPress = jest.fn();
    const ctaLink = {
      href: undefined,
      role: 'link' as const,
      onPress: onBuyPress,
    };
    render(<PackTile pack={pack} ctaLink={ctaLink} />);

    fireEvent.press(
      screen.getByRole('link', {
        name: strings('collectibles.packs.open_price', {
          price: getFormatters().formatCurrency(pack.priceUsd, 'USD'),
        }),
      }),
    );

    expect(onBuyPress).toHaveBeenCalledTimes(1);
  });

  it('does not show a buy button without a buy handler', () => {
    render(<PackTile pack={pack} />);

    expect(
      screen.queryByRole('link', {
        name: strings('collectibles.packs.open_price', {
          price: getFormatters().formatCurrency(pack.priceUsd, 'USD'),
        }),
      }),
    ).not.toBeOnTheScreen();
  });

  it('tells screen readers which pack the price opens', () => {
    render(
      <PackTile
        pack={pack}
        ctaLink={{ href: undefined, role: 'link', onPress: jest.fn() }}
      />,
    );

    expect(
      screen.getByHintText(
        strings('collectibles.buy_sheet.open_hint', { name: pack.name }),
      ),
    ).toBeOnTheScreen();
  });

  it('opens the pack detail when the art is pressed', async () => {
    render(
      <Stack.Navigator>
        <Stack.Screen name="Tile">
          {() => <PackTile pack={pack} />}
        </Stack.Screen>
        <Stack.Screen
          name={collectiblesRoutes.root}
          component={PackDetailStub}
        />
      </Stack.Navigator>,
    );

    fireEvent.press(
      screen.getByTestId(collectiblesTestIds.tileDetail(pack.code)),
    );

    expect(
      await screen.findByText(
        `pack detail: ${JSON.stringify({
          screen: collectiblesRoutes.packDetail,
          params: { packCode: pack.code },
        })}`,
      ),
    ).toBeOnTheScreen();
  });
});
