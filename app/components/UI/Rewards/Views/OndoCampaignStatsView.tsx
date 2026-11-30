import React, { useCallback, useMemo } from 'react';
import { View, ScrollView } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import {
  Box,
  BoxFlexDirection,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { CampaignOutcomeBanner } from '../components/Campaigns/CampaignOutcomeBanners';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ErrorBoundary from '../../../Views/ErrorBoundary';
import CampaignViewHeader from '../components/Campaigns/CampaignViewHeader';
import {
  StatCell,
  ONDO_CAMPAIGN_STATS_SUMMARY_TEST_IDS,
} from '../components/Campaigns/OndoCampaignStatsSummary';
import LeaderboardPositionHeader from '../components/Campaigns/LeaderboardPositionHeader';
import RewardsErrorBanner from '../components/RewardsErrorBanner';
import { getTierMinNetDeposit } from '../components/Campaigns/OndoLeaderboard.utils';
import type { OndoHoldingDetails } from '../../../../core/Engine/controllers/rewards-controller/types';
import { strings } from '../../../../../locales/i18n';
import { formatUsd, formatRewardsTimeOnly } from '../utils/formatUtils';
import { ONDO_GM_REQUIRED_QUALIFIED_DAYS } from '../utils/ondoCampaignConstants';
import { useOndoLeaderboardPositionDisplay } from '../hooks/useOndoLeaderboardPositionDisplay';
import { useOndoCampaignParticipantOutcome } from '../hooks/useOndoCampaignParticipantOutcome';
import { useGetOndoLeaderboardPosition } from '../hooks/useGetOndoLeaderboardPosition';
import { useGetOndoPortfolioPosition } from '../hooks/useGetOndoPortfolioPosition';
import { useGetCampaignParticipantStatus } from '../hooks/useGetCampaignParticipantStatus';
import { getCampaignStatus } from '../components/Campaigns/CampaignTile.utils';
import Routes from '../../../../constants/navigation/Routes';
import useTrackRewardsPageView from '../hooks/useTrackRewardsPageView';
import { selectCampaignById } from '../../../../reducers/rewards/selectors';

// ParamListBase requires an index signature, which interfaces don't support
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
type OndoCampaignStatsRouteParams = {
  OndoCampaignStats: { campaignId: string; campaignName?: string };
};

export const ONDO_CAMPAIGN_STATS_VIEW_TEST_IDS = {
  CONTAINER: 'ondo-campaign-stats-view-container',
  LAST_COMPUTED: 'ondo-campaign-stats-view-last-computed',
} as const;

const CheckIcon: React.FC = () => (
  <Icon
    name={IconName.Check}
    size={IconSize.Sm}
    color={IconColor.SuccessDefault}
  />
);

const OndoCampaignStatsView: React.FC = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<RouteProp<OndoCampaignStatsRouteParams, 'OndoCampaignStats'>>();
  const { campaignId, campaignName: routeCampaignName } = route.params;

  const selectCampaign = useMemo(
    () => selectCampaignById(campaignId),
    [campaignId],
  );

  useTrackRewardsPageView({
    page_type: 'ondo_campaign_status',
    campaign_id: campaignId,
  });

  const campaign = useSelector(selectCampaign);
  const isCampaignActive =
    campaign != null && getCampaignStatus(campaign) === 'active';

  const { status: participantStatusData } =
    useGetCampaignParticipantStatus(campaignId);
  const isOptedIn = participantStatusData?.optedIn === true;

  const {
    portfolio: portfolioData,
    isLoading: isPortfolioLoading,
    hasError: hasPortfolioError,
    refetch: refetchPortfolio,
  } = useGetOndoPortfolioPosition(isOptedIn ? campaignId : undefined);

  const {
    position: leaderboardPosition,
    isLoading: isLeaderboardPositionLoading,
    hasError: hasLeaderboardPositionError,
    refetch: refetchLeaderboardPosition,
  } = useGetOndoLeaderboardPosition(isOptedIn ? campaignId : undefined);

  const leaderboardLoading =
    isLeaderboardPositionLoading && !leaderboardPosition;
  const portfolioLoading = isPortfolioLoading && !portfolioData;

  const leaderboardError = hasLeaderboardPositionError && !leaderboardPosition;
  const portfolioError = hasPortfolioError && !portfolioData;

  const {
    isCampaignComplete,
    isPending,
    isQualified,
    isIneligible,
    rankValue,
    tierValue,
    returnValue: returnValueRaw,
    returnColor,
  } = useOndoLeaderboardPositionDisplay({
    campaign,
    position: leaderboardPosition,
    portfolioPnlPercent: portfolioData?.summary?.portfolioPnlPercent,
  });
  const returnValue = returnValueRaw ?? '-';

  const marketValue = portfolioData?.summary
    ? formatUsd(portfolioData.summary.totalCurrentValue)
    : '-';

  const netInflowValue = portfolioData?.summary
    ? formatUsd(portfolioData.summary.netDeposit)
    : '-';

  const totalInflowValue = portfolioData?.summary
    ? formatUsd(portfolioData.summary.totalUsdDeposited)
    : '-';

  const hasCashedOut = portfolioData?.summary
    ? parseFloat(portfolioData.summary.totalCashedOut) > 0
    : false;

  const outflowValue = portfolioData?.summary
    ? formatUsd(portfolioData.summary.totalCashedOut)
    : '-';

  const daysHeldValue = leaderboardPosition
    ? `${Math.min(
        leaderboardPosition.qualifiedDays,
        ONDO_GM_REQUIRED_QUALIFIED_DAYS,
      )}/${ONDO_GM_REQUIRED_QUALIFIED_DAYS}`
    : '-';

  const tierMinDeposit = useMemo(
    () =>
      leaderboardPosition && campaign && isCampaignActive
        ? getTierMinNetDeposit(
            (campaign.details as OndoHoldingDetails | null | undefined)?.tiers,
            leaderboardPosition.projectedTier,
          )
        : null,
    [campaign, leaderboardPosition, isCampaignActive],
  );

  const daysRemaining = leaderboardPosition
    ? Math.max(
        ONDO_GM_REQUIRED_QUALIFIED_DAYS - leaderboardPosition.qualifiedDays,
        0,
      )
    : 0;

  const showQualifyCard =
    isCampaignActive &&
    isPending &&
    !isIneligible &&
    daysRemaining > 0 &&
    tierMinDeposit != null;

  const { outcome: participantOutcome } = useOndoCampaignParticipantOutcome(
    isCampaignComplete && isOptedIn ? campaignId : undefined,
  );

  const navigateToWinningView = useCallback(() => {
    navigation.navigate(Routes.REWARDS_ONDO_CAMPAIGN_WINNING_VIEW, {
      campaignId,
      campaignName: campaign?.name ?? routeCampaignName ?? '',
    });
  }, [navigation, campaignId, campaign, routeCampaignName]);

  return (
    <ErrorBoundary navigation={navigation} view="OndoCampaignStatsView">
      <View
        style={tw.style('flex-1 bg-default')}
        testID={ONDO_CAMPAIGN_STATS_VIEW_TEST_IDS.CONTAINER}
      >
        <CampaignViewHeader
          title={strings('rewards.ondo_campaign_stats.title')}
          backButtonTestID="ondo-campaign-stats-back-button"
          mechanicsButtonTestID="campaign-stats-mechanics-button"
          hasCampaign={campaign != null}
          campaignId={campaignId}
        />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            tw.style('pb-4'),
            { paddingBottom: bottomInset + 16 },
          ]}
        >
          <Box twClassName="p-4">
            <LeaderboardPositionHeader
              rank={rankValue}
              tier={tierValue}
              isLoading={leaderboardLoading}
              isPending={!isCampaignComplete && isPending}
              isQualified={isQualified}
              isIneligible={!isCampaignComplete && isIneligible}
            />
          </Box>

          {/* ── Divider ── */}
          <Box twClassName="my-1 border-b border-border-muted" />
          <Box twClassName="p-4 gap-3">
            {/* ── Portfolio section ── */}
            <Text variant={TextVariant.HeadingMd}>
              {strings('rewards.ondo_campaign_stats.label_portfolio')}
            </Text>

            {/* Return | Market Value */}
            <Box flexDirection={BoxFlexDirection.Row}>
              <StatCell
                label={strings('rewards.ondo_campaign_stats.label_return')}
                value={returnValue}
                isLoading={portfolioLoading}
                valueColor={returnColor}
              />
              {!isCampaignComplete && (
                <StatCell
                  label={strings(
                    'rewards.ondo_campaign_stats.label_market_value',
                  )}
                  value={marketValue}
                  isLoading={portfolioLoading}
                  valueColor={returnColor}
                />
              )}
            </Box>

            {/* Net inflow | Outflow (or Days held when no outflow) */}
            {!isCampaignComplete && (
              <Box flexDirection={BoxFlexDirection.Row}>
                <StatCell
                  label={strings(
                    'rewards.ondo_campaign_stats.label_net_inflow',
                  )}
                  value={netInflowValue}
                  isLoading={portfolioLoading}
                  suffix={isQualified ? <CheckIcon /> : undefined}
                />
                {hasCashedOut ? (
                  <StatCell
                    label={strings('rewards.ondo_campaign_stats.label_outflow')}
                    value={outflowValue}
                    isLoading={portfolioLoading}
                  />
                ) : (
                  <StatCell
                    label={strings(
                      'rewards.ondo_campaign_stats.label_days_held',
                    )}
                    value={daysHeldValue}
                    isLoading={leaderboardLoading}
                    valueColor={TextColor.TextDefault}
                    suffix={isQualified ? <CheckIcon /> : undefined}
                  />
                )}
              </Box>
            )}

            {/* Total inflow | Days held (when outflow row present) */}
            {!isCampaignComplete && hasCashedOut && (
              <Box flexDirection={BoxFlexDirection.Row}>
                <StatCell
                  label={strings(
                    'rewards.ondo_campaign_stats.label_total_inflow',
                  )}
                  value={totalInflowValue}
                  isLoading={portfolioLoading}
                />
                <StatCell
                  label={strings('rewards.ondo_campaign_stats.label_days_held')}
                  value={daysHeldValue}
                  isLoading={leaderboardLoading}
                  valueColor={TextColor.TextDefault}
                  suffix={isQualified ? <CheckIcon /> : undefined}
                />
              </Box>
            )}

            {/* ── Outcome banner (campaign ended) ── */}
            {isCampaignComplete && participantOutcome && (
              <CampaignOutcomeBanner
                outcomeStatus={participantOutcome.outcomeStatus}
                winnerVerificationCode={
                  participantOutcome.winnerVerificationCode
                }
                onWinnerPress={navigateToWinningView}
              />
            )}

            {/* ── Qualify for rank card (static) ── */}
            {!isCampaignComplete && showQualifyCard && (
              <Box twClassName="bg-muted rounded-xl p-4 mt-2 gap-2">
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                >
                  {strings(
                    'rewards.ondo_campaign_leaderboard.qualify_for_rank_title',
                  )}
                </Text>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                >
                  {strings(
                    'rewards.ondo_campaign_leaderboard.qualify_for_rank_description',
                    {
                      minNetDeposit: formatUsd(tierMinDeposit ?? 0),
                      daysRemaining,
                    },
                  )}
                </Text>
              </Box>
            )}

            {/* ── You're qualified card ── */}
            {!isCampaignComplete &&
              !isIneligible &&
              isQualified &&
              tierMinDeposit != null && (
                <Box twClassName="bg-muted rounded-xl p-4 mt-2 gap-2">
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                  >
                    {strings('rewards.ondo_campaign_stats.qualified_title')}
                  </Text>
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {strings(
                      'rewards.ondo_campaign_stats.qualified_description',
                      { minNetDeposit: formatUsd(tierMinDeposit) },
                    )}
                  </Text>
                </Box>
              )}

            {/* ── Not eligible banner ── */}
            {!isCampaignComplete && isIneligible && (
              <Box
                twClassName="bg-muted rounded-xl p-4 mt-2 gap-2"
                testID={
                  ONDO_CAMPAIGN_STATS_SUMMARY_TEST_IDS.NOT_ELIGIBLE_BANNER
                }
              >
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                >
                  {strings('rewards.ondo_campaign_stats.not_eligible_title')}
                </Text>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                >
                  {strings(
                    'rewards.ondo_campaign_stats.not_eligible_description',
                    { days: ONDO_GM_REQUIRED_QUALIFIED_DAYS },
                  )}
                </Text>
              </Box>
            )}

            {/* ── Last updated ── */}
            {leaderboardPosition?.computedAt && (
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
              >
                {strings('rewards.ondo_campaign_leaderboard.updated_at', {
                  time: formatRewardsTimeOnly(
                    new Date(leaderboardPosition.computedAt),
                  ),
                })}
              </Text>
            )}

            {/* ── Error banner ── */}
            {(leaderboardError || portfolioError) && (
              <RewardsErrorBanner
                title={strings('rewards.ondo_campaign_stats.stats_error_title')}
                description={strings(
                  'rewards.ondo_campaign_stats.stats_error_description',
                )}
                onConfirm={() => {
                  refetchLeaderboardPosition();
                  refetchPortfolio();
                }}
                confirmButtonLabel={strings(
                  'rewards.ondo_campaign_stats.retry',
                )}
              />
            )}
          </Box>
        </ScrollView>
      </View>
    </ErrorBoundary>
  );
};

export default OndoCampaignStatsView;
