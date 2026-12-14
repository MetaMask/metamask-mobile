import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import {
  PERPS_EVENT_PROPERTY,
  type Position,
} from '@metamask/perps-controller';
import { analytics } from '../../../../util/analytics/analytics';
import { selectPerpsCrossMarginEnabledFlag } from '../selectors/featureFlags';
import { usePerpsCrossPositionTrait } from './usePerpsCrossPositionTrait';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('../../../../util/analytics/analytics', () => ({
  analytics: { identify: jest.fn() },
}));

const mockUseSelector = jest.mocked(useSelector);
const mockIdentify = jest.mocked(analytics.identify);

const givenCrossMarginFlag = (enabled: boolean): void => {
  mockUseSelector.mockImplementation((selector: unknown) =>
    selector === selectPerpsCrossMarginEnabledFlag ? enabled : undefined,
  );
};

const createPosition = (type: 'cross' | 'isolated'): Position =>
  ({ symbol: 'BTC', leverage: { type, value: 10 } }) as Position;

interface Props {
  positions: Position[];
  isLoaded: boolean;
}

const renderTrait = (initialProps: Props) =>
  renderHook((props: Props) => usePerpsCrossPositionTrait(props), {
    initialProps,
  });

describe('usePerpsCrossPositionTrait', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    givenCrossMarginFlag(true);
  });

  it('waits until the positions are loaded', () => {
    // Arrange & Act
    renderTrait({ positions: [], isLoaded: false });

    // Assert
    expect(mockIdentify).not.toHaveBeenCalled();
  });

  it('does not identify users without cross margin', () => {
    // Arrange
    givenCrossMarginFlag(false);

    // Act
    renderTrait({ positions: [createPosition('cross')], isLoaded: true });

    // Assert
    expect(mockIdentify).not.toHaveBeenCalled();
  });

  it('identifies whether the account holds a cross position', () => {
    // Arrange & Act
    renderTrait({
      positions: [createPosition('isolated'), createPosition('cross')],
      isLoaded: true,
    });

    // Assert
    expect(mockIdentify).toHaveBeenCalledWith({
      [PERPS_EVENT_PROPERTY.HAS_CROSS_POSITION]: true,
    });
  });

  it('identifies again only when the answer changes', () => {
    // Arrange
    const { rerender } = renderTrait({
      positions: [createPosition('isolated')],
      isLoaded: true,
    });

    // Act
    rerender({ positions: [createPosition('isolated')], isLoaded: true });
    rerender({ positions: [createPosition('cross')], isLoaded: true });

    // Assert
    expect(mockIdentify).toHaveBeenCalledTimes(2);
    expect(mockIdentify).toHaveBeenNthCalledWith(1, {
      [PERPS_EVENT_PROPERTY.HAS_CROSS_POSITION]: false,
    });
    expect(mockIdentify).toHaveBeenNthCalledWith(2, {
      [PERPS_EVENT_PROPERTY.HAS_CROSS_POSITION]: true,
    });
  });
});
