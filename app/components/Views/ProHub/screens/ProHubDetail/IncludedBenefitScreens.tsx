import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { METAMASK_SUPPORT_URL } from '../../../../../constants/urls';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useOpenSocialSupport } from '../../../../UI/SocialFeed/hooks/useOpenSocialSupport';
import ProHubDetailLayout from './ProHubDetailLayout';
import ProHubDetailPlaceholder from './ProHubDetailPlaceholder';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

export const PrioritySupport = () => {
  // Opens the MetaMask help center after the support consent sheet.
  const openSupport = useOpenSocialSupport();

  return (
    <ProHubDetailLayout
      title={strings('pro_hub.also_included.priority_support.title')}
      testID={ProHubDetailTestIds.PRIORITY_SUPPORT}
      cta={{
        label: strings('pro_hub.details.contact_support'),
        onPress: openSupport,
      }}
    >
      <ProHubDetailPlaceholder
        screenTestId={ProHubDetailTestIds.PRIORITY_SUPPORT}
        className="mt-0.5"
      />
    </ProHubDetailLayout>
  );
};

export const TransactionProtection = () => {
  const navigation = useNavigation<AppNavigationProp>();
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
      <ProHubDetailPlaceholder
        screenTestId={ProHubDetailTestIds.TRANSACTION_PROTECTION}
        className="mt-0.5"
      />
    </ProHubDetailLayout>
  );
};
