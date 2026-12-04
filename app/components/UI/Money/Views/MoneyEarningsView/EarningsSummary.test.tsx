import React from 'react';
import { Skeleton } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import EarningsSummary from './EarningsSummary';

describe('EarningsSummary', () => {
  it('disables loading skeleton animations when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderWithProvider(
      <EarningsSummary isLoading animationsEnabled={false} />,
    );

    expect(getAllByType(Skeleton).map(({ props }) => props.autoPlay)).toEqual(
      Array(10).fill(false),
    );
  });
});
