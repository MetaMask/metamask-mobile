import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable } from 'react-native';
import {
  AvatarTokenSize,
  BottomSheet,
  BottomSheetHeader,
  Button,
  ButtonSize,
  ButtonVariant,
  FilterButton,
  FilterButtonGroup,
  Icon,
  IconColor,
  IconName,
  IconSize,
  KeyValueRow,
  Switch,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import type { CaipChainId } from '@metamask/utils';
import { strings } from '../../../../../locales/i18n';
import { useBoolean } from '../../../hooks/useBoolean';
import { useFormatters } from '../../../hooks/useFormatters';
import { View } from '../../primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { BridgeToken } from '../../Bridge/types';
import { QuantityStepper } from '../../QuantityStepper/QuantityStepper';
import { usePayWithTokens } from '../../QuickBuy/hooks/usePayWithTokens';
import { useQuickBuySheet } from '../../QuickBuy/QuickBuySheetHost';
import QuickBuyTokenIcon from '../../QuickBuy/components/QuickBuyTokenIcon';
import { PayWithSheet } from '../../PayWith/PayWithSheet';
import { usdcSolanaAssetId } from '../../PayWith/constants';
import { InlineInfo } from '../../InlineInfo/InlineInfo';

function selectDefaultPayToken(options: BridgeToken[]) {
  if (options.length === 0) return null;
  return options.find((t) => t.address === usdcSolanaAssetId) ?? options[0];
}

const quantityOptions = [1, 5, 10, 20];

interface Props {
  name: string;
  priceUsd: number;
  onDismiss: () => void;
}

export function BuySheetView({ name, priceUsd, onDismiss }: Props) {
  const sheetRef = useRef<BottomSheetRef>(null);
  const { formatCurrency } = useFormatters();
  const [quantity, setQuantity] = useState(quantityOptions.at(0) ?? 1);
  const { value: isAutoBuyback, setValue: setAutoBuyback } = useBoolean();
  const { value: isSkipReveals, setValue: setSkipReveals } = useBoolean(true);
  const [selectedPayToken, setSelectedPayToken] = useState<BridgeToken | null>(
    null,
  );
  const {
    value: showPayWithSheet,
    setTrue: openPayWithSheet,
    setFalse: closePayWithSheet,
  } = useBoolean();
  const { options: payWithOptions } = usePayWithTokens();
  const { openQuickBuy, quickBuySheet } = useQuickBuySheet();

  useEffect(() => {
    if (selectedPayToken === null) {
      setSelectedPayToken(selectDefaultPayToken(payWithOptions));
    }
  }, [payWithOptions, selectedPayToken]);

  const totalUsd = priceUsd * quantity;
  const total = formatCurrency(totalUsd, 'USD');
  const tokenFiatAmount = selectedPayToken?.tokenFiatAmount ?? 0;
  const hasSufficientFunds = !selectedPayToken || tokenFiatAmount >= totalUsd;
  const shortfallUsd = hasSufficientFunds ? null : totalUsd - tokenFiatAmount;

  const handleAddFunds = useCallback(() => {
    if (!selectedPayToken) return;
    let chain: CaipChainId;
    try {
      chain = formatChainIdToCaip(selectedPayToken.chainId);
    } catch {
      return;
    }
    openQuickBuy({
      target: {
        tokenAddress: selectedPayToken.address,
        tokenSymbol: selectedPayToken.symbol,
        tokenName: selectedPayToken.name ?? selectedPayToken.symbol,
        chain,
      },
      analyticsContext: { source: 'asset_details' },
    });
  }, [selectedPayToken, openQuickBuy]);

  const handleBuy = () => {
    // TODO: Implement buy
  };

  return (
    <>
      <BottomSheet ref={sheetRef} goBack={onDismiss}>
        <BottomSheetHeader
          onClose={() => sheetRef.current?.onCloseBottomSheet()}
          closeButtonProps={{ testID: collectiblesTestIds.buySheetClose }}
        >
          {name}
        </BottomSheetHeader>

        <View className="gap-4 px-4">
          <Text className="self-center" variant={TextVariant.AmountDisplayLg}>
            {total}
          </Text>

          <View className="items-center gap-4">
            <QuantityStepper
              value={quantity}
              min={quantityOptions.at(0) ?? 1}
              max={quantityOptions.at(-1) ?? 20}
              onChange={setQuantity}
              formatLabel={(n) =>
                strings('collectibles.buy_sheet.pack_count', { count: n })
              }
            />

            <FilterButtonGroup
              value={String(quantity)}
              onChange={(option) => setQuantity(Number(option))}
              className="w-full justify-between"
              accessibilityLabel={strings('collectibles.buy_sheet.quantity')}
            >
              {quantityOptions.map((option) => (
                <FilterButton
                  key={option}
                  value={String(option)}
                  className={
                    quantity === option
                      ? undefined
                      : (pressed) => (pressed ? 'bg-muted-pressed' : 'bg-muted')
                  }
                  accessibilityState={{ selected: quantity === option }}
                >
                  {strings('collectibles.buy_sheet.pack_count', {
                    count: option,
                  })}
                </FilterButton>
              ))}
            </FilterButtonGroup>
          </View>

          <View className="-mx-4">
            <KeyValueRow
              keyLabel={
                <InlineInfo
                  title={strings('collectibles.buy_sheet.auto_buyback_title', {
                    name,
                  })}
                  content={
                    <View className="px-4 pb-6">
                      <Text
                        variant={TextVariant.BodyMd}
                        color={TextColor.TextAlternative}
                      >
                        {strings('collectibles.buy_sheet.auto_buyback_info')}
                      </Text>
                    </View>
                  }
                >
                  {strings('collectibles.buy_sheet.auto_buyback')}
                </InlineInfo>
              }
              value={
                <Switch
                  isOn={isAutoBuyback}
                  onValueChange={setAutoBuyback}
                  accessibilityLabel={strings(
                    'collectibles.buy_sheet.auto_buyback',
                  )}
                />
              }
            />
            <KeyValueRow
              keyLabel={strings('collectibles.buy_sheet.skip_reveals')}
              value={
                <Switch
                  isOn={isSkipReveals}
                  onValueChange={setSkipReveals}
                  accessibilityLabel={strings(
                    'collectibles.buy_sheet.skip_reveals',
                  )}
                />
              }
            />
            <Pressable
              onPress={openPayWithSheet}
              testID={collectiblesTestIds.payWithRow}
              accessibilityRole="button"
              accessibilityHint={strings(
                'collectibles.buy_sheet.pay_with_hint',
              )}
            >
              <KeyValueRow
                keyLabel={strings('collectibles.buy_sheet.pay_with')}
                valueStartAccessory={
                  selectedPayToken ? (
                    <QuickBuyTokenIcon
                      token={selectedPayToken}
                      size={AvatarTokenSize.Xs}
                    />
                  ) : undefined
                }
                value={
                  selectedPayToken
                    ? strings('collectibles.buy_sheet.pay_with_balance', {
                        symbol: selectedPayToken.symbol,
                        balance:
                          selectedPayToken.tokenFiatAmount != null
                            ? formatCurrency(
                                selectedPayToken.tokenFiatAmount,
                                'USD',
                              )
                            : '—',
                      })
                    : strings('collectibles.buy_sheet.pay_with')
                }
                valueEndAccessory={
                  <Icon
                    name={IconName.ArrowRight}
                    size={IconSize.Sm}
                    color={IconColor.IconAlternative}
                  />
                }
              />
            </Pressable>
            <KeyValueRow
              keyLabel={
                <InlineInfo
                  title={strings('collectibles.buy_sheet.price_details_title')}
                  ctaLabel={strings('collectibles.buy_sheet.price_details_cta')}
                  content={
                    <View className="gap-4 px-4 pb-2">
                      <View className="flex-row items-start justify-between">
                        <View className="flex-1 gap-0.5">
                          <Text variant={TextVariant.BodyMdMedium}>
                            {strings(
                              'collectibles.buy_sheet.price_details_packs',
                            )}
                          </Text>
                          <Text
                            variant={TextVariant.BodySm}
                            color={TextColor.TextAlternative}
                          >
                            {strings(
                              'collectibles.buy_sheet.price_details_packs_detail',
                              {
                                count: quantity,
                                price: formatCurrency(priceUsd, 'USD'),
                              },
                            )}
                          </Text>
                        </View>
                        <Text variant={TextVariant.BodyMdMedium}>{total}</Text>
                      </View>
                      <View className="flex-row items-start justify-between">
                        <View className="flex-1 gap-0.5">
                          <Text variant={TextVariant.BodyMdMedium}>
                            {strings(
                              'collectibles.buy_sheet.price_details_bridge_fee',
                            )}
                          </Text>
                          <Text
                            variant={TextVariant.BodySm}
                            color={TextColor.TextAlternative}
                          >
                            {strings(
                              'collectibles.buy_sheet.price_details_bridge_fee_detail',
                            )}
                          </Text>
                        </View>
                        <Text variant={TextVariant.BodyMdMedium}>
                          {formatCurrency(0, 'USD')}
                        </Text>
                      </View>
                      <View className="flex-row items-center justify-between">
                        <Text variant={TextVariant.BodyMdMedium}>
                          {strings('collectibles.buy_sheet.total')}
                        </Text>
                        <Text variant={TextVariant.BodyMdMedium}>{total}</Text>
                      </View>
                    </View>
                  }
                >
                  {strings('collectibles.buy_sheet.total')}
                </InlineInfo>
              }
              valueStartAccessory={
                <Tag severity={TagSeverity.Success}>
                  {strings('collectibles.buy_sheet.no_fees')}
                </Tag>
              }
              value={total}
            />
          </View>

          {shortfallUsd !== null && (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              className="text-center"
            >
              {strings('collectibles.buy_sheet.add_funds_shortfall', {
                amount: formatCurrency(shortfallUsd, 'USD'),
              })}
            </Text>
          )}
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={hasSufficientFunds ? handleBuy : handleAddFunds}
          >
            {hasSufficientFunds
              ? strings('collectibles.buy_sheet.open_packs', {
                  count: quantity,
                })
              : strings('collectibles.buy_sheet.add_funds')}
          </Button>
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('collectibles.buy_sheet.age_disclaimer')}
          </Text>
        </View>
      </BottomSheet>

      {showPayWithSheet && (
        <PayWithSheet
          selectedToken={selectedPayToken}
          onSelect={setSelectedPayToken}
          onClose={closePayWithSheet}
        />
      )}
      {quickBuySheet}
    </>
  );
}
