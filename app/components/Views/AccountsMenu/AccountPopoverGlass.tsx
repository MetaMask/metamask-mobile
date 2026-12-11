import React, { useCallback, useEffect } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../../util/theme';
import {
  AvatarAccount,
  AvatarAccountSize,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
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
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import BoxGlass from '../../../component-library/components-temp/BoxGlass';
import { getAvatarAccountVariant } from '../../../component-library/components-temp/MultichainAccounts/avatarAccountVariant';
import {
  selectAccountGroups,
  selectSelectedAccountGroup,
} from '../../../selectors/multichainAccounts/accountTreeController';
import { selectInternalAccountsById } from '../../../selectors/accountsController';
import { selectAvatarAccountType } from '../../../selectors/settings';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';
import Engine from '../../../core/Engine';
import Routes from '../../../constants/navigation/Routes';
import { ManageAccountsViewedSource } from '../../../core/Analytics/events/accounts';

const POPOVER_WIDTH = 260;
const POPOVER_MAX_HEIGHT = 360;
const ANCHOR_GAP = 8;

export interface PopoverAnchor {
  x: number;
  y: number;
  height: number;
}

interface AccountPopoverGlassProps {
  anchor: PopoverAnchor | null;
  onClose: () => void;
}

/**
 * TMCU-1969 prototype: a Liquid Glass popover that drops from the account
 * pill, listing accounts to switch between, in place of the account sheet.
 */
const AccountPopoverGlass = ({ anchor, onClose }: AccountPopoverGlassProps) => {
  const tw = useTailwind();
  const { colors } = useTheme();
  const navigation = useNavigation<AppNavigationProp>();
  const isGlass = useSelector(selectGlassHeadersEnabled) === true;
  const accountGroups = useSelector(selectAccountGroups);
  const selectedGroup = useSelector(selectSelectedAccountGroup);
  const internalAccountsById = useSelector(selectInternalAccountsById);
  const avatarVariant = getAvatarAccountVariant(
    useSelector(selectAvatarAccountType),
  );
  const progress = useSharedValue(0);
  const isVisible = anchor !== null;

  useEffect(() => {
    if (isVisible) {
      progress.value = 0;
      progress.value = withSpring(1, { damping: 22, stiffness: 320 });
    }
  }, [isVisible, progress]);

  const dismiss = useCallback(
    (then?: () => void) => {
      progress.value = withTiming(0, {
        duration: 140,
        easing: Easing.in(Easing.quad),
      });
      setTimeout(() => {
        onClose();
        then?.();
      }, 140);
    },
    [onClose, progress],
  );

  const handleSelect = useCallback(
    (groupId: string) => {
      Engine.context.AccountTreeController.setSelectedAccountGroup(
        groupId as Parameters<
          typeof Engine.context.AccountTreeController.setSelectedAccountGroup
        >[0],
      );
      dismiss();
    },
    [dismiss],
  );

  const handleManageAccounts = useCallback(() => {
    dismiss(() =>
      navigation.navigate(Routes.MANAGE_ACCOUNTS_VIEW, {
        source: ManageAccountsViewedSource.AccountList,
      }),
    );
  }, [dismiss, navigation]);

  const popoverStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, progress.value * 1.5),
    transform: [{ scale: 0.6 + progress.value * 0.4 }],
  }));

  if (!anchor) return null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={dismiss}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => dismiss()}
        accessibilityRole="button"
        accessibilityLabel="Close accounts"
      />
      <Animated.View
        style={[
          styles.popover,
          {
            left: anchor.x,
            top: anchor.y + anchor.height + ANCHOR_GAP,
            shadowColor: colors.shadow.default,
          },
          popoverStyle,
        ]}
      >
        <BoxGlass isGlass={isGlass} radiusClassName="rounded-3xl" hasSheen>
          <ScrollView
            style={{ maxHeight: POPOVER_MAX_HEIGHT }}
            bounces={false}
            contentContainerStyle={tw.style('py-2')}
          >
            {accountGroups.map((group) => {
              const address = group.accounts
                .map((id) => internalAccountsById[id])
                .find(Boolean)?.address;
              const isSelected = group.id === selectedGroup?.id;
              return (
                <Pressable
                  key={group.id}
                  onPress={() => handleSelect(group.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={group.metadata.name}
                  style={({ pressed }) =>
                    tw.style('px-4 py-2.5', pressed && 'bg-pressed')
                  }
                >
                  <Box
                    flexDirection={BoxFlexDirection.Row}
                    alignItems={BoxAlignItems.Center}
                    gap={3}
                  >
                    {address ? (
                      <AvatarAccount
                        address={address}
                        variant={avatarVariant}
                        size={AvatarAccountSize.Sm}
                      />
                    ) : null}
                    <Text
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                      color={TextColor.TextDefault}
                      numberOfLines={1}
                      style={tw.style('flex-1')}
                    >
                      {group.metadata.name}
                    </Text>
                    {isSelected ? (
                      <Icon
                        name={IconName.Check}
                        size={IconSize.Md}
                        color={IconColor.IconDefault}
                      />
                    ) : null}
                  </Box>
                </Pressable>
              );
            })}
          </ScrollView>
          <Box style={tw.style('mx-4 h-px bg-muted')} />
          <Pressable
            onPress={handleManageAccounts}
            accessibilityRole="button"
            style={({ pressed }) =>
              tw.style('px-4 py-3 mb-1', pressed && 'bg-pressed')
            }
          >
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              gap={3}
            >
              <Icon
                name={IconName.Setting}
                size={IconSize.Md}
                color={IconColor.IconDefault}
              />
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                color={TextColor.TextDefault}
              >
                Manage accounts
              </Text>
            </Box>
          </Pressable>
        </BoxGlass>
      </Animated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  popover: {
    position: 'absolute',
    width: POPOVER_WIDTH,
    transformOrigin: 'top left',
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
  },
});

export default AccountPopoverGlass;
