import React, { useCallback } from 'react';
import { Image, Pressable, ScrollView } from 'react-native';
import {
  useSafeAreaInsets,
  SafeAreaView,
} from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { strings } from '../../../../../../locales/i18n';
import {
  VBA_SOURCE_CURRENCIES,
  type VbaSourceCurrency,
} from '../../../../../util/region/getVbaSourceCurrency';
import bankTransferImage from '../../../../../images/bank-transfer.png';
import { openCompletedVbaAccount } from './hooks/useVbaOnboardingRouting';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';
import { VbaChooseCurrencySelectorsIDs } from './VbaChooseCurrency.testIds';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

const CURRENCY_FLAGS: Record<VbaSourceCurrency, string> = {
  BRL: '🇧🇷',
  USD: '🇺🇸',
  EUR: '🇪🇺',
};

const CURRENCY_NAME_KEYS: Record<VbaSourceCurrency, string> = {
  BRL: 'virtual_bank_account.choose_currency.currencies.brl',
  USD: 'virtual_bank_account.choose_currency.currencies.usd',
  EUR: 'virtual_bank_account.choose_currency.currencies.eur',
};

const getCurrencyName = (currency: VbaSourceCurrency): string =>
  strings(CURRENCY_NAME_KEYS[currency]);

/**
 * Lets the user pick the account currency after identity verification. Only
 * shown when `moneyMovementNeobank.chooseCurrency` is true and no open market
 * resolved the currency, which in production never happens: a resolved market
 * has one currency, so `openVbaAccountSetup` skips this screen. The pick does
 * not change the currency that gets created; that still comes from the open
 * market for the effective location.
 */
const VbaChooseCurrency = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleSelect = useCallback(() => {
    fireImpact(ImpactMoment.SecondaryCTA);
    openCompletedVbaAccount(navigation);
  }, [navigation]);

  return (
    <SafeAreaView
      edges={['right', 'left']}
      style={tw.style('flex-1 bg-default')}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        onBack={handleBack}
        backButtonProps={{ testID: VbaChooseCurrencySelectorsIDs.BACK_BUTTON }}
        includesTopInset
      />
      <ScrollView
        contentContainerStyle={[
          tw.style('flex-grow px-4 pb-4'),
          { paddingBottom: bottomInset + 16 },
        ]}
        testID={VbaChooseCurrencySelectorsIDs.CONTAINER}
      >
        <Box alignItems={BoxAlignItems.Center} twClassName="w-full">
          <Image
            source={bankTransferImage}
            accessibilityIgnoresInvertColors
            accessible={false}
            importantForAccessibility="no"
            style={tw.style('h-[88px] w-[88px]')}
          />
        </Box>
        <Text variant={TextVariant.HeadingLg} twClassName="mt-6 text-center">
          {strings('virtual_bank_account.choose_currency.title')}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          twClassName="mt-2 text-center"
        >
          {strings('virtual_bank_account.choose_currency.description')}
        </Text>
        <Box twClassName="mt-6 overflow-hidden rounded-xl bg-muted">
          {VBA_SOURCE_CURRENCIES.map((currency) => {
            const name = getCurrencyName(currency);
            return (
              <Pressable
                key={currency}
                onPress={handleSelect}
                accessibilityRole="button"
                accessibilityLabel={strings(
                  'virtual_bank_account.choose_currency.row_label',
                  { name, code: currency },
                )}
                testID={`${VbaChooseCurrencySelectorsIDs.CURRENCY_ROW}-${currency}`}
              >
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  twClassName="gap-3 px-4 py-3"
                >
                  <Text
                    variant={TextVariant.HeadingLg}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    {CURRENCY_FLAGS[currency]}
                  </Text>
                  <Box twClassName="flex-1">
                    <Text variant={TextVariant.BodyMd}>{name}</Text>
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                    >
                      {currency}
                    </Text>
                  </Box>
                  <Icon
                    name={IconName.ArrowRight}
                    size={IconSize.Sm}
                    color={IconColor.IconAlternative}
                  />
                </Box>
              </Pressable>
            );
          })}
        </Box>
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.TextAlternative}
          twClassName="mt-4"
        >
          {strings('virtual_bank_account.choose_currency.footnote')}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

export default VbaChooseCurrency;
