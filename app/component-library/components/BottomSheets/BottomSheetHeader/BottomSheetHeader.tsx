/* eslint-disable react/prop-types */

// Third party dependencies.
import React from 'react';

// External dependencies.
import { useStyles } from '../../../hooks';
import HeaderBase from '../../HeaderBase';
import CapsuleGlass from '../../../components-temp/CapsuleGlass';

import ButtonIcon, { ButtonIconSizes } from '../../Buttons/ButtonIcon';
import { IconName, IconColor } from '../../Icons/Icon';

// Internal dependencies.
import styleSheet from './BottomSheetHeader.styles';

import { BOTTOM_SHEET_HEADER_VARIANT_MAP } from './BottomSheetHeader.constants';
import {
  BottomSheetHeaderProps,
  BottomSheetHeaderVariant,
} from './BottomSheetHeader.types';

/**
 * @deprecated Please update your code to use `BottomSheetHeader` from `@metamask/design-system-react-native`.
 * The API may have changed - compare props before migrating.
 * @see {@link https://github.com/MetaMask/metamask-design-system/blob/main/packages/design-system-react-native/src/components/BottomSheetHeader/README.md}
 * @see {@link https://github.com/MetaMask/metamask-design-system/blob/main/packages/design-system-react-native/MIGRATION.md#bottomsheetheader-component Migration docs}
 */
const BottomSheetHeader: React.FC<BottomSheetHeaderProps> = ({
  style,
  children,
  onBack,
  backButtonProps,
  onClose,
  closeButtonProps,
  variant = BottomSheetHeaderVariant.Compact,
  ...props
}) => {
  const { styles } = useStyles(styleSheet, { style });
  // TMCU-1969 prototype: back and close sit in glass circles.
  const startAccessory = onBack && (
    <CapsuleGlass className="size-10 justify-center">
      <ButtonIcon
        iconName={IconName.ArrowLeft}
        iconColor={IconColor.Default}
        onPress={onBack}
        size={ButtonIconSizes.Md}
        hitSlop={4}
        {...backButtonProps}
      />
    </CapsuleGlass>
  );

  const endAccessory = onClose && (
    <CapsuleGlass className="size-10 justify-center">
      <ButtonIcon
        iconName={IconName.Close}
        iconColor={IconColor.Default}
        onPress={onClose}
        size={ButtonIconSizes.Md}
        hitSlop={4}
        {...closeButtonProps}
      />
    </CapsuleGlass>
  );

  const headerBaseVariant = BOTTOM_SHEET_HEADER_VARIANT_MAP[variant];

  return (
    <HeaderBase
      style={styles.base}
      startAccessory={startAccessory}
      endAccessory={endAccessory}
      variant={headerBaseVariant}
      {...props}
    >
      {children}
    </HeaderBase>
  );
};

export default BottomSheetHeader;
