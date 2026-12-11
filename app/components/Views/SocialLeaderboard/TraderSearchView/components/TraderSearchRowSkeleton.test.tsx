import React from 'react';
import { screen } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import TraderSearchRowSkeleton from './TraderSearchRowSkeleton';

jest.mock('react-native-skeleton-placeholder', () => {
  const { View: MockView } = jest.requireActual('react-native');
  const MockSkeletonPlaceholder = ({
    children,
  }: {
    children?: React.ReactNode;
  }): React.ReactElement => (
    <MockView testID="trader-search-row-skeleton">{children}</MockView>
  );
  return MockSkeletonPlaceholder;
});

describe('TraderSearchRowSkeleton', () => {
  it('renders the loading placeholder for a result row', () => {
    renderWithProvider(<TraderSearchRowSkeleton />);

    expect(screen.getByTestId('trader-search-row-skeleton')).toBeOnTheScreen();
  });
});
