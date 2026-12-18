import { useEffect, useState } from 'react';
import { calculateFundingCountdown } from '@metamask/perps-controller';
import { FUNDING_COUNTDOWN_UI_CONFIG } from '../constants/perpsConfig';

interface UseFundingCountdownParams {
  /** Next funding time in milliseconds since epoch (market-specific). */
  nextFundingTime?: number;
  /** Funding interval in hours (market-specific). */
  fundingIntervalHours?: number;
}

/**
 * Funding countdown text that updates every second.
 *
 * The state lives in the component that calls this hook, so render it from a
 * small leaf component when the parent should not re-render each second.
 */
export const useFundingCountdown = ({
  nextFundingTime,
  fundingIntervalHours,
}: UseFundingCountdownParams): string => {
  const [countdown, setCountdown] = useState(() =>
    calculateFundingCountdown({ nextFundingTime, fundingIntervalHours }),
  );

  useEffect(() => {
    const updateCountdown = () => {
      setCountdown(
        calculateFundingCountdown({ nextFundingTime, fundingIntervalHours }),
      );
    };

    updateCountdown();

    const interval = setInterval(
      updateCountdown,
      FUNDING_COUNTDOWN_UI_CONFIG.FundingCountdownIntervalMs,
    );

    return () => clearInterval(interval);
  }, [nextFundingTime, fundingIntervalHours]);

  return countdown;
};
