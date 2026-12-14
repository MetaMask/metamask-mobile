import React from 'react';
import { ActivityIndicator } from 'react-native';
import {
  Icon,
  IconName,
  IconSize,
  ListItem,
  ListItemVariant,
  type TextProps,
} from '@metamask/design-system-react-native';

export interface ManageCardListItemProps {
  title: string;
  description?: string | React.ReactNode;
  /** Leading visual (ListItem `avatar` slot), e.g. a Md AvatarIcon or AvatarToken. */
  avatar?: React.ReactNode;
  startAccessory?: React.ReactNode;
  rightIcon?: IconName;
  rightElement?: React.ReactNode;
  /** Overrides for the title text (numberOfLines stays 1). */
  titleProps?: Partial<TextProps>;
  descriptionProps?: Partial<TextProps>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  onPress?: () => void;
  isLoading?: boolean;
}

const ManageCardListItem: React.FC<ManageCardListItemProps> = ({
  title,
  onPress,
  description,
  avatar,
  startAccessory,
  rightIcon,
  rightElement,
  titleProps,
  descriptionProps,
  accessibilityLabel,
  accessibilityHint,
  testID = 'manage-card-list-item',
  isLoading = false,
}) => {
  const endAccessory = isLoading ? (
    <ActivityIndicator size="small" />
  ) : (
    (rightElement ??
    (rightIcon ? <Icon size={IconSize.Md} name={rightIcon} /> : undefined))
  );

  const sharedProps = {
    title,
    titleProps: { ...titleProps, numberOfLines: 1 as const },
    description,
    descriptionProps,
    variant: description ? ListItemVariant.TwoLines : ListItemVariant.OneLine,
    avatar,
    startAccessory,
    endAccessory,
    accessoryGap: 4 as const,
    accessibilityLabel,
    accessibilityHint,
    testID,
  };

  if (onPress) {
    return <ListItem isInteractive onPress={onPress} {...sharedProps} />;
  }

  return <ListItem {...sharedProps} />;
};

export default ManageCardListItem;
