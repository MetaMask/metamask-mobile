import React from 'react';
import { strings } from '../../../../../../locales/i18n';
import {
  Box,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import { PriceImpactModalType } from './constants';

export interface PriceImpactFooterProps {
  type: PriceImpactModalType;
  onProceedThroughWarning: () => void;
  onClose: () => void;
  loading: boolean;
  isProceedThroughWarningDisabled?: boolean;
}

export function PriceImpactFooter({
  type,
  onProceedThroughWarning,
  onClose,
  loading,
  isProceedThroughWarningDisabled = false,
}: PriceImpactFooterProps) {
  if (type === PriceImpactModalType.Execution) {
    return (
      <Box padding={4} flexDirection={BoxFlexDirection.Row} gap={2}>
        <Box className="flex-1">
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            onPress={onProceedThroughWarning}
            isFullWidth
            isLoading={loading}
            disabled={loading || isProceedThroughWarningDisabled}
          >
            {strings('bridge.proceed')}
          </Button>
        </Box>
        <Box className="flex-1">
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            onPress={onClose}
            isFullWidth
            disabled={loading}
          >
            {strings('bridge.cancel')}
          </Button>
        </Box>
      </Box>
    );
  }

  return (
    <Box padding={4}>
      <Button
        variant={ButtonVariant.Primary}
        size={ButtonSize.Lg}
        onPress={onClose}
        isFullWidth
      >
        {strings('bridge.got_it')}
      </Button>
    </Box>
  );
}
