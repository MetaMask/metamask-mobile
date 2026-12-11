import { useLayoutEffect, useReducer, useRef } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../../../../reducers';
import {
  FirstQuoteAbTestVariant,
  PROGRESSIVE_FIRST_RENDER_AB_KEY,
  selectFirstQuoteAbTestVariant,
} from '../../utils/firstQuoteFlushAbTestConfig';

/**
 * True in treatment from the commit where the first usable quote of a fetch
 * appears until the next frame.
 *
 * @param hasUsableQuote - Whether a quote for the current pair is available.
 * @returns Whether the checks, rebate and confirm button are deferred.
 */
export const useProgressiveFirstRender = (hasUsableQuote: boolean): boolean => {
  const isTreatment = useSelector(
    (state: RootState) =>
      selectFirstQuoteAbTestVariant(state, PROGRESSIVE_FIRST_RENDER_AB_KEY) ===
      FirstQuoteAbTestVariant.Treatment,
  );
  // A ref, not state, so clearing quotes doesn't re-render the view.
  const isAwaitingFirstQuoteRef = useRef(!hasUsableQuote);
  const [, showDetails] = useReducer((count: number) => count + 1, 0);
  const isFirstQuoteFrame =
    isTreatment && hasUsableQuote && isAwaitingFirstQuoteRef.current;

  useLayoutEffect(() => {
    if (!hasUsableQuote) {
      isAwaitingFirstQuoteRef.current = true;
      return;
    }
    if (!isFirstQuoteFrame) {
      isAwaitingFirstQuoteRef.current = false;
      return;
    }
    const frame = requestAnimationFrame(() => {
      isAwaitingFirstQuoteRef.current = false;
      showDetails();
    });
    return (): void => cancelAnimationFrame(frame);
  }, [hasUsableQuote, isFirstQuoteFrame]);

  return isFirstQuoteFrame;
};
