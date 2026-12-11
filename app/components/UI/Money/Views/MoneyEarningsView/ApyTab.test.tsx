import React from 'react';
import { Skeleton } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { useHistoricalVaultApys } from '../../hooks/useHistoricalVaultApys';
import ApyTab from './ApyTab';

jest.mock('../../hooks/useHistoricalVaultApys', () => ({
  useHistoricalVaultApys: jest.fn(),
}));

jest.mock('../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: () => ({
    trackComponentViewed: jest.fn(),
    trackSurfaceClicked: jest.fn(),
    trackButtonClicked: jest.fn(),
  }),
}));

describe('ApyTab', () => {
  beforeEach(() => {
    jest.mocked(useHistoricalVaultApys).mockReturnValue({
      data: undefined,
      isError: false,
      isLoading: true,
      refetch: jest.fn(),
    } as unknown as ReturnType<typeof useHistoricalVaultApys>);
  });

  it('disables every loading skeleton animation when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderWithProvider(
      <ApyTab animationsEnabled={false} />,
    );

    expect(getAllByType(Skeleton).map(({ props }) => props.autoPlay)).toEqual(
      Array(14).fill(false),
    );
  });
});
