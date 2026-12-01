import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Pressable, ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import {
  BottomSheet,
  BottomSheetRef,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  RadioButton,
  SectionDivider,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { PerpsProviderType } from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import Engine from '../../../../../core/Engine';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { PROVIDER_CONFIG } from '../../constants/perpsConfig';
import { usePerpsMarkets } from '../../hooks/usePerpsMarkets';
import { PerpsDefaultExchangeSheetSelectorsIDs } from '../../Perps.testIds';
import { PROVIDER_DISPLAY_INFO } from '../PerpsProviderSelector/PerpsProviderSelector.constants';
import PerpsProviderLogos from '../PerpsProviderLogos';
import {
  formatExchangeFeeRate,
  PERPS_EXCHANGE_FEE_SYMBOL,
  PERPS_EXCHANGE_STAT_MISSING,
  summarizeExchangeMarkets,
  type PerpsExchangeStats,
} from '../../utils/defaultExchangeStats';

const EXCHANGES: PerpsProviderType[] = [
  PROVIDER_CONFIG.DefaultProvider,
  PROVIDER_CONFIG.LighterProvider,
];

interface FeeQuote {
  maker?: number;
  taker?: number;
}

interface StatRow {
  key: string;
  labelKey: string;
  /** The fee wraps to two lines, so its row is taller than the others. */
  heightClassName: 'h-5' | 'h-10';
  read: (stats: PerpsExchangeStats, fee: string) => string;
}

const STAT_ROWS: StatRow[] = [
  {
    key: 'markets',
    labelKey: 'perps.settings.markets',
    heightClassName: 'h-5',
    read: (stats) =>
      stats.marketCount > 0
        ? String(stats.marketCount)
        : PERPS_EXCHANGE_STAT_MISSING,
  },
  {
    key: 'fee',
    labelKey: 'perps.settings.fee',
    heightClassName: 'h-10',
    read: (_stats, fee) => fee,
  },
  {
    key: 'max-leverage',
    labelKey: 'perps.settings.max_leverage',
    heightClassName: 'h-5',
    read: (stats) => stats.maxLeverage,
  },
  {
    key: 'open-interest',
    labelKey: 'perps.settings.open_interest',
    heightClassName: 'h-5',
    read: (stats) => stats.openInterest,
  },
  {
    key: 'volume',
    labelKey: 'perps.settings.volume_24h',
    heightClassName: 'h-5',
    read: (stats) => stats.volume24h,
  },
];

const formatFee = (quote: FeeQuote | undefined): string => {
  if (quote?.maker === undefined && quote?.taker === undefined) {
    return PERPS_EXCHANGE_STAT_MISSING;
  }
  return strings('perps.settings.maker_taker', {
    maker: formatExchangeFeeRate(quote.maker),
    taker: formatExchangeFeeRate(quote.taker),
  });
};

export interface PerpsDefaultExchangeSheetProps {
  selectedProviderId: PerpsProviderType;
  onClose: () => void;
  onSave: (providerId: PerpsProviderType) => boolean;
  /**
   * Picking an exchange saves it and closes the sheet, with no Save button.
   * Settings uses this; the welcome page keeps the Save button.
   */
  saveOnSelect?: boolean;
}

/**
 * Default-exchange comparison. Stats and fees come from the live providers.
 * Saving reports the chosen venue; the caller persists it.
 */
const PerpsDefaultExchangeSheet: React.FC<PerpsDefaultExchangeSheetProps> = ({
  selectedProviderId,
  onClose,
  onSave,
  saveOnSelect = false,
}) => {
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const bottomSheetRef = useRef<BottomSheetRef>(null);
  const [pendingProviderId, setPendingProviderId] =
    useState(selectedProviderId);
  const [fees, setFees] = useState<
    Partial<Record<PerpsProviderType, FeeQuote>>
  >({});
  const { markets } = usePerpsMarkets({ fullCatalog: true });

  useEffect(() => {
    let cancelled = false;
    const loadFees = async (): Promise<void> => {
      const quotes = await Promise.all(
        EXCHANGES.map(async (providerId) => {
          try {
            const [maker, taker] = await Promise.all([
              Engine.context.PerpsController.calculateFees({
                orderType: 'market',
                symbol: PERPS_EXCHANGE_FEE_SYMBOL,
                providerId,
                isMaker: true,
              }),
              Engine.context.PerpsController.calculateFees({
                orderType: 'market',
                symbol: PERPS_EXCHANGE_FEE_SYMBOL,
                providerId,
                isMaker: false,
              }),
            ]);
            return [
              providerId,
              { maker: maker.feeRate, taker: taker.feeRate },
            ] as const;
          } catch {
            return [providerId, {}] as const;
          }
        }),
      );
      if (!cancelled) {
        setFees(
          Object.fromEntries(quotes) as Partial<
            Record<PerpsProviderType, FeeQuote>
          >,
        );
      }
    };
    loadFees().catch(() => undefined);
    return (): void => {
      cancelled = true;
    };
  }, []);

  const statsByProvider = useMemo(
    () =>
      Object.fromEntries(
        EXCHANGES.map((providerId) => [
          providerId,
          summarizeExchangeMarkets(markets, providerId),
        ]),
      ) as Record<PerpsProviderType, PerpsExchangeStats>,
    [markets],
  );

  const handleClose = useCallback(() => {
    bottomSheetRef.current?.onCloseBottomSheet();
  }, []);

  const handleSave = useCallback(() => {
    if (onSave(pendingProviderId)) {
      handleClose();
    }
  }, [handleClose, onSave, pendingProviderId]);

  const handleSelect = useCallback(
    (providerId: PerpsProviderType) => {
      if (!saveOnSelect) {
        setPendingProviderId(providerId);
        return;
      }
      if (onSave(providerId)) {
        setPendingProviderId(providerId);
        handleClose();
      }
    },
    [handleClose, onSave, saveOnSelect],
  );

  return (
    <BottomSheet
      ref={bottomSheetRef}
      goBack={onClose}
      testID={PerpsDefaultExchangeSheetSelectorsIDs.SHEET}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={handleClose}
        closeButtonProps={{
          testID: PerpsDefaultExchangeSheetSelectorsIDs.CLOSE,
        }}
      >
        {strings('perps.settings.default_exchange')}
      </BottomSheetHeaderGlass>
      <ScrollView>
        <Box twClassName="gap-4 px-4 pb-3">
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('perps.settings.default_exchange_description')}
          </Text>
          <Box
            flexDirection={BoxFlexDirection.Row}
            twClassName="overflow-hidden rounded-2xl bg-muted"
            testID={PerpsDefaultExchangeSheetSelectorsIDs.TABLE}
          >
            <Box twClassName="w-[104px] gap-2 border-r border-muted py-4">
              <Box twClassName="h-[22px]" />
              <SectionDivider marginVertical={1} />
              <Box twClassName="gap-4 px-3 py-2">
                {STAT_ROWS.map((row) => (
                  <Box
                    key={row.key}
                    justifyContent={BoxJustifyContent.Center}
                    twClassName={row.heightClassName}
                  >
                    <Text
                      variant={TextVariant.BodyXs}
                      fontWeight={FontWeight.Medium}
                      color={TextColor.TextAlternative}
                      numberOfLines={1}
                    >
                      {strings(row.labelKey)}
                    </Text>
                  </Box>
                ))}
              </Box>
              <SectionDivider marginVertical={1} />
              <Box
                justifyContent={BoxJustifyContent.Center}
                twClassName="h-5 px-3"
              >
                <Text
                  variant={TextVariant.BodyXs}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextAlternative}
                >
                  {strings('perps.settings.your_default')}
                </Text>
              </Box>
            </Box>
            {EXCHANGES.map((providerId) => {
              const stats = statsByProvider[providerId];
              const fee = formatFee(fees[providerId]);
              const isSelected = pendingProviderId === providerId;
              return (
                <Pressable
                  key={providerId}
                  onPress={() => handleSelect(providerId)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={PROVIDER_DISPLAY_INFO[providerId].name}
                  testID={`${PerpsDefaultExchangeSheetSelectorsIDs.COLUMN}-${providerId}`}
                  style={tw.style('flex-1')}
                >
                  <Box
                    alignItems={BoxAlignItems.Center}
                    twClassName={`flex-1 gap-2 py-4 ${isSelected ? 'bg-muted' : ''}`}
                  >
                    <Box
                      flexDirection={BoxFlexDirection.Row}
                      alignItems={BoxAlignItems.Center}
                      gap={1}
                    >
                      <PerpsProviderLogos
                        providerIds={[providerId]}
                        size={16}
                      />
                      <Text
                        variant={TextVariant.BodySm}
                        fontWeight={FontWeight.Medium}
                        color={TextColor.TextAlternative}
                        numberOfLines={1}
                      >
                        {PROVIDER_DISPLAY_INFO[providerId].name}
                      </Text>
                    </Box>
                    <SectionDivider marginVertical={1} />
                    <Box twClassName="w-full gap-4 px-3 py-2">
                      {STAT_ROWS.map((row) => (
                        <Box
                          key={row.key}
                          justifyContent={BoxJustifyContent.Center}
                          twClassName={row.heightClassName}
                        >
                          <Text
                            variant={TextVariant.BodyXs}
                            fontWeight={FontWeight.Medium}
                            className="text-center"
                            numberOfLines={
                              row.heightClassName === 'h-10' ? 2 : 1
                            }
                            testID={`${PerpsDefaultExchangeSheetSelectorsIDs.STAT}-${providerId}-${row.key}`}
                          >
                            {row.read(stats, fee)}
                          </Text>
                        </Box>
                      ))}
                    </Box>
                    <SectionDivider marginVertical={1} />
                    <Box
                      alignItems={BoxAlignItems.Center}
                      justifyContent={BoxJustifyContent.Center}
                      twClassName="h-5"
                    >
                      <RadioButton
                        isChecked={isSelected}
                        onPress={() => handleSelect(providerId)}
                        testID={`${PerpsDefaultExchangeSheetSelectorsIDs.RADIO}-${providerId}`}
                      />
                    </Box>
                  </Box>
                </Pressable>
              );
            })}
          </Box>
        </Box>
      </ScrollView>
      {saveOnSelect ? null : (
        <Box twClassName="px-4 pb-6 pt-2">
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={handleSave}
            testID={PerpsDefaultExchangeSheetSelectorsIDs.SAVE}
          >
            {strings('perps.settings.save')}
          </Button>
        </Box>
      )}
    </BottomSheet>
  );
};

export default PerpsDefaultExchangeSheet;
