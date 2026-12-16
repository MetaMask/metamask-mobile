import type { GestureResponderEvent } from 'react-native';
import type { EarningsPoint } from './earningsHistory';
import type { MoneyVaultApysChartPoint } from './MoneyVaultApysChart.types';

interface CreateEarningsPointOptions extends Partial<EarningsPoint> {
  available?: boolean;
}

export const createEarningsPoint = ({
  available = true,
  ...overrides
}: CreateEarningsPointOptions = {}): EarningsPoint => ({
  start: '2026-11-09T00:00:00.000Z',
  periodEndExclusive: '2026-11-10T00:00:00.000Z',
  timestamp: '2026-11-09T00:00:00.000Z',
  amountUsd: 1,
  granularity: 'day',
  periodStatus: 'complete',
  availability: {
    earnings: available ? 'available' : 'unavailable',
    usd_pricing: available ? 'available' : 'unavailable',
  },
  unavailableReasons: available ? [] : ['before_user_earnings_inception'],
  ...overrides,
});

export const createMoneyVaultApyChartPoints =
  (): MoneyVaultApysChartPoint[] => [
    { timestamp: '2026-11-01T00:00:00.000Z', apyPercent: 5 },
    { timestamp: '2026-11-02T00:00:00.000Z', apyPercent: 6 },
    { timestamp: '2026-11-03T00:00:00.000Z', apyPercent: 7 },
  ];

export const createChartGestureEvent = (
  locationX: number,
): GestureResponderEvent =>
  ({
    nativeEvent: {
      locationX,
      locationY: 0,
      pageX: locationX,
      pageY: 0,
    },
    touchHistory: {
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: 1,
      numberActiveTouches: 1,
      touchBank: [
        {
          touchActive: true,
          startPageX: locationX,
          startPageY: 0,
          startTimeStamp: 1,
          currentPageX: locationX,
          currentPageY: 0,
          currentTimeStamp: 1,
          previousPageX: locationX,
          previousPageY: 0,
          previousTimeStamp: 1,
        },
      ],
    },
  }) as unknown as GestureResponderEvent;

export const createReanimatedChartMock = () => {
  const mockReanimated = jest.requireActual<Record<string, unknown>>(
    'react-native-reanimated/mock',
  );

  return {
    ...mockReanimated,
    useAnimatedProps: jest.fn((updater: () => unknown) => updater()),
    useAnimatedStyle: jest.fn((updater: () => unknown) => updater()),
    useSharedValue: jest.fn((value: unknown) => ({ value })),
    withTiming: jest.fn((value: unknown) => value),
  };
};
