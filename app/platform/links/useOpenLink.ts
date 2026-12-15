import { useCallback, useEffect, useRef, useState } from 'react';
import { rejectInFlight, runOpenLink } from './openLink';
import type {
  OpenLinkResult,
  OpenLinkSheetOptions,
  OpenLinkSystemOptions,
} from './types';

type UseOpenLinkOptions =
  | (OpenLinkSystemOptions & { closeSheet?: never })
  | (OpenLinkSheetOptions & { closeSheet?: () => void });

interface UseOpenLinkResult {
  openLink: (
    url: string,
    options: UseOpenLinkOptions,
  ) => Promise<OpenLinkResult>;
  isOpening: boolean;
}

/**
 * Returns a stable `openLink` that also gates repeat calls from this instance
 * and can close the calling bottom sheet once a native sheet is dismissed.
 */
export function useOpenLink(): UseOpenLinkResult {
  const [isOpening, setIsOpening] = useState(false);
  const isInFlightRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const openLink = useCallback<UseOpenLinkResult['openLink']>(
    async (url, options) => {
      if (isInFlightRef.current) {
        return rejectInFlight(options.logContext);
      }
      isInFlightRef.current = true;
      setIsOpening(true);

      const { closeSheet, ...openOptions } = options;
      try {
        return await runOpenLink(url, openOptions, () => {
          if (isMountedRef.current) {
            closeSheet?.();
          }
        });
      } finally {
        isInFlightRef.current = false;
        if (isMountedRef.current) {
          setIsOpening(false);
        }
      }
    },
    [],
  );

  return { openLink, isOpening };
}
