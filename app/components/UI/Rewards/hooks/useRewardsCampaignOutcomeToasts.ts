import { useOndoOutcomeToast } from './useOndoOutcomeToast';
import { usePerpsTradingCampaignEndedOutcomeToast } from './usePerpsTradingCampaignEndedOutcomeToast';
import { useGetPredictThePitchOutcomeToast } from './useGetPredictThePitchOutcomeToast';
import { useMoneyAccountSweepstakesOutcomeToast } from './useMoneyAccountSweepstakesOutcomeToast';

/**
 * Mounts the four campaign outcome toasts. Each one shows its toast on focus
 * of the screen that mounts it, so mount this once per screen: on the Rewards
 * dashboards (through `useRewardsDashboardEffects`) and on the pushed
 * Campaigns screen, never on the list both of them render.
 */
export function useRewardsCampaignOutcomeToasts(): void {
  useOndoOutcomeToast();
  usePerpsTradingCampaignEndedOutcomeToast();
  useGetPredictThePitchOutcomeToast();
  useMoneyAccountSweepstakesOutcomeToast();
}

export default useRewardsCampaignOutcomeToasts;
