import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { strings } from '../../../../../locales/i18n';
import render from '#app/util/test/renderWithProvider';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { createPackTypeItem } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { homePackFrom } from '#app/components/UI/Collectibles/utils/packTypes';
import { PackTile } from '#app/components/UI/Collectibles/components/PackTile';

const pack = homePackFrom(
  createPackTypeItem({ imageUrl: 'https://example.com/pack.webp' }),
);

describe('PackTile', () => {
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
          price: getFormatters().formatCurrency(pack.priceUsd, 'USD', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 0,
          }),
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
          price: getFormatters().formatCurrency(pack.priceUsd, 'USD', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 0,
          }),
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
