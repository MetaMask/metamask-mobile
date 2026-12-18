import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { CardLoadError } from '#app/features/Collectibles/components/cards/CardLoadError';

describe('CardLoadError', () => {
  it('renders the error copy, retry button, and testID', () => {
    render(
      <CardLoadError
        onRetry={jest.fn()}
        isDisabled={false}
        testID="card-load-error"
      />,
    );

    expect(screen.getByTestId('card-load-error')).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.revealed_card.load_error')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.revealed_card.card_safe')),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.retry'),
      }),
    ).toBeOnTheScreen();
  });

  it('calls onRetry when the retry button is pressed', () => {
    const onRetry = jest.fn();
    render(<CardLoadError onRetry={onRetry} isDisabled={false} />);

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.revealed_card.retry'),
      }),
    );

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('disables the retry button when isDisabled is true', () => {
    const onRetry = jest.fn();
    render(<CardLoadError onRetry={onRetry} isDisabled />);

    const retryButton = screen.getByRole('button', {
      name: strings('collectibles.revealed_card.retry'),
    });

    expect(retryButton).toBeDisabled();

    fireEvent.press(retryButton);

    expect(onRetry).not.toHaveBeenCalled();
  });
});
