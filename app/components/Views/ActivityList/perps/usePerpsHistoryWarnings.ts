import { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { PerpsProviderType } from '@metamask/perps-controller';
import { strings } from '../../../../../locales/i18n';
import {
  PERPS_FUNDING_KINDS,
  PERPS_FUNDS_KINDS,
  PERPS_ORDER_KINDS,
  PERPS_TRADE_KINDS,
  type ActivityKind,
} from '../../../../util/activity-adapters';
import {
  ActivityTypeFilter,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../../ActivityScreen/types';
import type {
  PerpsActivityHistoryFailure,
  PerpsActivityHistorySource,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../../ActivityDetails/templates/Perps/usePerpsActivityQuery';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { PROVIDER_DISPLAY_INFO } from '../../../UI/Perps/components/PerpsProviderSelector/PerpsProviderSelector.constants';

/**
 * Which list buckets an incomplete history read leaves missing rows in. Keyed
 * by the controller's failure source, so a new or renamed source fails to
 * compile here.
 */
const PERPS_HISTORY_SOURCE_KINDS = {
  fills: PERPS_TRADE_KINDS,
  orders: PERPS_ORDER_KINDS,
  funding: PERPS_FUNDING_KINDS,
  userHistory: PERPS_FUNDS_KINDS,
} as const satisfies Record<
  PerpsActivityHistorySource,
  readonly ActivityKind[]
>;

export interface PerpsHistoryWarning {
  key: string;
  title: string;
}

/**
 * Maps incomplete Perps history reads to the warnings shown above the list and
 * announces each warning once when it first appears, while the list is focused.
 */
export function usePerpsHistoryWarnings({
  typeFilter,
  subFilterKinds,
  isLoading,
  historyFailures,
  error,
}: {
  typeFilter?: ActivityTypeFilter;
  subFilterKinds?: ReadonlySet<ActivityKind>;
  isLoading: boolean;
  historyFailures?: PerpsActivityHistoryFailure[];
  error?: string | null;
}): { warnings: PerpsHistoryWarning[] } {
  const isFocused = useIsFocused();

  const warnings = useMemo(() => {
    if (typeFilter !== ActivityTypeFilter.Perps || isLoading) {
      return [];
    }

    const providers = new Set<PerpsProviderType | undefined>();
    for (const { source, providerId } of historyFailures ?? []) {
      if (
        subFilterKinds &&
        !PERPS_HISTORY_SOURCE_KINDS[source].some((kind) =>
          subFilterKinds.has(kind),
        )
      ) {
        continue;
      }
      providers.add(providerId);
    }
    if (error) {
      providers.add(undefined);
    }

    return [...providers].map((providerId) => ({
      key: providerId ?? 'perps-history',
      title: providerId
        ? strings('activity_view.perps_venue_unavailable', {
            venue: PROVIDER_DISPLAY_INFO[providerId].name,
          })
        : strings('activity_view.perps_history_unavailable'),
    }));
  }, [error, historyFailures, isLoading, subFilterKinds, typeFilter]);

  const announcedWarnings = useRef(new Set<string>());
  useEffect(() => {
    if (!isFocused) {
      return;
    }

    const newTitles = warnings
      .filter(({ key }) => !announcedWarnings.current.has(key))
      .map(({ title }) => title);
    announcedWarnings.current = new Set(warnings.map(({ key }) => key));

    if (newTitles.length > 0) {
      // Announce together so one venue warning doesn't interrupt another.
      AccessibilityInfo.announceForAccessibility(newTitles.join(' '));
    }
  }, [isFocused, warnings]);

  return { warnings };
}
