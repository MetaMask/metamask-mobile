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
import useMoneyPremiumVaultRate from '../../../../UI/Money/hooks/useMoneyPremiumVaultRate';
import { useProHubEarnings } from '../../hooks/useProHubEarnings';
import { useProHubBenefitDetails } from '../../hooks/useProHubBenefitDetails';
import { useMembershipBannerModel } from '../../hooks/useMembershipBannerModel';
import {
  TRADE_ALLOWANCE_IDS,
  type ProHubDetailRoute,
} from '../../ProHub.constants';
import {
  formatMemberSince,
  formatSignedEarnings,
  formatWholeUsd,
  hasPositiveEarnings,
} from '../../ProHub.utils';
import ProHubDetailHero from './ProHubDetailHero';
import ProHubDetailLayout from './ProHubDetailLayout';
import MembershipValueRow from './MembershipValueRow';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

const TEST_ID = ProHubDetailTestIds.MEMBERSHIP_VALUE;

/**
 * Full-width divider in a 40px band. The screen body has a 16px side padding,
 * so the negative margin lets the line reach both screen edges.
 */
const SectionDivide = ({
  className = '',
  testID,
}: {
  className?: string;
  testID?: string;
}) => (
  <Box className={`-mx-4 h-10 justify-center ${className}`} testID={testID}>
    <SectionDivider marginVertical={0} />
  </Box>
);

type ProductId = 'money' | 'card' | 'swaps' | 'perps' | 'predict';

interface ProductSection {
  id: 'benefits' | 'fees';
  titleKey: string;
  products: ProductId[];
}

const PRODUCT_SECTIONS: ProductSection[] = [
  {
    id: 'benefits',
    titleKey: 'pro_hub.your_benefits.title',
    products: ['money', 'card'],
  },
  {
    id: 'fees',
    titleKey: 'pro_hub.details.no_fees_title',
    products: ['swaps', 'perps', 'predict'],
  },
];

const PRODUCT_ROUTES: Record<ProductId, ProHubDetailRoute> = {
  money: Routes.PRO_HUB.MONEY_EARNINGS,
  card: Routes.PRO_HUB.CARD_EARNINGS,
  swaps: Routes.PRO_HUB.SWAPS_EARNINGS,
  perps: Routes.PRO_HUB.PERPS_EARNINGS,
  predict: Routes.PRO_HUB.PREDICT_EARNINGS,
};

interface IncludedRow {
  id: string;
  iconName: IconName;
  labelKey: string;
  subtitleKey: string;
  route: ProHubDetailRoute;
}

const INCLUDED_ROWS: IncludedRow[] = [
  {
    id: 'transaction_protection',
    iconName: IconName.SecurityTick,
    labelKey: 'pro_hub.also_included.transaction_protection.title',
    subtitleKey: 'pro_hub.details.transaction_protection_subtitle',
    route: Routes.PRO_HUB.TRANSACTION_PROTECTION,
  },
  {
    id: 'priority_support',
    iconName: IconName.Messages,
    labelKey: 'pro_hub.also_included.priority_support.title',
    subtitleKey: 'pro_hub.details.priority_support_subtitle',
    route: Routes.PRO_HUB.PRIORITY_SUPPORT,
  },
];

interface ProductCopy {
  label: string;
  subtitle: string;
}

/**
 * Label and subtitle of a product row. Swaps, Perps and Predictions change
 * their label to an action when the user has not earned yet. Money and Card
 * change their subtitle.
 */
const getProductCopy = (
  id: ProductId,
  earned: boolean,
  getAllowance: ReturnType<typeof useProHubBenefitDetails>['getAllowance'],
  rate: string | undefined,
): ProductCopy => {
  switch (id) {
    case 'money':
      return {
        label:
          rate === undefined
            ? strings('pro_hub.details.member_rate')
            : strings('pro_hub.details.apy_title', { rate }),
        subtitle: strings(
          earned
            ? 'pro_hub.details.money_subtitle_filled'
            : 'pro_hub.details.money_subtitle_empty',
        ),
      };
    case 'card':
      return {
        label: strings('pro_hub.details.card_back_title'),
        subtitle: strings(
          earned
            ? 'pro_hub.details.card_subtitle_filled'
            : 'pro_hub.details.card_subtitle_empty',
        ),
      };
    case 'swaps':
      return {
        label: strings(
          earned
            ? 'pro_hub.details.swaps_earnings'
            : 'pro_hub.details.go_to_swaps',
        ),
        subtitle: strings('pro_hub.details.up_to_per_month', {
          amount: formatWholeUsd(
            getAllowance(TRADE_ALLOWANCE_IDS.SWAPS).allowance,
          ),
        }),
      };
    case 'perps':
      return {
        label: strings(
          earned
            ? 'pro_hub.details.perps_earnings'
            : 'pro_hub.details.go_to_perps',
        ),
        subtitle: strings('pro_hub.details.up_to_per_month', {
          amount: formatWholeUsd(
            getAllowance(TRADE_ALLOWANCE_IDS.PERPS).allowance,
          ),
        }),
      };
    case 'predict':
      return {
        label: strings(
          earned
            ? 'pro_hub.details.predictions_title'
            : 'pro_hub.details.go_to_predict',
        ),
        subtitle: strings('pro_hub.details.trades_per_month', {
          count: getAllowance(TRADE_ALLOWANCE_IDS.PREDICT).allowance,
        }),
      };
  }
};

