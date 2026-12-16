import React from 'react';
import { View, StyleSheet } from 'react-native';
import ListItemSelect from '../../../../../../component-library/components/List/ListItemSelect';
import ListItemColumn, {
  WidthType,
} from '../../../../../../component-library/components/List/ListItemColumn';
import {
  Text,
  TextVariant,
  TextColor,
  FontWeight,
} from '@metamask/design-system-react-native';
import { PaymentType } from '@metamask/money-mvmt-sdk';
import PaymentMethodIcon from '../../../Aggregator/components/PaymentMethodIcon';
import QuoteDisplay from './QuoteDisplay';
import { formatDelayFromArray } from '../../../Aggregator/utils';
import { useFormatters } from '../../../../../hooks/useFormatters';
import { useTheme } from '../../../../../../util/theme';
import type { Colors } from '../../../../../../util/theme/models';
import type { PaymentMethod, Quote } from '@metamask/ramps-controller';
import { paymentMethodTestId } from './PaymentSelectionModal.testIds';

const ICON_CIRCLE_SIZE = 44;

const createStyles = (colors: Colors) =>
  StyleSheet.create({
    iconCircle: {
      width: ICON_CIRCLE_SIZE,
      height: ICON_CIRCLE_SIZE,
      borderRadius: ICON_CIRCLE_SIZE / 2,
      backgroundColor: colors.background.muted,
      justifyContent: 'center',
      alignItems: 'center',
    },
    iconCircleSelected: {
      backgroundColor: colors.primary.muted,
    },
  });

interface PaymentMethodListItemProps {
  paymentMethod: PaymentMethod;
  onPress?: () => void;
  isSelected?: boolean;
  showQuote?: boolean;
  quote: Quote | null;
  quoteLoading: boolean;
  quoteError: boolean;
  quoteErrorMessage?: string;
  currency: string;
  tokenSymbol: string;
}

const PaymentMethodListItem: React.FC<PaymentMethodListItemProps> = ({
  paymentMethod,
  onPress,
  isSelected = false,
  showQuote = true,
  quote,
  quoteLoading,
  quoteError,
  quoteErrorMessage,
  currency,
  tokenSymbol,
}) => {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const { formatToken, formatCurrency } = useFormatters();

  const delayText =
    Array.isArray(paymentMethod.delay) && paymentMethod.delay.length >= 2
      ? formatDelayFromArray(paymentMethod.delay)
      : null;

  const subtitleText =
    quoteError && quoteErrorMessage ? quoteErrorMessage : delayText;

  const cryptoAmount =
    quote?.quote?.amountOut != null && tokenSymbol
      ? formatToken(Number(quote.quote.amountOut), tokenSymbol, {
          maximumFractionDigits: 6,
          minimumFractionDigits: 0,
        })
      : '';
  const fiatAmount =
    quote?.quote?.amountOutInFiat != null
      ? formatCurrency(Number(quote.quote.amountOutInFiat), currency)
      : null;

  return (
    <ListItemSelect
      testID={paymentMethodTestId(paymentMethod.id)}
      isSelected={isSelected}
      isDisabled={quoteError}
      onPress={quoteError ? undefined : onPress}
      accessibilityRole="button"
      accessible
    >
      <ListItemColumn widthType={WidthType.Auto}>
        <View
          style={[styles.iconCircle, isSelected && styles.iconCircleSelected]}
        >
          <PaymentMethodIcon
            paymentMethodType={paymentMethod.paymentType as PaymentType}
            size={24}
            color={isSelected ? colors.primary.default : colors.icon.default}
          />
        </View>
      </ListItemColumn>
      <ListItemColumn widthType={WidthType.Fill}>
        <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
          {paymentMethod.name}
        </Text>
        {subtitleText ? (
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {subtitleText}
          </Text>
        ) : null}
      </ListItemColumn>
      {showQuote ? (
        <ListItemColumn widthType={WidthType.Auto}>
          <QuoteDisplay
            cryptoAmount={cryptoAmount}
            fiatAmount={fiatAmount}
            isLoading={quoteLoading}
            showWarningIcon={quoteError}
          />
        </ListItemColumn>
      ) : null}
    </ListItemSelect>
  );
};

export default PaymentMethodListItem;
