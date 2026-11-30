import React, { useEffect } from 'react';
import KycPendingV2 from '../../../Views/Status/KycPendingV2';
import { refreshKalshiStep } from '../../kalshiFlow';
import { nextWaitingPollDelayMs } from '../../waitingPoll';

interface WaitingStepProps {
  onBack: () => void;
}

/**
 * While the decision is pending, keeps asking kyc-api for the step. The pace
 * slows down because every read makes kyc-api read the idOS relay.
 */
const WaitingStep = ({ onBack }: WaitingStepProps) => {
  useEffect(() => {
    let reads = 0;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(() => {
        void refreshKalshiStep().then(() => {
          reads += 1;
          if (!stopped) {
            schedule();
          }
        });
      }, nextWaitingPollDelayMs(reads));
    };
    schedule();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  return <KycPendingV2 onLeave={onBack} />;
};

export default WaitingStep;
