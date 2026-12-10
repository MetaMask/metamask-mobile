import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { withSpring } from 'react-native-reanimated';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import FeedAudienceToggle from './FeedAudienceToggle';
import { getFeedAudienceOptionTestId } from '../FeedView.testIds';
import type { FeedAudience } from '../../../../UI/SocialFeed/types';

const mockPlaySelection = jest.fn().mockResolvedValue(undefined);

jest.mock('react-native-reanimated', () => {
  const Reanimated = jest.requireActual('react-native-reanimated/mock');
  return {
    ...Reanimated,
    withSpring: jest.fn((value: number) => value),
  };
});

jest.mock('../../../../../util/haptics', () => ({
  playSelection: () => mockPlaySelection(),
}));

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

describe('FeedAudienceToggle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders both Following and All options', () => {
    renderWithProvider(<FeedAudienceToggle value="all" onChange={jest.fn()} />);

    expect(
      screen.getByTestId(getFeedAudienceOptionTestId('following')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(getFeedAudienceOptionTestId('all')),
    ).toBeOnTheScreen();
  });

  it('renders Following first even when All is selected', () => {
    renderWithProvider(<FeedAudienceToggle value="all" onChange={jest.fn()} />);

    expect(
      screen.getAllByRole('button').map((option) => option.props.testID),
    ).toEqual([
      getFeedAudienceOptionTestId('following'),
      getFeedAudienceOptionTestId('all'),
    ]);
  });

  it('calls onChange and plays a selection haptic when a different option is pressed', () => {
    const onChange = jest.fn();
    renderWithProvider(<FeedAudienceToggle value="all" onChange={onChange} />);

    fireEvent.press(
      screen.getByTestId(getFeedAudienceOptionTestId('following')),
    );

    expect(onChange).toHaveBeenCalledWith('following');
    expect(mockPlaySelection).toHaveBeenCalledTimes(1);
  });

  it('does not call onChange or play a haptic when the active option is pressed', () => {
    const onChange = jest.fn();
    renderWithProvider(<FeedAudienceToggle value="all" onChange={onChange} />);

    fireEvent.press(screen.getByTestId(getFeedAudienceOptionTestId('all')));

    expect(onChange).not.toHaveBeenCalled();
    expect(mockPlaySelection).not.toHaveBeenCalled();
  });

  it('marks the pressed option selected before the parent value prop updates', () => {
    const onChange = jest.fn();
    renderWithProvider(<FeedAudienceToggle value="all" onChange={onChange} />);

    fireEvent.press(
      screen.getByTestId(getFeedAudienceOptionTestId('following')),
    );

    expect(onChange).toHaveBeenCalledWith('following');
    expect(
      screen.getByTestId(getFeedAudienceOptionTestId('following')).props
        .accessibilityState?.selected,
    ).toBe(true);
    expect(
      screen.getByTestId(getFeedAudienceOptionTestId('all')).props
        .accessibilityState?.selected,
    ).toBe(false);
  });

  it('keeps Following and All segments from shrinking in a tight row', () => {
    renderWithProvider(
      <FeedAudienceToggle value="following" onChange={jest.fn()} />,
    );

    expect(
      screen.getByTestId(getFeedAudienceOptionTestId('following')).props.style,
    ).toEqual(expect.objectContaining({ flexShrink: 0 }));
    expect(
      screen.getByTestId(getFeedAudienceOptionTestId('all')).props.style,
    ).toEqual(expect.objectContaining({ flexShrink: 0 }));
  });

  describe('once both segments have been laid out', () => {
    const LAYOUT = {
      nativeEvent: { layout: { x: 0, y: 0, width: 96, height: 32 } },
    };

    // Mirrors the parent: the value prop follows whatever the user selected.
    const ControlledToggle = ({
      initial,
      onChange,
    }: {
      initial: FeedAudience;
      onChange: (next: FeedAudience) => void;
    }) => {
      const [value, setValue] = React.useState<FeedAudience>(initial);
      return (
        <FeedAudienceToggle
          value={value}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
        />
      );
    };

    const measureSegments = () => {
      fireEvent(
        screen.getByTestId(getFeedAudienceOptionTestId('following')),
        'layout',
        LAYOUT,
      );
      fireEvent(
        screen.getByTestId(getFeedAudienceOptionTestId('all')),
        'layout',
        LAYOUT,
      );
    };

    it('slides the pill back to Following when that segment is pressed', () => {
      const onChange = jest.fn();
      renderWithProvider(
        <ControlledToggle initial="all" onChange={onChange} />,
      );
      measureSegments();

      fireEvent.press(
        screen.getByTestId(getFeedAudienceOptionTestId('following')),
      );

      expect(withSpring).toHaveBeenLastCalledWith(
        0,
        expect.objectContaining({ duration: 150 }),
      );
      expect(onChange).toHaveBeenCalledWith('following');
    });

    it('slides the pill to All when that segment is pressed', () => {
      const onChange = jest.fn();
      renderWithProvider(
        <ControlledToggle initial="following" onChange={onChange} />,
      );
      measureSegments();

      fireEvent.press(screen.getByTestId(getFeedAudienceOptionTestId('all')));

      expect(withSpring).toHaveBeenLastCalledWith(
        1,
        expect.objectContaining({ duration: 150 }),
      );
      expect(onChange).toHaveBeenCalledWith('all');
    });

    it('animates the pill when the value prop changes from outside', () => {
      const { rerender } = renderWithProvider(
        <FeedAudienceToggle value="all" onChange={jest.fn()} />,
      );
      measureSegments();
      // The first measurement snaps the pill without animating.
      expect(withSpring).not.toHaveBeenCalled();

      rerender(<FeedAudienceToggle value="following" onChange={jest.fn()} />);
      expect(withSpring).toHaveBeenLastCalledWith(0, expect.any(Object));

      rerender(<FeedAudienceToggle value="all" onChange={jest.fn()} />);
      expect(withSpring).toHaveBeenLastCalledWith(1, expect.any(Object));
    });
  });
});
