import React from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

import { strings } from '../../../../../../locales/i18n';
import PerpsProviderLogos from '../PerpsProviderLogos';
import { PROVIDER_DISPLAY_INFO } from '../PerpsProviderSelector/PerpsProviderSelector.constants';
import type { PerpsProviderType } from '@metamask/perps-controller';

interface PerpsTradeOnRowProps {
  /** Venue this order will go to. */
  providerId: PerpsProviderType;
  /** HIP-3 DEX id the market lives on, shown by brand after the venue. */
  dexName?: string;
  /** Opens the venue picker. Without it the row is read-only. */
  onPress?: () => void;
  testID?: string;
}

/**
 * HIP-3 DEX brand names by lower-case DEX id. A DEX not listed here shows its
 * upper-cased id.
 */
const DEX_DISPLAY_NAMES: Record<string, string> = { xyz: 'trade[XYZ]' };

/** Venue-mark size inside the tag; the design tag holds a 12px badge. */
const TRADE_ON_ROW_LOGO_SIZE = 12;

/**
 * The "Trade on [venue ⌄]" trigger under the Long/Short buttons
 * One centered control: the "Trade on" label and a pill tag
 * carrying the venue's mark, its name, and a chevron. Hidden by the
 * caller unless two or more venues list the market.
 */
const PerpsTradeOnRow: React.FC<PerpsTradeOnRowProps> = ({
  providerId,
  dexName,
  onPress,
  testID,
}) => {
  const tw = useTailwind();
  const venueName = PROVIDER_DISPLAY_INFO[providerId].name;
  const dexAtLabel = dexName
    ? strings('perps.trade_on.at_dex', {
        dex: DEX_DISPLAY_NAMES[dexName.toLowerCase()] ?? dexName.toUpperCase(),
      })
    : undefined;

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[
        strings('perps.trade_on.accessibility_label', { venue: venueName }),
        dexAtLabel,
      ]
        .filter(Boolean)
        .join(' ')}
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      hitSlop={{ top: 10, bottom: 10, left: 16, right: 16 }}
      style={({ pressed }) =>
        tw.style(
          'flex-row items-center justify-center gap-2 pt-3',
          pressed && 'opacity-70',
        )
      }
    >
      <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
        {strings('perps.trade_on.label')}
      </Text>
      <Box
        accessible={false}
        className="flex-row items-center gap-0.5 rounded-full bg-muted px-1 py-0.5"
        testID={testID ? `${testID}-tag` : undefined}
      >
        <PerpsProviderLogos
          providerIds={[providerId]}
          size={TRADE_ON_ROW_LOGO_SIZE}
          isDecorative
        />
        <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
          {venueName}
        </Text>
        {dexAtLabel ? (
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            {dexAtLabel}
          </Text>
        ) : null}
        {onPress ? (
          <Icon
            name={IconName.ArrowDown}
            size={IconSize.Xs}
            color={IconColor.IconAlternative}
            testID={testID ? `${testID}-chevron` : undefined}
          />
        ) : null}
      </Box>
    </Pressable>
  );
};

export default PerpsTradeOnRow;
