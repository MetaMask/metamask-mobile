import React from 'react';
import { Skeleton } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import EarningsChart from './EarningsChart';

describe('EarningsChart', () => {
  it('disables the loading skeleton animation when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderWithProvider(
      <EarningsChart
        historicalEarningsResponse={undefined}
        isLoading
        isError={false}
        isEmpty={false}
        onRetry={jest.fn()}
        selectedRange="30D"
        onRangeChange={jest.fn()}
        onActiveIndexChange={jest.fn()}
        isScreenTransitionComplete
        animationsEnabled={false}
      />,
    );

    expect(getAllByType(Skeleton).map(({ props }) => props.autoPlay)).toEqual([
      false,
    ]);
  });
});
