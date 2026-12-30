import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';
import { Image, StyleSheet, View, Text } from 'react-native';
import { Button, ButtonVariant } from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { fontStyles } from '../../../styles/common';
import { ThemeContext, mockTheme } from '../../../util/theme';
import { WebviewErrorSelectorsIDs } from './WebviewError.testIds';

const createStyles = (colors) =>
  StyleSheet.create({
    wrapper: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.background.default,
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 99999999999999,
    },
    foxWrapper: {
      backgroundColor: colors.background.default,
      marginTop: -100,
      width: 110,
      marginBottom: 20,
      height: 110,
    },
    textWrapper: {
      width: 300,
      justifyContent: 'center',
      alignItems: 'center',
    },
    image: {
      alignSelf: 'center',
      width: 110,
      height: 110,
    },
    errorTitle: {
      color: colors.text.default,
      ...fontStyles.bold,
      fontSize: 18,
      marginBottom: 12,
    },
    errorMessage: {
      textAlign: 'center',
      color: colors.text.alternative,
      ...fontStyles.normal,
      fontSize: 14,
      marginBottom: 10,
    },
    errorInfo: {
      color: colors.text.muted,
      ...fontStyles.normal,
      fontSize: 12,
    },
    buttonWrapper: {
      width: 200,
      marginTop: 24,
    },
  });

/**
 * View that renders custom error page for the browser
 */
export default class WebviewError extends PureComponent {
  static propTypes = {
    /**
     * error info
     */
    error: PropTypes.oneOfType([PropTypes.object, PropTypes.bool]),
    /**
     * Function that reloads the page
     */
    returnHome: PropTypes.func,
  };

  static defaultProps = {
    error: false,
  };

  returnHome = () => {
    this.props.returnHome();
  };

  render() {
    const { error } = this.props;
    const colors = this.context.colors || mockTheme.colors;
    const styles = createStyles(colors);

    return error ? (
      <View style={styles.wrapper}>
        <View style={styles.foxWrapper}>
          <Image
            source={require('../../../images/branding/fox.png')}
            style={styles.image}
            resizeMethod={'auto'}
          />
        </View>
        <View style={styles.textWrapper}>
          <Text
            style={styles.errorTitle}
            testID={WebviewErrorSelectorsIDs.TITLE}
          >
            {strings('webview_error.title')}
          </Text>
          <Text
            style={styles.errorMessage}
            testID={WebviewErrorSelectorsIDs.MESSAGE}
          >
            {strings('webview_error.message')}
          </Text>
          {error.description ? (
            <Text style={styles.errorInfo}>{error.description}</Text>
          ) : null}
        </View>
        <View
          style={styles.buttonWrapper}
          testID={WebviewErrorSelectorsIDs.RETURN_BUTTON}
        >
          <Button
            variant={ButtonVariant.Primary}
            isFullWidth
            onPress={this.returnHome}
          >
            {strings('webview_error.return_home')}
          </Button>
        </View>
      </View>
    ) : null;
  }
}

WebviewError.contextType = ThemeContext;
