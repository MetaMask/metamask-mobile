import React, { useCallback, useState } from 'react';
import {
  Alignment,
  Fit,
  RiveView,
  useRiveFile,
  type RiveError,
} from '@rive-app/react-native';
import {
  AvatarIcon,
  AvatarIconSeverity,
  AvatarIconSize,
  Box,
  IconName,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import Logger from '../../../../../util/Logger';
import verifiedCheck from '../../../../../animations/card_verified_check.riv';

// Same file, artboard and state machine as the QR sync success check
// (extension qr-sync: ui/pages/settings/sync-accounts/components/success-check-animation.tsx).
const ARTBOARD = 'Check';
const STATE_MACHINE = 'State Machine 1';

/** 3D check that plays once on mount: 104px tick inside a 144px box. */
const BankWithdrawSuccessCheck = () => {
  const tw = useTailwind();
  const { riveFile, error } = useRiveFile(verifiedCheck);
  const [hasViewError, setHasViewError] = useState(false);

  const handleError = useCallback((riveError: RiveError) => {
    Logger.error(
      new Error(riveError.message),
      `BankWithdrawSuccessCheck: Rive error (${riveError.type})`,
    );
    setHasViewError(true);
  }, []);

  if (error || hasViewError) {
    return (
      <Box
        className="items-center justify-center"
        style={tw.style('h-[144px] w-[144px]')}
      >
        <AvatarIcon
          iconName={IconName.Confirmation}
          severity={AvatarIconSeverity.Success}
          size={AvatarIconSize.Xl}
        />
      </Box>
    );
  }

  return (
    <Box
      className="items-center justify-center"
      style={tw.style('h-[144px] w-[144px]')}
      pointerEvents="none"
    >
      {riveFile ? (
        <RiveView
          file={riveFile}
          artboardName={ARTBOARD}
          stateMachineName={STATE_MACHINE}
          autoPlay
          fit={Fit.Contain}
          alignment={Alignment.Center}
          style={tw.style('h-[104px] w-[104px]')}
          onError={handleError}
        />
      ) : null}
    </Box>
  );
};

export default BankWithdrawSuccessCheck;
