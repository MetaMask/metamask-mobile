// Third party dependencies.
import { StyleSheet } from 'react-native';

// External dependencies.
import { Theme } from '../../../../util/theme/models';

/**
 * Style sheet input parameters.
 */
export interface ButtonPillStyleSheetVars {
  isDisabled: boolean;
  isPressed: boolean;
}

/**
 * Style sheet function for ButtonPill component
 *
 * @param params Style sheet params
 * @param params.theme Theme object
 * @param params.vars Arbitrary inputs this style sheet depends on
 * @returns StyleSheet object
 */
const styleSheet = (params: {
  theme: Theme;
  vars: ButtonPillStyleSheetVars;
}) => {
  const {
    theme: { colors },
    vars: { isPressed },
  } = params;

  return StyleSheet.create({
    base: {
      backgroundColor: colors.background.alternative,
      color: colors.text.default,
      alignItems: 'center',
      justifyContent: 'center',
      // 1px border.muted; padding trimmed 1px so the pill keeps its size
      // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
      paddingHorizontal: 7,
      // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
      paddingVertical: 3,
      borderRadius: 99,
      borderWidth: 1,
      borderColor: colors.border.muted,
      ...(isPressed && {
        backgroundColor: colors.background.alternativePressed,
      }),
    },
  });
};

export default styleSheet;
