import React, { useCallback, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  Box,
  ButtonBase,
  ButtonBaseSize,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { PerpsMode } from '@metamask/perps-controller';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';

import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';
import { BLUR_INTENSITY } from '../../../../../component-library/hooks/useBlurMaterial';
import { useLiquidGlass } from '../../../../../component-library/hooks/useLiquidGlass';
import { ImpactMoment, useHaptics } from '../../../../../util/haptics';
import { useTheme } from '../../../../../util/theme';
import { PerpsModeToggleSelectorsIDs } from '../../Perps.testIds';

const MIN_WIDTH = 56;
const POPOVER_WIDTH = 164;
const POPOVER_GAP = 8;
const SCREEN_EDGE_INSET = 16;

interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PerpsModeSwitchPillProps {
  mode: PerpsMode;
  liteLabel: string;
  proLabel: string;
  onSelectMode: (nextMode: PerpsMode) => void | Promise<boolean | void>;
  enableHaptics?: boolean;
  accessibilityLabel: string;
  accessibilityHint: string;
  testID: string;
  isCapsule?: boolean;
}

const PerpsModeSwitchPill = ({
  mode,
  liteLabel,
  proLabel,
  onSelectMode,
  enableHaptics = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
  isCapsule = false,
}: PerpsModeSwitchPillProps) => {
  const tw = useTailwind();
  const { shadows } = useTheme();
  const { isGlassEnabled, glassColorScheme, isBlurEnabled, blurTint } =
    useLiquidGlass();
  const { playImpact } = useHaptics();
  const { width: windowWidth } = useWindowDimensions();

  const triggerRef = useRef<View>(null);
  const pendingModeRef = useRef<PerpsMode | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);

  const isPro = mode === PerpsMode.Pro;
  const currentModeLabel = isPro ? proLabel : liteLabel;

  const commitModeChange = useCallback(
    (nextMode: PerpsMode) => {
      Promise.resolve(onSelectMode(nextMode))
        .then((applied) => {
          if (applied !== false && enableHaptics) {
            playImpact(ImpactMoment.TabChange).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    },
    [enableHaptics, onSelectMode, playImpact],
  );

  const handleOpen = useCallback(() => {
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setIsOpen(true);
    });
  }, []);

  const handleClose = useCallback(() => {
    pendingModeRef.current = null;
    setIsOpen(false);
  }, []);

  const handleModalDismiss = useCallback(() => {
    const nextMode = pendingModeRef.current;
    pendingModeRef.current = null;
    if (nextMode) {
      commitModeChange(nextMode);
    }
  }, [commitModeChange]);

  const handleSelect = useCallback(
    (nextMode: PerpsMode) => {
      if (nextMode === mode) {
        pendingModeRef.current = null;
        setIsOpen(false);
        return;
      }
      if (Platform.OS === 'ios') {
        // Defer navigation/mode switch until UIKit finishes dismissing the
        // Modal; resetting the native stack while the Modal is mid-dismiss
        // crashes iOS Fabric / react-native-screens.
        pendingModeRef.current = nextMode;
        setIsOpen(false);
      } else {
        setIsOpen(false);
        commitModeChange(nextMode);
      }
    },
    [commitModeChange, mode],
  );

  const button = (
    <ButtonBase
      size={ButtonBaseSize.Sm}
      className={(pressed) =>
        isCapsule
          ? 'h-10 rounded-full bg-transparent px-3'
          : `h-8 rounded-full border border-muted bg-default px-3 ${pressed ? 'bg-pressed' : ''}`
      }
      style={{ minWidth: MIN_WIDTH }}
      onPress={handleOpen}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityRole="button"
      testID={testID}
    >
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextDefault}
      >
        {currentModeLabel}
      </Text>
    </ButtonBase>
  );

  const popoverTop = anchor ? anchor.y + anchor.height + POPOVER_GAP : 0;
  const popoverRight = anchor
    ? Math.max(SCREEN_EDGE_INSET, windowWidth - (anchor.x + anchor.width))
    : SCREEN_EDGE_INSET;

  const menuOptions: { mode: PerpsMode; label: string; testID: string }[] = [
    {
      mode: PerpsMode.Lite,
      label: liteLabel,
      testID: `${PerpsModeToggleSelectorsIDs.LITE_SEGMENT}-option`,
    },
    {
      mode: PerpsMode.Pro,
      label: proLabel,
      testID: `${PerpsModeToggleSelectorsIDs.PRO_SEGMENT}-option`,
    },
  ];

  const menuContent = (
    <Box className="w-full py-1">
      {menuOptions.map((option, index) => {
        const isSelected = option.mode === mode;
        return (
          <React.Fragment key={option.mode}>
            {index > 0 ? <Box className="mx-3 h-px bg-border-muted" /> : null}
            <Pressable
              onPress={() => handleSelect(option.mode)}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={option.label}
              testID={option.testID}
              style={({ pressed }) =>
                tw.style(
                  'h-11 flex-row items-center justify-between px-4',
                  pressed && 'bg-pressed',
                )
              }
            >
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={isSelected ? FontWeight.Medium : FontWeight.Regular}
                color={TextColor.TextDefault}
              >
                {option.label}
              </Text>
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
    <View
      ref={triggerRef}
      collapsable={false}
      style={tw.style(isCapsule ? 'h-10' : 'h-8')}
      testID={`${testID}-shell`}
    >
      {isCapsule ? (
        <CapsuleGlass nonGlassClassName="border-0" testID={`${testID}-capsule`}>
          {button}
        </CapsuleGlass>
      ) : (
        button
      )}

      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        onDismiss={handleModalDismiss}
        onRequestClose={handleClose}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleClose}
          accessibilityLabel="Close menu"
        >
          <View
            style={[
              tw.style('absolute'),
              {
                top: popoverTop,
                right: popoverRight,
                width: POPOVER_WIDTH,
              },
            ]}
          >
            {popoverSurface}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

export default PerpsModeSwitchPill;
