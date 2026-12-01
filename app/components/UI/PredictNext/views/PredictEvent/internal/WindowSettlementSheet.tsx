import {
  Box,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React from 'react';
import { strings } from '../../../../../../../locales/i18n';
import type { PredictCryptoUpDownWindow } from '../../../types';
import { EventInfoSheet } from './EventInfoSheet';
import { WindowSettlementSheetTestIds } from './WindowSettlementSheet.testIds';

export interface WindowSettlementSheetProps {
  isVisible: boolean;
  /** What the window settles on: the coin, the index and the average length. */
  window: Pick<
    PredictCryptoUpDownWindow,
    'coin' | 'indexName' | 'averagingSeconds'
  >;
  onClose: () => void;
}

/**
 * "How this market settles": an Up/Down window settles on an average of the
 * index price, not on the price at the close. Opened from the (i) button
 * beside the window's end time, as on the Polymarket Up/Down page.
 */
const WindowSettlementSheet = ({
  isVisible,
  window: windowInfo,
  onClose,
}: WindowSettlementSheetProps) => (
  <EventInfoSheet
    isVisible={isVisible}
    title={strings('predict_next.up_down.settlement_title')}
    closeAccessibilityLabel={strings(
      'predict_next.up_down.settlement_close_accessibility_label',
    )}
    sheetTestID={WindowSettlementSheetTestIds.SHEET}
    closeButtonTestID={WindowSettlementSheetTestIds.CLOSE_BUTTON}
    onClose={onClose}
  >
    <Box twClassName="gap-3 px-4 pb-8">
      <Text
        testID={WindowSettlementSheetTestIds.DESCRIPTION}
        variant={TextVariant.BodyMd}
        color={TextColor.TextAlternative}
      >
        {strings('predict_next.up_down.settlement_description', {
          coin: windowInfo.coin,
          index: windowInfo.indexName,
          seconds: windowInfo.averagingSeconds,
        })}
      </Text>
      <Text
        testID={WindowSettlementSheetTestIds.DISCLAIMER}
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
      >
        {strings('predict_next.up_down.settlement_disclaimer')}
      </Text>
    </Box>
  </EventInfoSheet>
);

export default WindowSettlementSheet;
