import React from 'react';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
  IconColor,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import CollectiblesMenuSvg from '../assets/collectibles-menu.svg';

export function CollectiblesTradeMenuIcon() {
  const tw = useTailwind();
  const iconStyle = tw.style(IconColor.IconDefault, 'h-5 w-5');

  return (
    <Box
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Center}
      className="h-6"
    >
      <CollectiblesMenuSvg fill="currentColor" style={iconStyle} />
    </Box>
  );
}
