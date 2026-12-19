import React, { useEffect, useCallback, useRef } from 'react';
import { View, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import PreventScreenshot from '../../../../../core/PreventScreenshot';
import useScreenshotDeterrent from '../../../../hooks/useScreenshotDeterrent';
import { strings } from '../../../../../../locales/i18n';

interface CardScreenshotDeterrentProps {
  /** Whether screenshot protection is enabled */
  enabled: boolean;
}

interface CaptureQueue {
  latestTicket: number;
  tail: Promise<void>;
  idle: boolean;
}

/**
 * One key per mounted deterrent. expo-screen-capture stores keys in a Set, so
 * releasing this mount removes only this mount's block.
 */
let nextCardCaptureKeyId = 0;

const createCardCaptureKey = (): string => {
  nextCardCaptureKeyId += 1;
  return `metamask-card-${nextCardCaptureKeyId}`;
};

const createCaptureQueue = (): CaptureQueue => ({
  latestTicket: 0,
  tail: Promise.resolve(),
  idle: true,
});

const settleCaptureTask = async (
  task: () => Promise<unknown>,
): Promise<void> => {
  try {
    await task();
  } catch {
    // A rejected native call still settles this step so the queue can continue.
  }
};

/**
 * Expo stores the owner key before the native call returns. Each step starts
 * after the previous native call settles, so the latest request is the one
 * left on the window. An allow that is no longer the latest request is dropped
 * before it starts.
 */
const enqueueStep = (
  queue: CaptureQueue,
  task: () => Promise<unknown>,
  dropIfStale: boolean,
): void => {
  queue.latestTicket += 1;
  const ticket = queue.latestTicket;
  const run = async (): Promise<void> => {
    if (dropIfStale && ticket !== queue.latestTicket) {
      return;
    }
    await settleCaptureTask(task);
  };

  const operation = queue.idle ? run() : queue.tail.then(run, run);
  queue.idle = false;
  queue.tail = operation;
  void operation.then(() => {
    if (queue.tail === operation) {
      queue.idle = true;
    }
  });
};

const enqueueForbid = (
  queue: CaptureQueue,
  task: () => Promise<unknown>,
): void => {
  enqueueStep(queue, task, false);
};

const enqueueAllow = (
  queue: CaptureQueue,
  task: () => Promise<unknown>,
): void => {
  enqueueStep(queue, task, true);
};

/**
 * Component to prevent screenshots when viewing sensitive card details.
 * On Android: Blocks screenshots completely via FLAG_SECURE
 * On iOS: Shows a native alert warning when a screenshot is detected
 *
 * The block stays while this mount is enabled, including while another screen
 * covers it. Refocusing requests the same owner key. The key is released when
 * enabled becomes false or when this component unmounts.
 */
const CardScreenshotDeterrent = ({ enabled }: CardScreenshotDeterrentProps) => {
  const alertShownRef = useRef(false);
  const hasFocusedRef = useRef(false);
  const hasBlockRef = useRef(false);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const captureKeyRef = useRef<string | null>(null);
  const captureKey = (captureKeyRef.current ??= createCardCaptureKey());
  const captureQueueRef = useRef<CaptureQueue | null>(null);
  const captureQueue = (captureQueueRef.current ??= createCaptureQueue());

  const showScreenshotAlert = useCallback(() => {
    // Prevent multiple alerts from showing
    if (alertShownRef.current) {
      return;
    }
    alertShownRef.current = true;

    Alert.alert(
      strings('screenshot_deterrent.title'),
      strings('screenshot_deterrent.card_description'),
      [
        {
          text: strings('reveal_credential.got_it'),
          onPress: () => {
            alertShownRef.current = false;
          },
        },
      ],
      { cancelable: false },
    );
  }, []);

  const [enableScreenshotWarning] = useScreenshotDeterrent(showScreenshotAlert);

  const forbidCapture = useCallback(() => {
    hasBlockRef.current = true;
    enqueueForbid(captureQueue, async () => {
      await PreventScreenshot.forbid(captureKey);
    });
  }, [captureKey, captureQueue]);

  const releaseCapture = useCallback(() => {
    if (!hasBlockRef.current) {
      return;
    }

    hasBlockRef.current = false;
    enqueueAllow(captureQueue, async () => {
      await PreventScreenshot.allow(captureKey);
    });
  }, [captureKey, captureQueue]);

  // Enable/disable screenshot warning based on enabled prop
  useEffect(() => {
    enableScreenshotWarning(enabled);
  }, [enabled, enableScreenshotWarning]);

  useEffect(() => {
    if (!enabled) {
      releaseCapture();
      return;
    }

    forbidCapture();
  }, [enabled, forbidCapture, releaseCapture]);

  // The enabled mount keeps its owner key across focus changes.
  useFocusEffect(
    useCallback(() => {
      if (hasFocusedRef.current && enabledRef.current) {
        forbidCapture();
      }
      hasFocusedRef.current = true;

      return () => {
        alertShownRef.current = false;
      };
    }, [forbidCapture]),
  );

  useEffect(() => () => releaseCapture(), [releaseCapture]);

  return <View />;
};

export default CardScreenshotDeterrent;
