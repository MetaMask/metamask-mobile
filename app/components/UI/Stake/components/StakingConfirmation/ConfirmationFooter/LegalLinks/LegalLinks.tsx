import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../../core/NavigationService/types';
import { View, TouchableOpacity } from 'react-native';
import { strings } from '../../../../../../../../locales/i18n';
import {
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import AppConstants from '../../../../../../../core/AppConstants';
import { useStyles } from '../../../../../../hooks/useStyles';
import styleSheet from './LegalLinks.styles';
import createWebviewNavDetails from '../../../../../../Views/SimpleWebview/SimpleWebview.types';

const FooterLegalLinks = () => {
  const { styles } = useStyles(styleSheet, {});

  const navigation = useNavigation<AppNavigationProp>();

  const handleNavigateToWebView = (url: string) =>
    navigation.navigate(...createWebviewNavDetails({ url }));

  return (
    <View style={styles.termsOfServiceButtonGroup}>
      <TouchableOpacity
        activeOpacity={0.5}
        onPress={() =>
          handleNavigateToWebView(AppConstants.URLS.TERMS_AND_CONDITIONS)
        }
        style={styles.legalLink}
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.PrimaryDefault}
        >
          {strings('stake.terms_of_service')}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        activeOpacity={0.5}
        onPress={() =>
          handleNavigateToWebView(AppConstants.URLS.STAKING_RISK_DISCLOSURE)
        }
        style={styles.legalLink}
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.PrimaryDefault}
        >
          {strings('stake.risk_disclosure')}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

export default FooterLegalLinks;
