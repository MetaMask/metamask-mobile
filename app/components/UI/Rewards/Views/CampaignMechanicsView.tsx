import React, { useMemo } from 'react';
import { View, ScrollView } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { Box, TextVariant } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import ErrorBoundary from '../../../Views/ErrorBoundary';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';
import CampaignHowItWorks from '../components/Campaigns/CampaignHowItWorks';
import ContentfulRichText, {
  isDocument,
} from '../components/ContentfulRichText/ContentfulRichText';
import { useRewardCampaigns } from '../hooks/useRewardCampaigns';
import { strings } from '../../../../../locales/i18n';
import useTrackRewardsPageView from '../hooks/useTrackRewardsPageView';
import { CampaignType } from '../../../../core/Engine/controllers/rewards-controller/types';
import MoneyAccountSweepstakesRulesAccordion from '../components/Campaigns/MoneyAccountSweepstakes/MoneyAccountSweepstakesRulesAccordion';

// ParamListBase requires an index signature, which interfaces don't support
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
type CampaignMechanicsRouteParams = {
  CampaignMechanics: { campaignId: string };
};

export const CAMPAIGN_MECHANICS_TEST_IDS = {
  CONTAINER: 'campaign-mechanics-container',
  HOW_IT_WORKS_SECTION: 'campaign-mechanics-how-it-works',
  NOTES_SECTION: 'campaign-mechanics-notes',
} as const;

const CampaignMechanicsView: React.FC = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<RouteProp<CampaignMechanicsRouteParams, 'CampaignMechanics'>>();
  const { campaignId } = route.params;

  const { campaigns } = useRewardCampaigns();
  const campaign = useMemo(
    () => campaigns.find((c) => c.id === campaignId) ?? null,
    [campaigns, campaignId],
  );

  useTrackRewardsPageView({
    page_type: 'ondo_campaign_help',
    campaign_id: campaignId,
  });

  const howItWorks = campaign?.details?.howItWorks ?? null;
  const notes = howItWorks?.notes ?? null;
  const isMoneyAccountSweepstakes =
    campaign?.type === CampaignType.MONEY_ACCOUNT_SWEEPSTAKES;

  return (
    <ErrorBoundary navigation={navigation} view="CampaignMechanicsView">
      <View
        style={tw.style('flex-1 bg-default')}
        testID={CAMPAIGN_MECHANICS_TEST_IDS.CONTAINER}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          title={strings('rewards.campaign_mechanics.title')}
          titleProps={{ variant: TextVariant.HeadingSm }}
          onBack={() => navigation.goBack()}
          backButtonProps={{ testID: 'campaign-mechanics-back-button' }}
          includesTopInset
        />
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            tw.style('py-4'),
            { paddingBottom: bottomInset + 16 },
          ]}
        >
          {howItWorks && !isMoneyAccountSweepstakes && (
            <Box
              twClassName="px-4"
              testID={CAMPAIGN_MECHANICS_TEST_IDS.HOW_IT_WORKS_SECTION}
            >
              <CampaignHowItWorks howItWorks={howItWorks} />
            </Box>
          )}

          {isDocument(notes) && isMoneyAccountSweepstakes && (
            <Box
              twClassName="px-4"
              testID={CAMPAIGN_MECHANICS_TEST_IDS.NOTES_SECTION}
            >
              <MoneyAccountSweepstakesRulesAccordion rulesDocument={notes} />
            </Box>
          )}

          {isDocument(notes) && !isMoneyAccountSweepstakes && (
            <Box
              twClassName="px-4"
              testID={CAMPAIGN_MECHANICS_TEST_IDS.NOTES_SECTION}
            >
              <ContentfulRichText document={notes} />
            </Box>
          )}
        </ScrollView>
      </View>
    </ErrorBoundary>
  );
};

export default CampaignMechanicsView;
