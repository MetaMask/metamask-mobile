import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import TraderSearchMessage from './TraderSearchMessage';

const TITLE = 'No traders found';
const DESCRIPTION = 'Try a different name or handle.';
const RETRY_LABEL = 'Try again';
const TEST_ID = 'trader-search-message';
const RETRY_TEST_ID = 'trader-search-message-retry';

describe('TraderSearchMessage', () => {
  it('renders the title and description', () => {
    renderWithProvider(
      <TraderSearchMessage title={TITLE} description={DESCRIPTION} />,
    );

    expect(screen.getByText(TITLE)).toBeOnTheScreen();
    expect(screen.getByText(DESCRIPTION)).toBeOnTheScreen();
  });

  it('marks the title as an alert when isAlert is set', () => {
    renderWithProvider(
      <TraderSearchMessage title={TITLE} description={DESCRIPTION} isAlert />,
    );

    expect(screen.getByText(TITLE).props.accessibilityRole).toBe('alert');
  });

  it('does not mark the title as an alert by default', () => {
    renderWithProvider(
      <TraderSearchMessage title={TITLE} description={DESCRIPTION} />,
    );

    expect(screen.getByText(TITLE).props.accessibilityRole).toBeUndefined();
  });

  it('applies the testID to the container', () => {
    renderWithProvider(
      <TraderSearchMessage
        title={TITLE}
        description={DESCRIPTION}
        testID={TEST_ID}
      />,
    );

    expect(screen.getByTestId(TEST_ID)).toBeOnTheScreen();
  });

  it('does not render a retry button when onRetry is missing', () => {
    renderWithProvider(
      <TraderSearchMessage
        title={TITLE}
        description={DESCRIPTION}
        retryLabel={RETRY_LABEL}
        retryTestID={RETRY_TEST_ID}
      />,
    );

    expect(screen.queryByText(RETRY_LABEL)).toBeNull();
    expect(screen.queryByTestId(RETRY_TEST_ID)).toBeNull();
  });

  it('does not render a retry button when retryLabel is missing', () => {
    renderWithProvider(
      <TraderSearchMessage
        title={TITLE}
        description={DESCRIPTION}
        onRetry={jest.fn()}
        retryTestID={RETRY_TEST_ID}
      />,
    );

    expect(screen.queryByTestId(RETRY_TEST_ID)).toBeNull();
  });

  it('renders the retry button and calls onRetry when pressed', () => {
    const onRetry = jest.fn();
    renderWithProvider(
      <TraderSearchMessage
        title={TITLE}
        description={DESCRIPTION}
        retryLabel={RETRY_LABEL}
        onRetry={onRetry}
        retryTestID={RETRY_TEST_ID}
      />,
    );

    expect(screen.getByText(RETRY_LABEL)).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(RETRY_TEST_ID));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
