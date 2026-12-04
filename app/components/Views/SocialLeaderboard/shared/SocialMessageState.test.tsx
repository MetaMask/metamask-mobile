import React from 'react';
import { screen } from '@testing-library/react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import SocialMessageState from './SocialMessageState';

// The visible title, description and retry behaviour are covered by the
// screens that use this component. These cases are the ones they do not reach.
const TITLE = 'No traders found';
const DESCRIPTION = 'Try a different name or handle.';
const RETRY_TEST_ID = 'social-message-state-retry';

describe('SocialMessageState', () => {
  it('marks the title as an alert when isAlert is set', () => {
    renderWithProvider(
      <SocialMessageState title={TITLE} description={DESCRIPTION} isAlert />,
    );

    expect(screen.getByText(TITLE).props.accessibilityRole).toBe('alert');
  });

  it('does not mark the title as an alert by default', () => {
    renderWithProvider(
      <SocialMessageState title={TITLE} description={DESCRIPTION} />,
    );

    expect(screen.getByText(TITLE).props.accessibilityRole).toBeUndefined();
  });

  it('does not render a retry button when retryLabel is missing', () => {
    renderWithProvider(
      <SocialMessageState
        title={TITLE}
        description={DESCRIPTION}
        onRetry={jest.fn()}
        retryTestID={RETRY_TEST_ID}
      />,
    );

    expect(screen.queryByTestId(RETRY_TEST_ID)).toBeNull();
  });
});
