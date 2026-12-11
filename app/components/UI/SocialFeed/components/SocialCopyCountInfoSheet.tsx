import {
  BottomSheetDialog,
  Box,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React from 'react';
import { Modal, Platform, Pressable, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import BottomSheetHeaderGlass from '../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useTheme } from '../../../../util/theme';
import { SocialCopyCountInfoSheetSelectorsIDs } from './SocialCopyCountInfoSheet.testIds';

export interface SocialCopyCountInfoSheetProps {
  onClose: () => void;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

/**
 * Explains the copy count under a feed post. Informational only: it neither
 * lists the copiers nor starts a trade.
 *
 * Mounted only while open, like the other feed sheets, because
 * `BottomSheetDialog` animates in on mount. On iOS it is hosted in a
 * FullWindowOverlay so it can present from the Trending PagerView page.
 */
const SocialCopyCountInfoSheet: React.FC<SocialCopyCountInfoSheetProps> = ({
  onClose,
}) => {
  const glassHeadersEnabled = useSelector(selectGlassHeadersEnabled);
  const networkTier = useNetworkTier();
  const isGlassHeader =
    glassHeadersEnabled &&
    getHardwareTier() !== 'LOW' &&
    networkTier !== 'NONE';
  const { colors } = useTheme();

  const overlay = (
    <SafeAreaProvider>
      <GestureHandlerRootView style={styles.root}>
        <Box className="absolute inset-0">
          <Pressable
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: colors.overlay.default },
            ]}
            onPress={onClose}
            accessibilityRole="button"
            testID={SocialCopyCountInfoSheetSelectorsIDs.BACKDROP}
          />
          <BottomSheetDialog
            onClose={onClose}
            testID={SocialCopyCountInfoSheetSelectorsIDs.SHEET}
          >
            <BottomSheetHeaderGlass
              isGlass={isGlassHeader}
              onClose={onClose}
              closeButtonProps={{
                testID: SocialCopyCountInfoSheetSelectorsIDs.CLOSE_BUTTON,
              }}
            >
              {strings('social_leaderboard.feed.copies_info.title')}
            </BottomSheetHeaderGlass>
            <Box className="px-4 pb-6">
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('social_leaderboard.feed.copies_info.description')}
              </Text>
            </Box>
          </BottomSheetDialog>
        </Box>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );

  // iOS PagerView page 0 (Trending) cannot present an RN Modal, so the sheet
  // opens in its own window instead. Android keeps a Modal.
  if (Platform.OS === 'ios') {
    return <FullWindowOverlay>{overlay}</FullWindowOverlay>;
  }

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      presentationStyle="overFullScreen"
      onRequestClose={onClose}
    >
      {overlay}
    </Modal>
  );
};

export default SocialCopyCountInfoSheet;
