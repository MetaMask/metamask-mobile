import React from 'react';
import { Linking } from 'react-native';
import { strings } from '../../../../../../../locales/i18n';
import KalshiStepLayout from '../../components/KalshiStepLayout';
import { logKalshiError } from '../../kalshiFlow';
import { KALSHI_KYC_VENDOR } from '../../../vendors/kalshi';

interface ContinueOnKalshiStepProps {
  onBack: () => void;
}

/**
 * The page for a Kalshi account that exists but never finished signing up or
 * verifying with Kalshi. MetaMask can't finish that for the user, so the page
 * sends them to Kalshi and offers nothing else: no consents, no identity
 * check, no retry. Back leaves the flow.
 */
const ContinueOnKalshiStep = ({ onBack }: ContinueOnKalshiStepProps) => (
  <KalshiStepLayout
    onBack={onBack}
    title={strings('kyc.kalshi_continue_on_kalshi.title')}
    body={strings('kyc.kalshi_continue_on_kalshi.description')}
    primary={{
      label: strings('kyc.kalshi_continue_on_kalshi.button'),
      onPress: () => {
        Linking.openURL(KALSHI_KYC_VENDOR.webUrl).catch(logKalshiError);
      },
    }}
  />
);

export default ContinueOnKalshiStep;
