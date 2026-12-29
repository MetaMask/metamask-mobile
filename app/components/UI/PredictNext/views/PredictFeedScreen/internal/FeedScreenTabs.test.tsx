import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { PredictFeedScreenTestIds } from '../PredictFeedScreen.testIds';
import { FeedScreenTabs } from './FeedScreenTabs';

const tabs = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live' },
];

describe('FeedScreenTabs', () => {
  it.each([0, 1])('hides the bar when the tab count is %i', (count) => {
    render(
      <FeedScreenTabs
        tabs={tabs.slice(0, count)}
        selectedTabId="all"
        onTabSelect={jest.fn()}
      />,
    );

    expect(
      screen.queryByTestId(PredictFeedScreenTestIds.TABS),
    ).not.toBeOnTheScreen();
  });

  it('shows both choices when there are two tabs', () => {
    render(
      <FeedScreenTabs
        tabs={tabs}
        selectedTabId="all"
        onTabSelect={jest.fn()}
      />,
    );

    expect(
      screen.getByTestId(PredictFeedScreenTestIds.tab('all')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictFeedScreenTestIds.tab('live')),
    ).toBeOnTheScreen();
  });
});
