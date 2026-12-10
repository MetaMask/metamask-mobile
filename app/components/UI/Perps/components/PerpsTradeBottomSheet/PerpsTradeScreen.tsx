import PerpsFeeCaption from '../PerpsFeesDisplay/PerpsFeeCaption';
import { type PerpsFeeDiscountKind } from '../../utils/feeDiscount';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonBaseSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Skeleton,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type {
  MarginMode,
  OrderType,
  PerpsProviderType,
} from '@metamask/perps-controller';
import React from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { strings } from '../../../../../../locales/i18n';
import { ImpactMoment, useHaptics } from '../../../../../util/haptics';
import Keypad from '../../../../Base/Keypad';
import { PerpsTradeSheetSelectorsIDs } from '../../Perps.testIds';
import PerpsAmountDisplay from '../PerpsAmountDisplay';
import PerpsMarginModeTag, {
  getPerpsMarginModeLabel,
} from '../PerpsMarginModeTag';
import PerpsMarketLimitToggle from '../PerpsMarketLimitToggle';
import PerpsDirectionButton from '../PerpsDirectionButton';
import PerpsOICapWarning from '../PerpsOICapWarning';
import PerpsServiceInterruptionBanner from '../PerpsServiceInterruptionBanner';
import PerpsSlider from '../PerpsSlider';
import PerpsSwapIcon from '../PerpsSwapIcon';
import PerpsTokenLogo from '../PerpsTokenLogo';
import PerpsRebateBanner from '../PerpsRebateBanner';
import LivePriceHeader from '../LivePriceDisplay/LivePriceHeader';
import { typography } from '@metamask/design-tokens';
import {
  LIMIT_PRICE_CONFIG,
  MAX_PERPS_INPUT_DIGITS,
} from '../../constants/perpsConfig';
import { useAssetAmountDraft } from '../../hooks/useAssetAmountDraft';
import {
  convertAssetAmountToUsd,
  limitAssetAmountDecimals,
} from '../../utils/assetAmountInput';
import {
  formatPerpsFiat,
  PRICE_RANGES_UNIVERSAL,
} from '../../utils/formatUtils';
import {
  PerpsTradeSheetTitleBanner,
  usePerpsTradeSheet,
} from './PerpsTradeBottomSheet';
import { usePerpsSizeDenomination } from '../../hooks/usePerpsSizeDenomination';
import {
  isPerpsCoinSizePriceReady,
  resolveShownPerpsSizeDenomination,
} from '../../utils/perpsSizeDenomination';

