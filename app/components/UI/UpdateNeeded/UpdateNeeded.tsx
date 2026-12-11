import React, { useCallback, useRef, useEffect } from 'react';
import { View, Image, Linking, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import { createStyles } from './styles';
import { strings } from '../../../../locales/i18n';
import { createNavigationDetails } from '../../../util/navigation/navUtils';
import Routes from '../../../constants/navigation/Routes';
import { useTheme } from '../../../util/theme';
import ReusableModal, { ReusableModalRef } from '../ReusableModal';
import Logger from '../../../util/Logger';
import { MM_APP_STORE_LINK, MM_PLAY_STORE_LINK } from '../../../constants/urls';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { ScrollView } from 'react-native-gesture-handler';

import generateDeviceAnalyticsMetaData from '../../../util/metrics';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';
import {
  Button,
  ButtonVariant,
  IconName,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import HeaderBaseGlass from '../../../component-library/components-temp/HeaderBaseGlass';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';

/* eslint-disable import-x/no-commonjs, @typescript-eslint/no-var-requires, @typescript-eslint/no-require-imports */
const foxLogo = require('../../../images/branding/fox.png');
const metamaskName = require('../../../images/branding/metamask-name.png');

export const createUpdateNeededNavDetails = createNavigationDetails(
  Routes.MODAL.ROOT_MODAL_FLOW,
  Routes.MODAL.UPDATE_NEEDED,
);

const UpdateNeeded = () => {
  const { colors } = useTheme();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { trackEvent, createEventBuilder } = useAnalytics();
  const styles = createStyles(colors);
  const modalRef = useRef<ReusableModalRef | null>(null);

  useEffect(() => {
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.FORCE_UPGRADE_UPDATE_NEEDED_PROMPT_VIEWED,
      )
        .addProperties({
          ...generateDeviceAnalyticsMetaData(),
        })
        .build(),
    );
  }, [trackEvent, createEventBuilder]);

  const dismissModal = (cb?: () => void): void =>
    modalRef?.current?.dismissModal(cb);

  const triggerClose = () =>
    dismissModal(() => {
      trackEvent(
        createEventBuilder(
          MetaMetricsEvents.FORCE_UPGRADE_REMIND_ME_LATER_CLICKED,
        )
          .addProperties({
            ...generateDeviceAnalyticsMetaData(),
          })
          .build(),
      );
    });

  const openAppStore = useCallback(() => {
    const link = Platform.OS === 'ios' ? MM_APP_STORE_LINK : MM_PLAY_STORE_LINK;
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.FORCE_UPGRADE_UPDATE_TO_THE_LATEST_VERSION_CLICKED,
      )
        .addProperties({
          ...generateDeviceAnalyticsMetaData(),
          link,
        })
        .build(),
    );

    Linking.canOpenURL(link).then(
      (supported) => {
        if (supported) {
          void Linking.openURL(link);
        }
      },
      (err) => Logger.error(err, 'Unable to perform update'),
    );
  }, [trackEvent, createEventBuilder]);

  const onUpdatePressed = useCallback(() => {
    dismissModal(openAppStore);
  }, [openAppStore]);

  return (
    <ReusableModal ref={modalRef} style={styles.screen}>
      <HeaderBaseGlass
        isGlass={isGlassHeader}
        isFloating={false}
        applyStyleToContainer
        style={styles.header}
        includesTopInset
        className="h-auto"
        testID="update-needed-modal-header"
        endButtonIconProps={[
          {
            onPress: triggerClose,
            iconName: IconName.Close,
            testID: 'update-needed-modal-close-button',
          },
        ]}
      >
        <Image
          style={styles.headerLogo}
          source={metamaskName}
          resizeMode="contain"
        />
      </HeaderBaseGlass>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.images}>
          <Image
            source={foxLogo}
            style={styles.foxImage}
            resizeMethod="auto"
            resizeMode="contain"
          />
        </View>
        <Text variant={TextVariant.HeadingLg} style={styles.title}>
          {strings('update_needed.title')}
        </Text>
        <Text variant={TextVariant.BodyMd} style={styles.description}>
          {strings('update_needed.description')}
        </Text>
      </ScrollView>
      <View style={styles.actionButtonWrapper}>
        <Button
          variant={ButtonVariant.Primary}
          isFullWidth
          onPress={onUpdatePressed}
          style={styles.actionButton}
        >
          {strings('update_needed.primary_action')}
        </Button>
      </View>
    </ReusableModal>
  );
};

export default React.memo(UpdateNeeded);
