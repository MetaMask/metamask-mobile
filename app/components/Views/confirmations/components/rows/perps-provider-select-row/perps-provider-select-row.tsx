import React from 'react';
import { Pressable } from 'react-native';
import {
  AvatarTokenSize,
  Box,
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

export interface PerpsProviderAvatarProps {
  provider: PerpsProviderSelection;
}

export interface PerpsProviderSelectRowProps {
  accessibilityLabel: string;
  balance: string;
  onPress: () => void;
  provider: PerpsProviderSelection;
  rowLabel: string;
  testID: string;
  venueLabel: string;
}

/**
 * Small badged Perps USDC avatar with trailing clearance so the overhanging
 * network badge does not touch or cover adjacent row text.
 */
export const PerpsProviderAvatar: React.FC<PerpsProviderAvatarProps> = ({
  provider,
}) => (
  <Box className="mr-1">
    <PerpsBalanceAvatar provider={provider} size={AvatarTokenSize.Sm} />
  </Box>
);

export const PerpsProviderSelectRow: React.FC<PerpsProviderSelectRowProps> = ({
  accessibilityLabel,
  balance,
  onPress,
  provider,
  rowLabel,
  testID,
  venueLabel,
}) => (
  <Pressable
    accessibilityLabel={accessibilityLabel}
    accessibilityRole="button"
    onPress={onPress}
    testID={testID}
  >
    <Box className="flex-row items-center justify-between gap-2 px-2 pb-3">
      <Text
        className="shrink-0"
        color={TextColor.TextAlternative}
        variant={TextVariant.BodyMd}
      >
        {rowLabel}
      </Text>
      <Box className="min-w-0 flex-1 flex-row items-center justify-end gap-2">
        <PerpsProviderAvatar provider={provider} />
        <Box className="min-w-0 shrink flex-row items-center gap-1">
          <Text
            className="shrink"
            color={TextColor.TextDefault}
            ellipsizeMode="tail"
            fontWeight={FontWeight.Medium}
            numberOfLines={1}
            variant={TextVariant.BodyMd}
          >
            {venueLabel}
          </Text>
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
