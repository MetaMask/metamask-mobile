import React, { type ReactNode } from 'react';
import { Box, HeaderStandard } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import KalshiLogo from './assets/kalshi-logo.svg';

export const KalshiStepLayoutSelectorsIDs = {
  CONTAINER: 'kalshi-step-layout',
  BACK_BUTTON: 'kalshi-step-layout-back-button',
} as const;

interface KalshiStepLayoutProps {
  onBack: () => void;
  children?: ReactNode;
}

/** Frame of the Kalshi OTP steps: the logo and back button. */
const KalshiStepLayout = ({ onBack, children }: KalshiStepLayoutProps) => {
  const tw = useTailwind();

  return (
    <Box
      style={tw.style('flex-1 bg-default')}
      testID={KalshiStepLayoutSelectorsIDs.CONTAINER}
    >
      <HeaderStandard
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
        backButtonProps={{ testID: KalshiStepLayoutSelectorsIDs.BACK_BUTTON }}
      />
      {children}
    </Box>
  );
};

export default KalshiStepLayout;