interface PerpsTradeScreenProps {
  asset: string;
  oiCapSymbol: string;
  /** Venue whose open-interest cap the banner reflects. */
  oiCapProviderId?: PerpsProviderType;
  direction: 'long' | 'short';
  leverage: number;
  /** Market maximum, shown as a header tag; `null` while market data loads. */
  maxLeverage: number | null;
  currentPrice: number;
  percentChange24h: number | null;
  orderType: Extract<OrderType, 'market' | 'limit'>;
  limitPrice?: string;
  limitPriceWarning?: string;
  autoCloseText: string;
  showAutoClose: boolean;
  margin: string;
  /**
   * Margin mode of the order this sheet is placing. An open position locks
   * the venue to that position's mode; a new lite order stays isolated.
   */
  marginMode: MarginMode | undefined;
  /** Formatted liquidation price, or a fallback when there is nothing to show. */
  liquidationPrice: string;
  /** Formatted distance from the entry price to liquidation (e.g. `30.05%`). */
  liquidationDistance?: string;
  amount: string;
  tokenAmount?: string;
  /** USD price used to turn a typed coin amount into the canonical USD size. */
  amountPrice: number;
  /** Market size decimals for the coin keypad. */
  sizeDecimals: number;
  sliderMaximum: number;
  isAmountDisabled: boolean;
  isAmountLoading: boolean;
  isHeaderLoading: boolean;
  isPayWithLoading: boolean;
  isMarginLoading: boolean;
  isLiquidationLoading: boolean;
  isFeeLoading: boolean;
  isOrderTypeDisabled: boolean;
  areLimitPricePresetsDisabled: boolean;
  hasAmountError: boolean;
  showAmountWarning: boolean;
  isInputFocused: boolean;
  isLimitPriceFocused: boolean;
  payWithName: string;
  payWithBalance: string;
  /** Asset icon for the selected payment source, matching the full-screen row. */
  payWithIcon?: React.ReactNode;
  showPayWith: boolean;
  isPayWithDisabled: boolean;
  feePercentage?: string;
  /** Pre-discount combined rate, shown struck through on a promo caption. */
  originalFeePercentage?: string;
  /** Formatted fiat bridge fee, shown when the user pays with a token. */
  bridgeFee?: string;
  feeDiscountPercentage?: number;
  feeDiscountKind?: PerpsFeeDiscountKind;
  isSubmitting: boolean;
  isSubmitDisabled: boolean;
  submitLabel?: string;
  errorMessages: readonly PerpsTradeError[];
  isAtOICap: boolean;
  showServiceInterruptionBanner: boolean;
  onAmountPress: () => void;
  onSliderValueChange: (value: number) => void;
  onSliderDragEnd: (value: number) => void;
  onKeypadChange: (value: {
    value: string;
    valueAsNumber: number;
    /**
     * True when `value` is USD converted from a coin keypad entry. That string
     * can exceed the typed-digit cap, which already applied to the coin entry.
     */
    isAssetAmount?: boolean;
  }) => void;
  onPercentagePress: (percentage: number) => void;
  onMaxPress: () => void;
  onDonePress: () => void;
  /** Swaps between market and limit; the sheet offers no other order types. */
  onOrderTypeToggle: () => void;
  onLimitPricePress: () => void;
  onLimitPriceKeypadChange: (value: {
    value: string;
    valueAsNumber: number;
  }) => void;
  onLimitPricePresetPress: (
    preset: 'mid' | 'book' | 'percentage-1' | 'percentage-2',
  ) => void;
  onLimitPriceDonePress: () => void;
  /**
   * Fired before the sheet navigates to its inline `payWith` screen so the
   * parent can record the picker being opened.
   */
  onPayWithPress: () => void;
  onSubmit: () => void;
  /** Closes the sheet right after `onSubmit`. */
  closesSheetOnSubmit?: boolean;
}

export interface PerpsTradeError {
  key: string;
  message: React.ReactNode;
}

/**
 * Five equal-width buttons share the limit-price preset row. The design
 * system's default `px-4` leaves too little room for labels like "Done" or
 * "Mid" on narrow screens (the label is clipped, not wrapped), so the
 * horizontal padding is tightened.
 */
const LIMIT_PRICE_PRESET_BUTTON_CLASS_NAME = 'flex-1 px-1';

/**
 * Skeletons that stand in for a single line of text take that text's line
 * height. A shorter placeholder makes the layout jump when the value arrives:
 * the header centres its text column, so a shorter price line moved the title,
 * and the fee line sits at the bottom of a bottom-anchored sheet, so a shorter
 * placeholder moved the whole sheet.
 */
const HEADER_PRICE_SKELETON_HEIGHT = typography.sBodySM.lineHeight;
const FEE_SKELETON_HEIGHT = typography.sBodyXS.lineHeight;

/** Lets the keypad mount and section layout settle before measuring. */
const SCROLL_SETTLE_DELAY_MS = 50;

const styles = StyleSheet.create({
  // The scroll area yields its height to the keypad instead of pushing it
  // below the sheet, and keeps its content height when nothing overflows.
  scrollView: {
    flexShrink: 1,
  },
});

interface ActionRowProps {
  label: string;
  accessibilityLabel: string;
  value: React.ReactNode;
  labelEndAccessory?: React.ReactNode;
  onPress?: () => void;
  testID?: string;
  showInfo?: boolean;
  isDisabled?: boolean;
  showEndIcon?: boolean;
  endIconName?: IconName;
  endIconSize?: IconSize;
  endIconColor?: IconColor;
}

const ActionRow: React.FC<ActionRowProps> = ({
  label,
  accessibilityLabel,
  value,
  labelEndAccessory,
  onPress,
  testID,
  showInfo,
  isDisabled = false,
  showEndIcon = true,
  endIconName = IconName.ArrowRight,
  endIconSize = IconSize.Xs,
  endIconColor = IconColor.IconAlternative,
}) => {
  const content = (
    <Box
      accessible={false}
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Between}
      gap={4}
      className="min-h-10"
    >
      <Box
        accessible={false}
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={1}
      >
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {label}
        </Text>
        {labelEndAccessory}
        {showInfo ? (
          <Icon
            name={IconName.Info}
            size={IconSize.Sm}
            color={IconColor.IconAlternative}
          />
        ) : null}
      </Box>
      <Box
        accessible={false}
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={1}
      >
        {value}
        {showEndIcon ? (
          <Icon name={endIconName} size={endIconSize} color={endIconColor} />
        ) : null}
      </Box>
    </Box>
  );

  if (!onPress) {
    return (
      <Box
        testID={testID}
        accessible
        accessibilityRole="text"
        accessibilityLabel={accessibilityLabel}
      >
        {content}
      </Box>
    );
  }

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
    >
      {content}
    </Pressable>
  );
};

