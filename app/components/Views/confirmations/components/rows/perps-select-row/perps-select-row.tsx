import React from 'react';
import { Pressable } from 'react-native';
import {
  AvatarTokenSize,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

import type { PerpsProviderSelection } from '../../../utils/perps-lighter-transaction-type';
import { PerpsBalanceAvatar } from '../../perps-confirmations/perps-balance-avatar';

interface PerpsProviderAvatarProps {
  provider: PerpsProviderSelection;
}

export interface PerpsSelectRowProps {
  balance?: string;
  label: string;
  onPress: () => void;
  provider: PerpsProviderSelection;
  testID: string;
  valueLabel: string;
}

/**
 * Small badged Perps USDC avatar with trailing clearance so the overhanging
 * network badge does not touch or cover adjacent row text.
 */
export const PerpsProviderAvatar: React.FC<PerpsProviderAvatarProps> = ({
  provider,
}) => (
  <Box marginRight={1}>
    <PerpsBalanceAvatar provider={provider} size={AvatarTokenSize.Sm} />
  </Box>
);

/**
 * Tappable Perps row: label on the left, and on the right the provider avatar,
 * its name and optional balance on one line, followed by the selector arrow.
 */
export const PerpsSelectRow: React.FC<PerpsSelectRowProps> = ({
  balance,
  label,
  onPress,
  provider,
  testID,
  valueLabel,
}) => (
  <Pressable
    accessibilityLabel={
      balance
        ? `${label}, ${valueLabel}, ${balance}`
        : `${label}, ${valueLabel}`
    }
    accessibilityRole="button"
    onPress={onPress}
    testID={testID}
  >
    <Box
      alignItems={BoxAlignItems.Center}
      flexDirection={BoxFlexDirection.Row}
      gap={2}
      justifyContent={BoxJustifyContent.Between}
      paddingBottom={3}
      paddingHorizontal={2}
    >
      <Text
        className="shrink-0"
        color={TextColor.TextAlternative}
        variant={TextVariant.BodyMd}
      >
        {label}
      </Text>
      <Box
        alignItems={BoxAlignItems.Center}
        className="min-w-0 flex-1 justify-end"
        flexDirection={BoxFlexDirection.Row}
        gap={2}
      >
        <PerpsProviderAvatar provider={provider} />
        <Box
          alignItems={BoxAlignItems.Center}
          className="min-w-0 shrink"
          flexDirection={BoxFlexDirection.Row}
          gap={1}
        >
          <Text
            className="shrink"
            color={TextColor.TextDefault}
            ellipsizeMode="tail"
            fontWeight={FontWeight.Medium}
            numberOfLines={1}
            variant={TextVariant.BodyMd}
          >
            {valueLabel}
          </Text>
          {balance ? (
            <Text
              accessibilityElementsHidden
              accessible={false}
              className="shrink-0"
              color={TextColor.TextAlternative}
              importantForAccessibility="no"
              variant={TextVariant.BodyMd}
            >
              {`(${balance})`}
            </Text>
          ) : null}
        </Box>
        <Icon
          color={IconColor.IconAlternative}
          name={IconName.ArrowDown}
          size={IconSize.Sm}
        />
      </Box>
    </Box>
  </Pressable>
);
