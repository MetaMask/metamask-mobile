import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { strings } from '../../../../../locales/i18n';
import render from '#app/util/test/renderWithProvider';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { mockHomePacks } from '#app/components/UI/Collectibles/mocks/homePacks';
import { PackTile } from '#app/components/UI/Collectibles/components/PackTile';

const [pack] = mockHomePacks;

describe('PackTile', () => {
  it.each([
    [1, '1 open'],
    [2, '2 opens'],
    [20_000, '20,000 opens, trending'],
  ])('labels a count of %d as "%s"', (openedCount, label) => {
    render(<PackTile pack={{ ...pack, openedCount }} />);
    expect(screen.getByLabelText(label)).toBeOnTheScreen();
  });

  it('shows the formatted count', () => {
    render(<PackTile pack={{ ...pack, openedCount: 1234 }} />);
    expect(screen.getByText('1,234')).toBeOnTheScreen();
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
});
