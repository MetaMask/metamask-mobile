import React, { useRef, useState } from 'react';
import { Pressable } from 'react-native';
import { useSelector } from 'react-redux';
import type { Asset } from '@metamask/assets-controller';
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
import { strings } from '../../../../locales/i18n';
import { useBoolean } from '#app/components/hooks/useBoolean';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { View } from '#app/components/UI/primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { QuantityStepper } from '#app/components/UI/QuantityStepper/QuantityStepper';
import type { QuickBuySheetSource } from '#app/components/UI/QuickBuy/analytics';
import { useQuickBuySheet } from '#app/components/UI/QuickBuy/QuickBuySheetHost';
import { TokenIconAdapter } from '#app/components/UI/PayWith/TokenIconAdapter';
import { PayWithSheet } from '#app/components/UI/PayWith/PayWithSheet';
import { type SheetRef } from '../components/Sheet';
import { formatPackPrice, PriceText } from '../components/PriceText';
import {
  usdcSolanaAsset,
  usdcSolanaAssetId,
} from '#app/components/UI/PayWith/constants';
import { InlineInfo } from '#app/components/UI/InlineInfo/InlineInfo';
import { useBuyPacks } from '../hooks/useBuyPacks';
import { getSelectedCurrency } from '../../../selectors/assets/assets-controller';
import {
  selectWalletPayTokens,
  type WalletPayToken,
} from '../../../selectors/payTokens';
import { getPackPartnerSettlement } from '../providers/pack-partner/utils/network';
import { getBuyFlowState, type BuyFlowState } from './buyFlow';
import { collectiblesRoutes } from '../routeNames';
import type { CataloguePack } from '../services/clients/CollectiblesApi.types';
import { parseBaseUnits } from '../providers/pack-partner/utils/format';
import { useUsdcBalance } from '../providers/pack-partner/hooks/useUsdcBalance';

const quantityOptions = [1, 5, 10, 15, 20];

function getButtonLabel(
  state: BuyFlowState['state'],
  options?: Record<string, unknown>,
) {
  switch (state) {
    case 'purchased':
      return strings('collectibles.buy_sheet.view_card', options);
    case 'awaitingPurchase':
      return strings('collectibles.buy_sheet.check_purchase_status', options);
    case 'needsFunds':
    case 'addingFunds':
      return strings('collectibles.buy_sheet.add_funds', options);
    case 'insufficientFunds':
      return strings('collectibles.buy_sheet.insufficient_funds', options);
    default:
      return strings('collectibles.buy_sheet.open_packs', options);
  }
}

// The portfolio can omit hidden USDC or return a synthetic zero. Reuse its
// exchange rate only, and derive both displayed amounts from the settlement read.
function buildUsdcToken(
  token: Asset,
  walletToken: WalletPayToken | undefined,
  amount: string,
  currency: string,
  formatCurrency: ReturnType<typeof useFormatters>['formatCurrency'],
): WalletPayToken {
  const price = walletToken?.price;
  const rate = price?.assetPriceType === 'fungible' ? price.price : undefined;
  const fiatValue = Number(amount) * (rate ?? 0);
  return {
    ...token,
    balance: { amount },
    fiatValue,
    balanceInSelectedCurrency:
      rate || Number(amount) === 0
        ? formatCurrency(fiatValue, currency)
        : undefined,
  };
}

interface Props {
  pack: CataloguePack;
  onDismiss: (onDismissed?: () => void) => void;
}

