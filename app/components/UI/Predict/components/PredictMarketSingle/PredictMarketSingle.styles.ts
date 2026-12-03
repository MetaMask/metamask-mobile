import { StyleSheet } from 'react-native';
import { Theme } from '../../../../../util/theme/models';

const styleSheet = (params: {
  theme: Theme;
  vars: { isCarousel: boolean };
}) => {
  const { theme, vars } = params;

  return StyleSheet.create({
    marketContainer: {
      flexDirection: 'column',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      width: '100%',
      ...(vars.isCarousel && { height: '100%' }),
      backgroundColor: theme.colors.background.section,
      borderRadius: 12,
      // Prototype: every card gets a solid 1px border.muted (padding trimmed 1px);
      // carousel cards use a 16px radius to match the carousel's rounded-2xl clip.
      // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
      padding: 15,
      borderWidth: 1,
      borderColor: theme.colors.border.muted,
      ...(vars.isCarousel && { borderRadius: 16 }),
      marginTop: 0,
      marginBottom: vars.isCarousel ? 0 : 12,
    },
    marketHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      width: '100%',
    },
    yesPercentageContainer: {
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'center',
      minWidth: 60,
    },
    marketFooter: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'flex-end',
      width: '100%',
      marginTop: vars.isCarousel ? 0 : 8,
    },
    buttonContainer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      width: '100%',
      marginTop: 16,
    },
    buttonYes: {
      // Prototype: 1px border.muted tints the colored fill.
      borderWidth: 1,
      borderColor: theme.colors.border.muted,
      width: '48.5%',
      paddingVertical: 0,
      color: theme.colors.success.default,
      backgroundColor: theme.colors.success.muted,
    },
    buttonNo: {
      // Prototype: 1px border.muted tints the colored fill.
      borderWidth: 1,
      borderColor: theme.colors.border.muted,
      width: '48.5%',
      paddingVertical: 0,
      color: theme.colors.error.default,
      backgroundColor: theme.colors.error.muted,
    },
  });
};

export default styleSheet;
