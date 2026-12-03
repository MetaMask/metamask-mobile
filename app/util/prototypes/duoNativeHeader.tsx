// LOCAL-DUO: shared native-header geometry for the iPhone Duo prototype, so
// Money, Social and Explore line up identically.
import React from 'react';
import { Text, TextVariant } from '@metamask/design-system-react-native';

/** Native bar bottom to the top of the tab switcher's text row. */
export const DUO_HEADER_GAP_BELOW_BAR = 16;
/** Tab switcher bottom to the first content row. */
export const DUO_HEADER_GAP_BELOW_TABS = 16;

interface DuoNativeTitleProps {
  title: string;
  testID?: string;
}

/**
 * Inline leading title for a native bar, at UIKit's own leading position.
 * No measuring or offset: correcting the position after layout made titles
 * start inset and jitter into place on tab switches.
 */
export const DuoNativeTitle = ({ title, testID }: DuoNativeTitleProps) => (
  <Text variant={TextVariant.HeadingLg} testID={testID}>
    {title}
  </Text>
);
