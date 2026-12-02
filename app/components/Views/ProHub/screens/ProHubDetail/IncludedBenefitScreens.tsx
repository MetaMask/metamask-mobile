import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { METAMASK_SUPPORT_URL } from '../../../../../constants/urls';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useOpenSocialSupport } from '../../../../UI/SocialFeed/hooks/useOpenSocialSupport';
import { useMembershipBannerModel } from '../../hooks/useMembershipBannerModel';
import { useProHubBenefitDetails } from '../../hooks/useProHubBenefitDetails';
import ProHubDetailLayout from './ProHubDetailLayout';
import ProHubDetailBody from './ProHubDetailBody';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

export const PrioritySupport = () => {
  // Opens the MetaMask help center after the support consent sheet.
  const openSupport = useOpenSocialSupport();
  const { subscription } = useMembershipBannerModel();
  const membershipId = subscription?.id;

  return (
    <ProHubDetailLayout
      title={strings('pro_hub.also_included.priority_support.title')}
      testID={ProHubDetailTestIds.PRIORITY_SUPPORT}
      cta={{
        label: strings('pro_hub.details.contact_support'),
        onPress: openSupport,
      }}
    >
      <ProHubDetailBody
        screenTestId={ProHubDetailTestIds.PRIORITY_SUPPORT}
        paragraphs={[
          strings('pro_hub.details.priority_support_body'),
          ...(membershipId
            ? [
                strings('pro_hub.details.priority_support_id', {
                  id: membershipId,
                }),
              ]
            : []),
        ]}
      />
    </ProHubDetailLayout>
  );
};

export const TransactionProtection = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { resetPhrase } = useProHubBenefitDetails();
  // TODO: point to the transaction protection article once it exists.
  const handleLearnMore = useCallback(() => {
    navigation.navigate(Routes.WEBVIEW.MAIN, {
      screen: Routes.WEBVIEW.SIMPLE,
      params: {
        url: METAMASK_SUPPORT_URL,
        title: strings('pro_hub.also_included.transaction_protection.title'),
      },
    });
  }, [navigation]);

  return (
    <ProHubDetailLayout
      title={strings('pro_hub.also_included.transaction_protection.title')}
      testID={ProHubDetailTestIds.TRANSACTION_PROTECTION}
      cta={{
        label: strings('pro_hub.details.learn_more'),
        onPress: handleLearnMore,
      }}
    >
      <ProHubDetailBody
        screenTestId={ProHubDetailTestIds.TRANSACTION_PROTECTION}
        paragraphs={[
          strings('pro_hub.details.transaction_protection_body', {
            reset: resetPhrase,
          }),
        ]}
      />
    </ProHubDetailLayout>
  );
};
