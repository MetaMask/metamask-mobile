import React from 'react';
import { CardMessageBoxType, type CardProvisioningView } from '../../../types';
import CardMessageBox from '../../../components/CardMessageBox/CardMessageBox';
import type { CardAlert } from '../../../../../../core/Engine/controllers/card-controller/provider-types';

interface CardAlertSectionProps {
  alerts: CardAlert[];
  onNavigateToSpendingLimit: () => void;
  onDismissSpendingLimitWarning?: () => void;
  onContinueVerification?: () => void;
  provisioningView?: CardProvisioningView;
}

const CardAlertSection = ({
  alerts,
  onNavigateToSpendingLimit,
  onDismissSpendingLimitWarning,
  onContinueVerification,
  provisioningView = 'provisioning',
}: CardAlertSectionProps) => (
  <>
    {alerts.map((cardAlert, index) => {
      switch (cardAlert.type) {
        case 'close_to_spending_limit':
          return (
            <CardMessageBox
              key={`${cardAlert.type}-${index}`}
              messageType={CardMessageBoxType.CloseSpendingLimit}
              onConfirm={onNavigateToSpendingLimit}
              onDismiss={onDismissSpendingLimitWarning}
            />
          );
        case 'kyc_pending':
          return (
            <CardMessageBox
              key={`${cardAlert.type}-${index}`}
              messageType={CardMessageBoxType.KYCPending}
            />
          );
        case 'kyc_action_required':
          return (
            <CardMessageBox
              key={`${cardAlert.type}-${index}`}
              messageType={CardMessageBoxType.KycReverify}
              onConfirm={onContinueVerification}
            />
          );
        case 'allowance_revoked':
          // Covered by the shared Enable card button — no banner.
          return null;
        case 'card_provisioning':
          if (
            provisioningView === 'reconciling' ||
            provisioningView === 'hidden'
          ) {
            return null;
          }
          if (provisioningView === 'kyc_under_review') {
            return (
              <CardMessageBox
                key={`${cardAlert.type}-${index}`}
                messageType={CardMessageBoxType.KYCPending}
              />
            );
          }
          return (
            <CardMessageBox
              key={`${cardAlert.type}-${index}`}
              messageType={CardMessageBoxType.CardProvisioning}
            />
          );
        default:
          return null;
      }
    })}
  </>
);

export default CardAlertSection;
