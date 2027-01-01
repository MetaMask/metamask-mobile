import React from 'react';
import { act, render, renderHook, screen } from '@testing-library/react-native';
import type { Position } from '@metamask/perps-controller';
import Routes from '../../../../constants/navigation/Routes';
import {
  SOCIAL_FEED_COPY_TRADE_GEO_BLOCK_TEST_ID,
  useOpenPerpsOrder,
} from './useOpenPerpsOrder';

const mockNavigate = jest.fn();
const mockGate = jest.fn(async (run: () => Promise<void>) => run());
const mockSelectPerpsEligibility = jest.fn(() => true);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: () => unknown) => selector(),
  useStore: () => ({ getState: () => undefined }),
}));

jest.mock('../../../../selectors/accountsController', () => ({
  selectSelectedInternalAccountAddress: () => '0xViewer',
}));

jest.mock('../../Compliance', () => ({
  useComplianceGate: () => ({ gate: mockGate }),
}));

jest.mock('../../Perps/selectors/perpsController', () => ({
  selectPerpsEligibility: () => mockSelectPerpsEligibility(),
}));

jest.mock('../../Perps/components/PerpsBottomSheetTooltip', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ testID }: { testID?: string }) => <View testID={testID} />,
  };
});

const mockSelectPerpsEnabledFlag = jest.fn(() => true);
jest.mock('../../Perps/selectors/featureFlags', () => ({
  ...jest.requireActual('../../Perps/selectors/featureFlags'),
  selectPerpsEnabledFlag: () => mockSelectPerpsEnabledFlag(),
}));

const position = { symbol: 'ETH', size: '1' } as Position;

describe('useOpenPerpsOrder', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectPerpsEligibility.mockReturnValue(true);
    mockSelectPerpsEnabledFlag.mockReturnValue(true);
  });

  it('opens the order redirect in the Perps modal stack', () => {
    const { result } = renderHook(() =>
      useOpenPerpsOrder({ source: 'social_trending' }),
    );

    act(() => {
      result.current.openPerpsOrder({ direction: 'long', asset: 'ETH' });
    });

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
      screen: Routes.PERPS.ORDER_REDIRECT,
      params: {
        direction: 'long',
        asset: 'ETH',
        leverage: undefined,
        source: 'social_trending',
        stayOnCurrentScreen: true,
      },
    });
  });

  it('opens another Perps modal screen through the compliance gate', () => {
    const { result } = renderHook(() => useOpenPerpsOrder());

    act(() => {
      result.current.openPerpsModal(Routes.PERPS.CLOSE_POSITION, {
        position,
        source: 'trader_feed',
      });
    });

    expect(mockGate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
      screen: Routes.PERPS.CLOSE_POSITION,
      params: { position, source: 'trader_feed' },
    });
  });

  it('runs the navigation through the caller', () => {
    const runNavigation = jest.fn();
    const { result } = renderHook(() => useOpenPerpsOrder({ runNavigation }));

    act(() => {
      result.current.openPerpsModal(Routes.PERPS.SELECT_MODIFY_ACTION, {
        position,
      });
    });

    expect(mockNavigate).not.toHaveBeenCalled();
    runNavigation.mock.calls[0][0]();
    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
      screen: Routes.PERPS.SELECT_MODIFY_ACTION,
      params: { position },
    });
  });

  it('shows the geo block instead of navigating in an ineligible region', () => {
    mockSelectPerpsEligibility.mockReturnValue(false);
    const { result } = renderHook(() => useOpenPerpsOrder());

    act(() => {
      result.current.openPerpsModal(Routes.PERPS.SELECT_MODIFY_ACTION, {
        position,
      });
    });
    render(<>{result.current.geoBlockSheet}</>);

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(SOCIAL_FEED_COPY_TRADE_GEO_BLOCK_TEST_ID),
    ).toBeOnTheScreen();
  });

  it('does nothing when Perps is disabled', () => {
    mockSelectPerpsEnabledFlag.mockReturnValue(false);
    const { result } = renderHook(() => useOpenPerpsOrder());

    act(() => {
      result.current.openPerpsOrder({ direction: 'long', asset: 'ETH' });
    });

    expect(mockGate).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('does not navigate when Perps is disabled during the compliance check', async () => {
    mockGate.mockImplementationOnce(async (run) => {
      mockSelectPerpsEnabledFlag.mockReturnValue(false);
      return run();
    });
    const { result } = renderHook(() => useOpenPerpsOrder());

    await act(async () => {
      result.current.openPerpsOrder({ direction: 'long', asset: 'ETH' });
    });

    expect(mockGate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('does not navigate when Perps is disabled before the caller runs the navigation', () => {
    const runNavigation = jest.fn();
    const { result } = renderHook(() => useOpenPerpsOrder({ runNavigation }));

    act(() => {
      result.current.openPerpsOrder({ direction: 'long', asset: 'ETH' });
    });
    mockSelectPerpsEnabledFlag.mockReturnValue(false);
    runNavigation.mock.calls[0][0]();

    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
