import React from 'react';
import { Text } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { StatsRow } from '#app/components/UI/Collectibles/components/StatsRow';

describe('StatsRow', () => {
  it('renders each stat label and value', () => {
    render(
      <StatsRow
        stats={[
          { label: 'Floor', value: '$12' },
          { label: 'Cards', value: '40' },
        ]}
      />,
    );

    expect(screen.getByText('Floor')).toBeOnTheScreen();
    expect(screen.getByText('$12')).toBeOnTheScreen();
    expect(screen.getByText('Cards')).toBeOnTheScreen();
    expect(screen.getByText('40')).toBeOnTheScreen();
  });

  it('renders a dash for missing values', () => {
    render(
      <StatsRow
        stats={[
          { label: 'Floor' },
          { label: 'Cards', value: null },
          { label: 'Odds', value: '' },
        ]}
      />,
    );

    expect(screen.getAllByText('-')).toHaveLength(3);
  });

  it('opens the info sheet from the label when info is provided', () => {
    render(
      <StatsRow
        stats={[
          { label: 'Odds', value: '1%', info: <Text>Odds explained</Text> },
        ]}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Odds' }));

    expect(screen.getByText('Odds explained')).toBeOnTheScreen();
  });
});
