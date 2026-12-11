import React from 'react';
import { Image } from 'react-native';
import { Button, ButtonVariant } from '@metamask/design-system-react-native';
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

  return (
    <Button
      variant={ButtonVariant.Primary}
      isFullWidth
      onPress={onPress}
      endAccessory={<Image source={applePayLogo} />}
    >
      {label}
    </Button>
  );
};
export default ApplePayButton;