export function BuySheetView({ pack, onDismiss }: Props) {
  const navigation = useNavigation();
  const { style } = useTailwind();
  const { formatNumber, formatCurrency } = useFormatters();
  const [quantity, setQuantity] = useState(quantityOptions.at(0) ?? 1);
  const { value: isAutoBuyback, setValue: setAutoBuyback } = useBoolean();
  const { value: isSkipReveals, setValue: setSkipReveals } = useBoolean();

  const payWithRef = useRef<SheetRef>(null);
  const openPayWithSheet = () => payWithRef.current?.present();

  const { openQuickBuy, quickBuySheet, isQuickBuyOpen } = useQuickBuySheet();

  const settlement = getPackPartnerSettlement(pack.assetId);
  const [alternative, setAlternative] = useState<Asset>();
  const isUsdcSolana = !alternative;
  // Pausing the read while Quick Buy is open forces a fresh read on return.
  const usdcBalance = useUsdcBalance(isQuickBuyOpen ? undefined : pack.assetId);
  const walletTokens = useSelector(selectWalletPayTokens);
  const currency = useSelector(getSelectedCurrency);
  const walletUsdc = walletTokens.find((token) => token.id === pack.assetId);
  const settlementToken = {
    ...usdcSolanaAsset,
    id: settlement?.assetId ?? usdcSolanaAssetId,
    chainId: settlement?.chainId ?? usdcSolanaAsset.chainId,
  };
  const usdcToken =
    settlement &&
    usdcBalance.status === 'ready' &&
    usdcBalance.formatted !== undefined &&
    usdcBalance.baseUnits !== undefined
      ? buildUsdcToken(
          settlementToken,
          walletUsdc,
          usdcBalance.formatted,
          currency,
          formatCurrency,
        )
      : undefined;
  const paymentToken = alternative
    ? walletTokens.find((token) => token.id === alternative.id)
    : usdcToken;
  const displayToken = paymentToken ?? alternative ?? settlementToken;
  const purchase = useBuyPacks(pack, paymentToken?.id, usdcBalance.refresh);
  const { mutate: buyPacks, reset: resetPurchase } = purchase;
  const paymentAssetRejected = purchase.failure === 'unsupportedPaymentAsset';
  const tokenBalance = paymentToken?.balance.amount;
  const totalUsdc = parseBaseUnits(pack.priceAmount) * BigInt(quantity);
  const flow = getBuyFlowState({
    isBuying: purchase.isPending,
    isAddingFunds: isQuickBuyOpen,
    purchaseResult: purchase.data,
    pendingMemo: purchase.pendingMemo,
    paymentToken,
    settlementAssetId: pack.assetId,
    isBalanceLoading: isUsdcSolana && usdcBalance.status === 'loading',
    totalUsdc,
  });
  const { state } = flow;
  const partialPurchase =
    state === 'purchased' ? flow.result.partialPurchase : undefined;
  const pendingBatchMemo =
    state === 'purchased' ? flow.result.pendingMemo : undefined;
  const isBusy = state === 'buying' || state === 'addingFunds';
  const isFormDisabled =
    isBusy || state === 'awaitingPurchase' || state === 'purchased';
  const canSubmit =
    state === 'ready' ||
    state === 'needsFunds' ||
    state === 'awaitingPurchase' ||
    state === 'purchased';

  const openCard = (cardId: string) =>
    onDismiss(() => {
      resetPurchase();
      navigation.dispatch(
        StackActions.push(collectiblesRoutes.card, { cardId }),
      );
    });

  const handleClose = () => {
    onDismiss(state === 'purchased' ? resetPurchase : undefined);
  };

  const submitPurchase = (request: Parameters<typeof buyPacks>[0]) => {
    buyPacks(request, {
      onSuccess: (result) => {
        if (!('partialPurchase' in result)) {
          openCard(result.cardId);
        }
      },
    });
  };

  const handlePress = () => {
    if (state === 'purchased') {
      openCard(flow.result.cardId);
      return;
    }

    if (state === 'needsFunds') {
      openQuickBuy({
        target: {
          tokenAddress: usdcSolanaAsset.id,
          tokenSymbol: usdcSolanaAsset.metadata.symbol,
          tokenName: usdcSolanaAsset.metadata.name,
          chain: usdcSolanaAsset.chainId,
        },
        // TODO: add a collectibles source to QuickBuySheetSource (needs analytics review)
        analyticsContext: { source: '' as QuickBuySheetSource },
      });
      return;
    }

    if (state !== 'ready' && state !== 'awaitingPurchase') {
      return;
    }

    submitPurchase(state === 'ready' ? { quantity } : { memo: flow.memo });
  };

  function getStatusMessage() {
    const purchaseFailed = purchase.failure !== undefined;

    if (state === 'awaitingPurchase') {
      return {
        text: strings(
          purchaseFailed
            ? 'collectibles.buy_sheet.purchase_status_failed'
            : 'collectibles.buy_sheet.purchase_pending',
        ),
        isAlert: purchaseFailed,
      };
    }

    if (state === 'ready' && purchaseFailed) {
      return {
        text: strings(
          paymentAssetRejected
            ? 'collectibles.buy_sheet.payment_asset_rejected'
            : 'collectibles.buy_sheet.purchase_failed',
        ),
        isAlert: true,
      };
    }

    if (state === 'paymentTokenUnavailable') {
      return {
        text: strings('collectibles.buy_sheet.payment_token_unavailable'),
        isAlert: true,
      };
    }

    if (state === 'insufficientFunds' && !isUsdcSolana) {
      return {
        text: strings('collectibles.buy_sheet.insufficient_funds_try_usdc'),
        isAlert: false,
      };
    }

    if (state === 'needsFunds') {
      return {
        text: strings('collectibles.buy_sheet.add_funds_shortfall', {
          amount: formatPackPrice(flow.shortfall),
        }),
        isAlert: false,
      };
    }

    return null;
  }

  const statusMessage = getStatusMessage();

  const header = (
    <BottomSheetHeader
      onClose={handleClose}
      closeButtonProps={{ testID: collectiblesTestIds.buySheetClose }}
    >
      {pack.name}
    </BottomSheetHeader>
  );
  const primaryButton = (
    <Button
      variant={ButtonVariant.Primary}
      size={ButtonSize.Lg}
      isFullWidth
      isLoading={isBusy}
      loadingText={
        state === 'addingFunds'
          ? strings('collectibles.buy_sheet.adding_funds')
          : strings('collectibles.buy_sheet.buying')
      }
      isDisabled={!canSubmit}
      onPress={handlePress}
    >
      {getButtonLabel(state, {
        count: quantity,
        price: formatPackPrice(totalUsdc),
      })}
    </Button>
  );

  if (partialPurchase) {
    return (
      <>
        {header}
        <View className="gap-4 px-4">
          <Text
            variant={TextVariant.BodyMd}
            className="text-center"
            accessibilityRole="alert"
          >
            {strings(
              'collectibles.buy_sheet.partial_purchase',
              partialPurchase,
            )}
          </Text>
          {primaryButton}
          {pendingBatchMemo !== undefined && (
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={() => submitPurchase({ memo: pendingBatchMemo })}
            >
              {strings('collectibles.buy_sheet.check_purchase_status')}
            </Button>
          )}
        </View>
      </>
    );
  }

  const totalPrice = formatPackPrice(totalUsdc);

  return (
    <>
      {header}

      <View className="gap-4 px-4">
        <PriceText
          usdcBaseUnits={totalUsdc}
          className="self-center"
          variant={TextVariant.DisplayXl}
          fontFamily={FontFamily.Hero}
        />

        <View className="items-center gap-4">
          <QuantityStepper
            value={quantity}
            isDisabled={isFormDisabled}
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
                isDisabled={isFormDisabled}
                value={String(option)}
                className={
                  quantity === option
                    ? undefined
                    : (pressed) => (pressed ? 'bg-muted-pressed' : 'bg-muted')
                }
                accessibilityState={{ selected: quantity === option }}
              >
                {formatNumber(option)}
              </FilterButton>
            ))}
          </FilterButtonGroup>
        </View>

        <View className="-mx-4">
          <KeyValueRow
            keyLabel={
              pack.instantBuybackPercent === undefined ? (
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
                        rate: formatNumber(pack.instantBuybackPercent / 100, {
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
                isDisabled={isFormDisabled}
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
                isDisabled={isFormDisabled}
                onValueChange={setSkipReveals}
                accessibilityLabel={strings(
                  'collectibles.buy_sheet.skip_reveals',
                )}
              />
            }
          />
          <Pressable
            onPress={openPayWithSheet}
            disabled={isFormDisabled}
            testID={collectiblesTestIds.payWithRow}
            accessibilityRole="button"
            accessibilityHint={strings('collectibles.buy_sheet.pay_with_hint')}
          >
            <KeyValueRow
              keyLabel={strings('collectibles.buy_sheet.pay_with')}
              valueStartAccessory={
                <TokenIconAdapter
                  token={displayToken}
                  size={AvatarTokenSize.Xs}
                />
              }
              value={strings('collectibles.buy_sheet.pay_with_balance', {
                symbol: displayToken.metadata.symbol,
                balance:
                  paymentToken?.balanceInSelectedCurrency ??
                  (tokenBalance === undefined
                    ? '-'
                    : formatNumber(Number(tokenBalance), {
                        maximumFractionDigits: displayToken.metadata.decimals,
                      })),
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
                                price: formatPackPrice(pack.priceAmount),
                              },
                            )}
                          </Text>
                        </View>
                      }
                      value={totalPrice}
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
                      value={
                        isUsdcSolana
                          ? strings(
                              'collectibles.buy_sheet.price_details_bridge_fee_free',
                            )
                          : ''
                      }
                      keyWrapperProps={{ className: 'min-w-0 flex-1' }}
                      valueWrapperProps={{ className: 'flex-none' }}
                    />

                    <KeyValueRow
                      keyLabel={strings('collectibles.buy_sheet.total')}
                      value={totalPrice}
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
            value={totalPrice}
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
            lineBreakStrategyIOS="push-out"
            textBreakStrategy="balanced"
            accessibilityRole={statusMessage.isAlert ? 'alert' : undefined}
          >
            {statusMessage.text}
          </Text>
        )}

        {primaryButton}
      </View>

      <PayWithSheet
        ref={payWithRef}
        tokens={[
          ...(usdcToken ? [usdcToken] : []),
          ...walletTokens.filter(
            (token) =>
              token.id !== pack.assetId && token.id !== usdcSolanaAssetId,
          ),
        ]}
        selectedAssetId={displayToken.id}
        onSelect={(token) => {
          setAlternative(token.id === pack.assetId ? undefined : token);
          if (paymentAssetRejected) {
            resetPurchase();
          }
        }}
      />

      <TrueSheetOverlay>
        {state === 'addingFunds' && (
          <GestureHandlerRootView style={style('absolute inset-0')}>
            {quickBuySheet}
          </GestureHandlerRootView>
        )}
      </TrueSheetOverlay>
    </>
  );
}
