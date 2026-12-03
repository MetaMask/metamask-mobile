import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
} from 'react-native';
import { baseStyles, fontStyles } from '../../../styles/common';
import Modal from 'react-native-modal';
import IconCheck from 'react-native-vector-icons/MaterialCommunityIcons';
import Device from '../../../util/device';
import { ThemeContext, mockTheme } from '../../../util/theme';
import PickerBase from '../../../component-library/components/Pickers/PickerBase';
import {
  HeaderStandard,
  FontWeight,
  Text as DesignSystemText,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

const ROW_HEIGHT = 35;
const createStyles = (theme) => {
  const { colors } = theme;

  return StyleSheet.create({
    pickerTrigger: {
      backgroundColor: colors.background.muted,
      // Prototype: 1px border.muted; padding trimmed 1px to keep the footprint.
      padding: 0,
      // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
      paddingTop: 11,
      // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
      paddingBottom: 11,
      // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
      paddingLeft: 15,
      // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
      paddingRight: 15,
      borderRadius: 9999,
      borderWidth: 1,
      borderColor: colors.border.muted,
    },
    selectedLabel: {
      flex: 1,
    },
    modal: {
      margin: 0,
      width: '100%',
      padding: 60,
    },
    modalView: {
      backgroundColor: theme.colors.background.elevated1,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: 10,
      maxHeight: Device.getDeviceHeight() - 120, // Subtract top and bottom padding
      borderWidth: 1,
      borderColor: colors.border.alternative,
    },
    list: {
      width: '100%',
    },
    optionButton: {
      paddingHorizontal: 16,
      paddingVertical: 4,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      height: ROW_HEIGHT,
    },
    optionLabel: {
      flex: 1,
      fontSize: 14,
      ...fontStyles.normal,
      color: colors.text.default,
    },
    icon: {
      // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
      paddingHorizontal: 10,
    },
    listWrapper: {
      flex: 1,
      // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
      paddingBottom: 10,
    },
  });
};

/**
 * @deprecated Please update your code to use `SelectButton` from `@metamask/design-system-react-native`.
 * The API may have changed — compare props before migrating.
 * @see {@link https://github.com/MetaMask/metamask-design-system/blob/main/packages/design-system-react-native/src/components/SelectButton/README.md}
 */
export default class SelectComponent extends PureComponent {
  static propTypes = {
    /**
     * Default value to show
     */
    defaultValue: PropTypes.string,
    /**
     * Label for the field
     */
    label: PropTypes.string,
    /**
     * Selected value
     */
    selectedValue: PropTypes.string,
    /**
     *  Available options
     */
    options: PropTypes.array,
    /**
     * Callback for value change
     */
    onValueChange: PropTypes.func,
    testID: PropTypes.string,
  };

  state = {
    pickerVisible: false,
  };

  scrollView = React.createRef();

  onValueChange = (val) => {
    this.props.onValueChange(val);
    setTimeout(() => {
      this.hidePicker();
    }, 1000);
  };

  hidePicker = () => {
    this.setState({ pickerVisible: false });
  };

  showPicker = () => {
    Keyboard.dismiss();
    this.setState({ pickerVisible: true });
    // If there are more options than 13 (number of items
    // that should fit in a normal screen)
    // then let's scroll to the selected item
    this.props.options.length > 13 &&
      this.props.options.forEach((item, i) => {
        if (item.value === this.props.selectedValue) {
          setTimeout(() => {
            this.scrollView &&
              this.scrollView.current &&
              this.scrollView.current.scrollTo({
                x: 0,
                y: i * ROW_HEIGHT,
                animated: true,
              });
          }, 100);
        }
      });
  };

  getSelectedValue = () => {
    const { options, selectedValue, defaultValue } = this.props;
    const el = options && options.filter((o) => o.value === selectedValue);
    if (el.length && el[0].label) {
      return el[0].label;
    }
    if (defaultValue) {
      return defaultValue;
    }
    return '';
  };

  renderDropdownSelector = () => {
    const theme = this.context || mockTheme;
    const { colors } = theme;
    const styles = createStyles(theme);

    return (
      <View style={baseStyles.flexGrow}>
        <PickerBase
          onPress={this.showPicker}
          testID={this.props.testID}
          style={styles.pickerTrigger}
        >
          <DesignSystemText
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
            style={styles.selectedLabel}
            numberOfLines={1}
          >
            {this.getSelectedValue()}
          </DesignSystemText>
        </PickerBase>
        <Modal
          isVisible={this.state.pickerVisible}
          onBackdropPress={this.hidePicker}
          onBackButtonPress={this.hidePicker}
          style={styles.modal}
          useNativeDriver
          backdropColor={colors.overlay.default}
          backdropOpacity={1}
        >
          <View style={styles.modalView}>
            <HeaderStandard
              title={this.props.label}
              onClose={this.hidePicker}
            />
            <ScrollView style={styles.list} ref={this.scrollView}>
              <View style={styles.listWrapper}>
                {this.props.options.map((option) => (
                  <TouchableOpacity
                    // eslint-disable-next-line react/jsx-no-bind
                    onPress={() => this.onValueChange(option.value)}
                    style={styles.optionButton}
                    key={option.key}
                  >
                    <Text style={styles.optionLabel} numberOfLines={1}>
                      {option.label}
                    </Text>
                    {this.props.selectedValue === option.value ? (
                      <IconCheck
                        style={styles.icon}
                        name="check"
                        size={24}
                        color={colors.primary.default}
                      />
                    ) : null}
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
        </Modal>
      </View>
    );
  };

  render = () => (
    <View style={baseStyles.flexGrow}>{this.renderDropdownSelector()}</View>
  );
}

SelectComponent.contextType = ThemeContext;
