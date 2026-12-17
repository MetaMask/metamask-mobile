import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Hex } from '@metamask/byte-utils';

import { useStyles } from '../../../../../../component-library/hooks';
import { strings } from '../../../../../../../locales/i18n';
import { hexWEIToDecGWEI } from '../../../../../../util/conversions';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { convertGasInputToHexWEI } from '../../../utils/gas';
import { validateGasPrice } from '../../../utils/validations/gas';
import { TextFieldWithLabel } from '../../UI/text-field-with-label';
import styleSheet from './gas-price-input.styles';
import { Text, TextVariant } from '@metamask/design-system-react-native';

export const GasPriceInput = ({
  onChange,
  onErrorChange,
}: {
  onChange: (value: Hex) => void;
  onErrorChange: (error: string | boolean) => void;
}) => {
  const transactionMeta = useTransactionMetadataRequest();
  const { styles } = useStyles(styleSheet, {});
  const initialGasPrice = hexWEIToDecGWEI(
    transactionMeta?.txParams?.gasPrice,
  ).toString();
  const [value, setValue] = useState(initialGasPrice);
  const [error, setError] = useState<string | boolean>(false);

  const validateGasPriceCallback = useCallback((valueToBeValidated: string) => {
    const validationError = validateGasPrice(valueToBeValidated);
    setError(validationError);
  }, []);

  const handleChange = useCallback(
    (text: string) => {
      validateGasPriceCallback(text);
      setValue(text);
      const updatedGasPrice = convertGasInputToHexWEI(text);
      onChange(updatedGasPrice);
    },
    [onChange, validateGasPriceCallback],
  );

  useEffect(() => {
    onErrorChange(error);
  }, [error, onErrorChange]);

  return (
    <View style={styles.container}>
      <TextFieldWithLabel
        endAccessory={<Text variant={TextVariant.BodySm}>GWEI</Text>}
        error={error}
        inputType="gas-price"
        keyboardType="numeric"
        label={strings('transactions.gas_modal.gas_price')}
        onChangeText={handleChange}
        testID="gas-price-input"
        value={value}
      />
    </View>
  );
};
