import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Keyboard, Pressable } from 'react-native';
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
import { usePrototypeSearchBarBottom } from './PrototypeSearchBar';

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
  /** Start where the bar above the tab bar sat, so opening looks like it lifts. */
  startsAtSearchBar?: boolean;
}

/**
 * TMCU-1969 prototype: the search page's field. It starts where the bar sat
 * above the tab bar and rides up with the keyboard, like the Claude composer.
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
  startsAtSearchBar = false,
}: PrototypeSearchComposerProps): React.JSX.Element => {
  const tw = useTailwind();
  const insets = useSafeAreaInsets();
  // With the keyboard down there's no tab bar here, so the field rests at the
  // bottom of the screen.
  const bottom = insets.bottom + KEYBOARD_GAP;
  const searchBarBottom = usePrototypeSearchBarBottom();
  // Until the keyboard first opens, the field holds the bar's spot, so it
  // rises from there with the keyboard. After that it rests at the bottom.
  const [hasRisen, setHasRisen] = useState(!startsAtSearchBar);
  const [isCloseShown, setIsCloseShown] = useState(false);

  const handleClear = useCallback((): void => {
    onChangeText('');
  }, [onChangeText]);

  const keyboardOffset = useMemo(
    () => ({
      closed: hasRisen ? 0 : bottom - searchBarBottom,
      opened: bottom - KEYBOARD_GAP,
    }),
    [bottom, hasRisen, searchBarBottom],
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => setIsCloseShown(true));
    return (): void => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (hasRisen) {
      return undefined;
    }
    const subscription = Keyboard.addListener('keyboardDidShow', () =>
      setHasRisen(true),
    );
    return (): void => subscription.remove();
  }, [hasRisen]);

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
