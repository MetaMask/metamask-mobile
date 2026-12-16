import React, { useCallback, useMemo } from 'react';
import { View, ScrollView } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Icon,
  IconName,
  IconColor,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useSelector } from 'react-redux';
import ErrorBoundary from '../../../Views/ErrorBoundary';
import RewardsErrorBanner from '../components/RewardsErrorBanner';
import CampaignViewHeader from '../components/Campaigns/CampaignViewHeader';
import PerpsTradingCampaignStatsHeader from '../components/Campaigns/PerpsTradingCampaignStatsHeader';
import { StatCell } from '../components/Campaigns/OndoCampaignStatsSummary';
import { useGetPerpsTradingCampaignLeaderboardPosition } from '../hooks/useGetPerpsTradingCampaignLeaderboardPosition';
import { useGetCampaignParticipantStatus } from '../hooks/useGetCampaignParticipantStatus';
import useTrackRewardsPageView from '../hooks/useTrackRewardsPageView';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import { selectCampaignById } from '../../../../reducers/rewards/selectors';
import { PERPS_QUALIFICATION_NOTIONAL_USD } from '../utils/perpsCampaignConstants';
import {
  formatRewardsTimeOnly,
  formatSignedUsd,
  formatUsd,
} from '../utils/formatUtils';
import { getCampaignStatus } from '../components/Campaigns/CampaignTile.utils';
import { CampaignOutcomeBanner } from '../components/Campaigns/CampaignOutcomeBanners';
import { usePerpsTradingCampaignParticipantOutcome } from '../hooks/usePerpsTradingCampaignParticipantOutcome';

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
type PerpsTradingCampaignStatsRouteParams = {
  RewardsPerpsTradingCampaignStats: { campaignId: string };
};

export const PERPS_CAMPAIGN_STATS_VIEW_TEST_IDS = {
  CONTAINER: 'perps-campaign-stats-view-container',
  PERFORMANCE_PNL: 'perps-campaign-stats-view-performance-pnl',
  PERFORMANCE_VOLUME: 'perps-campaign-stats-view-performance-volume',
  QUALIFIED_CARD: 'perps-campaign-stats-view-qualified-card',
  QUALIFY_FOR_RANK_CARD: 'perps-campaign-stats-view-qualify-for-rank-card',
  LAST_COMPUTED: 'perps-campaign-stats-view-last-computed',
} as const;

const CheckIcon: React.FC = () => (
  <Icon
    name={IconName.Check}
    size={IconSize.Sm}
    color={IconColor.SuccessDefault}
  />
);

