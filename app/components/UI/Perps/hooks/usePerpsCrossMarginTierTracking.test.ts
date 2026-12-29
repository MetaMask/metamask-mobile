import { renderHook } from '@testing-library/react-native';
import { PERPS_EVENT_PROPERTY } from '@metamask/perps-controller';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { usePerpsCrossMarginTierTracking } from './usePerpsCrossMarginTierTracking';
import type { CrossMarginRatioAlert } from '../utils/crossMarginSummary';

const mockTrack = jest.fn();
jest.mock('./usePerpsEventTracking', () => ({
  usePerpsEventTracking: () => ({ track: mockTrack }),
}));

interface Props {
  tier: CrossMarginRatioAlert | undefined;
  ratio: number;
}

const renderTracking = (initialProps: Props) =>
  renderHook(
    ({ tier, ratio }: Props) =>
      usePerpsCrossMarginTierTracking({
        interactionType: 'margin_ratio_alert_shown',
        tier,
        properties: { [PERPS_EVENT_PROPERTY.RATIO]: ratio },
      }),
    { initialProps },
  );

describe('usePerpsCrossMarginTierTracking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('tracks the surface once when it enters a tier', () => {
    // Arrange & Act
    renderTracking({ tier: 'warning', ratio: 0.6 });

    // Assert
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]: 'margin_ratio_alert_shown',
        [PERPS_EVENT_PROPERTY.RATIO]: 0.6,
      },
    );
  });

  it('does not repeat the event while the ratio moves within the tier', () => {
    // Arrange
    const { rerender } = renderTracking({ tier: 'warning', ratio: 0.6 });

    // Act
    rerender({ tier: 'warning', ratio: 0.65 });

    // Assert
    expect(mockTrack).toHaveBeenCalledTimes(1);
  });

  it('tracks again when the tier changes', () => {
    // Arrange
    const { rerender } = renderTracking({ tier: 'warning', ratio: 0.6 });

    // Act
    rerender({ tier: 'danger', ratio: 0.9 });

    // Assert
    expect(mockTrack).toHaveBeenCalledTimes(2);
    expect(mockTrack).toHaveBeenLastCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      expect.objectContaining({ [PERPS_EVENT_PROPERTY.RATIO]: 0.9 }),
    );
  });

  it('tracks nothing while no tier is shown, and again after it reappears', () => {
    // Arrange
    const { rerender } = renderTracking({ tier: undefined, ratio: 0.1 });
    expect(mockTrack).not.toHaveBeenCalled();

    // Act
    rerender({ tier: 'warning', ratio: 0.6 });
    rerender({ tier: undefined, ratio: 0.2 });
    rerender({ tier: 'warning', ratio: 0.6 });

    // Assert
    expect(mockTrack).toHaveBeenCalledTimes(2);
  });
});
