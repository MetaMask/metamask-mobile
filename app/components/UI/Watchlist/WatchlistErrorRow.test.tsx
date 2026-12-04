import React from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import WatchlistErrorRow from './WatchlistErrorRow';

describe('WatchlistErrorRow', () => {
  beforeEach(() => {
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('announces the async error and hides unavailable retry action', async () => {
    render(<WatchlistErrorRow />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to load watchlist items',
    );
    expect(screen.queryByText('Try again')).not.toBeOnTheScreen();
    await waitFor(() =>
      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
        'Unable to load watchlist items',
      ),
    );
  });

  it('renders retry when refresh is available', () => {
    render(<WatchlistErrorRow onRetry={jest.fn()} />);

    expect(screen.getByText('Try again')).toBeOnTheScreen();
  });

  it('calls retry when pressed', () => {
    const onRetry = jest.fn();
    render(<WatchlistErrorRow onRetry={onRetry} />);

    fireEvent.press(screen.getByText('Try again'));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('applies className and the deprecated twClassName', () => {
    render(
      <WatchlistErrorRow
        testID="error-row"
        twClassName="mt-2"
        className="mb-3"
      />,
    );

    expect(
      StyleSheet.flatten(screen.getByTestId('error-row').props.style),
    ).toEqual(expect.objectContaining({ marginTop: 8, marginBottom: 12 }));
  });
});
