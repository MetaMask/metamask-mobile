import trackErrorAsAnalytics from './trackErrorAsAnalytics';
import { AnalyticsEventBuilder } from '../../../util/analytics/AnalyticsEventBuilder';
import { analytics } from '../../../util/analytics/analytics';
import { EVENT_NAME } from '../../../core/Analytics';
import Logger from '../../Logger';

jest.mock('../../Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

// create mock for shouldTrackExpectedErrors
const shouldTrackMock = jest.requireMock(
  '../shouldTrackExpectedErrors/shouldTrackExpectedErrors',
);
jest.mock('../shouldTrackExpectedErrors/shouldTrackExpectedErrors', () => ({
  shouldTrackExpectedErrors: jest.fn(() => Promise.resolve(true)),
}));

// Mock the analytics utility
jest.mock('../../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: jest.fn(),
  },
}));

describe('trackErrorAsAnalytics', () => {
  beforeEach(() => {
    shouldTrackMock.shouldTrackExpectedErrors.mockResolvedValue(true);
    jest.mocked(analytics.trackEvent).mockReset();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('calls trackEvent with event object', async () => {
    const testEvent = 'testEvent';
    const errorMessage = 'This is an error message';
    const otherInfo = 'Other info about the error';

    await trackErrorAsAnalytics(testEvent, errorMessage, otherInfo);

    const expectedEvent = AnalyticsEventBuilder.createEventBuilder({
      category: EVENT_NAME.ERROR,
    })
      .addProperties({
        error: true,
        type: testEvent,
        errorMessage,
        otherInfo,
      })
      .build();
    expect(analytics.trackEvent).toHaveBeenCalledWith(expectedEvent);
  });

  it('calls trackEvent with event name string', async () => {
    const testEventName = 'testEvent';
    const errorMessage = 'This is an error message';
    const otherInfo = 'Other info about the error';

    await trackErrorAsAnalytics(testEventName, errorMessage, otherInfo);

    const expectedEvent = AnalyticsEventBuilder.createEventBuilder({
      category: EVENT_NAME.ERROR,
    })
      .addProperties({
        error: true,
        type: testEventName,
        errorMessage,
        otherInfo,
      })
      .build();
    expect(analytics.trackEvent).toHaveBeenCalledWith(expectedEvent);
  });

  it('calls trackEvent without otherInfo', async () => {
    const testEvent = 'testEvent';
    const errorMessage = 'This is an error message';

    await trackErrorAsAnalytics(testEvent, errorMessage);

    const expectedEvent = AnalyticsEventBuilder.createEventBuilder({
      category: EVENT_NAME.ERROR,
    })
      .addProperties({
        error: true,
        type: testEvent,
        errorMessage,
      })
      .build();
    expect(analytics.trackEvent).toHaveBeenCalledWith(expectedEvent);
  });

  it('does not call trackEvent if shouldTrackExpectedErrors is false', async () => {
    shouldTrackMock.shouldTrackExpectedErrors.mockResolvedValue(false);

    await trackErrorAsAnalytics('testEvent', 'This is an error message');

    expect(analytics.trackEvent).not.toHaveBeenCalled();
  });

  it('tracks once after expected-error tracking is allowed', async () => {
    let allowTracking: (shouldTrack: boolean) => void = () => undefined;
    shouldTrackMock.shouldTrackExpectedErrors.mockReturnValue(
      new Promise<boolean>((resolve) => {
        allowTracking = resolve;
      }),
    );
    const pending = trackErrorAsAnalytics(
      'testEvent',
      'This is an error message',
    );

    await Promise.resolve();

    expect(analytics.trackEvent).not.toHaveBeenCalled();

    allowTracking(true);
    await pending;

    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
    expect(jest.mocked(Logger.error)).not.toHaveBeenCalled();
  });

  it('resolves when analytics throws', async () => {
    jest.mocked(analytics.trackEvent).mockImplementationOnce(() => {
      throw new Error('analytics down');
    });

    await expect(
      trackErrorAsAnalytics('testEvent', 'This is an error message'),
    ).resolves.toBeUndefined();

    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
    expect(jest.mocked(Logger.error)).toHaveBeenCalledTimes(1);
  });
});
