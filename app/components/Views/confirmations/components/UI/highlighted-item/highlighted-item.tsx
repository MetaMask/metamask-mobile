import React, { useCallback } from 'react';
import { Pressable } from 'react-native';
import { PaymentType } from '@metamask/money-mvmt-sdk';
import {
  AvatarToken,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
  Spinner,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useTheme } from '../../../../../../util/theme';
import PaymentMethodIcon from '../../../../../UI/Ramp/Aggregator/components/PaymentMethodIcon';
import {
  HighlightedActionButton,
  HighlightedItem as HighlightedItemType,
} from '../../../types/token';

interface HighlightedItemProps {
  item: HighlightedItemType;
}

export function HighlightedItem({ item }: HighlightedItemProps) {
  const tw = useTailwind();

  const handlePress = useCallback(() => {
    item.action();
  }, [item]);

  return (
    <Pressable
      style={({ pressed }) =>
        tw.style(
          'w-full flex-row items-center justify-between py-2 px-4',
          pressed || item.isSelected ? 'bg-pressed' : 'bg-transparent',
        )
      }
      onPress={handlePress}
    >
      <Box className="min-w-0 flex-1 flex-row items-center">
        <HighlightedItemIcon item={item} />
        <Box className="ml-4 min-w-0 flex-1">
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            numberOfLines={1}
          >
            {item.name}
          </Text>
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            numberOfLines={1}
          >
            {item.name_description}
          </Text>
        </Box>
      </Box>
      <HighlightedItemActions item={item} />
    </Pressable>
  );
}

function HighlightedItemIcon({ item }: { item: HighlightedItemType }) {
  const tw = useTailwind();
  const { colors } = useTheme();

  if (item.paymentType) {
    return (
      <Box
        style={tw.style(
          'w-10 h-10 rounded-full bg-background-section items-center justify-center',
          {
            backgroundColor: item.isSelected
              ? colors.primary.muted
              : colors.background.muted,
          },
        )}
        testID="icon"
      >
        <PaymentMethodIcon
          paymentMethodType={item.paymentType as PaymentType}
          size={20}
          style={{
            color: item.isSelected
              ? colors.primary.default
              : colors.icon.default,
          }}
        />
      </Box>
    );
  }

  const iconName = Object.values(IconName).includes(item.icon as IconName)
    ? (item.icon as IconName)
    : undefined;

  if (iconName) {
    return (
      <Box
        style={tw.style(
          'w-10 h-10 rounded-full bg-background-section items-center justify-center',
        )}
        testID="icon"
      >
        <Icon
          name={iconName}
          size={IconSize.Md}
          color={IconColor.IconAlternative}
        />
      </Box>
    );
  }

  return (
    <AvatarToken
      name={item.name}
      src={item.icon ? { uri: item.icon } : undefined}
      style={tw.style('w-10 h-10')}
    />
  );
}

function HighlightedItemActions({ item }: { item: HighlightedItemType }) {
  if (item.isLoading || (item.actions?.length ?? 0) > 0) {
    return (
      <Box className="flex-row items-center">
        {item.isLoading && <Spinner />}
        {!item.isLoading &&
          item.actions?.map((actionItem: HighlightedActionButton, index) => (
            <Box
              key={`${item.name}-${actionItem.buttonLabel}-${index}`}
              className={index > 0 ? 'ml-2' : ''}
            >
              <Button
                variant={ButtonVariant.Secondary}
                size={ButtonSize.Md}
                onPress={actionItem.onPress}
                isDisabled={actionItem.isDisabled}
              >
                {actionItem.buttonLabel}
              </Button>
            </Box>
          ))}
      </Box>
    );
  }

  return (
    <Box className="h-12 shrink-0 items-end justify-center">
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        numberOfLines={1}
      >
        {item.fiat}
      </Text>
      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        numberOfLines={1}
      >
        {item.fiat_description}
      </Text>
    </Box>
  );
}
