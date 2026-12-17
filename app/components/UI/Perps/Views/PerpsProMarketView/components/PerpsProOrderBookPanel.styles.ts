import { StyleSheet } from 'react-native';

const styleSheet = StyleSheet.create({
  depthBar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  // Bars fill away from the outer edge of the screen, so they scale from
  // whichever side the column is pinned to.
  depthBarFromLeft: {
    transformOrigin: 'left',
  },
  depthBarFromRight: {
    transformOrigin: 'right',
  },
  interactiveRow: {
    height: 32,
  },
  viewToggleButton: {
    height: 32,
    justifyContent: 'center',
  },
  viewToggleBar: {
    height: 2,
    borderRadius: 1,
  },
  ratioBar: {
    height: 4,
    borderRadius: 999,
  },
});

export default styleSheet;
