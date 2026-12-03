import { Box, BoxFlexDirection } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { ImpactMoment, useHaptics } from '../../../../../../../util/haptics';
import React from 'react';
import Button, {
  ButtonSize,
  ButtonVariants,
} from '../../../../../../../component-library/components/Buttons/Button';
import { formatPrice } from '../../../../utils/format';

const QUICK_AMOUNTS = [20, 50, 100, 250] as const;

interface PredictQuickAmountsProps {
  onSelectAmount: (amount: number) => void;
  disabled?: boolean;
}

function PredictQuickAmounts({
  onSelectAmount,
  disabled = false,
}: PredictQuickAmountsProps) {
  const tw = useTailwind();
  const { playImpact } = useHaptics();

  return (
    <Box flexDirection={BoxFlexDirection.Row} className="gap-2 py-1">
      {QUICK_AMOUNTS.map((amount) => (
        <Button
          key={amount}
          variant={ButtonVariants.Secondary}
          size={ButtonSize.Md}
          label={formatPrice(amount)}
          onPress={async () => {
            playImpact(ImpactMoment.QuickAmountSelection);
            onSelectAmount(amount);
          }}
          isDisabled={disabled}
          style={tw.style('flex-1 h-11')}
        />
      ))}
    </Box>
  );
}

export default PredictQuickAmounts;
