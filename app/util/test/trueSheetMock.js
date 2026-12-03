/* global jest */
const React = require('react');
const { View } = require('react-native');

class TrueSheet extends React.Component {
  present = jest.fn(() => Promise.resolve());

  dismiss = jest.fn(() => Promise.resolve());

  render() {
    const { children, style } = this.props;
    return React.createElement(View, { style }, children);
  }
}

function TrueSheetProvider({ children }) {
  return children;
}

module.exports = { TrueSheet, TrueSheetProvider };
