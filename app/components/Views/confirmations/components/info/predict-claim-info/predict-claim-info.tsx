import React, { useCallback } from 'react';
import { View } from 'react-native';
import {
  PredictClaimAmount,
  PredictClaimAmountSkeleton,
} from '../../predict-confirmations/predict-claim-amount';
import { PredictClaimBackground } from '../../predict-confirmations/predict-claim-background';
import { useModalNavbar } from '../../../hooks/ui/useNavbar';
import { usePredictClaimConfirmationMetrics } from '../../../hooks/metrics/usePredictClaimConfirmationMetrics';
import ButtonIcon, {
  ButtonIconSizes,
} from '../../../../../../component-library/components/Buttons/ButtonIcon';
import { IconName } from '../../../../../../component-library/components/Icons/Icon';
import { useStyles } from '../../../../../../component-library/hooks';
import styleSheet from './predict-claim-info.styles';
import CapsuleGlass from '../../../../../../component-library/components-temp/CapsuleGlass';
import useClearConfirmationOnBackSwipe from '../../../hooks/ui/useClearConfirmationOnBackSwipe';

export function PredictClaimInfo() {
  useModalNavbar();
  usePredictClaimConfirmationMetrics();

  const rejectConfirmation = useClearConfirmationOnBackSwipe();

  return (
    <>
      <BackButton onReject={rejectConfirmation} />
      <PredictClaimBackground />
      <PredictClaimAmount />
    </>
  );
}

export function PredictClaimInfoSkeleton() {
  return (
    <>
      <PredictClaimBackground />
      <PredictClaimAmountSkeleton />
    </>
  );
}

/**
 * Intentionally not using navigation header as `headerTransparent` not rendering buttons on Android.
 */
function BackButton({ onReject }: { onReject: () => void }) {
  const { styles } = useStyles(styleSheet, {});

  const handleReject = useCallback(() => {
    onReject();
  }, [onReject]);

  return (
    <View style={styles.backButton}>
      <CapsuleGlass className="size-10 justify-center">
        <ButtonIcon
          size={ButtonIconSizes.Md}
          iconName={IconName.Close}
          onPress={handleReject}
          hitSlop={4}
        />
      </CapsuleGlass>
    </View>
  );
}
