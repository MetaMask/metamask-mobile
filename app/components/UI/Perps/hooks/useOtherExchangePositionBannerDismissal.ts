import { perpsOtherExchangePositionBannerDismissedKey } from '../../../../constants/storage';
import { OTHER_EXCHANGE_POSITION_BANNER_RESHOW_MS } from '../constants/perpsConfig';
import {
  usePerpsStoredDismissal,
  type UsePerpsStoredDismissalResult,
} from './usePerpsStoredDismissal';

export interface UseOtherExchangePositionBannerDismissalParams {
  providerId: string | undefined;
  marketKey: string | undefined;
}

export function useOtherExchangePositionBannerDismissal({
  providerId,
  marketKey,
}: UseOtherExchangePositionBannerDismissalParams): UsePerpsStoredDismissalResult {
  return usePerpsStoredDismissal(
    providerId && marketKey
      ? perpsOtherExchangePositionBannerDismissedKey(providerId, marketKey)
      : undefined,
    OTHER_EXCHANGE_POSITION_BANNER_RESHOW_MS,
  );
}
