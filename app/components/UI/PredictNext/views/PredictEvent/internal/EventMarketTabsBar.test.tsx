import React from 'react';
import { processColor } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { lightTheme } from '@metamask/design-tokens';
import { EventMarketListTestIds } from './EventMarketList.testIds';
import { EventMarketTabsBar } from './EventMarketTabsBar';

const tabs = [
  { key: 'game_lines', label: 'Game lines', content: null, testID: 'lines' },
  {
    key: 'player_props',
    label: 'Player props',
    content: null,
    testID: 'props',
  },
];

describe('EventMarketTabsBar', () => {
  it('fades both edges into the screen background without catching presses', () => {
    render(
      <EventMarketTabsBar tabs={tabs} activeIndex={0} onTabPress={jest.fn()} />,
    );

    const HIDDEN = { includeHiddenElements: true };
    const background = lightTheme.colors.background.default;
    const start = screen.getByTestId(
      EventMarketListTestIds.tabsFade('start'),
      HIDDEN,
    );
    const end = screen.getByTestId(
      EventMarketListTestIds.tabsFade('end'),
      HIDDEN,
    );
    expect(start.props.colors[0]).toBe(processColor(background));
    expect(end.props.colors[1]).toBe(processColor(background));
    expect(start).toHaveProp('pointerEvents', 'none');
    expect(end).toHaveProp('pointerEvents', 'none');
  });

  it('reports the pressed tab', () => {
    const onTabPress = jest.fn();
    render(
      <EventMarketTabsBar
        tabs={tabs}
        activeIndex={0}
        onTabPress={onTabPress}
      />,
    );

    fireEvent.press(screen.getByTestId('props'));

    expect(onTabPress).toHaveBeenCalledWith(1);
  });
});
