import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { PERPS_EVENT_VALUE } from '@metamask/perps-controller';
import Routes from '../../../../../constants/navigation/Routes';
import PerpsPillItem from './PerpsPillItem';
import { formatPercentage } from '../../utils/formatUtils';
import I18n from '../../../../../../locales/i18n';
import type { PerpsFeedItem } from '../../types/perpsFeedTypes';
import { createActiveABTestAssignment } from '../../../../../util/analytics/activeABTestAssignments';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

describe('PerpsPillItem', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const buildItem = (
    change24hPercent: string | null | undefined,
  ): PerpsFeedItem =>
    ({
      market: {
        symbol: 'ETH',
        change24hPercent,
      },
      isWatchlisted: false,
    }) as PerpsFeedItem;

  it('navigates to market details with explore source on press', () => {
    const item = buildItem('1.5');
    const { getByTestId } = render(<PerpsPillItem item={item} />);

    fireEvent.press(getByTestId('perps-market-tile-card-ETH'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: {
        market: item.market,
        source: PERPS_EVENT_VALUE.SOURCE.EXPLORE,
      },
    });
  });

  it('navigates to market details with home section source when prop is set', () => {
    const item = buildItem('1.5');
    const { getByTestId } = render(
      <PerpsPillItem
        item={item}
        marketDetailsSource={PERPS_EVENT_VALUE.SOURCE.HOME_SECTION}
      />,
    );

    fireEvent.press(getByTestId('perps-market-tile-card-ETH'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: {
        market: item.market,
        source: PERPS_EVENT_VALUE.SOURCE.HOME_SECTION,
      },
    });
  });

  it('uses custom market details navigation when provided', () => {
    const item = buildItem('1.5');
    const onNavigateToMarketDetails = jest.fn();
    const onCardPress = jest.fn();
    const { getByTestId } = render(
      <PerpsPillItem
        item={item}
        onCardPress={onCardPress}
        onNavigateToMarketDetails={onNavigateToMarketDetails}
      />,
    );

    fireEvent.press(getByTestId('perps-market-tile-card-ETH'));

    expect(onCardPress).toHaveBeenCalledTimes(1);
    expect(onNavigateToMarketDetails).toHaveBeenCalledWith(item.market);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('passes transactionActiveAbTests through to market details params when provided', () => {
    const item = buildItem('1.5');
    const transactionActiveAbTests = [
      createActiveABTestAssignment('flagKeyExample', 'treatment'),
    ];
    const { getByTestId } = render(
      <PerpsPillItem
        item={item}
        marketDetailsSource={PERPS_EVENT_VALUE.SOURCE.HOME_SECTION}
        transactionActiveAbTests={transactionActiveAbTests}
      />,
    );

    fireEvent.press(getByTestId('perps-market-tile-card-ETH'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: {
        market: item.market,
        source: PERPS_EVENT_VALUE.SOURCE.HOME_SECTION,
        transactionActiveAbTests,
      },
    });
  });

  it('hides change label when change is null, empty, or not a number', () => {
    const { queryByText, rerender } = render(
      <PerpsPillItem item={buildItem(null)} />,
    );
    expect(queryByText(/%/)).toBeNull();

    rerender(<PerpsPillItem item={buildItem('')} />);
    expect(queryByText(/%/)).toBeNull();

    rerender(<PerpsPillItem item={buildItem('x')} />);
    expect(queryByText(/%/)).toBeNull();
  });

  it('formats valid changes with the Perps percent formatter', () => {
    const { getByText, rerender } = render(
      <PerpsPillItem item={buildItem('0')} />,
    );
    expect(getByText(formatPercentage('0'))).toBeTruthy();

    rerender(<PerpsPillItem item={buildItem('3.456')} />);
    expect(getByText('+3.46%')).toBeTruthy();

    rerender(<PerpsPillItem item={buildItem('-0.5')} />);
    expect(getByText('-0.50%')).toBeTruthy();
  });

  it('matches the Perps market list in another app language', () => {
    const originalLocale = I18n.locale;
    I18n.locale = 'de';
    try {
      const { getByText } = render(
        <PerpsPillItem item={buildItem('+5.25%')} />,
      );

      expect(getByText('+5,25%')).toBeTruthy();
    } finally {
      I18n.locale = originalLocale;
    }
  });
});
