'use strict';
import { createWebviewNavDetails } from '../../../util/navigation/webviewNavigation';
import React, { useEffect } from 'react';
import { Image, View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import Text from '../../Base/Text';
import NetInfo from '@react-native-community/netinfo';
import { baseStyles, fontStyles } from '../../../styles/common';
import PropTypes from 'prop-types';
import { strings } from '../../../../locales/i18n';
import StyledButton from '../../UI/StyledButton';
import { getOfflineModalNavbar } from '../../UI/Navbar';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import AndroidBackHandler from '../AndroidBackHandler';
import Device from '../../../util/device';
import AppConstants from '../../../core/AppConstants';
import { connect } from 'react-redux';
import { getInfuraBlockedSelector } from '../../../reducers/infuraAvailability';
import { useTheme } from '../../../util/theme';

const createStyles = (colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.default,
    },
    frame: {
      width: 200,
      height: 200,
      alignSelf: 'center',
      marginTop: 60,
    },
    content: {
      flex: 1,
      marginHorizontal: 16,
      justifyContent: 'center',
      marginVertical: 32,
    },
    title: {
      fontSize: 18,
      color: colors.text.default,
      marginBottom: 10,
      ...fontStyles.bold,
    },
    text: {
      fontSize: 12,
      color: colors.text.default,
      ...fontStyles.normal,
    },
    buttonContainer: {
      marginHorizontal: 16,
    },
  });

const astronautImage = require('../../../images/astronaut.png'); // eslint-disable-line import-x/no-commonjs

export const OfflineMode = ({ navigation, route, infuraBlocked }) => {
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const netinfo = NetInfo.useNetInfo();
  const isFocused = useIsFocused();

  useEffect(() => {
    if (
      route?.params?.autoDismissOnReconnect === true &&
      isFocused &&
      netinfo?.isConnected
    ) {
      navigation.pop();
    }
  }, [
    isFocused,
    navigation,
    netinfo?.isConnected,
    route?.params?.autoDismissOnReconnect,
  ]);

  const tryAgain = () => {
    if (netinfo?.isConnected) {
      navigation.pop();
    }
  };

  const learnMore = () => {
    navigation.navigate(
      ...createWebviewNavDetails({
        url: AppConstants.URLS.CONNECTIVITY_ISSUES,
      }),
    );
  };

  const action = () => {
    if (infuraBlocked) {
      learnMore();
    } else {
      tryAgain();
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <Image source={astronautImage} style={styles.frame} />
      <View style={styles.content}>
        <View style={baseStyles.flexGrow}>
          <Text bold centered style={styles.title}>
            {strings('offline_mode.title')}
          </Text>
          <Text centered style={styles.text}>
            {strings(`offline_mode.text`)}
          </Text>
        </View>
        <View style={styles.buttonContainer}>
          <StyledButton type={'blue'} onPress={action}>
            {strings(
              `offline_mode.${infuraBlocked ? 'learn_more' : 'try_again'}`,
            )}
          </StyledButton>
        </View>
      </View>
      {Device.isAndroid() && <AndroidBackHandler customBackPress={tryAgain} />}
    </SafeAreaView>
  );
};

OfflineMode.navigationOptions = ({ navigation }) =>
  getOfflineModalNavbar(navigation);

OfflineMode.propTypes = {
  /**
   * Object that represents the navigator
   */
  navigation: PropTypes.object,
  /**
   * Current route parameters
   */
  route: PropTypes.object,
  /**
   * Whether infura was blocked or not
   */
  infuraBlocked: PropTypes.bool,
};

const mapStateToProps = (state) => ({
  infuraBlocked: getInfuraBlockedSelector(state),
});

export default connect(mapStateToProps)(OfflineMode);
