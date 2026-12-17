import React from 'react';
import { Text } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { InlineInfo } from './InlineInfo';

describe('InlineInfo', () => {
  it('renders the trigger text', () => {
    render(
      <InlineInfo content={<Text>Sheet content</Text>}>network fee</InlineInfo>,
    );

    expect(screen.getByText('network fee')).toBeOnTheScreen();
  });

  it('shows the title in the sheet header when provided', () => {
    render(
      <InlineInfo title="Fee explained" content={<Text>Details</Text>}>
        network fee
      </InlineInfo>,
    );

    fireEvent.press(screen.getByRole('button', { name: 'network fee' }));

    expect(screen.getByText('Fee explained')).toBeOnTheScreen();
  });

  it('renders without a title', () => {
    render(<InlineInfo content={<Text>Details</Text>}>network fee</InlineInfo>);

    fireEvent.press(screen.getByRole('button', { name: 'network fee' }));

    expect(screen.getByText('Details')).toBeOnTheScreen();
  });

  it('shows the CTA button when ctaLabel is provided', () => {
    render(
      <InlineInfo content={<Text>Details</Text>} ctaLabel="Got it">
        network fee
      </InlineInfo>,
    );

    fireEvent.press(screen.getByRole('button', { name: 'network fee' }));

    expect(screen.getByText('Got it')).toBeOnTheScreen();
  });

  it('does not show the CTA button when ctaLabel is omitted', () => {
    render(<InlineInfo content={<Text>Details</Text>}>network fee</InlineInfo>);

    fireEvent.press(screen.getByRole('button', { name: 'network fee' }));

    expect(screen.queryByText('Got it')).toBeNull();
  });
});
