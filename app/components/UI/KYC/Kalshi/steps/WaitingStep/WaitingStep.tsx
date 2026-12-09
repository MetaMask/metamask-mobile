import React from 'react';
import KycPendingV2 from '../../../Views/Status/KycPendingV2';

interface WaitingStepProps {
  onBack: () => void;
}

/**
 * Shown while kyc-api is still deciding. The controller keeps reading the
 * step, and this page follows whatever it saves.
 */
const WaitingStep = ({ onBack }: WaitingStepProps) => (
  <KycPendingV2 onLeave={onBack} />
);

export default WaitingStep;