/**
 * Lifetime value of the membership: total earned, the join month, and one row
 * for each benefit. A row with no earnings shows no amount and asks the user
 * to start.
 */
const MembershipValue = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const earnings = useProHubEarnings();
  const { getAllowance } = useProHubBenefitDetails();
  // The Pro Hub screen under this one already polls the rate.
  const { ratePercentFormatted: rate } = useMoneyPremiumVaultRate({
    refetchInterval: false,
  });
  // The total is the Money interest, the same amount as the Pro Hub hero.
  const totalEarned = earnings.money;
  const { subscription } = useMembershipBannerModel();
  const memberSince = formatMemberSince(subscription);

  const hasEarnings = useMemo(
    () =>
      hasPositiveEarnings(totalEarned) ||
      PRODUCT_SECTIONS.some((section) =>
        section.products.some((id) => hasPositiveEarnings(earnings[id])),
      ),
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

      <SectionDivide className="mt-3" />

      <Text
        variant={TextVariant.HeadingLg}
        color={TextColor.TextDefault}
        accessibilityRole="header"
        className="mt-3"
        testID={ProHubDetailTestIds.MEMBERSHIP_TITLE}
      >
        {strings(
          hasEarnings
            ? 'pro_hub.details.membership_so_far_title'
            : 'pro_hub.details.maximize_title',
        )}
      </Text>

      {PRODUCT_SECTIONS.map((section, index) => (
        <React.Fragment key={section.id}>
          {/* A divider separates each section from the one above it. */}
          {index > 0 ? (
            <SectionDivide
              testID={ProHubDetailTestIds.SECTION_DIVIDER(section.id)}
            />
          ) : null}
          <Box className={index === 0 ? 'mt-9' : 'mt-3'}>
            <Text
              variant={TextVariant.HeadingMd}
              color={TextColor.TextDefault}
              accessibilityRole="header"
              testID={ProHubDetailTestIds.SECTION_HEADING(section.id)}
            >
              {strings(section.titleKey)}
            </Text>
            <Box className="mt-3">
              {section.products.map((id) => {
                const earned = hasPositiveEarnings(earnings[id]);
                const { label, subtitle } = getProductCopy(
                  id,
                  earned,
                  getAllowance,
                  rate,
                );

                return (
                  <MembershipValueRow
                    key={id}
                    id={id}
                    label={label}
                    subtitle={subtitle}
                    value={
                      earned ? formatSignedEarnings(earnings[id]) : undefined
                    }
                    onPress={() => handleOpen(PRODUCT_ROUTES[id])}
                  />
                );
              })}
            </Box>
          </Box>
        </React.Fragment>
      ))}

      <SectionDivide />

      <Text
        variant={TextVariant.HeadingMd}
        color={TextColor.TextDefault}
        accessibilityRole="header"
        className="mt-3"
        testID={ProHubDetailTestIds.SECTION_HEADING('included')}
      >
        {strings('pro_hub.also_included.title')}
      </Text>
      <Box className="mt-3">
        {INCLUDED_ROWS.map((row) => (
          <MembershipValueRow
            key={row.id}
            id={row.id}
            iconName={row.iconName}
            label={strings(row.labelKey)}
            subtitle={strings(row.subtitleKey)}
            onPress={() => handleOpen(row.route)}
          />
        ))}
        <MembershipValueRow
          id="orange_card"
          iconName={IconName.Card}
          label={strings(
            hasEarnings
              ? 'pro_hub.details.orange_card_title'
              : 'pro_hub.details.physical_card_title',
          )}
          subtitle={strings(
            hasEarnings
              ? 'pro_hub.details.orange_card_subtitle'
              : 'pro_hub.details.physical_card_subtitle',
          )}
          onPress={() => handleOpen(Routes.PRO_HUB.CARD_EARNINGS)}
        />
      </Box>

      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        className="mt-4"
        testID={ProHubDetailTestIds.VALUES_NOTE}
      >
        {strings('pro_hub.details.values_note')}
      </Text>
    </ProHubDetailLayout>
  );
};

export default MembershipValue;
