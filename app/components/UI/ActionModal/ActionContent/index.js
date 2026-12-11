import React from 'react';
import PropTypes from 'prop-types';
import { StyleSheet, View } from 'react-native';
import { Button, ButtonVariant } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useTheme } from '../../../../util/theme';

const createStyles = (theme) =>
  StyleSheet.create({
    viewWrapper: {
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'center',
      marginHorizontal: 24,
    },
    viewContainer: {
      width: '100%',
      backgroundColor: theme.colors.background.elevated1,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.colors.border.alternative,
    },
    actionHorizontalContainer: {
      flexDirection: 'row',
      padding: 16,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border.muted,
    },
    actionVerticalContainer: {
      flexDirection: 'column',
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    childrenContainer: {
      flexDirection: 'row',
      alignItems: 'center',
    },
  });

const PRIMARY_MODES = ['confirm', 'blue', 'sign'];
const TERTIARY_MODES = ['transparent', 'transparent-blue', 'warning-empty'];
const DANGER_MODES = ['danger', 'warning'];

const getButtonProps = (mode) => {
  if (DANGER_MODES.includes(mode)) {
    return { variant: ButtonVariant.Primary, isDanger: true };
  }
  if (PRIMARY_MODES.includes(mode)) {
    return { variant: ButtonVariant.Primary };
  }
  if (TERTIARY_MODES.includes(mode)) {
    return { variant: ButtonVariant.Tertiary };
  }
  return { variant: ButtonVariant.Secondary };
};

/**
 * View that renders the content of an action modal
 * The objective of this component is to reuse it in other places and not
 * only on ActionModal component
 */
export default function ActionContent({
  cancelTestID = '',
  confirmTestID = '',
  cancelText = strings('action_view.cancel'),
  children,
  confirmText = strings('action_view.confirm'),
  confirmDisabled = false,
  cancelButtonMode = 'neutral',
  cancelButtonDisabled = false,
  confirmButtonMode = 'warning',
  displayCancelButton = true,
  displayConfirmButton = true,
  onCancelPress,
  onConfirmPress,
  viewWrapperStyle = null,
  viewContainerStyle = null,
  actionContainerStyle,
  childrenContainerStyle = null,
  verticalButtons,
}) {
  const theme = useTheme();
  const styles = createStyles(theme);
  const buttonClassName = verticalButtons ? 'my-2' : 'm-2 flex-1';

  return (
    <View style={[styles.viewWrapper, viewWrapperStyle]}>
      <View style={[styles.viewContainer, viewContainerStyle]}>
        <View style={[styles.childrenContainer, childrenContainerStyle]}>
          {children}
        </View>
        <View
          style={[
            verticalButtons
              ? styles.actionVerticalContainer
              : styles.actionHorizontalContainer,
            actionContainerStyle,
          ]}
        >
          {displayCancelButton && (
            <Button
              {...getButtonProps(cancelButtonMode)}
              isDisabled={cancelButtonDisabled}
              testID={cancelTestID}
              onPress={onCancelPress}
              isFullWidth={verticalButtons}
              className={buttonClassName}
            >
              {cancelText}
            </Button>
          )}
          {displayConfirmButton && (
            <Button
              {...getButtonProps(confirmButtonMode)}
              isDisabled={confirmDisabled}
              testID={confirmTestID}
              onPress={onConfirmPress}
              isFullWidth={verticalButtons}
              className={buttonClassName}
            >
              {confirmText}
            </Button>
          )}
        </View>
      </View>
    </View>
  );
}

ActionContent.propTypes = {
  cancelButtonDisabled: PropTypes.bool,
  /**
   * TestID for the cancel button
   */
  cancelTestID: PropTypes.string,
  /**
   * TestID for the confirm button
   */
  confirmTestID: PropTypes.string,
  /**
   * Text to show in the cancel button
   */
  cancelText: PropTypes.string,
  /**
   * Content to display above the action buttons
   */
  children: PropTypes.node,
  /**
   * Type of button to show as the cancel button
   */
  cancelButtonMode: PropTypes.string,
  /**
   * Type of button to show as the confirm button
   */
  confirmButtonMode: PropTypes.string,
  /**
   * Whether confirm button is disabled
   */
  confirmDisabled: PropTypes.bool,
  /**
   * Text to show in the confirm button
   */
  confirmText: PropTypes.string,
  /**
   * Whether cancel button should be displayed
   */
  displayCancelButton: PropTypes.bool,
  /**
   * Whether confirm button should be displayed
   */
  displayConfirmButton: PropTypes.bool,
  /**
   * Called when the cancel button is clicked
   */
  onCancelPress: PropTypes.func,
  /**
   * Called when the confirm button is clicked
   */
  onConfirmPress: PropTypes.func,
  /**
   * View wrapper style
   */
  viewWrapperStyle: PropTypes.object,
  /**
   * View container style
   */
  viewContainerStyle: PropTypes.object,
  /**
   * Action container style
   */
  actionContainerStyle: PropTypes.object,
  /**
   * Whether buttons are rendered vertically
   */
  verticalButtons: PropTypes.bool,
  /**
   * Children container style
   */
  childrenContainerStyle: PropTypes.object,
};
