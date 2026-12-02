import React, {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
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
  Slider,
  SliderMarkColor,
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
import { fireImpact, ImpactMoment } from '../../../../util/haptics';
import { View } from '../../primitives/View';
import { mockMaxPackQuantity } from '../mocks/buySheet';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { BridgeToken } from '../../Bridge/types';
import { usePayWithTokens } from '../../QuickBuy/hooks/usePayWithTokens';
import { useQuickBuySheet } from '../../QuickBuy/QuickBuySheetHost';
import QuickBuyTokenIcon from '../../QuickBuy/components/QuickBuyTokenIcon';
import { PayWithSheet } from '../../PayWith/PayWithSheet';

const quantityOptions = ['1', '5', '10'];
const maxOption = 'max';
const minPackQuantity = 1;

const hapticQuantities = new Set([
  ...quantityOptions.map(Number),
  mockMaxPackQuantity,
]);

const toOption = (quantity: number) =>
  quantity === mockMaxPackQuantity ? maxOption : String(quantity);
const toQuantity = (option: string) =>
  option === maxOption ? mockMaxPackQuantity : Number(option);
const toTrackPercent = (quantity: number) =>
  ((quantity - minPackQuantity) / (mockMaxPackQuantity - minPackQuantity)) *
  100;

const playGrip = () => fireImpact(ImpactMoment.SliderGrip);
const playTick = () => fireImpact(ImpactMoment.SliderTick);

const sliderMarks = Array.from(
  { length: mockMaxPackQuantity - minPackQuantity + 1 },
  (_, index) => {
    const quantity = minPackQuantity + index;

    return {
      step: toTrackPercent(quantity),
      color: SliderMarkColor.IconDefault,
      haptic: hapticQuantities.has(quantity),
    };
  },
);

interface Props {
  name: string;
  priceUsd: number;
  onDismiss: () => void;
}

export function BuySheetView({ name, priceUsd, onDismiss }: Props) {
  const sheetRef = useRef<BottomSheetRef>(null);

  const { formatCurrency } = useFormatters();

  const [quantity, setQuantity] = useState(minPackQuantity);
  const { value: isAutoBuyback, setValue: setAutoBuyback } = useBoolean();
  const { value: isSkipReveals, setValue: setSkipReveals } = useBoolean();

  const [sliderKey, remountSlider] = useReducer((key: number) => key + 1, 0);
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
    if (selectedPayToken === null && payWithOptions.length > 0) {
      setSelectedPayToken(payWithOptions[0]);
    }
  }, [payWithOptions, selectedPayToken]);

  const selectedOption = toOption(quantity);
  const totalUsd = priceUsd * quantity;
  const total = formatCurrency(totalUsd, 'USD');
  const tokenFiatAmount = selectedPayToken?.tokenFiatAmount;
  const hasInsufficientFunds =
    tokenFiatAmount != null && tokenFiatAmount < totalUsd;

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

  function selectOption(option: string) {
    setQuantity(toQuantity(option));
    remountSlider();
  }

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
          <View className="items-center gap-1 pb-4">
            <Text variant={TextVariant.AmountDisplayLg}>{total}</Text>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('collectibles.buy_sheet.pack_count', {
                count: quantity,
              })}
            </Text>
          </View>

          <View className="gap-4">
            <Slider
              key={sliderKey}
              value={quantity}
              onValueChange={setQuantity}
              minimumValue={minPackQuantity}
              maximumValue={mockMaxPackQuantity}
              step={1}
              marks={sliderMarks}
              showRangeDots
              onGrip={playGrip}
              onMark={playTick}
              accessible
              accessibilityLabel={strings('collectibles.buy_sheet.quantity')}
            />

            <FilterButtonGroup
              value={selectedOption}
              onChange={selectOption}
              className="w-full justify-between"
              accessibilityLabel={strings('collectibles.buy_sheet.quantity')}
            >
              {quantityOptions.map((option) => (
                <FilterButton
                  key={option}
                  value={option}
                  className={
                    selectedOption === option
                      ? undefined
                      : (pressed) => (pressed ? 'bg-muted-pressed' : 'bg-muted')
                  }
                  accessibilityState={{ selected: selectedOption === option }}
                >
                  {strings('collectibles.buy_sheet.pack_count', {
                    count: Number(option),
                  })}
                </FilterButton>
              ))}
              <FilterButton
                value={maxOption}
                className={
                  selectedOption === maxOption
                    ? undefined
                    : (pressed) => (pressed ? 'bg-muted-pressed' : 'bg-muted')
                }
                accessibilityState={{ selected: selectedOption === maxOption }}
              >
                {strings('collectibles.buy_sheet.max')}
              </FilterButton>
            </FilterButtonGroup>
          </View>

          <View className="-mx-4">
            <KeyValueRow
              keyLabel={strings('collectibles.buy_sheet.auto_buyback')}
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
              keyLabel={strings('collectibles.buy_sheet.total')}
              valueStartAccessory={
                <Tag severity={TagSeverity.Success}>
                  {strings('collectibles.buy_sheet.no_fees')}
                </Tag>
              }
              value={total}
            />
          </View>

          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={hasInsufficientFunds ? handleAddFunds : undefined}
          >
            {hasInsufficientFunds
              ? strings('collectibles.buy_sheet.add_funds')
              : strings('collectibles.buy_sheet.open_packs', {
                  count: quantity,
                })}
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
