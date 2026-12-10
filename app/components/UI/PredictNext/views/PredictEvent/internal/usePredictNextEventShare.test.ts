import { Platform, Share, type ShareContent } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { parsePredictLink } from '../../../navigation/entry/link/parsePredictLink';
import type { PredictEntityId, PredictVenueId } from '../../../types';
import {
  buildPredictEventShareUrl,
  COPY_TO_PASTEBOARD_ACTIVITY,
  usePredictNextEventShare,
} from './usePredictNextEventShare';

const mockTrackEvent = jest.fn();
jest.mock('../../../analytics', () => ({
  usePredictAnalytics: () => ({
    trackEvent: mockTrackEvent,
    capture: () => ({ trackEvent: mockTrackEvent }),
  }),
}));

const VENUE_ID = 'kalshi' as PredictVenueId;
const EVENT_ID = 'KXNFLGAME-26DEC01-ARICAR' as PredictEntityId;

const mockToast = jest.mocked(toast);

const renderShareHook = ({
  venueId = VENUE_ID,
  eventId = EVENT_ID,
}: {
  venueId?: PredictVenueId;
  eventId?: PredictEntityId;
} = {}) => renderHook(() => usePredictNextEventShare({ venueId, eventId }));

describe('buildPredictEventShareUrl', () => {
  it('builds the PredictNext Event deep link with venue, event, and utm_source', () => {
    const url = buildPredictEventShareUrl(VENUE_ID, EVENT_ID);

    expect(url).toBe(
      'https://link.metamask.io/predict?venue=kalshi&event=KXNFLGAME-26DEC01-ARICAR&utm_source=user_shared',
    );
  });

  it('percent-encodes reserved query characters in venue and event IDs', () => {
    const encodedVenueId = 'kalshi&extra=1' as PredictVenueId;
    const encodedEventId = 'EVENT/1?foo=bar#baz' as PredictEntityId;

    const url = buildPredictEventShareUrl(encodedVenueId, encodedEventId);

    expect(url).toBe(
      'https://link.metamask.io/predict?venue=kalshi%26extra%3D1&event=EVENT%2F1%3Ffoo%3Dbar%23baz&utm_source=user_shared',
    );
  });

  it('round-trips through parsePredictLink to the same Event ref and attribution', () => {
    const url = buildPredictEventShareUrl(VENUE_ID, EVENT_ID);
    const predictPath = url.slice(url.indexOf('/predict') + '/predict'.length);

    const parsed = parsePredictLink({ predictPath });

    expect(parsed).toEqual({
      venue: 'kalshi',
      intent: {
        type: 'event',
        eventRef: {
          implementation: 'next',
          venue: 'kalshi',
          eventId: EVENT_ID,
        },
        entryPoint: 'deeplink_user_shared',
        link: { origin: 'deeplink', utmSource: 'user_shared' },
      },
    });
  });
});

const countUrlOccurrences = (payload: ShareContent, url: string): number =>
  [payload.url, payload.message]
    .filter((value): value is string => typeof value === 'string')
    .reduce((count, value) => count + (value.split(url).length - 1), 0);

const setPlatformOS = (os: typeof Platform.OS): void => {
  Object.defineProperty(Platform, 'OS', {
    value: os,
    configurable: true,
  });
};

