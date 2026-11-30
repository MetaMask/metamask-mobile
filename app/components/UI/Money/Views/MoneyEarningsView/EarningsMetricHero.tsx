import React from 'react';
import {
  Box,
  FontFamily,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

export interface SupportingTextPart {
  text: string;
  color?: TextColor;
}

export interface EarningsMetricHeroProps {
  label: string;
  value: string;
  valueColor?: TextColor;
  supportingText?: string | readonly SupportingTextPart[];
  testID?: string;
  valueTestID?: string;
}

const EarningsMetricHero = ({
  label,
  value,
  valueColor = TextColor.TextDefault,
  supportingText,
  testID,
  valueTestID,
}: EarningsMetricHeroProps): React.ReactElement => {
  const supportingTextParts =
    typeof supportingText === 'string'
      ? [{ text: supportingText }]
      : supportingText;

  return (
    <Box testID={testID} className="gap-1">
      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {label}
      </Text>
      <Text
        testID={valueTestID}
        variant={TextVariant.AmountDisplayLg}
        fontFamily={FontFamily.Hero}
        fontWeight={FontWeight.Bold}
        color={valueColor}
      >
        {value}
      </Text>
      {supportingTextParts?.length ? (
        <Box className="flex-row items-start gap-2">
          {supportingTextParts.map(({ text, color }) => (
            <Text
              key={`${text}-${color ?? 'default'}`}
              variant={TextVariant.BodyMd}
              color={color ?? TextColor.TextAlternative}
            >
              {text}
            </Text>
          ))}
        </Box>
      ) : null}
    </Box>
  );
};

export default EarningsMetricHero;
