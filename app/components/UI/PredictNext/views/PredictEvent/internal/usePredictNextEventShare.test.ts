import React from 'react';
import { Platform, Share, type ShareContent } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { IconName } from '../../../../../../component-library/components/Icons/Icon';
import {
  ToastContext,
  ToastVariants,
} from '../../../../../../component-library/components/Toast';
import type { ToastRef } from '../../../../../../component-library/components/Toast/Toast.types';
import { mockTheme, ThemeContext } from '../../../../../../util/theme';
import { parsePredictLink } from '../../../navigation/entry/link/parsePredictLink';
import type { PredictEntityId, PredictVenueId } from '../../../types';
import {
  buildEventShareCopiedToastOptions,
  buildPredictEventShareUrl,
  COPY_TO_PASTEBOARD_ACTIVITY,
  usePredictNextEventShare,
} from './usePredictNextEventShare';

const VENUE_ID = 'kalshi' as PredictVenueId;
const EVENT_ID = 'KXNFLGAME-26DEC01-ARICAR' as PredictEntityId;

const renderShareHook = ({
  venueId = VENUE_ID,
  eventId = EVENT_ID,
  toastRef,
}: {
  venueId?: PredictVenueId;
  eventId?: PredictEntityId;
  toastRef?: React.RefObject<ToastRef | null>;
} = {}) =>
  renderHook(() => usePredictNextEventShare({ venueId, eventId }), {
    wrapper: ({
      children,
    }: {
      children: React.ReactNode;
    }): React.ReactElement =>
      React.createElement(
        ThemeContext.Provider,
        { value: mockTheme },
        React.createElement(
          ToastContext.Provider,
          { value: { toastRef } },
          children,
        ),
      ),
  });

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
      },
    });
  });
});

describe('buildEventShareCopiedToastOptions', () => {
  it('builds the icon toast payload for clipboard copy confirmation', () => {
    const options = buildEventShareCopiedToastOptions({
      label: 'Copied to clipboard',
      successColor: mockTheme.colors.success.default,
    });

    expect(options).toEqual({
      variant: ToastVariants.Icon,
      labelOptions: [{ label: 'Copied to clipboard', isBold: true }],
      iconName: IconName.Confirmation,
      backgroundColor: 'transparent',
      iconColor: mockTheme.colors.success.default,
      hasNoTimeout: false,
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
    shareSpy = jest.spyOn(Share, 'share');
  });

  afterEach(() => {
    shareSpy.mockRestore();
    setPlatformOS(originalPlatformOS);
  });

  it('passes url and message without url to Share.share on iOS so the URL appears once', async () => {
    setPlatformOS('ios');
    shareSpy.mockResolvedValue({ action: Share.dismissedAction });
    const showToast = jest.fn();
    const toastRef = {
      current: { showToast, closeToast: jest.fn() },
    };
    const { result } = renderShareHook({ toastRef });
    const expectedUrl = buildPredictEventShareUrl(VENUE_ID, EVENT_ID);

    await act(async () => {
      result.current.handleSharePress();
      await Promise.resolve();
    });

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(shareSpy).toHaveBeenCalledWith(
      {
        url: expectedUrl,
        message: 'Check out this prediction market on MetaMask:',
      },
      {},
    );
    const [payload] = shareSpy.mock.calls[0] as [ShareContent];
    expect(payload.message).not.toContain(expectedUrl);
    expect(countUrlOccurrences(payload, expectedUrl)).toBe(1);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('passes message with url and omits url field on Android so the URL appears once', async () => {
    setPlatformOS('android');
    shareSpy.mockResolvedValue({ action: Share.sharedAction });
    const showToast = jest.fn();
    const toastRef = {
      current: { showToast, closeToast: jest.fn() },
    };
    const { result } = renderShareHook({ toastRef });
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
    expect(showToast).not.toHaveBeenCalled();
  });

  it('shows the copied-to-clipboard toast on iOS CopyToPasteboard completion', async () => {
    shareSpy.mockResolvedValue({
      action: Share.sharedAction,
      activityType: COPY_TO_PASTEBOARD_ACTIVITY,
    });
    const showToast = jest.fn();
    const toastRef = {
      current: { showToast, closeToast: jest.fn() },
    };
    const { result } = renderShareHook({ toastRef });

    await act(async () => {
      result.current.handleSharePress();
      await Promise.resolve();
    });

    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith({
      variant: ToastVariants.Icon,
      labelOptions: [{ label: 'Copied to clipboard', isBold: true }],
      iconName: IconName.Confirmation,
      backgroundColor: 'transparent',
      iconColor: mockTheme.colors.success.default,
      hasNoTimeout: false,
    });
  });

  it('omits the toast for non-pasteboard share activities', async () => {
    shareSpy.mockResolvedValue({
      action: Share.sharedAction,
      activityType: 'com.apple.UIKit.activity.Message',
    });
    const showToast = jest.fn();
    const toastRef = {
      current: { showToast, closeToast: jest.fn() },
    };
    const { result } = renderShareHook({ toastRef });

    await act(async () => {
      result.current.handleSharePress();
      await Promise.resolve();
    });

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('swallows Share.share rejections without showing a toast', async () => {
    shareSpy.mockRejectedValue(new Error('Share unavailable'));
    const showToast = jest.fn();
    const toastRef = {
      current: { showToast, closeToast: jest.fn() },
    };
    const { result } = renderShareHook({ toastRef });

    await act(async () => {
      result.current.handleSharePress();
      await Promise.resolve();
    });

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('completes without throwing when toastRef is null or missing on clipboard copy', async () => {
    shareSpy.mockResolvedValue({
      action: Share.sharedAction,
      activityType: COPY_TO_PASTEBOARD_ACTIVITY,
    });
    const { result: withNullRef } = renderShareHook({
      toastRef: { current: null },
    });
    const { result: withoutRef } = renderShareHook({ toastRef: undefined });

    await act(async () => {
      withNullRef.current.handleSharePress();
      withoutRef.current.handleSharePress();
      await Promise.resolve();
    });

    expect(shareSpy).toHaveBeenCalledTimes(2);
  });
});
