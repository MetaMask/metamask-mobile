import React, { useCallback, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  useWindowDimensions,
  type ListRenderItem,
} from 'react-native';
import { GestureHandlerRootView, FlatList } from 'react-native-gesture-handler';
import {
  useKeyboardState,
  useResizeMode,
} from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  BottomSheet,
  Box,
  Skeleton,
  Text,
  TextButton,
  TextColor,
  TextFieldSearch,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import { selectAiSocialGifApiEnabled } from '../../../../selectors/featureFlagController/socialGifApi';
import { GifPickerSheetSelectorsIDs } from './GifPickerSheet.testIds';
import { useGifs } from './useGifs';
import { useKlipyGifs } from './useKlipyGifs';
import BottomSheetHeaderGlass from '../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

interface PickerGif {
  id: string;
  title: string;
  previewUrl: string;
  gifUrl: string;
}

export interface GifPickerSheetProps {
  onSelect: (gifUrl: string) => void;
  onClose: () => void;
}

interface GifPickerSheetContentProps extends GifPickerSheetProps {
  /**
   * Android only: current on-screen keyboard height, used to lift the sheet
   * above the keyboard. `null` on iOS, where the design-system sheet already
   * avoids the keyboard.
   */
  androidKeyboardHeight: number | null;
}

const SKELETON_KEYS = ['s1', 's2', 's3', 's4'] as const;

const GifPickerSheetContent: React.FC<GifPickerSheetContentProps> = ({
  onSelect,
  onClose,
  androidKeyboardHeight,
}) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const tw = useTailwind();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const gifApiEnabled = useSelector(selectAiSocialGifApiEnabled);
  const klipyGifs = useKlipyGifs(query, !gifApiEnabled);
  const socialGifs = useGifs(query, gifApiEnabled);
  const activeGifs = gifApiEnabled ? socialGifs : klipyGifs;
  const gifs: PickerGif[] = gifApiEnabled ? socialGifs.gifs : klipyGifs.gifs;
  const { isLoading, error, loadMore, retry } = activeGifs;
  // Cap the panel at the space above the keyboard so its header stays on
  // screen. On iOS there is no keyboard height, so the size is unchanged.
  const availableHeight = height - (androidKeyboardHeight ?? 0);
  const panelHeight = Math.min(
    Math.max(280, Math.round(height * 0.42)),
    Math.max(200, availableHeight),
  );

  const handleSelect = useCallback(
    (gif: PickerGif) => {
      onSelect(gif.gifUrl);
    },
    [onSelect],
  );

  const renderItem = useCallback<ListRenderItem<PickerGif>>(
    ({ item }) => (
      <Pressable
        onPress={() => handleSelect(item)}
        accessibilityRole="button"
        accessibilityLabel={
          item.title || strings('social_leaderboard.composer.chip_gif')
        }
        testID={GifPickerSheetSelectorsIDs.item(item.id)}
        style={tw.style('flex-1')}
      >
        <Box className="overflow-hidden rounded-xl">
          <Image
            source={{ uri: item.previewUrl }}
            style={tw.style('w-full', { aspectRatio: 4 / 3 })}
            accessibilityIgnoresInvertColors
          />
        </Box>
      </Pressable>
    ),
    [handleSelect, tw],
  );

  const errorMessage =
    error === 'missing_api_key'
      ? strings('social_leaderboard.composer.gifs_missing_key')
      : strings('social_leaderboard.composer.gifs_error');

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <GestureHandlerRootView style={tw.style('flex-1')}>
          <BottomSheet
            onClose={onClose}
            keyboardAvoidingViewEnabled={androidKeyboardHeight === null}
            style={
              androidKeyboardHeight === null
                ? undefined
                : { transform: [{ translateY: -androidKeyboardHeight }] }
            }
            testID={GifPickerSheetSelectorsIDs.SHEET}
          >
            <Box style={tw.style({ height: panelHeight })}>
              <BottomSheetHeaderGlass
                isGlass={isGlassHeader}
                onClose={onClose}
                closeButtonProps={{
                  testID: GifPickerSheetSelectorsIDs.CLOSE_BUTTON,
                  accessibilityLabel: strings(
                    'social_leaderboard.composer.gifs_close',
                  ),
                }}
              >
                {strings('social_leaderboard.composer.gifs_title')}
              </BottomSheetHeaderGlass>

              <Box className="px-4 py-2">
                <TextFieldSearch
                  value={query}
                  onChangeText={setQuery}
                  onPressClearButton={() => setQuery('')}
                  placeholder={strings(
                    'social_leaderboard.composer.gifs_search_placeholder',
                  )}
                  inputAccessibilityLabel={strings(
                    'social_leaderboard.composer.gifs_search_placeholder',
                  )}
                  autoFocus={false}
                  inputProps={{
                    testID: GifPickerSheetSelectorsIDs.SEARCH_INPUT,
                  }}
                />
              </Box>

              {error && gifs.length === 0 ? (
                <Box
                  className="flex-1 items-center justify-center gap-2 px-4"
                  testID={GifPickerSheetSelectorsIDs.ERROR}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextDefault}
                  >
                    {errorMessage}
                  </Text>
                  {error === 'missing_api_key' ? null : (
                    <TextButton
                      onPress={retry}
                      testID={GifPickerSheetSelectorsIDs.RETRY}
                    >
                      {strings('social_leaderboard.composer.retry')}
                    </TextButton>
                  )}
                </Box>
              ) : isLoading && gifs.length === 0 ? (
                <Box className="flex-row flex-wrap gap-2 px-4">
                  {SKELETON_KEYS.map((key) => (
                    <Box key={key} className="w-[48%]">
                      <Skeleton height={120} width="100%" />
                    </Box>
                  ))}
                </Box>
              ) : gifs.length === 0 ? (
                <Box
                  className="flex-1 items-center justify-center px-4"
                  testID={GifPickerSheetSelectorsIDs.EMPTY}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                  >
                    {strings('social_leaderboard.composer.gifs_empty')}
                  </Text>
                </Box>
              ) : (
                <FlatList
                  data={gifs}
                  keyExtractor={(item) => item.id}
                  renderItem={renderItem}
                  numColumns={2}
                  style={tw.style('flex-1')}
                  contentContainerStyle={tw.style('gap-2 pb-3')}
                  columnWrapperStyle={tw.style('gap-2 px-4')}
                  keyboardShouldPersistTaps="handled"
                  onEndReached={loadMore}
                  onEndReachedThreshold={0.4}
                  testID={GifPickerSheetSelectorsIDs.LIST}
                />
              )}
            </Box>
          </BottomSheet>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  );
};

const GifPickerSheetAndroid: React.FC<GifPickerSheetProps> = (props) => {
  // Keep the activity window in resize mode while the sheet is mounted, as
  // OtherBottomSheet does. Keyboard height comes from keyboard-controller.
  useResizeMode();
  const keyboardHeight = useKeyboardState((state) => state.height);

  return (
    <GifPickerSheetContent {...props} androidKeyboardHeight={keyboardHeight} />
  );
};

const GifPickerSheet: React.FC<GifPickerSheetProps> = (props) => {
  if (Platform.OS === 'android') {
    return <GifPickerSheetAndroid {...props} />;
  }

  return <GifPickerSheetContent {...props} androidKeyboardHeight={null} />;
};

export default GifPickerSheet;
