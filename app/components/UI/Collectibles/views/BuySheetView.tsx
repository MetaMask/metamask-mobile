import React, { useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { TrueSheetOverlay } from '@lodev09/react-native-true-sheet';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { StackActions, useNavigation } from '@react-navigation/native';
import {
  AvatarTokenSize,
  BottomSheetHeader,
  Button,
  ButtonSize,
  ButtonVariant,
  FilterButton,
  FilterButtonGroup,
  FontFamily,
  KeyValueRow,
  Switch,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useBoolean } from '../../../hooks/useBoolean';
import { useFormatters } from '../../../hooks/useFormatters';
import { View } from '../../primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import { QuantityStepper } from '../../QuantityStepper/QuantityStepper';
import type { QuickBuySheetSource } from '../../QuickBuy/analytics';
import { useQuickBuySheet } from '../../QuickBuy/QuickBuySheetHost';
import QuickBuyTokenIcon from '../../QuickBuy/components/QuickBuyTokenIcon';
import { usdcSolana, usdcSolanaAssetId } from '../../PayWith/constants';
import { InlineInfo } from '../../InlineInfo/InlineInfo';
import { useBuyFlow } from '../hooks/useBuyFlow';
import { collectiblesRoutes } from '../routeNames';
import { useBuyPacks } from '../hooks/useBuyPacks';
import { usePackSettlementBalance } from '../hooks/usePackSettlementBalance';
import type { CataloguePack } from '../services/clients/CollectiblesApi.types';
import { getPackPartnerSettlement } from '../providers/pack-partner/utils/network';
import {
  parseBaseUnits,
  usdFromBaseUnits,
} from '../providers/pack-partner/utils/format';

const quantityOptions = [1, 5, 10, 20];

function getButtonLabel(
  quantity: number,
  isShort: boolean,
  canAddFunds: boolean,
) {
  if (!isShort)
    return strings('collectibles.buy_sheet.open_packs', { count: quantity });

  return canAddFunds
    ? strings('collectibles.buy_sheet.add_funds')
    : strings('collectibles.buy_sheet.insufficient_funds');
}

interface Props {
  pack: CataloguePack;
  name: string;
  priceUsd: number;
  buybackPercent?: number;
  onDismiss: (onDismissed?: () => void) => void;
}

export function BuySheetView({
  pack,
  name,
  priceUsd,
  buybackPercent,
  onDismiss,
}: Props) {
  const navigation = useNavigation();
  const { style } = useTailwind();
  const { formatCurrency, formatNumber, formatToken } = useFormatters();
  const [quantity, setQuantity] = useState(quantityOptions.at(0) ?? 1);
  const { value: isAutoBuyback, setValue: setAutoBuyback } = useBoolean();
  const { value: isSkipReveals, setValue: setSkipReveals } = useBoolean(true);
  const { openQuickBuy, quickBuySheet, isQuickBuyOpen } = useQuickBuySheet();

  const settlement = getPackPartnerSettlement(pack.assetId);
  const balance = usePackSettlementBalance(pack.assetId);
  const totalUsdc = parseBaseUnits(pack.priceAmount) * BigInt(quantity);
  const totalUsd = priceUsd * quantity;
  const total = formatCurrency(totalUsd, 'USD', { maximumFractionDigits: 0 });

  const {
    mutate: buyPacks,
    isPending: isBuying,
    isError: isBuyFailed,
  } = useBuyPacks();

  const { flow, funds } = useBuyFlow(balance, totalUsdc);
  const canAddFunds = pack.assetId === usdcSolanaAssetId;
  const isShort = funds.status === 'short';
  const needsAddFunds = isShort && canAddFunds;
  const isAddingFunds = flow.status === 'addingFunds';
  const isBusy = isAddingFunds || flow.status === 'buying' || isBuying;
  const canSubmit = funds.status === 'sufficient' || needsAddFunds;

  const handlePress = () => {
    if (isBusy || !canSubmit) return;

    if (needsAddFunds) {
      openQuickBuy({
        target: {
          tokenAddress: usdcSolana.address,
          tokenSymbol: usdcSolana.symbol,
          tokenName: usdcSolana.name ?? usdcSolana.symbol,
          chain: formatChainIdToCaip(usdcSolana.chainId),
        },
        // TODO: add a collectibles source to QuickBuySheetSource (needs analytics review)
        analyticsContext: { source: '' as QuickBuySheetSource },
      });
      return;
    }

    buyPacks(undefined, {
      onSuccess: (params) =>
        onDismiss(() =>
          navigation.dispatch(
            StackActions.push(collectiblesRoutes.card, params),
          ),
        ),
    });
  };

  function getStatusMessage() {
    if (isBuyFailed) {
      return {
        text: strings('collectibles.buy_sheet.purchase_failed'),
        isAlert: true,
      };
    }

    if (needsAddFunds && !isAddingFunds) {
      return {
        text: strings('collectibles.buy_sheet.add_funds_shortfall', {
          amount: formatToken(
            usdFromBaseUnits(funds.shortfall.toString()),
            usdcSolana.symbol,
            { maximumFractionDigits: 6 },
          ),
        }),
        isAlert: false,
      };
    }

    return null;
  }

  const statusMessage = getStatusMessage();

  return (
    <>
      <BottomSheetHeader
        onClose={onDismiss}
        closeButtonProps={{ testID: collectiblesTestIds.buySheetClose }}
      >
        {name}
      </BottomSheetHeader>

      <View className="gap-4 px-4">
        <Text
          className="self-center"
          variant={TextVariant.DisplayXl}
          fontFamily={FontFamily.Hero}
        >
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
              buybackPercent === undefined ? (
                strings('collectibles.buy_sheet.auto_buyback')
              ) : (
                <InlineInfo
                  title={strings('collectibles.buy_sheet.auto_buyback')}
                  content={
                    <Text
                      variant={TextVariant.BodyMd}
                      color={TextColor.TextAlternative}
                    >
                      {strings('collectibles.buy_sheet.auto_buyback_info', {
                        rate: formatNumber(buybackPercent / 100, {
                          style: 'percent',
                          maximumFractionDigits: 0,
                        }),
                      })}
                    </Text>
                  }
                >
                  {strings('collectibles.buy_sheet.auto_buyback')}
                </InlineInfo>
              )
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
          <KeyValueRow
            testID={collectiblesTestIds.payWithRow}
            keyLabel={strings('collectibles.buy_sheet.pay_with')}
            valueStartAccessory={
              settlement ? (
                <QuickBuyTokenIcon
                  size={AvatarTokenSize.Xs}
                  token={{
                    ...usdcSolana,
                    chainId: settlement.chainId,
                    address: pack.assetId,
                  }}
                />
              ) : undefined
            }
            value={strings('collectibles.buy_sheet.pay_with_balance', {
              symbol: usdcSolana.symbol,
              balance:
                balance === undefined
                  ? '-'
                  : formatNumber(usdFromBaseUnits(balance.toString()), {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 6,
                    }),
            })}
          />
          <KeyValueRow
            keyLabel={
              <InlineInfo
                title={strings('collectibles.buy_sheet.price_details_title')}
                ctaLabel={strings('collectibles.buy_sheet.price_details_cta')}
                content={
                  <View className="-mx-4 gap-4">
                    <KeyValueRow
                      keyLabel={
                        <View>
                          <Text>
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
                      }
                      value={total}
                    />

                    <KeyValueRow
                      keyLabel={
                        <View>
                          <Text>
                            {strings(
                              'collectibles.buy_sheet.price_details_bridge_fee',
                            )}
                          </Text>
                          <Text
                            variant={TextVariant.BodySm}
                            color={TextColor.TextAlternative}
                            numberOfLines={1}
                          >
                            {strings(
                              'collectibles.buy_sheet.price_details_bridge_fee_detail',
                            )}
                          </Text>
                        </View>
                      }
                      value={strings(
                        'collectibles.buy_sheet.price_details_bridge_fee_free',
                      )}
                      keyWrapperProps={{ className: 'min-w-0 flex-1' }}
                      valueWrapperProps={{ className: 'flex-none' }}
                    />

                    <KeyValueRow
                      keyLabel={strings('collectibles.buy_sheet.total')}
                      value={total}
                    />
                  </View>
                }
              >
                {strings('collectibles.buy_sheet.total')}
              </InlineInfo>
            }
            valueStartAccessory={
              settlement ? (
                <Tag severity={TagSeverity.Success} className="self-center">
                  {strings('collectibles.buy_sheet.no_fees')}
                </Tag>
              ) : undefined
            }
            value={total}
          />
        </View>

        {statusMessage && (
          <Text
            variant={TextVariant.BodySm}
            color={
              statusMessage.isAlert
                ? TextColor.ErrorDefault
                : TextColor.TextAlternative
            }
            className="text-center"
            accessibilityRole={statusMessage.isAlert ? 'alert' : undefined}
          >
            {statusMessage.text}
          </Text>
        )}

        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          isLoading={isBusy}
          loadingText={
            isAddingFunds
              ? strings('collectibles.buy_sheet.adding_funds')
              : strings('collectibles.buy_sheet.buying')
          }
          isDisabled={isBusy || !canSubmit}
          onPress={handlePress}
        >
          {getButtonLabel(quantity, isShort, canAddFunds)}
        </Button>
      </View>

      <TrueSheetOverlay>
        {isQuickBuyOpen && (
          <GestureHandlerRootView style={style('absolute inset-0')}>
            {quickBuySheet}
          </GestureHandlerRootView>
        )}
      </TrueSheetOverlay>
    </>
  );
}