const PerpsTradingCampaignStatsView: React.FC = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<
      RouteProp<
        PerpsTradingCampaignStatsRouteParams,
        'RewardsPerpsTradingCampaignStats'
      >
    >();
  const { campaignId } = route.params;

  useTrackRewardsPageView({
    page_type: 'perps_trading_campaign_stats',
    campaign_id: campaignId,
    enabled: Boolean(campaignId),
  });

  const selectCampaign = useMemo(
    () => selectCampaignById(campaignId),
    [campaignId],
  );
  const campaign = useSelector(selectCampaign);

  const { status: participantStatusData } =
    useGetCampaignParticipantStatus(campaignId);
  const isOptedIn = participantStatusData?.optedIn === true;

  const { position, isLoading, hasError, refetch } =
    useGetPerpsTradingCampaignLeaderboardPosition(
      isOptedIn ? campaignId : undefined,
    );

  const pnl =
    position != null && Number.isFinite(position.pnl) ? position.pnl : null;
  const volume =
    position != null && Number.isFinite(position.volume)
      ? position.volume
      : null;

  const pnlValue = pnl != null ? formatSignedUsd(pnl) : '—';
  const pnlColor =
    pnl != null
      ? pnl >= 0
        ? TextColor.SuccessDefault
        : TextColor.ErrorDefault
      : TextColor.TextDefault;

  const volumeValue = volume != null ? formatUsd(volume) : '—';
  const isEligible = position != null && position.eligible;
  const isPending = position != null && !position.eligible;

  const isCampaignComplete =
    campaign != null && getCampaignStatus(campaign) === 'complete';

  const minVolumeForEligibility =
    position?.minVolumeForEligibility ?? PERPS_QUALIFICATION_NOTIONAL_USD;

  const volumeGap =
    volume != null ? Math.max(0, minVolumeForEligibility - volume) : 0;

  const showQualifiedCard =
    !isCampaignComplete && isEligible && position != null;

  const showQualifyForRankCard =
    !isCampaignComplete && isPending && position != null && volumeGap > 0;

  const positionError = hasError && !position;

  const { outcome: participantOutcome } =
    usePerpsTradingCampaignParticipantOutcome(
      isCampaignComplete && isOptedIn ? campaignId : undefined,
    );

  const navigateToWinningView = useCallback(() => {
    navigation.navigate(Routes.REWARDS_PERPS_TRADING_CAMPAIGN_WINNING_VIEW, {
      campaignId,
      campaignName: campaign?.name ?? '',
    });
  }, [navigation, campaignId, campaign]);

  return (
    <ErrorBoundary navigation={navigation} view="PerpsTradingCampaignStatsView">
      <View
        style={tw.style('flex-1 bg-default')}
        testID={PERPS_CAMPAIGN_STATS_VIEW_TEST_IDS.CONTAINER}
      >
        <CampaignViewHeader
          title={strings('rewards.perps_trading_campaign.stats_title')}
          backButtonTestID="perps-stats-back-button"
          mechanicsButtonTestID="perps-stats-mechanics-button"
          hasCampaign={campaign != null}
          campaignId={campaignId}
        />
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: bottomInset + 16 }}
        >
          <Box className="p-4">
            <PerpsTradingCampaignStatsHeader
              position={position}
              isLoading={isLoading}
              showComputedAt={false}
              showPnl={false}
              isCampaignComplete={isCampaignComplete}
            />
          </Box>
          <Box className="my-1 border-b border-border-muted" />
          <Box className="gap-3 p-4">
            <Text variant={TextVariant.HeadingMd}>
              {strings('rewards.perps_trading_campaign.performance_title')}
            </Text>

            <Box flexDirection={BoxFlexDirection.Row}>
              <StatCell
                label={strings('rewards.perps_trading_campaign.label_pnl')}
                value={pnlValue}
                isLoading={isLoading}
                valueColor={pnlColor}
                testID={PERPS_CAMPAIGN_STATS_VIEW_TEST_IDS.PERFORMANCE_PNL}
              />
              {!isCampaignComplete ? (
                <StatCell
                  label={strings('rewards.perps_trading_campaign.label_volume')}
                  value={volumeValue}
                  isLoading={isLoading}
                  suffix={isEligible ? <CheckIcon /> : undefined}
                  testID={PERPS_CAMPAIGN_STATS_VIEW_TEST_IDS.PERFORMANCE_VOLUME}
                />
              ) : (
                <Box className="flex-1" />
              )}
            </Box>

            {showQualifiedCard && (
              <Box
                className="gap-2 rounded-xl bg-muted p-4"
                testID={PERPS_CAMPAIGN_STATS_VIEW_TEST_IDS.QUALIFIED_CARD}
              >
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                >
                  {strings(
                    'rewards.perps_trading_campaign.stats_qualified_title',
                  )}
                </Text>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                >
                  {strings(
                    'rewards.perps_trading_campaign.stats_qualified_description',
                  )}
                </Text>
              </Box>
            )}

            {showQualifyForRankCard && (
              <Box
                className="gap-2 rounded-xl bg-muted p-4"
                testID={
                  PERPS_CAMPAIGN_STATS_VIEW_TEST_IDS.QUALIFY_FOR_RANK_CARD
                }
              >
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  className="gap-2"
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                  >
                    {strings(
                      'rewards.perps_trading_campaign.stats_qualify_for_rank_title',
                    )}
                  </Text>
                </Box>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                >
                  {strings(
                    'rewards.perps_trading_campaign.stats_qualify_for_rank_description',
                    {
                      notionalRemaining: formatUsd(volumeGap),
                    },
                  )}
                </Text>
              </Box>
            )}

            {/* ── Last updated ── */}
            {position?.computedAt && (
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
                testID={PERPS_CAMPAIGN_STATS_VIEW_TEST_IDS.LAST_COMPUTED}
              >
                {strings('rewards.perps_trading_campaign.last_updated', {
                  time: formatRewardsTimeOnly(new Date(position.computedAt)),
                })}
              </Text>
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

            {/* ── Error banner ── */}
            {positionError && (
              <RewardsErrorBanner
                title={strings(
                  'rewards.perps_trading_campaign.stats_error_title',
                )}
                description={strings(
                  'rewards.perps_trading_campaign.stats_error_description',
                )}
                onConfirm={refetch}
                confirmButtonLabel={strings(
                  'rewards.perps_trading_campaign.stats_retry',
                )}
              />
            )}
          </Box>
        </ScrollView>
      </View>
    </ErrorBoundary>
  );
};

export default PerpsTradingCampaignStatsView;
