import React from 'react';
import { strings } from '../../../../../../locales/i18n';
import KalshiStepLayout from './KalshiStepLayout';
import { useOpenKycLink } from '../../hooks/useOpenKycLink';
import { KALSHI_KYC_VENDOR } from '../../vendors/kalshi';

interface ContinueOnKalshiProps {
  onBack: () => void;
}

/**
 * The page for a Kalshi account that exists but never finished signing up or
 * verifying with Kalshi. MetaMask can't finish that for the user, so the page
 * sends them to Kalshi and offers nothing else: no consents, no identity
 * check, no retry. Back leaves the flow.
 */
const ContinueOnKalshi = ({ onBack }: ContinueOnKalshiProps) => {
  const openKycLink = useOpenKycLink();

  return (
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_continue_on_kalshi.title')}
      body={strings('kyc.kalshi_continue_on_kalshi.description')}
      primary={{
        label: strings('kyc.kalshi_continue_on_kalshi.button'),
        onPress: () => void openKycLink(KALSHI_KYC_VENDOR.webUrl),
      }}
    />
  );
};

export default ContinueOnKalshi;
