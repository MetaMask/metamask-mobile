import { IconName } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import {
  planKalshiRetry,
  type KalshiRetryField,
  type KalshiRetryPlan,
} from './kalshiRetryPlan';

export type KalshiStatusHeroArt = 'idScan' | 'cantVerify';

/** A row naming one thing to redo, under the body of a retry screen. */
export interface KalshiStatusScreenItem {
  id: string;
  icon: IconName;
  title: string;
  description: string;
}

export interface KalshiStatusScreenContent {
  art: KalshiStatusHeroArt;
  title: string;
  body: string;
  items?: KalshiStatusScreenItem[];
  primaryLabel: string;
  secondaryLabel?: string;
}

const COPY = 'kyc.kalshi_onboarding.status_screen';

const fieldItem = (field: KalshiRetryField): KalshiStatusScreenItem => ({
  id: field,
  icon: IconName.UserCheck,
  title: strings(`${COPY}.items.${field}`),
  description: strings(`${COPY}.bodies.details_${field}`),
});

const identityBody = ({ isResubmit }: KalshiRetryPlan) =>
  strings(`${COPY}.bodies.${isResubmit ? 'identity_again' : 'identity'}`);

const selfieBody = ({ isResubmit }: KalshiRetryPlan) =>
  strings(`${COPY}.bodies.${isResubmit ? 'selfie_again' : 'selfie'}`);

/** One row per group, and one per refused field. */
const listItems = (plan: KalshiRetryPlan): KalshiStatusScreenItem[] =>
  plan.groups.flatMap((group): KalshiStatusScreenItem[] => {
    switch (group) {
      case 'identity':
        return [
          {
            id: 'identity',
            icon: IconName.Card,
            title: strings(`${COPY}.items.identity`),
            description: identityBody(plan),
          },
        ];
      case 'selfie':
        return [
          {
            id: 'selfie',
            icon: IconName.FaceId,
            title: strings(`${COPY}.items.selfie`),
            description: selfieBody(plan),
          },
        ];
      case 'details':
        return plan.fields.map(fieldItem);
      default:
        return [];
    }
  });

const retryBody = (
  plan: KalshiRetryPlan,
): Pick<KalshiStatusScreenContent, 'body' | 'items'> => {
  switch (plan.screen) {
    case 'identity':
      return { body: identityBody(plan) };
    case 'selfie':
      return { body: selfieBody(plan) };
    case 'details':
      return plan.fields.length === 1
        ? { body: strings(`${COPY}.bodies.details_${plan.fields[0]}`) }
        : {
            body: strings(`${COPY}.bodies.details_multiple`),
            items: plan.fields.map(fieldItem),
          };
    case 'list':
      return { body: strings(`${COPY}.bodies.list`), items: listItems(plan) };
    case 'generic':
      return { body: strings(`${COPY}.bodies.generic`) };
  }
};

const RETRY_TITLE_KEY: Record<KalshiRetryPlan['screen'], string> = {
  identity: 'one_more_step',
  selfie: 'one_more_step',
  details: 'check_details',
  generic: 'generic',
  list: 'list',
};

/**
 * Returns the screen content for a terminal Kalshi KYC rejection (final, never
 * names the reason).
 *
 * @returns The rejected screen content.
 */
export const getKalshiRejectedScreenContent =
  (): KalshiStatusScreenContent => ({
    art: 'cantVerify',
    title: strings(`${COPY}.titles.rejected`),
    body: strings(`${COPY}.bodies.rejected`),
    primaryLabel: strings(`${COPY}.actions.got_it`),
  });

/**
 * Returns the screen content for an unexpected Kalshi onboarding error.
 *
 * @returns The error screen content.
 */
export const getKalshiErrorScreenContent = (): KalshiStatusScreenContent => ({
  art: 'cantVerify',
  title: strings('kyc.kalshi_onboarding.error_title'),
  body: strings('kyc.kalshi_onboarding.error_body'),
  primaryLabel: strings('kyc.kalshi_onboarding.try_again'),
});

/**
 * Maps retry reasons from kyc-api to one of the five Kalshi retry screens
 * (see `planKalshiRetry`). A step-up keeps the screen's body and rows and
 * swaps the title. Every screen continues into SumSub.
 *
 * @param reasons - Retry reasons returned by VendorOnboardingController.
 * @returns The retry screen content.
 */
export const getKalshiRetryScreenContent = (
  reasons?: readonly string[] | null,
): KalshiStatusScreenContent => {
  const plan = planKalshiRetry(reasons);
  const titleKey = plan.isStepUp ? 'step_up' : RETRY_TITLE_KEY[plan.screen];

  return {
    art: 'idScan',
    title: strings(`${COPY}.titles.${titleKey}`),
    ...retryBody(plan),
    primaryLabel: strings('kyc.kalshi_onboarding.continue'),
    secondaryLabel: strings('kyc.kalshi_onboarding.not_now'),
  };
};
