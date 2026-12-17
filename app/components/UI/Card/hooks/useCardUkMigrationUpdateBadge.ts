import { useSelector } from 'react-redux';
import { CardProviderIds } from '../../../../core/Engine/controllers/card-controller/provider-types';
import { useCardUkMigrationState } from './useCardUkMigrationState';
import { useCardUsMigrationState } from './useCardUsMigrationState';
import { useIsImmersveMoneyAccountCountry } from './useImmersveFundingChannel';
import {
  selectCardActiveProviderId,
  selectCardCountryOfResidence,
  selectCardLinks,
  selectHasCompletedCardMigration,
} from '../../../../selectors/cardController';
import {
  getCardUkMigrationUpdateBadgeSeverity,
  isCardUkMigrationEligible,
  isCardUsMigrationEligible,
  type CardUkMigrationUpdateBadgeSeverity,
} from '../../../../selectors/featureFlagController/card';

/**
 * Resolves the Accounts menu update badge for an eligible UK or US migration.
 *
 * UK completion stays on the local sign-in record. US completion is an active
 * Immersve link, so a completed local record does not hide the US badge.
 */
export function useCardUkMigrationUpdateBadge(): CardUkMigrationUpdateBadgeSeverity | null {
  const activeProviderId = useSelector(selectCardActiveProviderId);
  const countryOfResidence = useSelector(selectCardCountryOfResidence);
  const hasCompletedMigration = useSelector(selectHasCompletedCardMigration);
  const cardLinks = useSelector(selectCardLinks);
  const { state } = useCardUkMigrationState();
  const { state: usState } = useCardUsMigrationState();
  const isMoneyAccountCountry =
    useIsImmersveMoneyAccountCountry(countryOfResidence);

  const isUkEligible = isCardUkMigrationEligible(state, {
    providerId: activeProviderId,
    regionCode: countryOfResidence,
    hasCompletedMigration,
  });
  if (isUkEligible) {
    return getCardUkMigrationUpdateBadgeSeverity(state);
  }

  const isUsEligible = isCardUsMigrationEligible(usState, {
    providerId: activeProviderId,
    regionCode: countryOfResidence,
    linksKnown: cardLinks !== null,
    hasActiveImmersveLink:
      cardLinks?.some(
        (link) =>
          link.provider === CardProviderIds.Immersve &&
          link.status === 'active',
      ) ?? false,
    hasOnboardingImmersveLink:
      cardLinks?.some(
        (link) =>
          link.provider === CardProviderIds.Immersve &&
          link.status === 'onboarding',
      ) ?? false,
    isMoneyAccountCountry,
  });

  return isUsEligible ? getCardUkMigrationUpdateBadgeSeverity(usState) : null;
}
