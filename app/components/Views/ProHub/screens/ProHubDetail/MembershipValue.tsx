import React, { useCallback, useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import {
  Box,
  FontWeight,
  IconName,
  SectionDivider,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Routes from '../../../../../constants/navigation/Routes';
import { useProHubEarnings } from '../../hooks/useProHubEarnings';
import { useMembershipBannerModel } from '../../hooks/useMembershipBannerModel';
import type { ProHubDetailRoute } from '../../ProHub.constants';
import {
  formatMemberSince,
  formatSignedEarnings,
  hasPositiveEarnings,
} from '../../ProHub.utils';
import ProHubDetailHero from './ProHubDetailHero';
import ProHubDetailLayout from './ProHubDetailLayout';
import MembershipValueRow from './MembershipValueRow';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

const TEST_ID = ProHubDetailTestIds.MEMBERSHIP_VALUE;

interface ProductRow {
  id: 'money' | 'card' | 'swaps' | 'perps' | 'predict';
  iconName: IconName;
  labelKey: string;
  /** Text shown when the product has no earnings yet. */
  startKey: string;
  route: ProHubDetailRoute;
}

const PRODUCT_ROWS: ProductRow[] = [
  {
    id: 'money',
    iconName: IconName.Chart,
    labelKey: 'pro_hub.details.money_earnings',
    startKey: 'pro_hub.details.start_earning',
    route: Routes.PRO_HUB.MONEY_EARNINGS,
  },
  {
    id: 'card',
    iconName: IconName.Card,
    labelKey: 'pro_hub.details.card_earnings',
    startKey: 'pro_hub.details.get_card',
    route: Routes.PRO_HUB.CARD_EARNINGS,
  },
  {
    id: 'swaps',
    iconName: IconName.SwapVertical,
    labelKey: 'pro_hub.details.swaps_earnings',
    startKey: 'pro_hub.details.go_to_swaps',
    route: Routes.PRO_HUB.SWAPS_EARNINGS,
  },
  {
    id: 'perps',
    iconName: IconName.Candlestick,
    labelKey: 'pro_hub.details.perps_earnings',
    startKey: 'pro_hub.details.go_to_perps',
    route: Routes.PRO_HUB.PERPS_EARNINGS,
  },
  {
    id: 'predict',
    iconName: IconName.Predictions,
    labelKey: 'pro_hub.details.predict_earnings',
    startKey: 'pro_hub.details.go_to_predict',
    route: Routes.PRO_HUB.PREDICT_EARNINGS,
  },
];

const INCLUDED_ROWS = [
  {
    id: 'transaction_protection',
    iconName: IconName.SecurityTick,
    labelKey: 'pro_hub.also_included.transaction_protection.title',
    route: Routes.PRO_HUB.TRANSACTION_PROTECTION,
  },
  {
    id: 'priority_support',
    iconName: IconName.Messages,
    labelKey: 'pro_hub.also_included.priority_support.title',
    route: Routes.PRO_HUB.PRIORITY_SUPPORT,
  },
] as const;

/**
 * Lifetime value of the membership: total earned, the join month, and one row
 * for each benefit. A row with no earnings asks the user to start.
 */
const MembershipValue = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const earnings = useProHubEarnings();
  // The total is the Money interest, the same amount as the Pro Hub hero.
  const totalEarned = earnings.money;
  const { subscription } = useMembershipBannerModel();
  const memberSince = formatMemberSince(subscription);

  const hasEarnings = useMemo(
    () =>
      hasPositiveEarnings(totalEarned) ||
      PRODUCT_ROWS.some((row) => hasPositiveEarnings(earnings[row.id])),
    [earnings, totalEarned],
  );

  const handleOpen = useCallback(
    (route: ProHubDetailRoute) => navigation.navigate(route),
    [navigation],
  );

  return (
    <ProHubDetailLayout
      title={strings('pro_hub.membership_value')}
      testID={TEST_ID}
    >
      <ProHubDetailHero
        label={strings('pro_hub.details.total_earned')}
        value={totalEarned}
        screenTestId={TEST_ID}
      >
        {memberSince ? (
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextAlternative}
            testID={ProHubDetailTestIds.MEMBER_SINCE}
          >
            {strings('pro_hub.details.member_since', { date: memberSince })}
          </Text>
        ) : null}
      </ProHubDetailHero>

      <Box className="mb-6 mt-8">
        <SectionDivider marginVertical={0} />
      </Box>

      <Text
        variant={TextVariant.HeadingLg}
        color={TextColor.TextDefault}
        accessibilityRole="header"
        testID={ProHubDetailTestIds.MEMBERSHIP_TITLE}
      >
        {strings(
          hasEarnings
            ? 'pro_hub.details.membership_so_far_title'
            : 'pro_hub.details.maximize_title',
        )}
      </Text>

      <Box className="mt-2">
        {PRODUCT_ROWS.map((row) => {
          const earned = hasPositiveEarnings(earnings[row.id]);

          return (
            <MembershipValueRow
              key={row.id}
              id={row.id}
              iconName={row.iconName}
              label={strings(row.labelKey)}
              value={
                earned
                  ? formatSignedEarnings(earnings[row.id])
                  : strings(row.startKey)
              }
              tone={earned ? 'earned' : 'action'}
              onPress={() => handleOpen(row.route)}
            />
          );
        })}
        {INCLUDED_ROWS.map((row) => (
          <MembershipValueRow
            key={row.id}
            id={row.id}
            iconName={row.iconName}
            label={strings(row.labelKey)}
            onPress={() => handleOpen(row.route)}
          />
        ))}
      </Box>

      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        className="mt-6"
        testID={ProHubDetailTestIds.VALUES_NOTE}
      >
        {strings('pro_hub.details.values_note')}
      </Text>
    </ProHubDetailLayout>
  );
};

export default MembershipValue;
