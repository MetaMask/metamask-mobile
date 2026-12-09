import React, { useRef } from 'react';
import { useSelector } from 'react-redux';
import {
  BottomSheet,
  BottomSheetFooter,
  Box,
  ButtonSize,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { CashbackPanelSelectors } from './CashbackPanel.testIds';

interface CashbackUnclaimableSheetProps {
  /** Called once the sheet has finished closing. */
  onClose: () => void;
  /**
   * Why this balance can't be claimed. Falls back to the generic sentence
   * when the source has no specific reason.
   */
  description?: string;
}

/**
 * Shown when Claim is tapped but the cashback can't be claimed right now
 * (the backend says it isn't withdrawable, or there is no destination we can
 * resolve). Same MMDS sheet pattern as the Card home More sheet and the
 * Rewards claims-paused sheet: glass header, body text, one "Got it" button.
 */
const CashbackUnclaimableSheet = ({
  onClose,
  description,
}: CashbackUnclaimableSheetProps) => {
  const sheetRef = useRef<BottomSheetRef>(null);
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const close = () => {
    if (sheetRef.current) {
      sheetRef.current.onCloseBottomSheet();
      return;
    }
    onClose();
  };

  return (
    <BottomSheet
      ref={sheetRef}
      onClose={onClose}
      testID={CashbackPanelSelectors.UNCLAIMABLE_SHEET}
    >
      <BottomSheetHeaderGlass isGlass={isGlassHeader} onClose={close}>
        <Text variant={TextVariant.HeadingSm}>
          {strings('card.card_home.cashback_panel.unclaimable_title')}
        </Text>
      </BottomSheetHeaderGlass>
      <Box
        className="px-4"
        testID={CashbackPanelSelectors.UNCLAIMABLE_SHEET_DESCRIPTION}
      >
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {description ??
            strings('card.card_home.cashback_panel.unclaimable_description')}
        </Text>
      </Box>
      <BottomSheetFooter
        primaryButtonProps={{
          children: strings('card.card_home.cashback_panel.unclaimable_got_it'),
          onPress: close,
          size: ButtonSize.Lg,
          testID: CashbackPanelSelectors.UNCLAIMABLE_SHEET_GOT_IT,
        }}
        className="px-4 pt-4"
      />
    </BottomSheet>
  );
};

export default CashbackUnclaimableSheet;
