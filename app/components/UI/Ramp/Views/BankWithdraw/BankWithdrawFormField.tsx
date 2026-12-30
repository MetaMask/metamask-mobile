import React from 'react';
import {
  Box,
  FontWeight,
  HelpText,
  HelpTextSeverity,
  Icon,
  IconName,
  IconSize,
  Label,
  TextField,
  TextVariant,
  type TextFieldProps,
} from '@metamask/design-system-react-native';
import { Pressable } from 'react-native';

interface BankWithdrawFormFieldProps
  extends Pick<
    TextFieldProps,
    | 'value'
    | 'placeholder'
    | 'inputProps'
    | 'isDisabled'
    | 'onChangeText'
    | 'onBlur'
  > {
  label: string;
  error?: string;
  /** Makes the field a picker that opens on press instead of a text input. */
  onPress?: () => void;
  /** Shown under the field and its error. */
  children?: React.ReactNode;
  testID?: string;
}

/** Label, text field or picker, and error of one bank withdrawal form row. */
const BankWithdrawFormField = ({
  label,
  error,
  onPress,
  children,
  inputProps,
  testID,
  ...fieldProps
}: BankWithdrawFormFieldProps) => (
  <Box gap={2}>
    <Label variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
      {label}
    </Label>
    {onPress ? (
      <Pressable
        onPress={onPress}
        disabled={fieldProps.isDisabled}
        accessibilityRole="button"
        accessibilityLabel={[label, fieldProps.value]
          .filter(Boolean)
          .join(', ')}
        testID={testID}
      >
        <TextField
          {...fieldProps}
          isReadOnly
          isError={Boolean(error)}
          pointerEvents="none"
          // The button already reads out the label and the value.
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          endAccessory={<Icon name={IconName.ArrowDown} size={IconSize.Sm} />}
        />
      </Pressable>
    ) : (
      <TextField
        {...fieldProps}
        isError={Boolean(error)}
        inputProps={{ ...inputProps, accessibilityLabel: label }}
        testID={testID}
      />
    )}
    {error ? (
      <HelpText
        severity={HelpTextSeverity.Danger}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        {error}
      </HelpText>
    ) : null}
    {children}
  </Box>
);

export default BankWithdrawFormField;
