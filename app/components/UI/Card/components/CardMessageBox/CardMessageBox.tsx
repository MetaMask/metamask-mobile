import React, { useMemo } from 'react';
import {
  BannerAlert,
  Box,
  BoxFlexDirection,
  BannerAlertSeverity,
  Button,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import {
  CardMessageBoxType,
  CardMessageBoxVariant,
  type CardSetupStep,
} from '../../types';
import { strings } from '../../../../../../locales/i18n';
import { FLAT_BANNER_ALERT_STYLE } from '../../../shared/flatBannerAlertStyle';

interface CardMessageBoxProps {
  messageType: CardMessageBoxType;
  onConfirm?: () => void;
  onConfirmLoading?: boolean;
  onDismiss?: () => void;
  /** Maps to BannerAlert close (X). Prefer this for dismissible home banners. */
  onClose?: () => void;
  values?: Record<string, string | number>;
}

interface MessageConfig {
  variant: CardMessageBoxVariant;
  title: string;
  description?: string;
  confirmButtonLabel?: string;
}

const SEVERITY_MAP: Record<CardMessageBoxVariant, BannerAlertSeverity> = {
  [CardMessageBoxVariant.Warning]: BannerAlertSeverity.Warning,
  [CardMessageBoxVariant.Info]: BannerAlertSeverity.Info,
  [CardMessageBoxVariant.Danger]: BannerAlertSeverity.Danger,
};

const SETUP_INCOMPLETE_DESCRIPTION_KEYS = {
  contact: 'card.card_home.messages.setup_incomplete.descriptions.contact',
  kyc: 'card.card_home.messages.setup_incomplete.descriptions.kyc',
  expected_spend:
    'card.card_home.messages.setup_incomplete.descriptions.expected_spend',
  funding: 'card.card_home.messages.setup_incomplete.descriptions.funding',
  rejected: 'card.card_home.messages.setup_incomplete.descriptions.rejected',
} as const satisfies Record<CardSetupStep, string>;

function setupIncompleteDescription(step: string | number | undefined): string {
  const descriptionKey =
    typeof step === 'string' && step in SETUP_INCOMPLETE_DESCRIPTION_KEYS
      ? SETUP_INCOMPLETE_DESCRIPTION_KEYS[step as CardSetupStep]
      : SETUP_INCOMPLETE_DESCRIPTION_KEYS.kyc;
  return strings(descriptionKey);
}

const CardMessageBox = ({
  messageType,
  onConfirm,
  onConfirmLoading,
  onDismiss,
  onClose,
  values,
}: CardMessageBoxProps) => {
  const messageConfigs: Record<CardMessageBoxType, MessageConfig> = useMemo(
    () => ({
      [CardMessageBoxType.CloseSpendingLimit]: {
        variant: CardMessageBoxVariant.Warning,
        title: strings('card.card_home.warnings.close_spending_limit.title'),
        description: strings(
          'card.card_home.warnings.close_spending_limit.description',
        ),
        confirmButtonLabel: strings(
          'card.card_home.warnings.close_spending_limit.confirm_button_label',
        ),
      },
      [CardMessageBoxType.KYCPending]: {
        variant: CardMessageBoxVariant.Info,
        title: strings('card.card_home.warnings.kyc_pending.title'),
        description: strings('card.card_home.warnings.kyc_pending.description'),
      },
      [CardMessageBoxType.Blocked]: {
        variant: CardMessageBoxVariant.Warning,
        title: strings('card.card_home.warnings.blocked.title'),
        description: strings('card.card_home.warnings.blocked.description'),
      },
      [CardMessageBoxType.CardProvisioning]: {
        variant: CardMessageBoxVariant.Info,
        title: strings('card.card_home.messages.card_provisioning.title'),
        description: strings(
          'card.card_home.messages.card_provisioning.description',
        ),
      },
      [CardMessageBoxType.AuthPrompt]: {
        variant: CardMessageBoxVariant.Info,
        title: strings('card.card_authentication.auth_prompt_info'),
      },
      [CardMessageBoxType.CashbackFundingRequired]: {
        variant: CardMessageBoxVariant.Warning,
        title: strings('card.cashback_screen.funding_required.title'),
        description: strings(
          'card.cashback_screen.funding_required.description',
        ),
        confirmButtonLabel: strings(
          'card.cashback_screen.funding_required.confirm_button_label',
        ),
      },
      [CardMessageBoxType.CashbackMoneyAccountRequired]: {
        variant: CardMessageBoxVariant.Warning,
        title: strings('card.cashback_screen.money_account_required.title'),
        description: strings(
          'card.cashback_screen.money_account_required.description',
        ),
        confirmButtonLabel: strings(
          'card.cashback_screen.money_account_required.confirm_button_label',
        ),
      },
      [CardMessageBoxType.CreditFundingRequired]: {
        variant: CardMessageBoxVariant.Warning,
        title: strings('card.credit_screen.funding_required.title'),
        description: strings('card.credit_screen.funding_required.description'),
        confirmButtonLabel: strings(
          'card.credit_screen.funding_required.confirm_button_label',
        ),
      },
      [CardMessageBoxType.CreditMoneyAccountRequired]: {
        variant: CardMessageBoxVariant.Warning,
        title: strings('card.credit_screen.money_account_required.title'),
        description: strings(
          'card.credit_screen.money_account_required.description',
        ),
        confirmButtonLabel: strings(
          'card.credit_screen.money_account_required.confirm_button_label',
        ),
      },
      [CardMessageBoxType.CreditAvailable]: {
        variant: CardMessageBoxVariant.Info,
        title: strings('card.credit_banner.title', values),
        description: strings('card.credit_banner.description'),
        confirmButtonLabel: strings('card.credit_banner.confirm_button_label'),
      },
      [CardMessageBoxType.CreditAvailableNoMoneyAccount]: {
        variant: CardMessageBoxVariant.Info,
        title: strings('card.credit_banner.title', values),
        description: strings('card.credit_banner.description_no_money_account'),
        confirmButtonLabel: strings('card.credit_banner.confirm_button_label'),
      },
      [CardMessageBoxType.UkMigrationSoft]: {
        variant: CardMessageBoxVariant.Warning,
        title: strings('card.uk_migration_soft.title'),
        description: values?.deadline
          ? strings('card.uk_migration_soft.description', values)
          : strings('card.uk_migration_soft.description_no_deadline'),
        confirmButtonLabel: strings(
          'card.uk_migration_soft.confirm_button_label',
        ),
      },
      [CardMessageBoxType.UkMigrationRequired]: {
        variant: CardMessageBoxVariant.Warning,
        title: strings('card.uk_migration_required.title'),
        description: strings('card.uk_migration_required.description'),
        confirmButtonLabel: strings(
          'card.uk_migration_required.confirm_button_label',
        ),
      },
      [CardMessageBoxType.UsMigrationSoft]: {
        variant: CardMessageBoxVariant.Danger,
        title: strings('card.us_migration_soft.title'),
        description: strings('card.us_migration_soft.description'),
        confirmButtonLabel: strings(
          'card.us_migration_soft.confirm_button_label',
        ),
      },
      [CardMessageBoxType.UsMigrationRequired]: {
        variant: CardMessageBoxVariant.Danger,
        title: strings('card.us_migration_required.title'),
        description: strings('card.us_migration_required.description'),
        confirmButtonLabel: strings(
          'card.us_migration_required.confirm_button_label',
        ),
      },
      [CardMessageBoxType.WalletVerificationPending]: {
        variant: CardMessageBoxVariant.Warning,
        title: strings('card.push_provisioning.verification_pending_title'),
        description: strings(
          'card.push_provisioning.verification_pending_description',
          values,
        ),
        confirmButtonLabel: strings(
          'card.push_provisioning.open_in_apple_wallet',
        ),
      },
      [CardMessageBoxType.SetupIncomplete]: {
        variant: CardMessageBoxVariant.Warning,
        // A rejection is final, so it must not read as a step to finish.
        title: strings(
          values?.step === 'rejected'
            ? 'card.card_home.messages.setup_incomplete.rejected_title'
            : 'card.card_home.messages.setup_incomplete.title',
        ),
        description: setupIncompleteDescription(values?.step),
        confirmButtonLabel: strings(
          values?.step === 'rejected'
            ? 'card.card_home.messages.setup_incomplete.rejected_confirm_button_label'
            : 'card.card_home.messages.setup_incomplete.confirm_button_label',
        ),
      },
      [CardMessageBoxType.KycReverify]: {
        variant: CardMessageBoxVariant.Warning,
        title: strings('card.card_home.messages.kyc_reverify.title'),
        description: strings(
          'card.card_home.messages.kyc_reverify.description',
        ),
        confirmButtonLabel: strings(
          'card.card_home.messages.kyc_reverify.confirm_button_label',
        ),
      },
    }),
    [values],
  );

  const config = messageConfigs[messageType];

  return (
    <BannerAlert
      severity={SEVERITY_MAP[config.variant]}
      title={config.title}
      description={config.description}
      style={FLAT_BANNER_ALERT_STYLE}
      testID="card-message-box"
      onClose={onClose}
    >
      {(onConfirm || onDismiss) && (
        <Box
          flexDirection={BoxFlexDirection.Row}
          gap={2}
          className="mt-4"
          testID="card-message-box-actions"
        >
          {onDismiss && (
            <Button
              variant={ButtonVariant.Secondary}
              onPress={onDismiss}
              testID="dismiss-button"
            >
              {strings('card.card_spending_limit.dismiss')}
            </Button>
          )}
          {config.confirmButtonLabel && onConfirm ? (
            <Button
              variant={ButtonVariant.Primary}
              onPress={onConfirm}
              isLoading={onConfirmLoading}
              isDisabled={onConfirmLoading}
              testID="confirm-button"
            >
              {config.confirmButtonLabel}
            </Button>
          ) : null}
        </Box>
      )}
    </BannerAlert>
  );
};

export default CardMessageBox;
