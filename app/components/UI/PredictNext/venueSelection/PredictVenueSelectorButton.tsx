import React, { useCallback, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSelector } from 'react-redux';
import {
  Box,
  ButtonAnimated,
  ButtonBase,
  ButtonBaseSize,
  ButtonIcon,
  ButtonIconSize,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
  type ButtonIconProps,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import ButtonIconGlass from '../../../../component-library/components-temp/ButtonIconGlass';
import CapsuleGlass, {
  CAPSULE_ITEM_HIT_SLOP,
} from '../../../../component-library/components-temp/CapsuleGlass';
import { BLUR_INTENSITY } from '../../../../component-library/hooks/useBlurMaterial';
import { useLiquidGlass } from '../../../../component-library/hooks/useLiquidGlass';
import { useTheme } from '../../../../util/theme';
import { strings } from '../../../../../locales/i18n';
import {
  selectSelectableVenues,
  type PredictConfiguredVenue,
} from '../implementation';
import { PredictVenueSelectorTestIds } from './PredictVenueSelector.testIds';
import { useVenueSelection } from './internal/useVenueSelection';
import { VenueIcon } from './internal/VenueIcon';
import { VENUE_LABEL_KEYS } from './internal/VenueSelectorSheet';

const POPOVER_WIDTH = 216;
const POPOVER_GAP = 8;
const SCREEN_EDGE_INSET = 16;
const HEADER_VENUE_ICON_SIZE = 32;
const POPOVER_VENUE_ICON_SIZE = 28;

interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const styles = StyleSheet.create({
  popoverContainer: {
    position: 'absolute',
  },
});

export interface PredictVenueSelectorButtonProps {
  /**
   * `standard` matches an MMDS header icon; `glass` matches the glass capsule
   * icons of a floating header (`HeaderHubGlass`); `glass-group` is
   * seated in a capsule the caller shares with its other header icons. Every
   * variant draws the same sliders icon, except `pill`.
   */
  variant: 'standard' | 'glass' | 'glass-group' | 'pill';
}

const hasVenueChoice = (venues: readonly PredictConfiguredVenue[]): boolean =>
  venues.length >= 2;

/**
 * Whether `PredictVenueSelectorButton` renders: venue selection is enabled
 * and more than one Venue is rolled out. A header that groups its icons reads
 * it to know what its group holds.
 */
export const useIsVenueSelectorShown = (): boolean =>
  hasVenueChoice(useSelector(selectSelectableVenues));

/**
 * Header icon that opens a glass popover menu to pick the active Venue and
 * sets the Venue Selection Preference. It renders nothing unless venue
 * selection is enabled and more than one Venue is rolled out
 * (`selectSelectableVenues`), so a header can always place it next to its
 * search icon.
 */
export const PredictVenueSelectorButton = ({
  variant,
}: PredictVenueSelectorButtonProps) => {
  const tw = useTailwind();
  const { shadows } = useTheme();
  const { isGlassEnabled, glassColorScheme, isBlurEnabled, blurTint } =
    useLiquidGlass();
  const { width: windowWidth } = useWindowDimensions();

  const { selectableVenues, activeVenue, selectVenue } = useVenueSelection();
  const triggerRef = useRef<View>(null);
  const pendingVenueRef = useRef<PredictConfiguredVenue | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);

  const handleOpen = useCallback(() => {
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setIsOpen(true);
    });
  }, []);

  const handleClose = useCallback(() => {
    pendingVenueRef.current = null;
    setIsOpen(false);
  }, []);

  const handleModalDismiss = useCallback(() => {
    const nextVenue = pendingVenueRef.current;
    pendingVenueRef.current = null;
    if (nextVenue) {
      selectVenue(nextVenue);
    }
  }, [selectVenue]);

  const handleSelect = useCallback(
    (venue: PredictConfiguredVenue) => {
      if (venue === activeVenue) {
        pendingVenueRef.current = null;
        setIsOpen(false);
        return;
      }
      if (Platform.OS === 'ios') {
        pendingVenueRef.current = venue;
        setIsOpen(false);
      } else {
        setIsOpen(false);
        selectVenue(venue);
      }
    },
    [activeVenue, selectVenue],
  );

  if (!hasVenueChoice(selectableVenues)) {
    return null;
  }

  const buttonProps: ButtonIconProps = {
    iconName: IconName.Customize,
    size: ButtonIconSize.Md,
    onPress: handleOpen,
    testID: PredictVenueSelectorTestIds.BUTTON,
    accessibilityLabel: strings('predict_next.venue_selector.button_label'),
    accessibilityRole: 'button',
  };

  const renderButton = (): React.JSX.Element => {
    switch (variant) {
      case 'pill':
        return (
          <CapsuleGlass nonGlassClassName="border-0">
            <ButtonBase
              size={ButtonBaseSize.Sm}
              className="h-10 min-w-14 rounded-full bg-transparent px-3"
              onPress={handleOpen}
              testID={PredictVenueSelectorTestIds.BUTTON}
              accessibilityLabel={strings(
                'predict_next.venue_selector.button_label',
              )}
              accessibilityRole="button"
            >
              <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
                {activeVenue ? strings(VENUE_LABEL_KEYS[activeVenue]) : ''}
              </Text>
            </ButtonBase>
          </CapsuleGlass>
        );
      case 'glass':
        if (activeVenue) {
          return (
            <ButtonAnimated
              onPress={handleOpen}
              accessibilityRole="button"
              accessibilityLabel={strings(
                'predict_next.venue_selector.button_label',
              )}
              hitSlop={CAPSULE_ITEM_HIT_SLOP}
              testID={PredictVenueSelectorTestIds.BUTTON}
            >
              <CapsuleGlass className="w-10 justify-center">
                <VenueIcon venue={activeVenue} size={HEADER_VENUE_ICON_SIZE} />
              </CapsuleGlass>
            </ButtonAnimated>
          );
        }
        return <ButtonIconGlass isCapsule {...buttonProps} />;
      case 'glass-group':
        return <ButtonIcon {...buttonProps} hitSlop={CAPSULE_ITEM_HIT_SLOP} />;
      default:
        if (activeVenue) {
          return (
            <ButtonAnimated
              onPress={handleOpen}
              accessibilityRole="button"
              accessibilityLabel={strings(
                'predict_next.venue_selector.button_label',
              )}
              hitSlop={CAPSULE_ITEM_HIT_SLOP}
              testID={PredictVenueSelectorTestIds.BUTTON}
            >
              <VenueIcon venue={activeVenue} size={HEADER_VENUE_ICON_SIZE} />
            </ButtonAnimated>
          );
        }
        return <ButtonIcon {...buttonProps} />;
    }
  };

  const popoverTop = anchor ? anchor.y + anchor.height + POPOVER_GAP : 0;
  const popoverRight = anchor
    ? Math.max(SCREEN_EDGE_INSET, windowWidth - (anchor.x + anchor.width))
    : SCREEN_EDGE_INSET;

  const menuContent = (
    <Box className="w-full py-1">
      {selectableVenues.map((venue, index) => {
        const isSelected = venue === activeVenue;
        const label = strings(VENUE_LABEL_KEYS[venue]);
        return (
          <React.Fragment key={venue}>
            {index > 0 ? <Box className="mx-3 h-px bg-border-muted" /> : null}
            <Pressable
              onPress={() => handleSelect(venue)}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={label}
              testID={PredictVenueSelectorTestIds.option(venue)}
              style={({ pressed }) =>
                tw.style(
                  'h-12 flex-row items-center justify-between px-4',
                  pressed && 'bg-pressed',
                )
              }
            >
              <Box className="flex-row items-center gap-3">
                <VenueIcon venue={venue} size={POPOVER_VENUE_ICON_SIZE} />
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={
                    isSelected ? FontWeight.Medium : FontWeight.Regular
                  }
                  color={TextColor.TextDefault}
                >
                  {label}
                </Text>
              </Box>
              {isSelected ? (
                <Icon
                  name={IconName.Check}
                  size={IconSize.Sm}
                  color={IconColor.IconDefault}
                />
              ) : null}
            </Pressable>
          </React.Fragment>
        );
      })}
    </Box>
  );

  const popoverSurface = isGlassEnabled ? (
    <View style={[tw.style('rounded-2xl'), shadows.size.md]}>
      <GlassView
        glassEffectStyle="regular"
        colorScheme={glassColorScheme}
        isInteractive
        style={tw.style('overflow-hidden rounded-2xl')}
      >
        {menuContent}
      </GlassView>
    </View>
  ) : isBlurEnabled ? (
    <BlurView
      tint={blurTint}
      intensity={BLUR_INTENSITY}
      style={[
        tw.style('overflow-hidden rounded-2xl border border-muted'),
        shadows.size.md,
      ]}
    >
      {menuContent}
    </BlurView>
  ) : (
    <View
      style={[
        tw.style('overflow-hidden rounded-2xl border border-muted bg-section'),
        shadows.size.md,
      ]}
    >
      {menuContent}
    </View>
  );

  return (
    <View ref={triggerRef} collapsable={false}>
      {renderButton()}
      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        onRequestClose={handleClose}
        onDismiss={handleModalDismiss}
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleClose}
            accessibilityLabel={strings(
              'predict_next.venue_selector.button_label',
            )}
          />
          {anchor ? (
            <View
              style={[
                styles.popoverContainer,
                {
                  top: popoverTop,
                  right: popoverRight,
                  width: POPOVER_WIDTH,
                },
              ]}
            >
              {popoverSurface}
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
};
