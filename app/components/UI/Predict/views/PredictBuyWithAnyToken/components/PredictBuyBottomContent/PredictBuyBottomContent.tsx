import React from 'react';
import {
  Box,
  BoxFlexDirection,
  BoxJustifyContent,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { Linking } from 'react-native';
import { strings } from '../../../../../../../../locales/i18n';

interface PredictBuyBottomContentProps {
  hideBorder?: boolean;
  children: React.ReactNode;
}

const PredictBuyBottomContent = ({
  hideBorder = false,
  children,
}: PredictBuyBottomContentProps) => {
  const tw = useTailwind();

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      twClassName={`px-4 pb-0${hideBorder ? '' : ' border-t border-muted'}`}
    >
      <Box justifyContent={BoxJustifyContent.Center} className="gap-2">
        <Box className="w-full">{children}</Box>
        <Box className="items-center justify-center px-1">
          <Text
            variant={TextVariant.BodyXs}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('predict.consent_sheet.disclaimer')}{' '}
            <Text
              variant={TextVariant.BodyXs}
              style={tw.style('text-info-default')}
              onPress={() => {
                void Linking.openURL('https://polymarket.com/tos');
              }}
            >
              {strings('predict.consent_sheet.learn_more')}
            </Text>
          </Text>
        </Box>
      </Box>
    </Box>
  );
};

export default PredictBuyBottomContent;
