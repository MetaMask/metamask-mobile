import { StyleSheet } from 'react-native';
import type { Theme } from '../../../../../util/theme/models';

const styleSheet = (params: { theme: Theme }) => {
  const { theme } = params;
  const { colors } = theme;

  return StyleSheet.create({
    sectionTitle: {
      marginBottom: 12,
    },
    description: {
      color: colors.text.default,
    },
    collapsibleRow: {
      backgroundColor: colors.background.alternative,
      borderRadius: 8,
      marginBottom: 12,
    },
    collapsibleRowContent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: 16,
    },
    collapsibleRowText: {
      flex: 1,
      marginRight: 12,
    },
    collapsibleRowSubtitle: {
      color: colors.text.alternative,
      marginTop: 4,
    },
    collapsibleRowIcon: {
      color: colors.icon.default,
    },
    userDataBox: {
      backgroundColor: colors.background.alternative,
      padding: 12,
      marginBottom: 12,
    },
    userDataRow: {
      marginBottom: 8,
    },
    supportNotice: {
      color: colors.text.alternative,
    },
    checkboxSpacing: {
      height: 16,
    },
    linkText: {
      color: colors.primary.default,
      textDecorationLine: 'underline',
    },
  });
};

export default styleSheet;
