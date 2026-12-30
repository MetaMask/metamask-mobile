/* eslint-disable import-x/no-commonjs, react/prop-types -- Jest manual mock */

const React = require('react');
const { TouchableOpacity, View } = require('react-native');

class TrueSheet extends React.Component {
  state = { visible: false };

  present = jest.fn(async () => {
    this.setState({ visible: true });
    this.props.onDidPresent?.();
  });

  dismiss = jest.fn(async () => {
    this.setState({ visible: false });
    this.props.onDidDismiss?.();
  });

  render() {
    const { visible } = this.state;
    if (!visible) {
      return null;
    }

    const { children, testID, dismissible = true } = this.props;

    return React.createElement(
      View,
      { testID },
      children,
      dismissible &&
        React.createElement(TouchableOpacity, {
          testID: 'truesheet-swipe-close',
          onPress: () => {
            void this.dismiss();
          },
        }),
    );
  }
}

module.exports = { TrueSheet };
