import React, { type ReactNode } from 'react';
import { Box } from '@metamask/design-system-react-native';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import KalshiLogo from './assets/kalshi-logo.svg';

export const KalshiOtpLayoutSelectorsIDs = {
  CONTAINER: 'kalshi-otp-layout',
  BACK_BUTTON: 'kalshi-otp-layout-back-button',
} as const;

interface KalshiOtpLayoutProps {
  onBack: () => void;
  children?: ReactNode;
}

/** Frame of the Kalshi OTP steps: the logo and back button. */
const KalshiOtpLayout = ({ onBack, children }: KalshiOtpLayoutProps) => {
  const tw = useTailwind();

  return (
    <Box
      style={tw.style('flex-1 bg-default')}
      testID={KalshiOtpLayoutSelectorsIDs.CONTAINER}
    >
      <HeaderStandardGlass
        isFloating={false}
        title={
          <KalshiLogo
            width={70}
            height={18}
            name="kalshi-logo"
            accessibilityLabel="Kalshi"
          />
        }
        onBack={onBack}
        includesTopInset
        backButtonProps={{ testID: KalshiOtpLayoutSelectorsIDs.BACK_BUTTON }}
      />
      {children}
    </Box>
  );
};

export default KalshiOtpLayout;
