import React from 'react';
import { render, screen } from '@testing-library/react-native';
import I18n from '../../../../../../../../locales/i18n';
import PredictMarketDetailsAbout from './PredictMarketDetailsAbout';
import { Recurrence, type PredictMarket } from '../../../../types';

const createMarket = (endDate?: string): PredictMarket => ({
  id: 'market-1',
  providerId: 'polymarket',
  slug: 'fed-decision',
  title: 'Fed Decision in December?',
  description: 'Resolves on the FOMC statement.',
  endDate,
  image: '',
  status: 'open',
  recurrence: Recurrence.NONE,
  category: 'trending',
  tags: [],
  outcomes: [
    {
      id: 'outcome-1',
      providerId: 'polymarket',
      marketId: 'market-1',
      title: 'Yes',
      description: '',
      image: '',
      status: 'open',
      tokens: [],
      volume: 1200,
      groupItemTitle: 'Yes',
    },
  ],
  liquidity: 0,
  volume: 1200,
});

describe('PredictMarketDetailsAbout', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('shows the end date in the app language', () => {
    I18n.locale = 'de';
    const endDate = '2026-12-09T12:00:00Z';

    render(
      <PredictMarketDetailsAbout
        market={createMarket(endDate)}
        onPolymarketResolution={jest.fn()}
      />,
    );

    expect(
      screen.getByText(new Intl.DateTimeFormat('de').format(new Date(endDate))),
    ).toBeOnTheScreen();
  });

  it.each([
    ['missing', undefined],
    ['unreadable', 'not-a-date'],
  ])('shows N/A when the end date is %s', (_, endDate) => {
    render(
      <PredictMarketDetailsAbout
        market={createMarket(endDate)}
        onPolymarketResolution={jest.fn()}
      />,
    );

    expect(screen.getByText('N/A')).toBeOnTheScreen();
  });
});
