import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
} from 'react-native-reanimated';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import SheetSlidePanels from './SheetSlidePanels';

jest.mock('../../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));

const root = <Text>root</Text>;
const detail = <Text>detail</Text>;

const animationsOf = (text: string) => {
  let node = screen.getByText(text).parent;
  while (node && !('entering' in node.props)) {
    node = node.parent;
  }
  return node?.props;
};

describe('SheetSlidePanels', () => {
  beforeEach(() => {
    jest.mocked(getHardwareTier).mockReturnValue('HIGH');
  });

  it('slides the root through the left edge and the detail through the right', () => {
    render(<SheetSlidePanels root={root} />);

    expect(animationsOf('root')?.entering).toBeInstanceOf(SlideInLeft);
    expect(animationsOf('root')?.exiting).toBeInstanceOf(SlideOutLeft);

    screen.rerender(<SheetSlidePanels root={root} detail={detail} />);

    expect(animationsOf('detail')?.entering).toBeInstanceOf(SlideInRight);
    expect(animationsOf('detail')?.exiting).toBeInstanceOf(SlideOutRight);
  });

  it('swaps the panels without a slide on low-end devices', () => {
    jest.mocked(getHardwareTier).mockReturnValue('LOW');

    render(<SheetSlidePanels root={root} detail={detail} />);

    expect(screen.getByText('detail')).toBeOnTheScreen();
    expect(animationsOf('detail')?.entering).toBeUndefined();
    expect(animationsOf('detail')?.exiting).toBeUndefined();
  });

  it('keeps the detail at least as tall as the root', () => {
    render(<SheetSlidePanels root={root} />);
    fireEvent(screen.getByText('root'), 'layout', {
      nativeEvent: { layout: { height: 210 } },
    });

    screen.rerender(<SheetSlidePanels root={root} detail={detail} />);

    const container = screen.toJSON();
    expect(container).not.toBeInstanceOf(Array);
    expect(
      StyleSheet.flatten(
        (container as { props: { style?: object } }).props.style,
      ),
    ).toMatchObject({ minHeight: 210 });
  });
});
