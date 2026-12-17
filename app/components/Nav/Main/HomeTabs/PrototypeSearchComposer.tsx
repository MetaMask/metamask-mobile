import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Pressable, type TextInput } from 'react-native';
import Animated, { LinearTransition, ZoomIn } from 'react-native-reanimated';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Input,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

import { strings } from '../../../../../locales/i18n';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';

const KEYBOARD_GAP = 8;
const CLOSE_ENTER_MS = 250;

export const PROTOTYPE_SEARCH_COMPOSER_HEIGHT = 44;

interface PrototypeSearchComposerProps {
  value: string;
  onChangeText: (query: string) => void;
  onClose: () => void;
  autoFocus: boolean;
  placeholder?: string;
  maxLength?: number;
  inputTestID?: string;
  closeTestID?: string;
  clearTestID?: string;
}

/**
 * TMCU-1969 prototype: the search page's field. Rests at the bottom safe area
 * when the keyboard is closed and rides up with the keyboard when open.
 */
const PrototypeSearchComposer = ({
  value,
  onChangeText,
  onClose,
  autoFocus,
  placeholder = strings('wallet.homepage_search_placeholder'),
  maxLength,
  inputTestID = 'prototype-search-composer-input',
  closeTestID = 'prototype-search-composer-close',
  clearTestID = 'prototype-search-composer-clear',
}: PrototypeSearchComposerProps): React.JSX.Element => {
  const tw = useTailwind();
  const insets = useSafeAreaInsets();
  // With the keyboard down there's no tab bar here, so the field rests at the
  // bottom safe area of the screen.
  const bottom = insets.bottom;
  const [isCloseShown, setIsCloseShown] = useState(false);
  const inputRef = useRef<TextInput>(null);

  const handleClear = useCallback((): void => {
    onChangeText('');
  }, [onChangeText]);

  const keyboardOffset = useMemo(
    () => ({
      closed: 0,
      opened: bottom - KEYBOARD_GAP,
    }),
    [bottom],
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setIsCloseShown(true);
      if (autoFocus) {
        inputRef.current?.focus();
      }
    });
    return (): void => cancelAnimationFrame(frame);
  }, [autoFocus]);

  return (
    <KeyboardStickyView
      offset={keyboardOffset}
      style={[tw.style('absolute left-5 right-5'), { bottom }]}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={3}
      >
        <Animated.View
          layout={LinearTransition.duration(CLOSE_ENTER_MS)}
          style={tw.style('flex-1')}
        >
          <CapsuleGlass className="h-11 gap-3 px-4">
            <Icon
              name={IconName.Search}
              size={IconSize.Md}
              color={IconColor.IconDefault}
            />
            <Input
              ref={inputRef}
              value={value}
              onChangeText={onChangeText}
              placeholder={placeholder}
              autoFocus={autoFocus}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              maxLength={maxLength}
              isStateStylesDisabled
              className="flex-1 border-0 bg-transparent px-0"
              testID={inputTestID}
            />
            {Boolean(value) && (
              <Pressable
                onPress={handleClear}
                accessibilityRole="button"
                accessibilityLabel={strings('wallet.clear_search')}
                hitSlop={8}
                testID={clearTestID}
              >
                <Icon
                  name={IconName.CircleX}
                  size={IconSize.Md}
                  color={IconColor.IconDefault}
                />
              </Pressable>
            )}
          </CapsuleGlass>
        </Animated.View>
        {isCloseShown ? (
          <Animated.View entering={ZoomIn.duration(CLOSE_ENTER_MS)}>
            <CapsuleGlass className="size-11">
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={strings('navigation.close')}
                hitSlop={4}
                style={tw.style('size-11 items-center justify-center')}
                testID={closeTestID}
              >
                <Icon
                  name={IconName.Close}
                  size={IconSize.Md}
                  color={IconColor.IconDefault}
                />
              </Pressable>
            </CapsuleGlass>
          </Animated.View>
        ) : null}
      </Box>
    </KeyboardStickyView>
  );
};

export default PrototypeSearchComposer;
