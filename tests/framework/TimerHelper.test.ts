import TimerHelper from './TimerHelper';
import { stopOverheadTracking } from './AppiumUtilities';
import {
  THRESHOLD_MARGIN,
  THRESHOLD_MARGIN_PERCENT,
} from './quality-gates/thresholdMargin';

jest.mock('./AppiumUtilities', () => ({
  startOverheadTracking: jest.fn(),
  stopOverheadTracking: jest.fn(() => ({ infraMs: 0, sleepMs: 0 })),
  clampInfraSubtractionMs: jest.fn(
    (_wallClockMs: number, infraMs: number) => infraMs,
  ),
}));

describe('TimerHelper threshold margin', () => {
  it('applies a 15% margin on top of the platform base threshold', () => {
    const android = new TimerHelper(
      'android timer',
      { ios: 1000, android: 2000 },
      'android',
    );
    const ios = new TimerHelper(
      'ios timer',
      { ios: 1000, android: 2000 },
      'ios',
    );

    expect(android.threshold).toBe(2300);
    expect(ios.threshold).toBe(1150);
  });

  it('returns no threshold when none is defined', () => {
    expect(new TimerHelper('no threshold timer').threshold).toBeNull();
  });

  it('keeps the percent and fractional margin constants in sync', () => {
    expect(THRESHOLD_MARGIN_PERCENT).toBe(15);
    expect(THRESHOLD_MARGIN).toBeCloseTo(THRESHOLD_MARGIN_PERCENT / 100);
  });
});

describe('TimerHelper measureFrom', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('measures from the supplied start timestamp', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    const timer = new TimerHelper('measureFrom explicit start');

    now.mockReturnValue(4_000);
    await timer.measureFrom(1_000, async () => undefined);

    expect(timer.getDuration()).toBe(3_000);
  });

  it('subtracts measured Appium overhead', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(10_000);
    jest
      .mocked(stopOverheadTracking)
      .mockReturnValueOnce({ infraMs: 400, sleepMs: 0 });
    const timer = new TimerHelper('measureFrom overhead');

    await timer.measureFrom(10_000, async () => {
      now.mockReturnValue(12_000);
    });

    expect(timer.getDuration()).toBe(1_600);
  });
});
