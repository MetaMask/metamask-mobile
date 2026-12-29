import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { useIsFocused } from '@react-navigation/native';
import { ExploreActiveTabProvider } from '../../../../../Views/TrendingView/ExploreActiveTabContext';
import type { ExploreTabName } from '../../../../../Views/TrendingView/search/analytics';
import cryptoUpDownLiveFeed from '../../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { parsePredictFeed } from '../../../contracts/v1/marketData';
import { useEventsWithLiveData } from '../../../hooks/useEventsWithLiveData';
import { NextTrendingCarousel } from './NextTrendingCarousel';
import { useTrendingLiveDataAllowed } from './useTrendingLiveDataAllowed';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: jest.fn(),
}));
jest.mock('../../../hooks/useEventsWithLiveData', () => ({
  useEventsWithLiveData: jest.fn(),
}));
jest.mock('./useTrendingLiveDataAllowed', () => ({
  useTrendingLiveDataAllowed: jest.fn(),
}));
jest.mock('../../../../../Views/TrendingView/search/analytics', () => ({
  trackExploreInteracted: jest.fn(),
}));
jest.mock('../../../views/PredictOrderFlow', () => ({
  PredictOrderFlowProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));
jest.mock(
  '../../../../../Views/TrendingView/components/SectionHeader',
  () => () => null,
);
jest.mock('../../../../Predict/trending/PredictionsSkeleton', () => () => null);
jest.mock(
  '../../../../../Views/TrendingView/components/HorizontalCarousel',
  () => {
    const { Fragment } = jest.requireActual('react');
    return ({
      data,
      renderItem,
    }: {
      data: { id: string }[];
      renderItem: (info: {
        item: { id: string };
        index: number;
      }) => React.ReactNode;
    }) =>
      data.map((item, index) => (
        <Fragment key={item.id}>{renderItem({ item, index })}</Fragment>
      ));
  },
);
// A probe for the card: what an Up/Down card reads to hold its index watch
// and its Feed reads.
jest.mock('./NextTrendingEventCard', () => {
  const { Text } = jest.requireActual('react-native');
  const { useLiveWindowVisible } = jest.requireActual(
    '../../../events/window/liveWindowVisibility',
  );
  return {
    NextTrendingEventCard: ({ testID }: { testID: string }) => (
      <Text testID={testID}>{useLiveWindowVisible() ? 'shown' : 'hidden'}</Text>
    ),
  };
});

const [WINDOW_EVENT] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const CARD_ID = `predict-crypto-${WINDOW_EVENT.id}`;

const carousel = (activeTab: ExploreTabName) => (
  <ExploreActiveTabProvider activeTab={activeTab}>
    <NextTrendingCarousel
      events={[WINDOW_EVENT]}
      isLoading={false}
      tabName="Crypto"
      sectionName="predictions_crypto"
      title="Crypto"
      testIdPrefix="predict-crypto"
      idPrefix="predict-crypto"
      onViewAll={jest.fn()}
      isEnabled
    />
  </ExploreActiveTabProvider>
);

describe('NextTrendingCarousel', () => {
  beforeEach(() => {
    jest.mocked(useIsFocused).mockReturnValue(true);
    jest.mocked(useTrendingLiveDataAllowed).mockReturnValue(true);
    jest
      .mocked(useEventsWithLiveData)
      .mockImplementation((_venueId, events) => events);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('shows its cards and watches their live odds while its tab is active', () => {
    render(carousel('Crypto'));

    expect(screen.getByTestId(CARD_ID)).toHaveTextContent('shown');
    expect(useEventsWithLiveData).toHaveBeenLastCalledWith(
      WINDOW_EVENT.venueId,
      [WINDOW_EVENT],
      { isVisible: true, marketScope: 'card' },
    );
  });

  it('hides its cards from live work when another Explore tab becomes active, without unmounting them', () => {
    const { rerender } = render(carousel('Crypto'));
    const card = screen.getByTestId(CARD_ID);

    rerender(carousel('Sports'));

    expect(screen.getByTestId(CARD_ID)).toBe(card);
    expect(card).toHaveTextContent('hidden');
    expect(useEventsWithLiveData).toHaveBeenLastCalledWith(
      WINDOW_EVENT.venueId,
      [WINDOW_EVENT],
      { isVisible: false, marketScope: 'card' },
    );
  });

  it('shows its cards again when its tab is active again', () => {
    const { rerender } = render(carousel('Crypto'));
    rerender(carousel('Sports'));

    rerender(carousel('Crypto'));

    expect(screen.getByTestId(CARD_ID)).toHaveTextContent('shown');
  });

  it('hides its cards from live work while the Explore route is blurred', () => {
    jest.mocked(useIsFocused).mockReturnValue(false);

    render(carousel('Crypto'));

    expect(screen.getByTestId(CARD_ID)).toHaveTextContent('hidden');
  });

  it('keeps its cards shown but watches no live odds where the device does not allow live data', () => {
    jest.mocked(useTrendingLiveDataAllowed).mockReturnValue(false);

    render(carousel('Crypto'));

    // The cards apply their own device gate (`useLiveWindowAllowed`).
    expect(screen.getByTestId(CARD_ID)).toHaveTextContent('shown');
    expect(useEventsWithLiveData).toHaveBeenLastCalledWith(
      WINDOW_EVENT.venueId,
      [WINDOW_EVENT],
      { isVisible: false, marketScope: 'card' },
    );
  });
});
