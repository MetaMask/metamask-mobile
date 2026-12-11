import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../../../../reducers';
import {
  FirstQuoteAbTestVariant,
  PROGRESSIVE_FIRST_RENDER_AB_KEY,
  selectFirstQuoteAbTestVariant,
} from '../../utils/firstQuoteFlushAbTestConfig';
import { swapQuoteFetchTrace } from '../../utils/swapQuoteFetchTrace';

const selectIsProgressiveFirstRenderTreatment = (state: RootState): boolean =>
  selectFirstQuoteAbTestVariant(state, PROGRESSIVE_FIRST_RENDER_AB_KEY) ===
  FirstQuoteAbTestVariant.Treatment;

/**
 * In the progressive first render treatment, returns true on the commit where
 * the first usable quote of a fetch appears, and false from the next frame, so
 * quote details and checks mount after the headline paints.
 *
 * Marks `details_rendered_ms` on Swap Quote Fetch when details first show for
 * a quote, in both arms.
 *
 * @param hasUsableQuote - Whether a quote for the current pair is available.
 * @returns Whether to render only the headline quote.
 */
export const useProgressiveFirstRender = (hasUsableQuote: boolean): boolean => {
  const isTreatment = useSelector(selectIsProgressiveFirstRenderTreatment);
  const [areDetailsReady, setAreDetailsReady] = useState(hasUsableQuote);
  const isHeadlineOnly = isTreatment && hasUsableQuote && !areDetailsReady;
  const areDetailsVisible = hasUsableQuote && !isHeadlineOnly;
  const wereDetailsVisibleRef = useRef(areDetailsVisible);

  useEffect(() => {
    if (isTreatment && !hasUsableQuote) {
      setAreDetailsReady(false);
    }
  }, [isTreatment, hasUsableQuote]);

  useLayoutEffect(() => {
    if (!isHeadlineOnly) {
      return;
    }
    swapQuoteFetchTrace.deferEnd();
    const frame = requestAnimationFrame(() => setAreDetailsReady(true));
    return (): void => cancelAnimationFrame(frame);
  }, [isHeadlineOnly]);

  useLayoutEffect(() => {
    if (areDetailsVisible && !wereDetailsVisibleRef.current) {
      swapQuoteFetchTrace.endDeferred('details_rendered_ms');
    }
    wereDetailsVisibleRef.current = areDetailsVisible;
  }, [areDetailsVisible]);

  useEffect(() => (): void => swapQuoteFetchTrace.endDeferred(), []);

  return isHeadlineOnly;
};