describe('usePredictNextEventShare', () => {
  const originalPlatformOS = Platform.OS;
  let shareSpy: jest.SpyInstance;

  beforeEach(() => {
    mockToast.mockClear();
    shareSpy = jest.spyOn(Share, 'share');
  });

  afterEach(() => {
    shareSpy.mockRestore();
    setPlatformOS(originalPlatformOS);
  });

  it('sends the URL as a separate item from the message on iOS', async () => {
    setPlatformOS('ios');
    shareSpy.mockResolvedValue({ action: Share.dismissedAction });
    const { result } = renderShareHook();
    const expectedUrl = buildPredictEventShareUrl(VENUE_ID, EVENT_ID);

    await act(async () => {
      result.current.handleSharePress();
      await Promise.resolve();
    });

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(shareSpy).toHaveBeenCalledWith(
      {
        url: expectedUrl,
        message: 'Check out this prediction market on MetaMask',
      },
      {},
    );
    const [payload] = shareSpy.mock.calls[0] as [ShareContent];
    expect(payload.message).not.toContain(expectedUrl);
    expect(countUrlOccurrences(payload, expectedUrl)).toBe(1);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('passes message with url and omits url field on Android so the URL appears once', async () => {
    setPlatformOS('android');
    shareSpy.mockResolvedValue({ action: Share.sharedAction });
    const { result } = renderShareHook();
    const expectedUrl = buildPredictEventShareUrl(VENUE_ID, EVENT_ID);

    await act(async () => {
      result.current.handleSharePress();
      await Promise.resolve();
    });

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(shareSpy).toHaveBeenCalledWith(
      {
        message: `Check out this prediction market on MetaMask:\n\n${expectedUrl}`,
      },
      {},
    );
    const [payload] = shareSpy.mock.calls[0] as [ShareContent];
    expect(payload).not.toHaveProperty('url');
    expect(countUrlOccurrences(payload, expectedUrl)).toBe(1);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('shows the copied-to-clipboard toast on iOS CopyToPasteboard completion', async () => {
    shareSpy.mockResolvedValue({
      action: Share.sharedAction,
      activityType: COPY_TO_PASTEBOARD_ACTIVITY,
    });
    const { result } = renderShareHook();

    await act(async () => {
      result.current.handleSharePress();
      await Promise.resolve();
    });

    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledWith({
      title: 'Copied to clipboard',
      severity: ToastSeverity.Success,
      hasNoTimeout: false,
      showCloseButton: false,
    });
  });

  it('omits the toast for non-pasteboard share activities', async () => {
    shareSpy.mockResolvedValue({
      action: Share.sharedAction,
      activityType: 'com.apple.UIKit.activity.Message',
    });
    const { result } = renderShareHook();

    await act(async () => {
      result.current.handleSharePress();
      await Promise.resolve();
    });

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('swallows Share.share rejections without showing a toast', async () => {
    shareSpy.mockRejectedValue(new Error('Share unavailable'));
    const { result } = renderShareHook();

    await act(async () => {
      result.current.handleSharePress();
      await Promise.resolve();
    });

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();
  });

  describe('Predict Share', () => {
    const shareEvent = (properties: Record<string, unknown>) => [
      expect.objectContaining({ category: 'Predict Share' }),
      { share_type: 'event', event_id: EVENT_ID, ...properties },
    ];

    const press = async () => {
      const { result } = renderShareHook();
      await act(async () => {
        result.current.handleSharePress();
        await Promise.resolve();
      });
    };

    beforeEach(() => mockTrackEvent.mockClear());

    it('reports initiated, then succeeded with the channel the phone reports', async () => {
      shareSpy.mockResolvedValue({
        action: Share.sharedAction,
        activityType: 'com.apple.UIKit.activity.Message',
      });

      await press();

      expect(mockTrackEvent.mock.calls).toEqual([
        shareEvent({ status: 'initiated', share_channel: undefined }),
        shareEvent({
          status: 'succeeded',
          share_channel: 'com.apple.UIKit.activity.Message',
        }),
      ]);
    });

    it('reports failed when the share sheet fails', async () => {
      shareSpy.mockRejectedValue(new Error('Share unavailable'));

      await press();

      expect(mockTrackEvent.mock.calls).toEqual([
        shareEvent({ status: 'initiated', share_channel: undefined }),
        shareEvent({ status: 'failed', share_channel: undefined }),
      ]);
    });

    it('reports only initiated when the user dismisses the sheet', async () => {
      shareSpy.mockResolvedValue({ action: Share.dismissedAction });

      await press();

      expect(mockTrackEvent.mock.calls).toEqual([
        shareEvent({ status: 'initiated', share_channel: undefined }),
      ]);
    });

    it('never sends the shared text or link', async () => {
      shareSpy.mockResolvedValue({ action: Share.sharedAction });

      await press();

      expect(JSON.stringify(mockTrackEvent.mock.calls)).not.toContain(
        'link.metamask.io',
      );
    });
  });
});
