import { useLayoutEffect, useReducer, useRef } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../../../../reducers';
import {
  FirstQuoteAbTestVariant,
  PROGRESSIVE_FIRST_RENDER_AB_KEY,
  selectFirstQuoteAbTestVariant,
} from '../../utils/firstQuoteFlushAbTestConfig';

const selectIsProgressiveFirstRenderTreatment = (state: RootState): boolean =>
  selectFirstQuoteAbTestVariant(state, PROGRESSIVE_FIRST_RENDER_AB_KEY) ===
  FirstQuoteAbTestVariant.Treatment;

/**
 * In the progressive first render treatment, returns true from the commit
 * where the first usable quote of a fetch appears until the next frame, so
 * quote details and checks mount after the headline paints.
 *
 * @param hasUsableQuote - Whether a quote for the current pair is available.
 * @returns Whether to render only the headline quote.
 */
export const useProgressiveFirstRender = (hasUsableQuote: boolean): boolean => {
  const isTreatment = useSelector(selectIsProgressiveFirstRenderTreatment);
  // A ref, not state, so clearing quotes doesn't re-render the view.
  const isAwaitingFirstQuoteRef = useRef(!hasUsableQuote);
  const [, showDetails] = useReducer((count: number) => count + 1, 0);
  const isHeadlineOnly =
    isTreatment && hasUsableQuote && isAwaitingFirstQuoteRef.current;

  useLayoutEffect(() => {
    if (!hasUsableQuote) {
      isAwaitingFirstQuoteRef.current = true;
      return;
    }
    if (!isHeadlineOnly) {
      isAwaitingFirstQuoteRef.current = false;
      return;
    }
    const frame = requestAnimationFrame(() => {
      isAwaitingFirstQuoteRef.current = false;
      showDetails();
    });
    return (): void => cancelAnimationFrame(frame);
  }, [hasUsableQuote, isHeadlineOnly]);

  return isHeadlineOnly;
};
