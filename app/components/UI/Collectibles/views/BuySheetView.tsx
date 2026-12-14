import React, { useRef, useState } from 'react';
import { Pressable } from 'react-native';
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
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useBoolean } from '../../../hooks/useBoolean';
import { useFormatters } from '../../../hooks/useFormatters';
import { View } from '../../primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import type { BridgeToken } from '../../Bridge/types';
import { QuantityStepper } from '../../QuantityStepper/QuantityStepper';
import type { QuickBuySheetSource } from '../../QuickBuy/analytics';
import { getTokenKey } from '../../QuickBuy/tokenKey';
import { usePayWithTokens } from '../../QuickBuy/hooks/usePayWithTokens';
import { useQuickBuySheet } from '../../QuickBuy/QuickBuySheetHost';
import QuickBuyTokenIcon from '../../QuickBuy/components/QuickBuyTokenIcon';
import { PayWithSheet } from '../../PayWith/PayWithSheet';
import { type SheetRef } from '../components/Sheet';
import { usdcSolana, usdcSolanaAssetId } from '../../PayWith/constants';
import { InlineInfo } from '../../InlineInfo/InlineInfo';
import { useBuyFlow } from '../hooks/useBuyFlow';
import { collectiblesRoutes } from '../routeNames';
import { useBuyPacks } from '../hooks/useBuyPacks';
import type { CataloguePack } from '../services/clients/CollectiblesApi.types';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';
import { toPackPartnerError } from '../providers/pack-partner/services/errors';

function selectDefaultPayToken(options: BridgeToken[]) {
  return (
    options.find((t) => t.address === usdcSolanaAssetId) ??
    options[0] ??
    usdcSolana
  );
}

const quantityOptions = [1, 5, 10, 20];

function getButtonLabel(
  quantity: number,
  isShort: boolean,
  isUsdcSolana: boolean,
) {
  if (!isShort)
    return strings('collectibles.buy_sheet.open_packs', { count: quantity });

  return isUsdcSolana
    ? strings('collectibles.buy_sheet.add_funds')
    : strings('collectibles.buy_sheet.insufficient_funds');
}

function getPurchaseFailedMessage(error: Error | null) {
  const { code } = toPackPartnerError(error);

  if (code === 'SNAP_UNSUPPORTED' || code === 'CONFIGURATION_ERROR') {
    return strings('collectibles.buy_sheet.purchase_unavailable');
  }

  return strings('collectibles.buy_sheet.purchase_failed');
}

interface Props {
  pack: CataloguePack;
  onDismiss: (onDismissed?: () => void) => void;
}

export function BuySheetView({ pack, onDismiss }: Props) {
  const { name, instantBuybackPercent: buybackPercent } = pack;
  const priceUsd = usdFromBaseUnits(pack.price);

  const navigation = useNavigation();
  const { style } = useTailwind();
  const { formatCurrency, formatNumber } = useFormatters();
  const [quantity, setQuantity] = useState(quantityOptions.at(0) ?? 1);
  const { value: isAutoBuyback, setValue: setAutoBuyback } = useBoolean();
  const { value: isSkipReveals, setValue: setSkipReveals } = useBoolean(true);
  const [chosenTokenKey, setChosenTokenKey] = useState<string>();

  const payWithRef = useRef<SheetRef>(null);
  const openPayWithSheet = () => payWithRef.current?.present();

  const { options: payWithOptions } = usePayWithTokens();
  const { openQuickBuy, quickBuySheet, isQuickBuyOpen } = useQuickBuySheet();

  const payToken =
    payWithOptions.find((t) => getTokenKey(t) === chosenTokenKey) ??
    selectDefaultPayToken(payWithOptions);

  const totalUsd = priceUsd * quantity;
  const total = formatCurrency(totalUsd, 'USD', { maximumFractionDigits: 0 });

  const {
    mutate: buyPacks,
    isPending: isBuying,
    isError: isBuyFailed,
    error: buyError,
  } = useBuyPacks(pack);

  const { flow, funds } = useBuyFlow(payToken, totalUsd);
  const isUsdcSolana = payToken.address === usdcSolanaAssetId;
  const isShort = funds.status === 'short';
  const needsAddFunds = isShort && isUsdcSolana;
  const isAddingFunds = flow.status === 'addingFunds';
  const isBusy = isAddingFunds || flow.status === 'buying' || isBuying;
  const canSubmit =
    (funds.status === 'sufficient' && isUsdcSolana) || needsAddFunds;

  const handlePress = () => {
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

    buyPacks(quantity, {
      onSuccess: (params) =>
        onDismiss(() =>
          navigation.dispatch(
            StackActions.push(collectiblesRoutes.card, params),
          ),
        ),
    });
  };

  function getStatusMessage() {
    if (needsAddFunds && !isAddingFunds) {
      return {
        text: strings('collectibles.buy_sheet.add_funds_shortfall', {
          amount: formatCurrency(funds.shortfallUsd, 'USD'),
        }),
        isAlert: false,
      };
    }

    if (isShort && !isUsdcSolana) {
      return {
        text: strings('collectibles.buy_sheet.switch_to_usdc_solana'),
        isAlert: true,
      };
    }

    if (isBuyFailed) {
      return {
        text: getPurchaseFailedMessage(buyError),
        isAlert: true,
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
          <Pressable
            onPress={openPayWithSheet}
            testID={collectiblesTestIds.payWithRow}
            accessibilityRole="button"
            accessibilityHint={strings('collectibles.buy_sheet.pay_with_hint')}
          >
            <KeyValueRow
              keyLabel={strings('collectibles.buy_sheet.pay_with')}
              valueStartAccessory={
                <QuickBuyTokenIcon token={payToken} size={AvatarTokenSize.Xs} />
              }
              value={strings('collectibles.buy_sheet.pay_with_balance', {
                symbol: payToken.symbol,
                balance:
                  payToken.tokenFiatAmount === undefined
                    ? '-'
                    : formatCurrency(payToken.tokenFiatAmount, 'USD'),
              })}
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
              isUsdcSolana ? (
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
          {isBuyFailed && !isShort
            ? strings('collectibles.buy_sheet.try_again')
            : getButtonLabel(quantity, isShort, isUsdcSolana)}
        </Button>
      </View>

      <PayWithSheet
        ref={payWithRef}
        selectedToken={payToken}
        onSelect={(token) => setChosenTokenKey(getTokenKey(token))}
      />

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
