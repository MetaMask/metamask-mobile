import React from 'react';
import {
  ButtonIconSize,
  IconName,
  type ButtonIconProps,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import ButtonIconGlass from '../ButtonIconGlass';

export function ShareButton({
  ...buttonIconProps
}: Omit<ButtonIconProps, 'iconName'>) {
  return (
    <ButtonIconGlass
      isCapsule={false}
      size={ButtonIconSize.Md}
      accessibilityLabel={strings('browser.share')}
      {...buttonIconProps}
      iconName={IconName.Share}
    />
  );
}
