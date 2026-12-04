import React from 'react';
import { Box, TextField } from '@metamask/design-system-react-native';
import { KalshiOnboardingTestIds } from '../KalshiOnboarding.testIds';

interface KalshiStepInputProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType: 'email-address' | 'phone-pad' | 'number-pad';
}

/** The single field of an address or code page. */
const KalshiStepInput = ({
  value,
  onChangeText,
  placeholder,
  keyboardType,
}: KalshiStepInputProps) => (
  <Box twClassName="mt-6">
    <TextField
      testID={KalshiOnboardingTestIds.INPUT}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      inputProps={{
        autoCapitalize: 'none',
        autoCorrect: false,
        keyboardType,
      }}
    />
  </Box>
);

export default KalshiStepInput;
