import TimerHelper, { measureTransition } from './TimerHelper';
import TimerStore from './TimerStore';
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

describe('TimerHelper getWindow', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns null until the timer has been started and stopped', () => {
    const timer = new TimerHelper('window timer pending');
    expect(timer.getWindow()).toBeNull();

    timer.start();
    expect(timer.getWindow()).toBeNull();
  });

  it('returns absolute epoch start/end and is unaffected by subtractOverhead', () => {
    jest
      .spyOn(Date, 'now')
      .mockReturnValueOnce(1_000)
      .mockReturnValueOnce(1_600);
    const timer = new TimerHelper('window timer done');

    timer.start();
    timer.stop();
    timer.subtractOverhead(200);

    expect(timer.getWindow()).toEqual({ start: 1_000, end: 1_600 });
    expect(timer.getDuration()).toBe(400);
  });

  it('keeps the original start when excludeFromActiveTimers runs mid-timer', () => {
    jest
      .spyOn(Date, 'now')
      .mockReturnValueOnce(1_000)
      .mockReturnValueOnce(2_000);
    const timer = new TimerHelper('window timer excluded');

    timer.start();
    TimerStore.excludeFromActiveTimers(400);
    timer.stop();

    expect(timer.getWindow()).toEqual({ start: 1_000, end: 2_000 });
    expect(timer.getDuration()).toBe(600);
  });
});

describe('TimerHelper networkOnly', () => {
  beforeEach(() => {
    TimerStore.resetTimers();
  });

  it('does not make TimerStore.hasActiveTimer return true while running', () => {
    const timer = new TimerHelper('network-only active', undefined, undefined, {
      networkOnly: true,
    });

    timer.start();

    expect(TimerStore.hasActiveTimer()).toBe(false);
    timer.stop();
  });
  it('ignores thresholds and stays out of the total', () => {
    const timer = new TimerHelper(
      'window only',
      { ios: 1000, android: 2000 },
      'android',
      { networkOnly: true },
    );

    expect(timer.networkOnly).toBe(true);
    expect(timer.threshold).toBeNull();
    expect(timer.baseThreshold).toBeNull();
    expect(timer.hasThreshold()).toBe(false);
    expect(timer.includeInTotal).toBe(false);
  });

  it('keeps regular timers thresholded and in the total', () => {
    const timer = new TimerHelper(
      'regular',
      { ios: 1000, android: 2000 },
      'android',
    );

    expect(timer.networkOnly).toBe(false);
    expect(timer.threshold).toBe(2300);
    expect(timer.includeInTotal).toBe(true);
  });

  it('measures wall clock without Appium overhead subtraction', async () => {
    jest
      .spyOn(Date, 'now')
      .mockReturnValueOnce(1_000)
      .mockReturnValueOnce(1_500);
    const timer = new TimerHelper('window only measure', undefined, undefined, {
      networkOnly: true,
    });
    const subtractOverhead = jest.spyOn(timer, 'subtractOverhead');

    await timer.measure(async () => undefined);

    expect(subtractOverhead).not.toHaveBeenCalled();
    expect(timer.getWindow()).toEqual({ start: 1_000, end: 1_500 });
    jest.restoreAllMocks();
  });
});

describe('measureTransition', () => {
  it('starts the timer before the tap and stops after the destination is ready', async () => {
    const timer = new TimerHelper('transition', undefined, undefined, {
      networkOnly: true,
    });
    const order: string[] = [];

    await measureTransition(
      timer,
      async () => {
        const data = TimerStore.getTimer(timer.id);
        order.push(
          `tap:${data.wallStart !== null && data.end === null ? 'running' : 'not-running'}`,
        );
      },
      async () => {
        order.push('ready');
      },
    );

    expect(order).toEqual(['tap:running', 'ready']);
    expect(timer.getWindow()).not.toBeNull();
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
