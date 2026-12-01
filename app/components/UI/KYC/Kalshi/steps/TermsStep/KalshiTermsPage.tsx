import React from 'react';
import { Linking } from 'react-native';
import {
  Button,
  ButtonSize,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import KalshiStepLayout from '../../components/KalshiStepLayout';

export interface KalshiTermsDocument {
  key: string;
  title: string;
  url: string;
}

interface KalshiTermsPageProps {
  /** Kalshi's documents, or `undefined` while they load. */
  documents?: KalshiTermsDocument[];
  pageNumber: number;
  totalPages: number;
  busy: boolean;
  error?: string;
  onAccept: () => void;
  /** Loads Kalshi's documents again after they failed to load. */
  onRetry: () => void;
  /** Back to the partner terms. */
  onPrevious: () => void;
  /** Leaves the flow from the header. */
  onBack: () => void;
}

/** The last consent page: Kalshi's own agreements, then one submission. */
const KalshiTermsPage = ({
  documents,
  pageNumber,
  totalPages,
  busy,
  error,
  onAccept,
  onRetry,
  onPrevious,
  onBack,
}: KalshiTermsPageProps) => (
  <KalshiStepLayout
    onBack={onBack}
    loading={!documents && !error}
    caption={strings('kyc.verify_identity.step_indicator', {
      current: pageNumber,
      total: totalPages,
    })}
    title={strings('kyc.kalshi_onboarding.kalshi_terms_title')}
    body={strings('kyc.kalshi_onboarding.kalshi_terms_body')}
    error={error}
    busy={busy}
    primary={
      documents
        ? {
            label: strings('kyc.kalshi_onboarding.accept_and_submit'),
            onPress: onAccept,
          }
        : {
            label: strings('kyc.kalshi_onboarding.try_again'),
            onPress: onRetry,
          }
    }
    secondary={{
      label: strings('kyc.kalshi_onboarding.back'),
      onPress: onPrevious,
    }}
  >
    {documents?.map((kalshiDocument) => (
      <Button
        key={kalshiDocument.key}
        variant={ButtonVariant.Tertiary}
        size={ButtonSize.Sm}
        twClassName="mt-3 self-start"
        onPress={() => {
          void Linking.openURL(kalshiDocument.url);
        }}
      >
        {kalshiDocument.title}
      </Button>
    ))}
  </KalshiStepLayout>
);

export default KalshiTermsPage;
