import React, { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon, IconName } from '@metamask/design-system-react-native';
import { useSelector } from 'react-redux';
import ReduxService from '../../../../core/redux';
import type { RootState } from '../../../../reducers';
import { selectReferralMeLocalizedText } from '../../../../reducers/rewardsMoney/selectors';
import { selectSessionProfileId } from '../../../../selectors/identity';
import type { CommissionEntryView } from '../../../../core/Engine/controllers/rewards-money-controller/types';
import { useOpenSocialPostComposer } from '../../../Views/SocialLeaderboard/hooks/useOpenSocialPostComposer';
import EarnPageHeader from '../components/Money/EarnPageHeader';
import { PerformanceCommissionRow } from '../components/Money/PerformanceActivityRows';
import RewardsMoneyListScreen from '../components/Money/RewardsMoneyListScreen';
import TradingActivityListView from '../components/Money/TradingActivityListView';
import { useCommissions } from '../hooks/useCommissions';

export const REWARDS_COPY_TRADING_VIEW_TEST_IDS = {
  CONTAINER: 'rewards-copy-trading-view',
  LIST: 'rewards-copy-trading-list',
  NOTICE: 'rewards-copy-trading-notice',
} as const;

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    marginBottom: 8,
    borderRadius: 16,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
});

const RewardsCopyTradingView: React.FC = () => {
  const profileId = useSelector(selectSessionProfileId);
  const storedProfileId = selectSessionProfileId(
    ReduxService.store.getState() as RootState,
  );
  const localizedText = useSelector((state: RootState) =>
    selectReferralMeLocalizedText(state, profileId),
  );
  const list = useCommissions(profileId);
  const { openComposer } = useOpenSocialPostComposer();
  const openComposerPress = useCallback(() => {
    openComposer();
  }, [openComposer]);

  const renderItem = useCallback(
    (item: CommissionEntryView) =>
      localizedText ? (
        <PerformanceCommissionRow item={item} localizedText={localizedText} />
      ) : null,
    [localizedText],
  );

  return (
    <RewardsMoneyListScreen
      view="RewardsCopyTradingView"
      title={localizedText?.tradingCommissionsSection ?? ''}
      testID={REWARDS_COPY_TRADING_VIEW_TEST_IDS.CONTAINER}
    >
      <View
        style={styles.notice}
        testID={REWARDS_COPY_TRADING_VIEW_TEST_IDS.NOTICE}
      >
        <Icon name={IconName.Info} />
        <Text style={styles.noticeText}>
          {storedProfileId
            ? localizedText?.copyTradingDescription
            : localizedText?.copyTradingEmptyDescription}
        </Text>
      </View>
      {profileId && localizedText ? (
        <TradingActivityListView
          testIDs={REWARDS_COPY_TRADING_VIEW_TEST_IDS}
          list={list}
          renderItem={renderItem}
          emptyDescription={localizedText.copyTradingEmptyDescription}
          emptyIconName={IconName.People}
          header={
            <EarnPageHeader
              profileId={profileId}
              localizedText={localizedText}
              title={localizedText.copyTradingInfoDescription}
              description={localizedText.copyTradingDescription}
              cta={{
                label: localizedText.copyTradingEmptyAction,
                onPress: openComposerPress,
              }}
              branch="earned_by_others"
              family="SOCIAL_FOLLOW_TRADE"
            />
          }
        />
      ) : null}
    </RewardsMoneyListScreen>
  );
};

export default RewardsCopyTradingView;
