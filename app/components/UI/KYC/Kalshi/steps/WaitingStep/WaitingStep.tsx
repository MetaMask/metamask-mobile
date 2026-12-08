import React from 'react';
import KycPendingV2 from '../../../Views/Status/KycPendingV2';
import type { KycStepMetadata } from '../../../utils/stepMetadata';

interface WaitingStepProps {
  /** The step's own data, from `step.metadata`. */
  metadata?: KycStepMetadata<'decision'>;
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