const PerpsTradeScreen: React.FC<PerpsTradeScreenProps> = ({
  asset,
  oiCapSymbol,
  oiCapProviderId,
  direction,
  leverage,
  maxLeverage,
  currentPrice,
  percentChange24h,
  orderType,
  limitPrice,
  limitPriceWarning,
  autoCloseText,
  showAutoClose,
  margin,
  marginMode,
  liquidationPrice,
  liquidationDistance,
  amount,
  tokenAmount,
  amountPrice,
  sizeDecimals,
  sliderMaximum,
  isAmountDisabled,
  isAmountLoading,
  isHeaderLoading,
  isPayWithLoading,
  isMarginLoading,
  isLiquidationLoading,
  isFeeLoading,
  isOrderTypeDisabled,
  areLimitPricePresetsDisabled,
  hasAmountError,
  showAmountWarning,
  isInputFocused,
  isLimitPriceFocused,
  payWithName,
  payWithBalance,
  payWithIcon,
  showPayWith,
  isPayWithDisabled,
  feePercentage,
  originalFeePercentage,
  bridgeFee,
  feeDiscountPercentage,
  feeDiscountKind,
  isSubmitting,
  isSubmitDisabled,
  submitLabel,
  errorMessages,
  isAtOICap,
  showServiceInterruptionBanner,
  onAmountPress,
  onSliderValueChange,
  onSliderDragEnd,
  onKeypadChange,
  onPercentagePress,
  onMaxPress,
  onDonePress,
  onOrderTypeToggle,
  onLimitPricePress,
  onLimitPriceKeypadChange,
  onLimitPricePresetPress,
  onLimitPriceDonePress,
  onPayWithPress,
  onSubmit,
  closesSheetOnSubmit = false,
}) => {
  const { navigateTo, close, title, banner } = usePerpsTradeSheet();
  const marginModeLabel = getPerpsMarginModeLabel(marginMode);
  const handleSubmitPress = () => {
    onSubmit();
    if (closesSheetOnSubmit) {
      close();
    }
  };
  const { denomination, setDenomination } = usePerpsSizeDenomination();
  // A USD amount typed before the price can project coin must stay in USD
  // until the keypad closes. Flipping to coin on the price tick would reseed
  // the draft and make the next key edit coin instead of the USD entry.
  // State, not a ref read during render, so React Compiler can optimize this
  // screen. Cleared when the keypad closes; only counts while it is open.
  const [usdEditBeforePrice, setUsdEditBeforePrice] = React.useState(false);
  React.useEffect(() => {
    if (!isInputFocused) {
      setUsdEditBeforePrice(false);
    }
  }, [isInputFocused]);
  const holdingPrePriceUsdEdit = isInputFocused && usdEditBeforePrice;
  const showAssetValue =
    resolveShownPerpsSizeDenomination({
      saved: denomination,
      price: amountPrice,
      holdUsdEdit: holdingPrePriceUsdEdit,
    }) === 'asset';
  // Match Pro: ignore the toggle until a price can show coin, and while a
  // pre-price USD edit is still open. A tap in those states would persist
  // coin with no change on screen, and a second tap could not undo it.
  const canToggleDenomination =
    isPerpsCoinSizePriceReady(amountPrice) && !holdingPrePriceUsdEdit;
  const onDisplayToggle = () => {
    if (!canToggleDenomination) {
      return;
    }
    setDenomination(showAssetValue ? 'usd' : 'asset');
  };
  const { fireImpact } = useHaptics();
  const navigateWithHaptic = (screen: Parameters<typeof navigateTo>[0]) => {
    fireImpact(ImpactMoment.PageNavigation);
    navigateTo(screen);
  };
  const { draft: assetDraft, setDraftFromKeypad } = useAssetAmountDraft({
    isActive: showAssetValue,
    usdAmount: amount,
    assetAmount: tokenAmount,
  });
  const handleAmountKeypadChange = (input: {
    value: string;
    valueAsNumber: number;
  }) => {
    if (!showAssetValue) {
      if (denomination === 'asset') {
        setUsdEditBeforePrice(true);
      }
      onKeypadChange(input);
      return;
    }

    const nextAsset = limitAssetAmountDecimals(
      input.value || '0',
      sizeDecimals,
    );
    const digitCount = (nextAsset.match(/\d/g) || []).length;
    if (digitCount > MAX_PERPS_INPUT_DIGITS) {
      return;
    }

    const usd = convertAssetAmountToUsd(nextAsset, amountPrice);
    setDraftFromKeypad(nextAsset, usd);
    onKeypadChange({
      value: usd,
      valueAsNumber: Number(usd),
      isAssetAmount: true,
    });
  };
  const directionLabel =
    direction === 'long'
      ? strings('perps.order.button.long', { asset })
      : strings('perps.order.button.short', { asset });
  const payWithLabel = `${payWithName} (${payWithBalance})`;
  const isEditing = isInputFocused || isLimitPriceFocused;
  // The payment token picker replaces the sheet content instead of stacking
  // another bottom sheet; the parent only records the press for analytics.
  const handlePayWithPress = () => {
    onPayWithPress();
    navigateWithHaptic('payWith');
  };
  const limitPriceDisplay = limitPrice
    ? isLimitPriceFocused
      ? `$${limitPrice}`
      : formatPerpsFiat(limitPrice, { ranges: PRICE_RANGES_UNIVERSAL })
    : strings('perps.order.set_price');

  const scrollViewRef = React.useRef<ScrollView>(null);
  const scrollOffsetRef = React.useRef(0);
  const limitPriceSectionRef = React.useRef<View>(null);

  const handleScroll = React.useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
    },
    [],
  );

  // The keypad shrinks the scroll viewport, so keep the row being edited —
  // and the warning underneath it — inside what is left.
  const scrollLimitPriceIntoView = React.useCallback(() => {
    const section = limitPriceSectionRef.current;
    const scrollView = scrollViewRef.current;
    if (!section || !scrollView) {
      return;
    }

    section.measureInWindow((_x, sectionY, _width, sectionHeight) => {
      (scrollView as unknown as View).measureInWindow(
        (_viewX, viewY, _viewWidth, viewHeight) => {
          const scrollMargin = 16;
          const sectionBottom = sectionY + sectionHeight;
          const visibleBottom = viewY + viewHeight - scrollMargin;
          const visibleTop = viewY + scrollMargin;

          let delta = 0;
          if (sectionBottom > visibleBottom) {
            delta = sectionBottom - visibleBottom;
          } else if (sectionY < visibleTop) {
            delta = sectionY - visibleTop;
          }

          if (Math.abs(delta) > 1) {
            scrollView.scrollTo({
              y: Math.max(0, scrollOffsetRef.current + delta),
              animated: true,
            });
          }
        },
      );
    });
  }, []);

  // Runs after the keypad mounts and after a warning changes the section
  // height.
  React.useEffect(() => {
    if (!isLimitPriceFocused) {
      return undefined;
    }
    const timeoutId = setTimeout(
      () => scrollLimitPriceIntoView(),
      SCROLL_SETTLE_DELAY_MS,
    );
    return () => clearTimeout(timeoutId);
  }, [isLimitPriceFocused, limitPriceWarning, scrollLimitPriceIntoView]);

  // The keypad footer mounts after the settle delay can fire, so re-run the
  // measurement once its height is known.
  const handleLimitKeypadFooterLayout = React.useCallback(() => {
    if (isLimitPriceFocused) {
      scrollLimitPriceIntoView();
    }
  }, [isLimitPriceFocused, scrollLimitPriceIntoView]);

  return (
    <Box accessible={false} className="shrink">
      <Box
        accessible={false}
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Between}
        paddingHorizontal={4}
        gap={2}
        className="min-h-16 py-1"
      >
        <Box
          accessible={false}
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={3}
          className="min-w-0 flex-1"
        >
          <PerpsTokenLogo symbol={oiCapSymbol} size={40} />
          <Box accessible={false} className="min-w-0 flex-1">
            <Box
              accessible={false}
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              gap={1}
            >
              <Text variant={TextVariant.HeadingSm} className="shrink">
                {directionLabel}
              </Text>
              {maxLeverage !== null ? (
                <Tag
                  severity={TagSeverity.Neutral}
                  accessible
                  accessibilityLabel={strings(
                    'perps.trade_sheet.max_leverage_accessibility_label',
                    { maxLeverage },
                  )}
                  testID={PerpsTradeSheetSelectorsIDs.MAX_LEVERAGE_TAG}
                >
                  {/* Must be a single string: Tag only wraps string children in <Text>. */}
                  {`${maxLeverage}x`}
                </Tag>
              ) : null}
            </Box>
            {isHeaderLoading ? (
              <Skeleton
                testID={PerpsTradeSheetSelectorsIDs.HEADER_SKELETON}
                width={112}
                height={HEADER_PRICE_SKELETON_HEIGHT}
              />
            ) : (
              <LivePriceHeader
                symbol={oiCapSymbol}
                currentPrice={currentPrice}
                percentChange24h={percentChange24h}
                testIDPrice={PerpsTradeSheetSelectorsIDs.HEADER_PRICE}
                testIDChange={PerpsTradeSheetSelectorsIDs.HEADER_CHANGE}
              />
            )}
          </Box>
        </Box>
        <PerpsMarketLimitToggle
          testID={PerpsTradeSheetSelectorsIDs.ORDER_TYPE_BUTTON}
          orderType={orderType}
          isDisabled={isOrderTypeDisabled}
          onPress={onOrderTypeToggle}
        />
      </Box>

      <PerpsTradeSheetTitleBanner title={title} banner={banner} />

      <ScrollView
        testID={PerpsTradeSheetSelectorsIDs.CONTENT_SCROLL}
        ref={scrollViewRef}
        style={styles.scrollView}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Box
          accessible={false}
          paddingTop={3}
          paddingBottom={isEditing ? undefined : 3}
          gap={4}
        >
          <Box
            accessible={false}
            paddingHorizontal={4}
            gap={4}
            // Nothing to size without funds: dim and block the amount input,
            // leaving the Add funds CTA as the way forward. Hide it from
            // screen readers too so they do not land on controls that cannot
            // respond.
            {...(showAmountWarning
              ? {
                  className: 'opacity-50',
                  pointerEvents: 'none' as const,
                  accessibilityElementsHidden: true,
                  importantForAccessibility: 'no-hide-descendants' as const,
                  testID: PerpsTradeSheetSelectorsIDs.AMOUNT_SECTION_DISABLED,
                }
              : {})}
          >
            <PerpsAmountDisplay
              amount={amount}
              tokenAmount={
                showAssetValue && isInputFocused ? assetDraft : tokenAmount
              }
              tokenSymbol={asset}
              showTokenAmount={showAssetValue}
              variant="tradeSheet"
              accessibilityLabel={`${strings(
                'perps.trade_sheet.amount_slider_accessibility_label',
              )}, ${amount || '0'}`}
              onPress={onAmountPress}
              onDisplayToggle={onDisplayToggle}
              displayToggleAccessibilityLabel={strings(
                showAssetValue
                  ? 'perps.trade_sheet.show_fiat_value'
                  : 'perps.trade_sheet.show_asset_value',
              )}
              displayToggleTestID={PerpsTradeSheetSelectorsIDs.AMOUNT_TOGGLE}
              // Figma uses the Material swap glyph here, which MMDS does not
              // publish; other Trade-sheet-style callers keep the MMDS icon.
              displayToggleIcon={<PerpsSwapIcon direction="vertical" />}
              isActive={isInputFocused}
              isLoading={isAmountLoading}
              hasError={hasAmountError}
            />
            {!isInputFocused ? (
              // The same full-size slider as the close-position sheet, so both
              // A/B bottom sheets share one control.
              <PerpsSlider
                value={Number.parseFloat(amount || '0')}
                onValueChange={onSliderValueChange}
                onDragEnd={onSliderDragEnd}
                minimumValue={0}
                maximumValue={sliderMaximum}
                step={1}
                showPercentageLabels
                disabled={isAmountDisabled}
                testID={PerpsTradeSheetSelectorsIDs.AMOUNT_SLIDER}
                ignoreUntilLayout
                layoutTestID={PerpsTradeSheetSelectorsIDs.AMOUNT_SLIDER_LAYOUT}
                accessibilityLabel={strings(
                  'perps.trade_sheet.amount_slider_accessibility_label',
                )}
              />
            ) : null}
          </Box>

          {!isInputFocused ? (
            <Box accessible={false} paddingHorizontal={4}>
              <ActionRow
                testID={PerpsTradeSheetSelectorsIDs.LEVERAGE_ROW}
                label={strings('perps.order.leverage')}
                accessibilityLabel={`${strings(
                  'perps.order.leverage',
                )}, ${leverage}x`}
                value={
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                  >
                    {leverage}x
                  </Text>
                }
                onPress={() => navigateWithHaptic('leverage')}
              />
              {orderType === 'limit' ? (
                // Measured against the shrunken scroll viewport when the limit
                // keypad opens, so the row being edited and its warning stay
                // readable.
                <View ref={limitPriceSectionRef} collapsable={false}>
                  <ActionRow
                    testID={PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_ROW}
                    label={strings('perps.order.limit_price')}
                    accessibilityLabel={`${strings(
                      'perps.order.limit_price',
                    )}, ${limitPriceDisplay}`}
                    value={
                      <Text
                        variant={TextVariant.BodyMd}
                        fontWeight={FontWeight.Medium}
                        color={
                          limitPrice
                            ? TextColor.TextDefault
                            : TextColor.ErrorDefault
                        }
                      >
                        {limitPriceDisplay}
                      </Text>
                    }
                    showEndIcon={false}
                    onPress={onLimitPricePress}
                  />
                  {limitPriceWarning ? (
                    <Text
                      accessibilityRole="alert"
                      variant={TextVariant.BodySm}
                      color={TextColor.ErrorDefault}
                    >
                      {limitPriceWarning}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {!isLimitPriceFocused ? (
                <>
                  {showAutoClose ? (
                    <ActionRow
                      testID={PerpsTradeSheetSelectorsIDs.AUTO_CLOSE_ROW}
                      label={strings('perps.auto_close.title')}
                      accessibilityLabel={`${strings(
                        'perps.auto_close.title',
                      )}, ${autoCloseText}`}
                      value={
                        <Text
                          variant={TextVariant.BodyMd}
                          fontWeight={FontWeight.Medium}
                        >
                          {autoCloseText}
                        </Text>
                      }
                      onPress={() => navigateWithHaptic('tpsl')}
                    />
                  ) : null}
                  {showPayWith ? (
                    <ActionRow
                      testID={PerpsTradeSheetSelectorsIDs.PAY_WITH_ROW}
                      label={strings('confirm.label.pay_with')}
                      accessibilityLabel={`${strings(
                        'confirm.label.pay_with',
                      )}, ${payWithLabel}`}
                      value={
                        isPayWithLoading ? (
                          <Skeleton
                            testID={
                              PerpsTradeSheetSelectorsIDs.PAY_WITH_SKELETON
                            }
                            width={152}
                            height={20}
                          />
                        ) : (
                          <Box
                            accessible={false}
                            flexDirection={BoxFlexDirection.Row}
                            alignItems={BoxAlignItems.Center}
                            gap={2}
                          >
                            {payWithIcon}
                            <Text
                              variant={TextVariant.BodyMd}
                              fontWeight={FontWeight.Medium}
                            >
                              {payWithName}{' '}
                              <Text
                                variant={TextVariant.BodyMd}
                                color={TextColor.TextAlternative}
                              >
                                ({payWithBalance})
                              </Text>
                            </Text>
                          </Box>
                        )
                      }
                      isDisabled={isPayWithDisabled}
                      onPress={handlePayWithPress}
                    />
                  ) : null}
                  <ActionRow
                    testID={PerpsTradeSheetSelectorsIDs.MARGIN_ROW}
                    label={strings('perps.order.margin')}
                    accessibilityLabel={`${strings(
                      'perps.order.margin',
                    )}, ${marginModeLabel}, ${margin}. ${strings(
                      'perps.trade_sheet.margin_info_accessibility_label',
                    )}`}
                    labelEndAccessory={
                      <>
                        <PerpsMarginModeTag
                          marginMode={marginMode}
                          testID={PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG}
                          className="self-center"
                        />
                        <Icon
                          name={IconName.Info}
                          size={IconSize.Sm}
                          color={IconColor.IconAlternative}
                        />
                      </>
                    }
                    value={
                      isMarginLoading ? (
                        <Skeleton
                          testID={PerpsTradeSheetSelectorsIDs.MARGIN_SKELETON}
                          width={64}
                          height={20}
                        />
                      ) : (
                        <Text
                          variant={TextVariant.BodyMd}
                          fontWeight={FontWeight.Medium}
                        >
                          {margin}
                        </Text>
                      )
                    }
                    showEndIcon={false}
                    onPress={() => navigateTo('marginInfo')}
                  />
                  <ActionRow
                    testID={PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_ROW}
                    label={strings('perps.order.liquidation_price')}
                    accessibilityLabel={`${strings(
                      'perps.order.liquidation_price',
                    )}, ${liquidationPrice}${
                      liquidationDistance ? `, ${liquidationDistance}` : ''
                    }. ${strings(
                      'perps.trade_sheet.liquidation_price_info_accessibility_label',
                    )}`}
                    showInfo
                    value={
                      isLiquidationLoading ? (
                        <Skeleton
                          testID={
                            PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_SKELETON
                          }
                          width={112}
                          height={20}
                        />
                      ) : (
                        <>
                          <Text
                            variant={TextVariant.BodyMd}
                            fontWeight={FontWeight.Medium}
                            testID={
                              PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_VALUE
                            }
                          >
                            {liquidationPrice}
                          </Text>
                          {liquidationDistance ? (
                            <>
                              <Icon
                                name={
                                  direction === 'long'
                                    ? IconName.TrendDown
                                    : IconName.TrendUp
                                }
                                size={IconSize.Sm}
                                color={IconColor.IconAlternative}
                                testID={
                                  PerpsTradeSheetSelectorsIDs.LIQUIDATION_TREND_ICON
                                }
                              />
                              <Text
                                variant={TextVariant.BodyMd}
                                color={TextColor.TextAlternative}
                                testID={
                                  PerpsTradeSheetSelectorsIDs.LIQUIDATION_DISTANCE_VALUE
                                }
                              >
                                {liquidationDistance}
                              </Text>
                            </>
                          ) : null}
                        </>
                      )
                    }
                    showEndIcon={false}
                    onPress={() => navigateTo('liquidationInfo')}
                  />
                  {!isAtOICap ? (
                    <PerpsRebateBanner
                      coin={asset}
                      direction={direction}
                      notionalUsd={amount}
                      className="mt-2"
                    />
                  ) : null}
                </>
              ) : null}
            </Box>
          ) : null}
        </Box>
      </ScrollView>

      {isInputFocused ? (
        <Box
          accessible={false}
          paddingHorizontal={4}
          paddingTop={4}
          paddingBottom={3}
          gap={2}
          // Same dimming as the amount section above: nothing to size without
          // funds, so the keypad cannot respond either.
          {...(showAmountWarning
            ? {
                className: 'opacity-50',
                pointerEvents: 'none' as const,
                accessibilityElementsHidden: true,
                importantForAccessibility: 'no-hide-descendants' as const,
              }
            : {})}
        >
          <Box
            accessible={false}
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={2}
          >
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              className="flex-1"
              testID={PerpsTradeSheetSelectorsIDs.KEYPAD_25_PERCENT_BUTTON}
              onPress={() => onPercentagePress(0.25)}
            >
              25%
            </Button>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              className="flex-1"
              testID={PerpsTradeSheetSelectorsIDs.KEYPAD_50_PERCENT_BUTTON}
              onPress={() => onPercentagePress(0.5)}
            >
              50%
            </Button>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              className="flex-1"
              testID={PerpsTradeSheetSelectorsIDs.KEYPAD_MAX_BUTTON}
              onPress={onMaxPress}
            >
              {strings('perps.deposit.max_button')}
            </Button>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              className="flex-1"
              testID={PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON}
              onPress={onDonePress}
            >
              {strings('perps.deposit.done_button')}
            </Button>
          </Box>
          <Keypad
            value={showAssetValue ? assetDraft : amount}
            onChange={handleAmountKeypadChange}
            currency={showAssetValue ? 'ASSET' : 'USD'}
            decimals={showAssetValue ? sizeDecimals : 0}
          />
        </Box>
      ) : null}

      {isLimitPriceFocused ? (
        <Box
          accessible={false}
          paddingHorizontal={4}
          paddingTop={4}
          paddingBottom={3}
          gap={3}
          onLayout={handleLimitKeypadFooterLayout}
        >
          <Box
            accessible={false}
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={2}
          >
            {(
              [
                ['mid', strings('perps.order.limit_price_modal.mid_price')],
                [
                  'book',
                  direction === 'long'
                    ? strings('perps.order.limit_price_modal.bid_price')
                    : strings('perps.order.limit_price_modal.ask_price'),
                ],
                ['percentage-1', direction === 'long' ? '-1%' : '+1%'],
                ['percentage-2', direction === 'long' ? '-2%' : '+2%'],
              ] as const
            ).map(([preset, label]) => (
              <Button
                key={preset}
                testID={
                  {
                    mid: PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_PRESET_MID,
                    book: PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_PRESET_BOOK,
                    'percentage-1':
                      PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_PRESET_PERCENTAGE_1,
                    'percentage-2':
                      PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_PRESET_PERCENTAGE_2,
                  }[preset]
                }
                variant={ButtonVariant.Secondary}
                size={ButtonSize.Md}
                className={LIMIT_PRICE_PRESET_BUTTON_CLASS_NAME}
                isDisabled={areLimitPricePresetsDisabled}
                onPress={() => onLimitPricePresetPress(preset)}
              >
                {label}
              </Button>
            ))}
            <Button
              testID={PerpsTradeSheetSelectorsIDs.KEYPAD_DONE_BUTTON}
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              className={LIMIT_PRICE_PRESET_BUTTON_CLASS_NAME}
              onPress={onLimitPriceDonePress}
            >
              {strings('perps.deposit.done_button')}
            </Button>
          </Box>
          <Keypad
            value={limitPrice || ''}
            onChange={onLimitPriceKeypadChange}
            currency="USD_PERPS"
            decimals={LIMIT_PRICE_CONFIG.KeypadDecimals}
          />
        </Box>
      ) : null}

      {!isEditing && (isAtOICap || showServiceInterruptionBanner) ? (
        <Box accessible={false} paddingHorizontal={4} paddingBottom={3} gap={2}>
          {isAtOICap ? (
            <PerpsOICapWarning
              symbol={oiCapSymbol}
              providerId={oiCapProviderId}
              variant="banner"
            />
          ) : null}
          {showServiceInterruptionBanner ? (
            <PerpsServiceInterruptionBanner />
          ) : null}
        </Box>
      ) : null}

      {!isEditing && !isAtOICap ? (
        <Box
          accessible={false}
          paddingHorizontal={4}
          paddingTop={2}
          className="border-t border-muted"
        >
          <Box accessible={false} paddingVertical={2} gap={2}>
            {errorMessages.length > 0 ? (
              <Box gap={1} accessibilityLiveRegion="polite">
                {errorMessages.map((error) => (
                  <Text
                    key={error.key}
                    variant={TextVariant.BodySm}
                    color={TextColor.ErrorDefault}
                    accessibilityRole="alert"
                  >
                    {error.message}
                  </Text>
                ))}
              </Box>
            ) : null}
            {closesSheetOnSubmit ? (
              // Add funds is not a trade, so it skips the Long/Short colors.
              <Button
                variant={ButtonVariant.Primary}
                size={ButtonSize.Lg}
                isFullWidth
                isDisabled={isSubmitDisabled}
                onPress={handleSubmitPress}
                testID={PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON}
              >
                {submitLabel ?? directionLabel}
              </Button>
            ) : (
              <PerpsDirectionButton
                direction={direction}
                size={ButtonBaseSize.Lg}
                isFullWidth
                isDisabled={isSubmitDisabled}
                isLoading={isSubmitting}
                onPress={handleSubmitPress}
                testID={PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON}
              >
                {submitLabel ?? directionLabel}
              </PerpsDirectionButton>
            )}
            {isFeeLoading ? (
              <Skeleton
                testID={PerpsTradeSheetSelectorsIDs.FEE_SKELETON}
                width={112}
                height={FEE_SKELETON_HEIGHT}
                className="self-center"
              />
            ) : feePercentage ? (
              <PerpsFeeCaption
                feePercentage={feePercentage}
                originalFeePercentage={originalFeePercentage}
                bridgeFee={bridgeFee}
                feeDiscountPercentage={feeDiscountPercentage}
                feeDiscountKind={feeDiscountKind}
                testID={PerpsTradeSheetSelectorsIDs.FEE_TEXT}
              />
            ) : null}
          </Box>
        </Box>
      ) : null}
    </Box>
  );
};

export default PerpsTradeScreen;
