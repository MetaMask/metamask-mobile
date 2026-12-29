import React, { useCallback, useRef } from 'react';
import { Pressable } from 'react-native';
import {
  BottomSheet,
  type BottomSheetRef,
  Box,
  FontWeight,
  RadioButton,
  Tag,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSelector } from 'react-redux';
import type {
  PerpsMarketData,
  PerpsProviderType,
} from '@metamask/perps-controller';

import { strings } from '../../../../../../locales/i18n';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import PerpsProviderLogos from '../PerpsProviderLogos';
import { PROVIDER_DISPLAY_INFO } from '../PerpsProviderSelector/PerpsProviderSelector.constants';
import { PROVIDER_CONFIG } from '../../constants/perpsConfig';
import { PerpsTradeOnSelectorsIDs } from '../../Perps.testIds';

interface PerpsTradeOnSheetProps {
  /** Venue this order currently goes to. */
  selectedProviderId: PerpsProviderType;
  /** The saved default provider, tagged on its row. */
  defaultProviderId: PerpsProviderType;
  /** One market row per venue that lists the market, in display order. */
  venues: readonly PerpsMarketData[];
  /**
   * Applies the chosen venue to this order and closes the sheet. The
   * global default is never touched here.
   */
  onSelect: (providerId: PerpsProviderType) => void;
  /** Fires on X, swipe, and overlay; unmount the sheet here. */
  onClose: () => void;
  testID?: string;
}

/** Venue-mark size on each row, matching the exchange filter sheet. */
const TRADE_ON_SHEET_LOGO_SIZE = 40;

/**
 * "Trade on" sheet: pick which exchange this order goes to.
 * One row per venue listing the market — venue mark, name with a
 * max-leverage tag (and a Default tag on the saved default), and a
 * radio. Tapping a row applies the venue to this order and closes the
 * sheet; the default provider is changed in settings, not here.
 */
const PerpsTradeOnSheet: React.FC<PerpsTradeOnSheetProps> = ({
  selectedProviderId,
  defaultProviderId,
  venues,
  onSelect,
  onClose,
  testID,
}) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) ?? false;
  const sheetRef = useRef<BottomSheetRef>(null);
  const tw = useTailwind();

  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const handleSelect = useCallback(
    (providerId: PerpsProviderType) => {
      if (providerId !== selectedProviderId) {
        onSelect(providerId);
      }
      sheetRef.current?.onCloseBottomSheet();
    },
    [onSelect, selectedProviderId],
  );

  return (
    <BottomSheet ref={sheetRef} onClose={onClose} testID={testID}>
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={handleClose}
        closeButtonProps={{
          accessibilityLabel: strings('navigation.close'),
        }}
      >
        {strings('perps.trade_on.title')}
      </BottomSheetHeaderGlass>
      <Box accessible={false} className="px-4 pb-6">
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="text-center"
        >
          {strings('perps.trade_on.subtitle')}
        </Text>
        <Box
          className="mt-4 gap-2"
          accessibilityRole="radiogroup"
          accessibilityLabel={strings('perps.trade_on.title')}
        >
          {venues.map((venue) => {
            const providerId =
              venue.providerId ?? PROVIDER_CONFIG.DefaultProvider;
            const isSelected = providerId === selectedProviderId;
            const leverageLabel = venue.maxLeverage
              ? `${venue.maxLeverage} ${strings('perps.trade_on.max_leverage')}`
              : undefined;
            const defaultLabel =
              providerId === defaultProviderId
                ? strings('perps.trade_on.default_tag')
                : undefined;
            const accessibilityLabel = [
              PROVIDER_DISPLAY_INFO[providerId].name,
              leverageLabel,
              defaultLabel,
            ]
              .filter(Boolean)
              .join(', ');
            const rowTestID = `${PerpsTradeOnSelectorsIDs.SHEET_OPTION}-${providerId}`;
            return (
              <Pressable
                key={providerId}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                accessibilityLabel={accessibilityLabel}
                testID={rowTestID}
                onPress={() => handleSelect(providerId)}
                style={({ pressed }) =>
                  tw.style(
                    'flex-row items-center gap-4 rounded-2xl bg-muted p-4',
                    isSelected && 'border border-default',
                    pressed && 'opacity-70',
                  )
                }
              >
                <PerpsProviderLogos
                  providerIds={[providerId]}
                  size={TRADE_ON_SHEET_LOGO_SIZE}
                  isDecorative
                  testID={`${rowTestID}-logo`}
                />
                <Box className="flex-1">
                  <Box className="flex-row items-center gap-2">
                    <Text
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                      numberOfLines={1}
                    >
                      {PROVIDER_DISPLAY_INFO[providerId].name}
                    </Text>
                    {leverageLabel ? (
                      <Tag testID={`${rowTestID}-leverage-tag`}>
                        {leverageLabel}
                      </Tag>
                    ) : null}
                    {defaultLabel ? (
                      <Tag testID={`${rowTestID}-default-tag`}>
                        {defaultLabel}
                      </Tag>
                    ) : null}
                  </Box>
                </Box>
                <RadioButton
                  isChecked={isSelected}
                  onPress={() => handleSelect(providerId)}
                  testID={`${rowTestID}-radio`}
                />
              </Pressable>
            );
          })}
        </Box>
      </Box>
    </BottomSheet>
  );
};

export default PerpsTradeOnSheet;
