import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import React, { useCallback } from 'react';
import { useWindowDimensions } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { strings } from '../../../../../../../locales/i18n';
import type { PredictMarket, PredictSettlementSource } from '../../../types';
import { openPredictLink } from '../../../utils/openPredictLink';
import { EventInfoSheet } from './EventInfoSheet';
import { RulesBottomSheetTestIds } from './RulesBottomSheet.testIds';

/** Cap the scrollable rules at this share of the window height. */
export const RULES_MAX_HEIGHT_RATIO = 0.6;

export interface RulesBottomSheetProps {
  isVisible: boolean;
  eventRules?: string;
  market?: Pick<PredictMarket, 'id' | 'question' | 'rules'>;
  settlementSources?: readonly PredictSettlementSource[];
  onClose: () => void;
}

const RulesBottomSheet = ({
  isVisible,
  eventRules: eventRulesValue,
  market,
  settlementSources,
  onClose,
}: RulesBottomSheetProps) => {
  const tw = useTailwind();
  const { height: windowHeight } = useWindowDimensions();
  const eventRules = eventRulesValue?.trim();
  const marketRules = market?.rules?.trim();
  const shouldShowMarketRules = Boolean(
    market && marketRules && marketRules !== eventRules,
  );

  const handleSourcePress = useCallback(
    (url: PredictSettlementSource['url']) => {
      openPredictLink(url).catch(() => undefined);
    },
    [],
  );

  const sources = settlementSources ?? [];

  return (
    <EventInfoSheet
      isVisible={isVisible}
      title={strings('predict.rules.title')}
      closeAccessibilityLabel={strings(
        'predict.rules.close_accessibility_label',
      )}
      sheetTestID={RulesBottomSheetTestIds.SHEET}
      closeButtonTestID={RulesBottomSheetTestIds.CLOSE_BUTTON}
      onClose={onClose}
    >
      <ScrollView
        style={[
          tw.style('px-4'),
          { maxHeight: windowHeight * RULES_MAX_HEIGHT_RATIO },
        ]}
        contentContainerStyle={tw.style('pb-8')}
        testID={RulesBottomSheetTestIds.CONTENT}
      >
        <Box className="gap-4">
          {sources.length > 0 ? (
            <Text
              testID={RulesBottomSheetTestIds.SOURCES}
              variant={TextVariant.BodyMd}
              color={TextColor.TextDefault}
            >
              {strings('predict.rules.settlement_sources.prefix')}
              {sources.map((source, index) => {
                const sourceName = source.name.trim();

                return (
                  <React.Fragment key={`${source.url}-${sourceName}-${index}`}>
                    {index > 0
                      ? index === sources.length - 1
                        ? strings(
                            'predict.rules.settlement_sources.last_separator',
                          )
                        : strings('predict.rules.settlement_sources.separator')
                      : null}
                    <Text
                      testID={RulesBottomSheetTestIds.SOURCE_LINK(index)}
                      variant={TextVariant.BodyMd}
                      color={TextColor.PrimaryDefault}
                      accessibilityRole="link"
                      accessibilityLabel={sourceName}
                      accessibilityHint={strings(
                        'predict.rules.settlement_sources.open_hint',
                      )}
                      onPress={() => handleSourcePress(source.url)}
                    >
                      {sourceName}
                    </Text>
                  </React.Fragment>
                );
              })}
              {strings('predict.rules.settlement_sources.suffix')}
            </Text>
          ) : null}
          {eventRules ? (
            <Box testID={RulesBottomSheetTestIds.EVENT_RULES} className="gap-2">
              <Text
                variant={TextVariant.HeadingSm}
                fontWeight={FontWeight.Bold}
              >
                {strings('predict.rules.event_title')}
              </Text>
              <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
                {eventRules}
              </Text>
            </Box>
          ) : null}
          {shouldShowMarketRules && market ? (
            <Box
              testID={RulesBottomSheetTestIds.MARKET_RULES}
              className="gap-2"
            >
              <Text
                variant={TextVariant.HeadingSm}
                fontWeight={FontWeight.Bold}
              >
                {strings('predict.rules.market_title')}
              </Text>
              <Text
                testID={RulesBottomSheetTestIds.MARKET_QUESTION}
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
              >
                {market.question}
              </Text>
              <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
                {marketRules}
              </Text>
            </Box>
          ) : null}
        </Box>
      </ScrollView>
    </EventInfoSheet>
  );
};

export default RulesBottomSheet;
