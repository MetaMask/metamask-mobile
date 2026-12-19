import React from 'react';
import { Image } from 'react-native';
import { ButtonBase, FontWeight } from '@metamask/design-system-react-native';
import { useAssetFromTheme } from '../../../../../util/theme';

/* eslint-disable import-x/no-commonjs, @typescript-eslint/no-var-requires, @typescript-eslint/no-require-imports */
const ApplePayLogoLight = require('images/ApplePayLogo-light.png');
const ApplePayLogoDark = require('images/ApplePayLogo-dark.png');
/* eslint-enable import-x/no-commonjs, @typescript-eslint/no-var-requires, @typescript-eslint/no-require-imports */

const ApplePayButton = ({
  label,
  onPress,
}: {
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onPress: () => any;
  label: string;
}) => {
  const applePayLogo = useAssetFromTheme(ApplePayLogoLight, ApplePayLogoDark);
  // Apple's brand rules require the native Apple Pay look: a black button with
  // a white label in light theme, and the inverse in dark theme. This button is
  // a deliberate exception to the standard design-system Button variants.
  const applePayColors = useAssetFromTheme(
    { button: 'bg-black', text: 'text-white' },
    { button: 'bg-white', text: 'text-black' },
  );

  return (
    <ButtonBase
      isFullWidth
      onPress={onPress}
      textProps={{ fontWeight: FontWeight.Bold }}
      textClassName={(): string => applePayColors.text}
      className={applePayColors.button}
      endAccessory={<Image source={applePayLogo} />}
    >
      {label}
    </ButtonBase>
  );
};
export default ApplePayButton;
