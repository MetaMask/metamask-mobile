import { perpsLeverageExchangePromptDismissedKey } from '../../../../constants/storage';
import {
  usePerpsStoredDismissal,
  type UsePerpsStoredDismissalResult,
} from './usePerpsStoredDismissal';

export function useLeverageExchangePromptDismissal(
  marketKey: string | undefined,
): UsePerpsStoredDismissalResult {
  return usePerpsStoredDismissal(
    marketKey ? perpsLeverageExchangePromptDismissedKey(marketKey) : undefined,
  );
}
